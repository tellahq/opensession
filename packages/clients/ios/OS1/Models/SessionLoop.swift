import Foundation

/// A session loop (`/loop`, or an agent monitoring with schedule_prompt's
/// `every_minutes`): its prompt re-runs on a timer. The sessions list carries
/// it as `loop`; a tolerant subset of the web's `UnifiedSession["loop"]`.
struct SessionLoop: Decodable, Equatable, Hashable, Sendable {
    var prompt: String
    /// A few plain words naming what the loop watches, shown instead of the
    /// prompt on the loop's line. Unset: a short name is made from the prompt.
    var title: String?
    var intervalMinutes: Int?
    /// ISO time the loop stops by itself. Unset: runs until `/loop stop`.
    var until: String?
    var lastRunAt: String?
    var setBy: String?

    init(
        prompt: String,
        title: String? = nil,
        intervalMinutes: Int? = nil,
        until: String? = nil
    ) {
        self.prompt = prompt
        self.title = title
        self.intervalMinutes = intervalMinutes
        self.until = until
    }

    /// The loop's name on its line. See `SessionLoop.name(title:prompt:)`.
    var name: String { Self.name(title: title, prompt: prompt) }

    /// The longest name a loop line shows before it cuts at a word.
    static let nameMax = 36

    /// The loop's name: the title the agent gave it, or else a few words of
    /// its prompt. The prompt is the agent writing to itself ("Check-back for
    /// Kent: does the review score on acme/app PR #576 move after …"), so the
    /// fallback drops the addressing, the question words and the repository
    /// path, keeps the first sentence, and cuts it at a word: "Review score
    /// on #576 move…". Mirrors the web's `loopName` (lib/session-loop.ts).
    static func name(title: String?, prompt: String) -> String {
        if let title = title?.trimmingCharacters(in: .whitespacesAndNewlines), !title.isEmpty {
            return title
        }
        let whole = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        var text = whole
        // "Check-back for Kent:", "Reminder:", "Scheduled check:" and the like.
        text = replacing(
            #"^[^:\n]{0,40}\b(?:check[- ]?back|check[- ]?in|reminder|note to self|follow[- ]?up|scheduled check|loop)\b[^:\n]*:\s*"#,
            in: text, with: ""
        )
        // The first sentence or line.
        if let end = firstMatch(#"\n|[.?!](?:\s|$)"#, in: text) {
            text = String(text[..<end.lowerBound])
        }
        text = replacing(#"https?://\S+"#, in: text, with: "")
        // "acme/app PR #576", "acme/app#576", "PR #576" read as "#576".
        text = replacing(#"(?:[\w.-]+/[\w.-]+\s*)?(?:PR\s*)?#(\d+)"#, in: text, with: "#$1")
        text = replacing(
            #"^(?:(?:please\s+)?(?:check|see|verify|confirm)(?:\s+(?:whether|if|that))?|whether|does|did|do|is|are|has|have|was|were)\s+"#,
            in: text, with: ""
        )
        text = replacing(#"^(?:the|a|an)\s+"#, in: text, with: "")
        text = replacing(#"\s+"#, in: text, with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return String(whole.prefix(nameMax)) }
        if text.count > nameMax {
            let cut = String(text.prefix(nameMax + 1))
            let space = cut.lastIndex(of: " ").map { cut.distance(from: cut.startIndex, to: $0) }
            let kept = if let space, space > 12 {
                String(cut.prefix(space))
            } else {
                String(cut.prefix(nameMax))
            }
            text = replacing(#"[\s,;:–-]+$"#, in: kept, with: "") + "…"
        }
        return text.prefix(1).uppercased() + text.dropFirst()
    }

    private static func regex(_ pattern: String) -> NSRegularExpression {
        // The patterns are literals above; a typo is a programming error.
        try! NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
    }

    private static func replacing(_ pattern: String, in text: String, with template: String) -> String {
        regex(pattern).stringByReplacingMatches(
            in: text,
            range: NSRange(text.startIndex..., in: text),
            withTemplate: template
        )
    }

    private static func firstMatch(_ pattern: String, in text: String) -> Range<String.Index>? {
        guard let match = regex(pattern).firstMatch(
            in: text, range: NSRange(text.startIndex..., in: text)
        ) else { return nil }
        return Range(match.range, in: text)
    }
}
