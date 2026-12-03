import Foundation

/// A Slack mention reaches its session as one prompt: who asked, the thread it
/// was asked in between `---` rules, the request itself, and the attachment
/// note the agent reads. The opening bubble shows that as a thread card over
/// the request instead of the raw paste. Display only: the text the agent
/// receives is untouched. Mirrors the web's `lib/slack-thread-prompt.ts`; keep
/// the patterns in step with it.
struct SlackThreadPrompt: Equatable, Sendable {
    struct Message: Equatable, Sendable {
        var author: String
        var text: String
        /// Names of the files that came with the message.
        var files: [String]
    }

    /// Who tagged the agent.
    var asker: String
    var messages: [Message]
    /// What the person asked for, the bubble's own text.
    var request: String

    private static func regex(_ pattern: String) -> NSRegularExpression {
        // The patterns are literals; a typo is a programming error.
        try! NSRegularExpression(pattern: pattern)
    }

    private static let intro = regex(
        #"^(.{1,80}) asked in a Slack thread:\s*\n+---\s*\n([\s\S]*?)\n---\s*\n+([\s\S]*)$"#
    )
    /// The ask-mode instruction the router appends: for the agent, not a person.
    private static let askNote = regex(
        #"\n*Investigate and answer the question\. Do not change repository code unless asked\.[^\n]*$"#
    )
    /// "Attached files:" and its "- name (type) — status" lines, at the end.
    private static let attachedNote = regex(
        #"\n*Attached files:\n(?:- [^\n]+ \([^\n)]*\) — [^\n]+(?:\n|$))+\s*$"#
    )
    /// The reply-delivery note a Slack turn ends with, after the notes above
    /// (the server's `SLACK_SESSION_NOTE`).
    private static let sessionNote = regex(
        #"\n*This turn came from Slack\. Your final reply is delivered to that thread automatically;[\s\S]*$"#
    )
    /// The uploads note the server adds when it stages files on disk.
    private static let uploadsNote = regex(
        #"\n*\[The user attached \d+ file\(s\), saved to disk — read them with your file tools if relevant:\n[\s\S]*?\n\]\s*$"#
    )
    private static let fileMark = regex(#"\s*\[attached: ([^\]\n]+)\]"#)
    /// One `**Name**: text` (or unresolved `[U123]: text`) message per block.
    private static let messageHead = regex(#"^(?:\*\*([^*\n]{1,80})\*\*|\[([A-Z0-9]{2,20})\]):\s?"#)
    private static let blankLines = regex(#"\n{2,}"#)
    private static let mentions = regex(#"\*\*@[^*]+\*\*|@\S+"#)
    private static let spaces = regex(#"\s+"#)

    /// Drop the plumbing a Slack delivery appends to any message.
    static func stripDeliveryNotes(_ text: String) -> String {
        var result = replace(sessionNote, in: trimEnd(text), with: "")
        result = replace(uploadsNote, in: result, with: "")
        result = replace(attachedNote, in: result, with: "")
        result = replace(askNote, in: result, with: "")
        return trimEnd(result)
    }

    static func parse(_ content: String) -> SlackThreadPrompt? {
        let stripped = stripDeliveryNotes(content)
        let ns = stripped as NSString
        guard let match = intro.firstMatch(
            in: stripped,
            range: NSRange(location: 0, length: ns.length)
        ) else { return nil }
        let asker = ns.substring(with: match.range(at: 1))
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let request = ns.substring(with: match.range(at: 3))
            .trimmingCharacters(in: .whitespacesAndNewlines)
        var messages = parseMessages(ns.substring(with: match.range(at: 2)))
        guard let last = messages.last else { return nil }
        // The thread ends with the mention itself, which the bubble already says.
        if messages.count > 1,
           last.author == asker,
           last.files.isEmpty,
           bare(last.text) == bare(request) {
            messages.removeLast()
        }
        return SlackThreadPrompt(asker: asker, messages: messages, request: request)
    }

    private static func parseMessages(_ context: String) -> [Message] {
        var messages: [Message] = []
        for block in split(context, by: blankLines) {
            let trimmed = block.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty { continue }
            let ns = trimmed as NSString
            guard let head = messageHead.firstMatch(
                in: trimmed,
                range: NSRange(location: 0, length: ns.length)
            ) else {
                // A message's own blank lines: the paragraph belongs to the last one.
                if messages.isEmpty {
                    messages.append(Message(author: "", text: trimmed, files: []))
                } else {
                    messages[messages.count - 1].text += "\n\n" + trimmed
                }
                continue
            }
            let author = [1, 2]
                .map { head.range(at: $0) }
                .first { $0.location != NSNotFound }
                .map { ns.substring(with: $0) } ?? ""
            messages.append(Message(
                author: author,
                text: ns.substring(from: head.range.length),
                files: []
            ))
        }
        return messages.map { message in
            var message = message
            let ns = message.text as NSString
            let range = NSRange(location: 0, length: ns.length)
            for mark in fileMark.matches(in: message.text, range: range) {
                message.files += ns.substring(with: mark.range(at: 1))
                    .components(separatedBy: ", ")
                    .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                    .filter { !$0.isEmpty }
            }
            message.text = replace(fileMark, in: message.text, with: "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            return message
        }
    }

    /// The words of a message without its mentions, to compare with the request.
    private static func bare(_ text: String) -> String {
        let noMentions = replace(mentions, in: text, with: "")
        return replace(spaces, in: noMentions, with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
    }

    /// Hand each video the bubble carries to the thread message that posted
    /// it, so it plays where it was shared. Matched by file name: the staged
    /// copy's name ends in the posted one, give or take the characters the
    /// server replaces. Videos no message claims stay under the bubble.
    func placeVideos(_ videos: [String]) -> (placed: [String: String], rest: [String]) {
        var placed: [String: String] = [:]
        var rest: [String] = []
        let names = messages.flatMap(\.files)
        for source in videos {
            let path = URLComponents(string: source)?
                .queryItems?
                .first { $0.name == "path" }?
                .value ?? source
            let base = Self.fileKey(path.split(separator: "/").last.map(String.init) ?? "")
            let name = names.first { candidate in
                let key = Self.fileKey(candidate)
                return placed[candidate] == nil && !key.isEmpty && base.hasSuffix(key)
            }
            if let name {
                placed[name] = source
            } else {
                rest.append(source)
            }
        }
        return (placed, rest)
    }

    /// A file name reduced to what survives the server's renaming on disk.
    private static func fileKey(_ name: String) -> String {
        String(name.lowercased().unicodeScalars.filter {
            ("a"..."z").contains($0) || ("0"..."9").contains($0)
        }.map(Character.init))
    }

    private static func replace(
        _ regex: NSRegularExpression,
        in text: String,
        with template: String
    ) -> String {
        regex.stringByReplacingMatches(
            in: text,
            range: NSRange(location: 0, length: (text as NSString).length),
            withTemplate: template
        )
    }

    private static func split(_ text: String, by regex: NSRegularExpression) -> [String] {
        let ns = text as NSString
        var parts: [String] = []
        var start = 0
        for match in regex.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
            parts.append(ns.substring(with: NSRange(location: start, length: match.range.location - start)))
            start = match.range.location + match.range.length
        }
        parts.append(ns.substring(from: start))
        return parts
    }

    private static func trimEnd(_ text: String) -> String {
        var result = Substring(text)
        while let last = result.last, last.isWhitespace { result.removeLast() }
        return String(result)
    }
}

/// A Slack thread a session belongs to (`slackOrigin` / `slackThread` on the
/// server's session). Tolerant: a row with a malformed one keeps decoding,
/// since the sessions list decodes as a whole.
struct SlackThreadRef: Decodable, Equatable, Hashable, Sendable {
    var channel: String
    var threadTs: String

    init(channel: String, threadTs: String) {
        self.channel = channel
        self.threadTs = threadTs
    }

    private enum CodingKeys: String, CodingKey { case channel, threadTs }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        channel = (try? container.decodeIfPresent(String.self, forKey: .channel)) ?? ""
        threadTs = (try? container.decodeIfPresent(String.self, forKey: .threadTs)) ?? ""
    }
}
