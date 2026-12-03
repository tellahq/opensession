import SwiftUI

/// The Slack thread a mention was asked in, over the person's bubble: the
/// conversation, its messages a few lines each, and a link out to the thread
/// in Slack. Mirrors the web's `SlackThreadCard`; the web opens the thread in
/// its side panel, the native app hands it to Slack.
struct SlackThreadCard: View {
    let thread: SlackThreadPrompt
    let sessionId: String
    var origin: SlackThreadRef?
    /// Videos the bubble carries, by the thread file they are.
    var videos: [String: String] = [:]

    @State private var isOpen = false
    @State private var channelLabel: String?
    @State private var isOpeningLink = false
    @Environment(\.openURL) private var openURL

    /// How many messages a closed card shows: the first, and the latest ones.
    private static let shown = 3

    private var title: String {
        channelLabel.map { "Thread in \($0)" } ?? "Slack thread"
    }

    /// Closed, the card keeps the first message, the latest ones and any that
    /// play a video; the rest fold into one "more" line where they start.
    private var folded: Set<Int> {
        guard !isOpen else { return [] }
        let messages = thread.messages
        return Set(messages.indices.filter { index in
            !(index == 0
                || index >= messages.count - (Self.shown - 1)
                || messages[index].files.contains { videos[$0] != nil })
        })
    }

    private enum Row: Identifiable {
        case message(Int)
        case more(Int, count: Int)

        var id: String {
            switch self {
            case .message(let index): "m\(index)"
            case .more(let index, _): "more\(index)"
            }
        }
    }

    private var rows: [Row] {
        let folded = folded
        var rows: [Row] = []
        var index = 0
        while index < thread.messages.count {
            if folded.contains(index) {
                var run = 1
                while folded.contains(index + run) { run += 1 }
                rows.append(.more(index, count: run))
                index += run
            } else {
                rows.append(.message(index))
                index += 1
            }
        }
        return rows
    }

    /// Roughly where three lines of a message run out.
    private var hasLongText: Bool {
        thread.messages.contains { $0.text.count > 180 }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            header
            VStack(alignment: .leading, spacing: 10) {
                ForEach(rows) { row in
                    switch row {
                    case .message(let index):
                        SlackThreadMessageView(
                            message: thread.messages[index],
                            isOpen: isOpen,
                            sessionId: sessionId,
                            videos: videos
                        )
                    case .more(_, let count):
                        moreButton(count == 1 ? "1 more message" : "\(count) more messages")
                    }
                }
                if !isOpen, folded.isEmpty, hasLongText {
                    moreButton("Show more")
                }
            }
            .padding(.horizontal, 12)
            .padding(.top, 2)
            .padding(.bottom, 12)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.fill.tertiary, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(title)
        .task(id: origin?.channel) {
            guard let channel = origin?.channel else { return }
            channelLabel = await SlackAPI.conversationLabel(id: channel)
        }
    }

    @ViewBuilder
    private var header: some View {
        let label = HStack(spacing: 6) {
            Image(systemName: "number")
                .font(.footnote.weight(.medium))
                .foregroundStyle(OS1VisualStyle.textFaint)
                .frame(width: 16)
            Text(title)
                .font(.footnote.weight(.medium))
                .foregroundStyle(OS1VisualStyle.text)
                .lineLimit(1)
                .truncationMode(.tail)
            Spacer(minLength: 8)
            if origin != nil {
                HStack(spacing: 2) {
                    Text("Open in Slack")
                    Image(systemName: "arrow.up.right")
                        .font(.caption2.weight(.semibold))
                }
                .font(.caption)
                .foregroundStyle(OS1VisualStyle.textDim)
                .opacity(isOpeningLink ? 0.5 : 1)
            }
        }
        .padding(.horizontal, 12)
        .frame(minHeight: 40)
        .contentShape(Rectangle())

        if let origin {
            Button {
                openThread(origin)
            } label: {
                label
            }
            .buttonStyle(.plain)
            .disabled(isOpeningLink)
            .accessibilityHint("Opens the thread in Slack")
        } else {
            label
        }
    }

    private func moreButton(_ text: String) -> some View {
        Button {
            withAnimation(.snappy(duration: 0.25)) { isOpen = true }
        } label: {
            Text(text)
                .font(.footnote.weight(.medium))
                .foregroundStyle(OS1VisualStyle.textDim)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func openThread(_ origin: SlackThreadRef) {
        isOpeningLink = true
        Task {
            let url = await SlackAPI.threadLink(channel: origin.channel, threadTs: origin.threadTs)
            isOpeningLink = false
            if let url { openURL(url) }
        }
    }
}

private struct SlackThreadMessageView: View {
    let message: SlackThreadPrompt.Message
    let isOpen: Bool
    let sessionId: String
    let videos: [String: String]

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if !message.author.isEmpty {
                Text(message.author)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(OS1VisualStyle.text)
            }
            if !message.text.isEmpty {
                Text(Self.styled(message.text))
                    .font(.footnote)
                    .foregroundStyle(OS1VisualStyle.textDim)
                    .lineLimit(isOpen ? nil : 3)
                    .fixedSize(horizontal: false, vertical: true)
                    .textSelection(.enabled)
            }
            ForEach(message.files, id: \.self) { name in
                if let source = videos[name] {
                    ConversationVideoStrip(
                        sources: [source],
                        sessionId: sessionId,
                        maxWidth: 360,
                        cornerRadius: 10
                    )
                    .padding(.top, 4)
                } else {
                    Label {
                        Text(name).lineLimit(1).truncationMode(.middle)
                    } icon: {
                        Image(systemName: "paperclip")
                    }
                    .font(.caption)
                    .foregroundStyle(OS1VisualStyle.textFaint)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private static let link = try! NSRegularExpression(pattern: #"\[([^\]\n]+)\]\((?:[^)\s]+)\)"#)
    private static let bold = try! NSRegularExpression(pattern: #"\*\*([^*\n]+)\*\*"#)

    /// `**@Name**` mentions in the accent, other `**bold**` in the text
    /// colour, and `[label](url)` links as their label, inline.
    static func styled(_ text: String) -> AttributedString {
        let plain = link.stringByReplacingMatches(
            in: text,
            range: NSRange(location: 0, length: (text as NSString).length),
            withTemplate: "$1"
        )
        let ns = plain as NSString
        var result = AttributedString()
        var cursor = 0
        for match in bold.matches(in: plain, range: NSRange(location: 0, length: ns.length)) {
            if match.range.location > cursor {
                result += AttributedString(ns.substring(with: NSRange(
                    location: cursor,
                    length: match.range.location - cursor
                )))
            }
            let inner = ns.substring(with: match.range(at: 1))
            var part = AttributedString(inner)
            part.font = .footnote.weight(.semibold)
            part.foregroundColor = inner.hasPrefix("@") ? OS1VisualStyle.accentInk : OS1VisualStyle.text
            result += part
            cursor = match.range.location + match.range.length
        }
        if cursor < ns.length { result += AttributedString(ns.substring(from: cursor)) }
        return result
    }
}
