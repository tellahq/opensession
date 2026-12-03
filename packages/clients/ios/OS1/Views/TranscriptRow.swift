import SwiftUI

/// Renders one transcript block: prompts as right-aligned bubbles, answers as
/// plain left-aligned markdown, a turn's work as a collapsible fold, and
/// system events as centered pills toned by severity.
struct TranscriptRow: View {
    let block: TranscriptBlock
    let sessionId: String
    /// Repo root for tidying paths inside nested views (the sub-agent sheet).
    var worktreeDir: String?
    /// Resolves fold/expansion state that has to outlive the row scrolling
    /// out of the lazy stack.
    let foldState: (WorkTurn) -> TurnFoldState
    /// Id, and whether it starts open — a walkthrough does, everything else
    /// that folds inside a row starts closed.
    let expansionState: (String, Bool) -> TurnFoldState
    /// Where a turn's work rests, and whether that includes its tool calls.
    var activity = TurnActivity.standard
    /// True only for a trailing standalone reasoning row in a live transcript.
    /// Work turns derive the same state from `WorkTurn.isLive`.
    var isActiveReasoning = false
    /// Who started this session, for crediting turns that carry no explicit
    /// sender (see `UserBubble`). Nil for automations and sub-agents.
    var owner: String?
    var outbox: Outbox?
    var onEditMessage: ((TranscriptEntry) -> Void)?
    var onEditUnsent: ((Outbox.Item) -> Void)?
    var onDeleteUnsent: ((Outbox.Item) -> Void)?
    /// Entry ids the server accepted but no run has picked up yet. Your own
    /// such message fades and offers Edit and Delete (see `PendingMessage`).
    var pendingDeliveryIds: Set<String> = []
    var onEditPending: ((TranscriptEntry) -> Void)?
    var onDeletePending: ((TranscriptEntry) -> Void)?
    /// Comment threads: notes in the timeline and comments on passages.
    /// Without it (a sub-agent pane) notes show read-only.
    var comments: CommentsContext? = nil
    var onForkMessage: ((TranscriptEntry) -> Void)?
    var failureContinuation: FailureContinuationAction? = nil
    /// Gives a You should know note its answers. Without it (a surface with
    /// no composer) the note reads as an ordinary notice.
    var youShouldKnow: YouShouldKnowAction? = nil
    /// The Slack thread a mention started this session from: the opening
    /// bubble's thread card names its channel and links out to it.
    var slackOrigin: SlackThreadRef? = nil

    var body: some View {
        switch block {
        case .message, .work:
            if let comments {
                VStack(alignment: .leading, spacing: 8) {
                    content.environment(\.transcriptAnchorEntryId, messageEntryId)
                    AnchoredThreadsStrip(entryIds: block.entryIds, context: comments)
                }
            } else {
                content.environment(\.transcriptAnchorEntryId, messageEntryId)
            }
        default:
            content
        }
    }

    /// `OS1_EXPAND_LOOPS=1` opens review and check-back folds for the
    /// screenshot harness; release builds always start them folded.
    private static let loopsOpenForScreenshot: Bool = {
        #if DEBUG
        ProcessInfo.processInfo.environment["OS1_EXPAND_LOOPS"] == "1"
        #else
        false
        #endif
    }()

    private var messageEntryId: String? {
        if case .message(let entry) = block { return entry.id }
        return nil
    }

    @ViewBuilder
    private var content: some View {
        switch block {
        case .message(let entry):
            // A notice is anything that isn't someone talking, whatever
            // produced it — the server already decided which.
            if let notice = entry.notice {
                // An answered question is history in the live card's own
                // visual language, so the decision stays scannable. The
                // entry-level `ask` is the compatibility spot for a server
                // that predates `notice.ask`.
                if notice.kind == "ask", let ask = notice.ask ?? entry.ask {
                    AnsweredAskCard(ask: ask)
                } else if notice.kind == YouShouldKnowNote.kind, let youShouldKnow {
                    YouShouldKnowNoticeView(
                        entry: entry,
                        note: YouShouldKnowNote(title: notice.title, explanation: entry.text),
                        state: expansionState("notice-\(entry.id)", false),
                        action: youShouldKnow
                    )
                } else {
                    NoticeRow(
                        entry: entry,
                        notice: notice,
                        state: expansionState("notice-\(entry.id)", false),
                        failureContinuation: failureContinuation
                    )
                }
            } else if entry.isUser {
                UserBubble(
                    entry: entry,
                    sessionId: sessionId,
                    owner: owner,
                    outbox: outbox,
                    onEdit: onEditMessage,
                    onEditUnsent: onEditUnsent,
                    onDeleteUnsent: onDeleteUnsent,
                    pendingDeliveryIds: pendingDeliveryIds,
                    onEditPending: onEditPending,
                    onDeletePending: onDeletePending,
                    onFork: onForkMessage,
                    slackOrigin: slackOrigin
                )
            } else if entry.isAssistant, entry.isReasoning == true {
                ReasoningStepRow(
                    entry: entry,
                    isActive: isActiveReasoning,
                    state: expansionState("reasoning-\(entry.id)", false)
                )
            } else if entry.isAssistant {
                AssistantMessage(
                    entry: entry,
                    sessionId: sessionId,
                    state: expansionState("body-\(entry.id)", false),
                    onFork: onForkMessage
                )
            } else {
                // A system entry from a server too old to classify it.
                NoticeRow(
                    entry: entry,
                    notice: EntryNotice(
                        kind: "system",
                        title: entry.text,
                        tone: NoticeTone.derived(from: entry).rawValue,
                        body: nil,
                        link: nil,
                        ask: nil,
                        icon: nil
                    ),
                    state: expansionState("notice-\(entry.id)", false)
                )
            }
        case .tool(let item):
            ToolCallRow(
                item: item,
                sessionId: sessionId,
                worktreeDir: worktreeDir,
                state: expansionState(item.id, item.hasFeaturedMedia)
            )
        case .work(let turn):
            TurnBlockView(
                turn: turn,
                sessionId: sessionId,
                worktreeDir: worktreeDir,
                state: foldState(turn),
                activity: activity,
                expansionState: expansionState
            )
        case .footer(let footer):
            TurnFooterView(
                footer: footer,
                sessionId: sessionId,
                // Forking reads only the message id.
                onFork: onForkMessage.map { fork in
                    { fork(TranscriptEntry(id: footer.entryId, type: "assistant", content: footer.text)) }
                }
            )
        case .walkthrough(let walkthrough):
            // Folded unless the reader opens it: a walkthrough is a screenful
            // of video and a screenful per before/after pair, and it sits in
            // the middle of a conversation that continues after it. Folded is
            // not hidden here — the card keeps a strip of its pictures, which
            // is the part a reader usually wants.
            WalkthroughCard(
                walkthrough: walkthrough,
                state: expansionState(block.id, false)
            )
        case .reviewLoop(let loop):
            // Folded by default, like the web: a settled loop's header already
            // says what it concluded, and the rounds behind it are automation.
            // Steps · Open opens it like any other work. A check-back fold
            // shares the row.
            ReviewLoopView(
                loop: loop,
                sessionId: sessionId,
                worktreeDir: worktreeDir,
                state: expansionState(
                    block.id,
                    Self.loopsOpenForScreenshot || activity.work == .open
                ),
                expansionState: expansionState,
                activity: activity
            )
        case .note(let thread):
            TimelineThreadCard(thread: thread, sessionId: sessionId, context: comments)
        case .progress(let group, let work):
            // Folded like the check-back work it may hold: Steps · Open opens
            // it, and a row with only earlier updates stays closed.
            ProgressStatusRow(
                group: group,
                work: work,
                sessionId: sessionId,
                worktreeDir: worktreeDir,
                state: expansionState(
                    "progress-\(block.id)",
                    work != nil && (Self.loopsOpenForScreenshot || activity.work == .open)
                ),
                expansionState: expansionState,
                activity: activity
            )
        }
    }
}

// MARK: - Messages

/// Your bubble's outline: a pill while the text fits on one line, the usual
/// rounded rectangle once it wraps, because a pill around a paragraph reads as
/// a lozenge. The shape gets its own frame, so no measuring is needed; the web
/// measures instead (lib/single-line-bubble.ts).
struct MessageBubbleShape: Shape {
    var singleLineHeight: CGFloat

    func path(in rect: CGRect) -> Path {
        if rect.height <= singleLineHeight {
            return Capsule(style: .circular).path(in: rect)
        }
        return RoundedRectangle(cornerRadius: 18, style: .continuous).path(in: rect)
    }
}

/// A person's message. No name label — the right alignment already says who
/// wrote it — unless someone ELSE wrote this turn, in which case the label is
/// the only thing that says so: the server strips the "[Name] " prefix and the
/// "💬 X answered" header out of the text.
///
/// "Someone else" has two sources, and the second one is easy to miss. A
/// teammate who steered or answered into the session arrives with an explicit
/// `sender`. But the session OWNER's own prompts carry no sender at all — so
/// reading a teammate's session, every one of their messages used to render
/// exactly like your own, and a chat you were only visiting looked like a chat
/// you had written. `owner` is the fallback the web has always applied
/// (`e.sender ?? owner`), and the label is suppressed when that resolves to
/// you.
struct UserBubble: View {
    let entry: TranscriptEntry
    let sessionId: String
    /// Who started this session — the author of any turn without an explicit
    /// sender. Nil for automations (whose turns aren't a person's words) and
    /// for sub-agent transcripts.
    var owner: String?
    var outbox: Outbox?
    var onEdit: ((TranscriptEntry) -> Void)?
    var onEditUnsent: ((Outbox.Item) -> Void)?
    var onDeleteUnsent: ((Outbox.Item) -> Void)?
    var pendingDeliveryIds: Set<String> = []
    var onEditPending: ((TranscriptEntry) -> Void)?
    var onDeletePending: ((TranscriptEntry) -> Void)?
    var onFork: ((TranscriptEntry) -> Void)? = nil
    var slackOrigin: SlackThreadRef? = nil

    @Environment(\.colorScheme) private var colorScheme

    /// What the bubble shows. A Slack mention arrives as the thread it was
    /// asked in plus the ask: the thread shows as a card over the bubble,
    /// which keeps only the ask. The attachment note and the ask-mode
    /// instruction are for the agent, so no bubble shows them. Display only:
    /// the entry's text, which Copy and Edit use, is untouched.
    private struct Display {
        var text: String
        var thread: SlackThreadPrompt?
        var threadVideos: [String: String] = [:]
        var videos: [String]
    }

    private var display: Display {
        let raw = entry.text
        let videos = entry.videos ?? []
        // A clamped entry is only the head of the message: its tail, where
        // the notes sit, is not here to read.
        guard entry.contentClamped != true else {
            return Display(text: raw, videos: videos)
        }
        if raw.contains(" asked in a Slack thread:"),
           let thread = SlackThreadPrompt.parse(raw) {
            let placed = thread.placeVideos(videos)
            return Display(
                text: thread.request,
                thread: thread,
                threadVideos: placed.placed,
                videos: placed.rest
            )
        }
        let mayCarryNotes = raw.contains("Attached files:")
            || raw.contains("Do not change repository code unless asked.")
            || raw.contains("This turn came from Slack.")
        return Display(
            text: mayCarryNotes ? SlackThreadPrompt.stripDeliveryNotes(raw) : raw,
            videos: videos
        )
    }

    private var outboxItem: Outbox.Item? {
        guard entry.id.hasPrefix("local-") else { return nil }
        return outbox?.item(id: String(entry.id.dropFirst("local-".count)))
    }

    /// Your own message the server holds but no run has read yet. Without a
    /// delete handler (a sub-agent pane) there is nothing to offer, so it
    /// draws as an ordinary sent message.
    private var isWaiting: Bool {
        onDeletePending != nil
            && PendingMessage.isWaiting(
                entry, pendingDeliveryIds: pendingDeliveryIds, credit: attribution
            )
    }

    /// The name to credit, and whether it came back through Slack. Nil when
    /// this turn is the viewer's own. The rule itself lives in
    /// `MessageAttribution` so it can be tested without a view.
    private var attribution: MessageAttribution.Credit? {
        MessageAttribution.credit(
            sender: entry.sender,
            senderVia: entry.senderVia,
            owner: owner,
            viewerName: ServerConfig.shared.userName,
            viewerLogin: ServerConfig.shared.githubLogin
        )
    }

    var body: some View {
        HStack(alignment: .bottom, spacing: 8) {
            Spacer(minLength: 40)
            VStack(alignment: .trailing, spacing: 6) {
                if let attribution {
                    Text(
                        attribution.viaSlack
                            ? "💬 \(attribution.name) · via Slack"
                            : attribution.name
                    )
                    .font(.caption2.weight(.semibold))
                    // A reply routed back from Slack is warmer than a plain
                    // steer — the web tints it the same teal, so the two
                    // clients read alike at a glance.
                    .foregroundStyle(
                        attribution.viaSlack
                            ? OS1VisualStyle.humanReply
                            : OS1VisualStyle.textFaint
                    )
                }
                ConversationImageStrip(
                    sources: entry.images ?? [],
                    sessionId: sessionId,
                    alignment: .trailing
                )
                let display = display
                if let thread = display.thread {
                    SlackThreadCard(
                        thread: thread,
                        sessionId: sessionId,
                        origin: slackOrigin,
                        videos: display.threadVideos
                    )
                }
                ConversationVideoStrip(
                    sources: display.videos,
                    sessionId: sessionId,
                    alignment: .trailing
                )
                // Trailing blank lines (a send with attachments often ends
                // in "\n\n") would draw as empty rows inside the bubble; the
                // web trims them the same way.
                let bubbleText = display.text.trimmingCharacters(in: .whitespacesAndNewlines)
                if !bubbleText.isEmpty {
                    let shape = MessageBubbleShape(singleLineHeight: singleLineHeight)
                    Text(bubbleText)
                        .font(.body)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .foregroundStyle(OS1VisualStyle.text)
                        .userMessagePanelCompat(
                            in: shape,
                            // A teammate's routed-back reply gets its own
                            // surface, like the web's. Your own words wear the
                            // accent so they are easy to find; a teammate's
                            // plain turn stays on the neutral grey.
                            tint: attribution?.viaSlack == true
                                ? OS1VisualStyle.humanReply.opacity(0.12)
                                : attribution == nil ? OS1VisualStyle.userBubble : nil
                        )
                        .overlay {
                            if needsHairline {
                                shape.stroke(OS1VisualStyle.border, lineWidth: 0.5)
                            }
                        }
                        .textSelection(.enabled)
                        .contextMenu {
                            Button {
                                copyToPasteboard(entry.text)
                            } label: {
                                Label("Copy message", systemImage: "doc.on.doc")
                            }
                            if let item = outboxItem, let onEditUnsent {
                                Button {
                                    onEditUnsent(item)
                                } label: {
                                    Label("Edit message", systemImage: "square.and.pencil")
                                }
                            } else if isWaiting {
                                if let onEditPending {
                                    Button {
                                        onEditPending(entry)
                                    } label: {
                                        Label("Edit message", systemImage: "square.and.pencil")
                                    }
                                }
                            } else if attribution == nil, let onEdit {
                                Button {
                                    onEdit(entry)
                                } label: {
                                    Label("Edit and send again", systemImage: "square.and.pencil")
                                }
                            }
                            if outboxItem == nil, !isWaiting, let onFork {
                                Button {
                                    onFork(entry)
                                } label: {
                                    Label("Fork from here", systemImage: "arrow.triangle.branch")
                                }
                            }
                            TimestampLabel(date: entry.timestampDate)
                        }
                }
                if let pastedTexts = entry.pastedTexts, !pastedTexts.isEmpty {
                    PastedTextCards(texts: pastedTexts)
                }
                if outboxItem == nil, !isWaiting, !bubbleText.isEmpty {
                    // The web's quiet row under your own bubble: copy, and
                    // edit-and-send-again. A touch screen has no hover to
                    // reveal them, so they stay on the page.
                    UserBubbleActions(
                        text: entry.text,
                        onEdit: attribution == nil ? onEdit.map { edit in { edit(entry) } } : nil
                    )
                }
                if let item = outboxItem, let outbox {
                    OutboxMessageStatus(
                        item: item,
                        onEdit: onEditUnsent.map { edit in { edit(item) } },
                        onRetry: item.failed ? { outbox.retry(id: item.id) } : nil,
                        onDelete: { onDeleteUnsent?(item) }
                    )
                }
                if isWaiting, let onDeletePending {
                    // Accepted by the server but not read by a run: the same
                    // two icons as an outbox message, since to the person it
                    // is just as much not sent yet.
                    PendingMessageActions(
                        onEdit: onEditPending.map { edit in { edit(entry) } },
                        onDelete: { onDeletePending(entry) }
                    )
                }
            }
            .frame(maxWidth: userMessageMaxWidth, alignment: .trailing)
            // An unsent message reads as not there yet, as on the web: the
            // whole message fades instead of saying "Sending…".
            .opacity(outboxItem != nil || isWaiting ? 0.7 : 1)
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
    }

    private var userMessageMaxWidth: CGFloat {
        #if os(macOS)
        520
        #else
        .infinity
        #endif
    }

    /// Whether the bubble needs a drawn edge, or whether its fill already is
    /// one. On iOS in light appearance the bubble sits a clear 14/255 under
    /// `chatCanvas`, and a separator on top of that step reads as a box drawn
    /// round the words rather than as a message. Everywhere else the step is
    /// too small to carry the shape alone: dark puts the bubble a few points
    /// over a near-black page, and on the Mac it is the LIFTED surface, about
    /// 6/255 off the window background in light.
    /// The tallest a one-line bubble gets: the body line with half a line
    /// of slack for an emoji, plus the 10pt padding above and below.
    private var singleLineHeight: CGFloat {
        #if os(macOS)
        let font = NSFont.preferredFont(forTextStyle: .body, options: [:])
        let line = font.ascender - font.descender + font.leading
        #else
        let line = UIFont.preferredFont(forTextStyle: .body).lineHeight
        #endif
        return line * 1.5 + 20
    }

    private var needsHairline: Bool {
        #if os(macOS)
        true
        #else
        colorScheme == .dark
        #endif
    }
}

/// The quiet row under a message that has not gone out yet: only edit and
/// delete, drawn like the icons under a sent bubble, the same as the web's
/// `PendingMessageActions`. Waiting and sending say nothing; the faded bubble
/// already does. Only a send the server refused says why, and offers a retry,
/// because that one will not go out on its own.
private struct OutboxMessageStatus: View {
    let item: Outbox.Item
    var onEdit: (() -> Void)?
    var onRetry: (() -> Void)?
    let onDelete: () -> Void

    var body: some View {
        VStack(alignment: .trailing, spacing: 2) {
            if item.failed {
                Text(item.lastError.map { "Couldn’t send: \($0)" } ?? "Couldn’t send")
                    .font(.caption)
                    .foregroundStyle(OS1VisualStyle.redInk)
                    .multilineTextAlignment(.trailing)
                    .lineLimit(3)
            }
            PendingMessageActions(onRetry: onRetry, onEdit: onEdit, onDelete: onDelete)
        }
    }
}

/// Edit and delete under a message that has not reached a run, whether it
/// still sits in the outbox or the server holds it: the web's
/// `PendingMessageActions`. Always on the page, since a message stuck in this
/// state is the thing the person is looking at.
private struct PendingMessageActions: View {
    var onRetry: (() -> Void)?
    var onEdit: (() -> Void)?
    let onDelete: () -> Void

    var body: some View {
        HStack(spacing: 2) {
            if let onRetry {
                Button(action: onRetry) { BubbleActionIcon(name: "arrow.clockwise") }
                    .accessibilityLabel("Retry sending")
            }
            if let onEdit {
                Button(action: onEdit) { BubbleActionIcon(name: "pencil") }
                    .accessibilityLabel("Edit unsent message")
            }
            Button(action: onDelete) { BubbleActionIcon(name: "trash") }
                .accessibilityLabel("Delete unsent message")
        }
        .buttonStyle(.plain)
        .padding(.top, -2)
    }
}

/// One thinking step, drawn like a tool row: a lightbulb, "Thinking" and one
/// line of what it was about. Opening it shows the full trace, and the one
/// line goes, since the trace right below starts with it. Adjacent reasoning
/// entries join one step instead of a ladder of near-identical traces.
/// Mirrors the web's `ReasoningStep`.
struct ReasoningStepRow: View {
    let entries: [TranscriptEntry]
    /// The thought the live turn is still on: its label shimmers.
    var isActive = false
    let state: TurnFoldState

    init(entries: [TranscriptEntry], isActive: Bool = false, state: TurnFoldState) {
        self.entries = entries
        self.isActive = isActive
        self.state = state
    }

    init(entry: TranscriptEntry, isActive: Bool = false, state: TurnFoldState) {
        self.init(entries: [entry], isActive: isActive, state: state)
    }

    private var displays: [ReasoningSummaryDisplay] {
        entries.map { ReasoningSummaryDisplay($0.text) }
    }

    var body: some View {
        let displays = displays
        let excerpt = ThinkingStep.excerpt(displays)
        let hasBody = displays.contains { !$0.body.isEmpty }
        let open = hasBody && state.expanded
        VStack(alignment: .leading, spacing: 4) {
            if hasBody {
                Button {
                    withAnimation(.snappy(duration: 0.2, extraBounce: 0)) {
                        state.toggle()
                    }
                } label: {
                    row(excerpt: open ? "" : excerpt, open: open)
                }
                .buttonStyle(.plain)
                .accessibilityHint(open ? "Hide the reasoning" : "Show the reasoning")
            } else {
                row(excerpt: excerpt, open: false)
            }

            if open {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(Array(displays.enumerated()), id: \.offset) { _, display in
                        if !display.body.isEmpty {
                            MarkdownBody(display.body, dimmed: true)
                        }
                    }
                }
                .textSelection(.enabled)
                // Under the label, not the glyph, as a tool call's body sits.
                .padding(.leading, ToolRowMetrics.textInset)
                .padding(.trailing, 16)
                .padding(.bottom, 6)
                .transition(.opacity)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        #if os(macOS)
        .contextMenu {
            Button {
                copyToPasteboard(entries.map(\.text).joined(separator: "\n\n"))
            } label: {
                Label("Copy reasoning", systemImage: "document.on.document")
            }
            if let last = entries.last {
                TimestampLabel(date: last.timestampDate)
            }
        }
        #endif
    }

    private func row(excerpt: String, open: Bool) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: ToolRowMetrics.iconSpacing) {
            // The glyph turns into the disclosure chevron when open, as a
            // tool row's does.
            ToolRowIcon(symbol: open ? "chevron.down" : "lightbulb")
            Group {
                if isActive {
                    ShimmerText("Thinking")
                } else {
                    Text("Thinking")
                        .foregroundStyle(OS1VisualStyle.textDim)
                }
            }
            .font(.subheadline)
            .lineLimit(1)
            .fixedSize()
            if !excerpt.isEmpty {
                Text(excerpt)
                    .font(.footnote)
                    .foregroundStyle(OS1VisualStyle.textFaint)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .toolRowFrame()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(isActive ? "Thinking, in progress" : "Thinking")
        .accessibilityValue(excerpt)
    }
}

/// The title of reasoning still in progress, swept by the shared shimmer.
private struct ActiveReasoningTitle: View {
    let title: String

    var body: some View {
        ShimmerText(title)
            .font(.body)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(title)
    }
}

/// The agent's answer renders plain — no bubble, the shape modern AI chat
/// apps converge on, since only the person's own messages need containing.
struct AssistantMessage: View {
    let entry: TranscriptEntry
    let sessionId: String
    let state: TurnFoldState
    var onFork: ((TranscriptEntry) -> Void)? = nil

    /// Markdown parsing is superlinear, so only this much is parsed up front;
    /// the rest waits behind an explicit tap. Phones are the constrained end
    /// of this — a 200 KB answer would otherwise block the main thread on
    /// every re-render.
    private static let eagerCharacters = 6_000
    /// Past this the expanded body renders as preformatted text: markdown at
    /// that size costs more than it adds.
    private static let markdownCeiling = 32 * 1024

    @State private var fullText: String?
    @State private var loadingFull = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            // The strip shows what the body did not already place: a marker
            // the server rewrote into the message renders where it was
            // written (MediaFigureView), and drawing it twice would put the
            // same still above the prose that introduces it.
            ConversationImageStrip(
                sources: PlacedMedia.unplaced(entry.images, in: entry.text),
                sessionId: sessionId
            )
            ConversationVideoStrip(
                sources: PlacedMedia.unplaced(entry.videos, in: entry.text),
                sessionId: sessionId
            )
            if !entry.text.isEmpty || state.expanded {
                bodyContent
                    .environment(\.transcriptEntryId, entry.id)
            }
            if let label = expanderLabel {
                Button {
                    expand()
                } label: {
                    HStack(spacing: 5) {
                        if loadingFull {
                            ProgressView().controlSize(.mini)
                        }
                        Text(loadingFull ? "Loading…" : label)
                    }
                    .font(.footnote.weight(.medium))
                }
                .buttonStyle(.plain)
                .foregroundStyle(OS1VisualStyle.link)
                .padding(.top, 2)
            }
        }
        .padding(.vertical, 2)
        .frame(maxWidth: .infinity, alignment: .leading)
        #if os(macOS)
        // iOS leaves the long press to the text itself, so a press-and-drag
        // selects part of the answer (with Add to chat / Comment), as on the
        // web. The same actions ride the turn footer's copy and ⋯ there.
        .contextMenu {
            Button {
                copyToPasteboard(fullText ?? entry.text)
            } label: {
                Label("Copy message", systemImage: "doc.on.doc")
            }
            if let onFork {
                Button {
                    onFork(entry)
                } label: {
                    Label("Fork from here", systemImage: "arrow.triangle.branch")
                }
            }
            TimestampLabel(date: entry.timestampDate)
            if let model = entry.model, !model.isEmpty {
                Label(
                    "Written by \(TranscriptFormat.modelLabel(model))",
                    systemImage: "sparkles"
                )
            }
        }
        #endif
    }

    @ViewBuilder
    private var bodyContent: some View {
        let text = visibleText
        if state.expanded, text.count > Self.markdownCeiling {
            // Preformatted, and scrollable in its own right: an enormous
            // answer should not stretch the transcript to its full height.
            ScrollView {
                Text(text)
                    .font(.system(.footnote, design: .monospaced))
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(maxHeight: 520)
        } else {
            MarkdownBody(text)
        }
    }

    /// What's on screen right now: the whole message when it fits or has been
    /// expanded, otherwise a head cut at a line boundary so the preview never
    /// ends mid-word.
    private var visibleText: String {
        let text = fullText ?? entry.text
        guard !state.expanded, text.count > Self.eagerCharacters else { return text }
        let head = text.prefix(Self.eagerCharacters)
        if let lastBreak = head.lastIndex(of: "\n"), lastBreak > head.startIndex {
            return String(head[head.startIndex..<lastBreak])
        }
        return String(head)
    }

    private var isClamped: Bool {
        entry.contentClamped == true && fullText == nil
    }

    private var expanderLabel: String? {
        if state.expanded, !isClamped { return "Collapse" }
        let known = entry.contentLength ?? (fullText ?? entry.text).count
        guard isClamped || known > Self.eagerCharacters else { return nil }
        return "Show full message · \(TranscriptFormat.size(known))"
    }

    private func expand() {
        if state.expanded {
            state.toggle()
            return
        }
        // A wire-clamped entry only carries a head; the rest lives on the
        // server and is fetched the first time someone asks for it.
        guard isClamped else {
            state.toggle()
            return
        }
        guard !loadingFull else { return }
        loadingFull = true
        Task {
            fullText = try? await OS1API.fullEntryContent(
                sessionId: sessionId,
                entryId: entry.id
            )
            loadingFull = false
            state.expanded = true
        }
    }
}

/// Copy and edit under a sent message of yours (MessageBubble.tsx's
/// BubbleMeta). Faint, small, and fixed in size so rows never jump.
private struct UserBubbleActions: View {
    let text: String
    let onEdit: (() -> Void)?
    @State private var copied = false

    var body: some View {
        HStack(spacing: 2) {
            Button {
                copyToPasteboard(text)
                copied = true
                Task {
                    try? await Task.sleep(for: .seconds(1.5))
                    copied = false
                }
            } label: {
                BubbleActionIcon(name: copied ? "checkmark" : "doc.on.doc", tint: copied ? OS1VisualStyle.greenInk : nil)
            }
            .accessibilityLabel(copied ? "Copied" : "Copy message")
            if let onEdit {
                Button(action: onEdit) { BubbleActionIcon(name: "pencil") }
                    .accessibilityLabel("Edit and send again")
            }
        }
        .buttonStyle(.plain)
        .padding(.top, -2)
    }
}

/// One glyph in the quiet row under a person's bubble.
private struct BubbleActionIcon: View {
    let name: String
    var tint: Color?

    var body: some View {
        Image(systemName: name)
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(tint ?? OS1VisualStyle.textFaint)
            .frame(width: 28, height: 28)
            .contentShape(Rectangle())
    }
}

/// Timestamps have no hover home on a phone, so they live in the menu.
private struct TimestampLabel: View {
    let date: Date?

    var body: some View {
        if let date {
            Label(
                date.formatted(date: .abbreviated, time: .shortened),
                systemImage: "clock"
            )
        }
    }
}

// MARK: - System notices

/// Everything in a transcript that isn't someone talking, as one centered
/// pill: a runner line, a recap, a compaction, a worker's report, review
/// findings, a heads-up from another session, a restart resume.
///
/// The server hands over a title, a tone, and at most one body and one action
/// (`EntryNotice`), so this view never asks what KIND of notice it is —
/// adding a tenth kind must not add a tenth rendering. Severity rides the tone
/// rather than more words: a failure that reads identically to "model changed"
/// is a failure nobody notices.
struct NoticeRow: View {
    let entry: TranscriptEntry
    let notice: EntryNotice
    let state: TurnFoldState
    var failureContinuation: FailureContinuationAction? = nil

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.openURL) private var openURL

    private var tone: NoticeTone { NoticeTone(rawValue: notice.tone) ?? .info }
    private var showsBody: Bool {
        notice.showsBodyInline || (notice.isCollapsible && state.expanded)
    }

    /// Matches the web transcript: passive and warning notices are centered
    /// directly on the transcript. Only an error earns a tinted surface.
    private var hasBackground: Bool { tone == .error }

    var body: some View {
        Group {
            if tone == .error, let failureContinuation {
                VStack(spacing: 8) {
                    content
                    FailureContinuationButton(action: failureContinuation)
                }
            } else {
                content
            }
        }
        .padding(.horizontal, hasBackground ? 12 : 0)
        .padding(.vertical, 7)
        .frame(maxWidth: 520)
        .background(
            hasBackground ? tone.background : Color.clear,
            in: RoundedRectangle(cornerRadius: 12, style: .continuous)
        )
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
        .onTapGesture(perform: toggleNotice)
        .accessibilityAddTraits(accessibilityTraits)
        .accessibilityValue(
            notice.isCollapsible ? (state.expanded ? "Expanded" : "Collapsed") : ""
        )
    }

    /// A title-only notice is a short centered pill — the shape every
    /// operational line in the transcript shares. A notice with an inline body
    /// (a recap) is prose instead, so its label runs into the text on one
    /// left-aligned block, the way the web reads it: centering the label over
    /// a left-aligned paragraph left it floating loose above someone else's
    /// sentence.
    @ViewBuilder private var content: some View {
        if notice.showsBodyInline, !entry.text.isEmpty {
            let title = Text("\(notice.title): ")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(tone.color)
            let body = Text(entry.text)
                .font(.footnote)
                .foregroundStyle(OS1VisualStyle.textDim)
            Text("\(title)\(body)")
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            VStack(spacing: 6) {
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    if let symbol = tone.symbol ?? notice.iconSymbol {
                        Image(systemName: symbol)
                            .font(.caption2)
                    }
                    // The title is one line and stays one line. The body
                    // below is where the detail lives, which is what kept a
                    // folded notice from printing its whole text twice.
                    // The title is the toggle, as on the web: a "show" label
                    // beside it only added noise to a line most people never
                    // open. The accessibility value still says which it is.
                    Text(notice.title)
                        .lineLimit(notice.isCollapsible && !state.expanded ? 2 : nil)
                }
                .font(.footnote)
                .foregroundStyle(tone.color)
                .multilineTextAlignment(.center)

                if showsBody, !entry.text.isEmpty {
                    Text(entry.text)
                        .font(.footnote)
                        .foregroundStyle(OS1VisualStyle.textDim)
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                // At most one action ("Open worker"): routed through the
                // same private-scheme link a transcript session chip uses,
                // so the id resolves and pushes like any other session link.
                if let link = notice.link,
                   let url = SessionLinks.url(for: link.sessionId) {
                    Button(link.label) { openURL(url) }
                        .buttonStyle(.plain)
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(OS1VisualStyle.link)
                }
            }
        }
    }

    private func toggleNotice() {
        guard notice.isCollapsible else { return }
        if reduceMotion {
            state.toggle()
        } else {
            withAnimation(.snappy(duration: 0.2, extraBounce: 0)) { state.toggle() }
        }
    }

    private var accessibilityTraits: AccessibilityTraits {
        if notice.isCollapsible {
            .isButton
        } else if tone == .error && failureContinuation == nil {
            .isStaticText
        } else {
            []
        }
    }
}

struct FailureContinuationAction {
    let viewModel: SessionViewModel
    let noticeId: String
}

private struct FailureContinuationButton: View {
    let action: FailureContinuationAction

    private var status: SessionViewModel.FailureContinuationStatus {
        action.viewModel.failureContinuationStatus(for: action.noticeId)
    }

    var body: some View {
        VStack(spacing: 5) {
            Button {
                Haptics.play(.send)
                action.viewModel.continueAfterFailure(noticeId: action.noticeId)
            } label: {
                HStack(spacing: 6) {
                    if status == .sending {
                        ProgressView().controlSize(.small)
                    }
                    Text(label)
                }
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.small)
            .disabled(status == .sending)

            if case .failed(let message) = status {
                Text(message)
                    .font(.caption2)
                    .foregroundStyle(OS1VisualStyle.red)
                    .multilineTextAlignment(.center)
            }
        }
    }

    private var label: String {
        switch status {
        case .available: "Continue"
        case .sending: "Continuing…"
        case .failed: "Try again"
        }
    }
}

// `NoticeTone` — the tone this row and the composer's chip both wear — lives
// in `Models/NoticeTone.swift`.

// MARK: - Streaming

/// Assistant text streaming in over `stream_text` frames, before the durable
/// transcript entry exists. Only rendered once text is available.
struct StreamingBubble: View {
    let text: String

    var body: some View {
        Group {
            if let heading = ReasoningSummaryDisplay.liveHeading(text) {
                ActiveReasoningTitle(title: heading)
                    .accessibilityLabel("Active reasoning")
                    .accessibilityValue(heading)
            } else {
                StreamingMarkdownBody(text)
            }
        }
        .padding(.vertical, 2)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The live run, at the end of the transcript: an amber pulse and the run's
/// elapsed time, counted from its first second, sitting directly under the
/// last message so it reads as something that message is still doing. A
/// tool, a thought or a reply already shows itself above, so the row adds no
/// words; the phase is still announced to VoiceOver, which cannot see the
/// dot. Mirrors the web's `BusyWorking`.
struct RunStatusFooter: View {
    let since: Date?
    /// The transcript ends on an open thought (`ThinkingStep`).
    var isThinking = false

    var body: some View {
        HStack(spacing: 6) {
            // Amber is the in-progress colour everywhere else in the app —
            // the sessions list's in-progress lane, the tab strip's running
            // pill — so the transcript says "running" in the same voice.
            PulsingDot(color: OS1VisualStyle.yellowInk, size: 6)
            // Ticks on the run's own second boundaries, inside this node
            // only, so the count never skips.
            if let since {
                TimelineView(.periodic(from: since, by: 1)) { context in
                    Text(verbatim: LiveElapsed.label(context.date.timeIntervalSince(since)))
                        .monospacedDigit()
                        .foregroundStyle(OS1VisualStyle.textFaint)
                }
                .font(.footnote)
                // The elapsed value is not read out every second.
                .accessibilityHidden(true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(isThinking ? "Thinking" : "Working")
    }
}

/// Ticking elapsed-run clock ("8.3s", "2m 14s", "1h 5m") — the web viewer's
/// BusyElapsed format. Falls back to "Running" with no anchor.
struct RunElapsedLabel: View {
    let since: Date?

    var body: some View {
        if let since {
            TimelineView(.periodic(from: .now, by: 0.1)) { context in
                Text(label(elapsed: context.date.timeIntervalSince(since)))
                    .monospacedDigit()
            }
        } else {
            Text("Running")
        }
    }

    private func label(elapsed: TimeInterval) -> String {
        let s = max(0, elapsed)
        if s < 60 { return String(format: "%.1fs", s) }
        let total = Int(s)
        if total < 3600 { return "\(total / 60)m \(total % 60)s" }
        return "\(total / 3600)h \((total % 3600) / 60)m"
    }
}
