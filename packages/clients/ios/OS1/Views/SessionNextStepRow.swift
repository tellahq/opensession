#if os(iOS)
import SwiftUI

/// What the next-step row reads besides the PR, which the session's view
/// model already holds: the branch against its upstream, the worktree diff's
/// size, how the session ships, and its running Portals and assets. The
/// native side of the web's `SessionNextStep` resources.
///
/// Owned by the input bar, which reads `step(for:)` to decide whether the row
/// over the composer has anything to draw, so it changes only when a read
/// lands, not per keystroke.
@MainActor
@Observable
final class SessionNextStepModel {
    private(set) var git: SessionNextStep.Git?
    private(set) var gitLoaded = false
    private(set) var totals: SessionNextStep.Totals?
    private(set) var ship: SessionShipInfo.Details?
    private(set) var portalCount = 0
    private(set) var assetCount = 0
    private var loadedFor: String?

    /// The web's `PR_WEBHOOK_FALLBACK_POLL_MS`: nothing fires when a worktree
    /// changes outside a turn, so the count is read again on this clock.
    static let pollInterval: Duration = .seconds(60)

    func step(for viewModel: SessionViewModel) -> SessionNextStep {
        let unavailable: PrHeadline.Unavailable = if viewModel.prDetails != nil {
            .none
        } else if viewModel.prRateLimit != nil {
            .rateLimited
        } else if viewModel.prLoadFailed {
            .failed
        } else {
            .none
        }
        return SessionNextStep.derive(SessionNextStep.Input(
            pr: viewModel.prDetails,
            prLoaded: viewModel.prLoaded,
            prUnavailable: unavailable,
            git: git,
            gitLoaded: gitLoaded,
            totals: totals,
            ship: ship,
            running: viewModel.isRunning,
            archived: viewModel.session.archived == true,
            portalCount: portalCount,
            assetCount: assetCount
        ))
    }

    /// Read everything now and again every `pollInterval` until cancelled.
    /// The caller restarts it as a turn starts and ends and as the PR
    /// changes, which is when the answers move.
    func run(sessionId: String, repo: String?, hasPr: Bool) async {
        if loadedFor != sessionId {
            git = nil
            gitLoaded = false
            totals = nil
            ship = nil
            portalCount = 0
            assetCount = 0
            loadedFor = sessionId
        }
        while !Task.isCancelled {
            await load(sessionId: sessionId, repo: repo, hasPr: hasPr)
            do { try await Task.sleep(for: Self.pollInterval) } catch { return }
        }
    }

    func load(sessionId: String, repo: String?, hasPr: Bool) async {
        // A PR carries its own state, so the diff and the ship modes are only
        // read without one, as on the web.
        async let gitRead = Self.readGit(sessionId: sessionId, repo: repo)
        async let diffRead = Self.readDiff(sessionId: sessionId, skip: hasPr)
        async let shipRead = Self.readShip(sessionId: sessionId, skip: hasPr)
        async let portalsRead = Self.readPortals(sessionId: sessionId)
        async let assetsRead = Self.readAssets(sessionId: sessionId)

        let (gitStatus, diff, shipInfo, portals, assets) = await (
            gitRead, diffRead, shipRead, portalsRead, assetsRead
        )
        guard !Task.isCancelled, loadedFor == sessionId else { return }
        if let gitStatus {
            git = gitStatus.map {
                SessionNextStep.Git(
                    branch: $0.branch,
                    ahead: $0.ahead,
                    behind: $0.behind,
                    behindBase: $0.behindBase,
                    baseBranch: $0.baseBranch,
                    uncommittedFiles: $0.uncommittedFiles,
                    sharedCheckout: $0.sharedCheckout ?? false
                )
            }
        }
        gitLoaded = true
        if hasPr {
            totals = nil
            ship = nil
        } else {
            if let diff {
                totals = diff.repos.reduce(into: SessionNextStep.Totals()) { sum, repo in
                    sum.additions += repo.diff.totalAdditions
                    sum.deletions += repo.diff.totalDeletions
                    sum.files += repo.diff.files.count
                }
            }
            if let shipInfo { ship = shipInfo.info }
        }
        if let portals { portalCount = portals.liveCount }
        if let assets { assetCount = assets.count }
    }

    private static func readDiff(sessionId: String, skip: Bool) async -> OS1API.SessionDiffResponse? {
        guard !skip else { return nil }
        return try? await OS1API.sessionDiff(sessionId: sessionId)
    }

    private static func readShip(sessionId: String, skip: Bool) async -> SessionShipInfo? {
        guard !skip else { return nil }
        return try? await OS1API.sessionShip(sessionId: sessionId)
    }

    private static func readPortals(sessionId: String) async -> PortalStatus? {
        try? await OS1API.portals(sessionId: sessionId)
    }

    private static func readAssets(sessionId: String) async -> [OS1API.SessionAsset]? {
        try? await OS1API.assets(sessionId: sessionId)
    }

    /// nil when the read failed (keep what is there), `.some(nil)` when the
    /// session has no branch to report.
    private static func readGit(sessionId: String, repo: String?) async -> OS1API.GitStatus?? {
        guard let repo, !repo.isEmpty, repo != Session.noRepoID else { return .some(nil) }
        do {
            return .some(try await OS1API.gitStatus(sessionId: sessionId, repo: repo))
        } catch {
            return nil
        }
    }
}

/// The session's next step as floating chips at the front of the reply row:
/// where the work stands and the one thing to do about it. The native
/// counterpart of the web's `SessionNextStep`; `SessionNextStep.derive` says
/// what shows, this draws it and runs the actions.
///
/// Chips wear the quick-reply pills' composer material at the phone row's
/// 36pt; the action is a chip in full ink, the tone stays with the state chip
/// beside it. A split action's chevron is its own segment of the capsule and
/// opens a bottom action sheet.
struct SessionNextStepRow: View {
    let step: SessionNextStep
    let viewModel: SessionViewModel
    let model: SessionNextStepModel

    @Environment(\.openPanel) private var openPanel
    @Environment(\.phoneSessionNavigation) private var navigation

    /// The prompt an action just sent, held as its shimmer while the state it
    /// was for still stands. The web's `usePromptPending`.
    @State private var prompted: Prompted?
    /// A REST action in flight: push, pull, archive, auto-merge, merge.
    @State private var busy: String?
    @State private var actionError: String?
    @State private var choosing: Choice?
    @State private var confirmingForceMerge = false
    @State private var deferredMerge = DeferredMerge()

    private struct Prompted: Equatable {
        var key: PrHeadline.Key?
        var label: String
    }

    /// The options a split pill's chevron lists.
    private struct Choice: Identifiable {
        let id: String
        let title: String
        let options: [SessionNextStep.Prompt]
        var forceMerge = false
    }

    /// The phone row's chip height, from the web's `floatingChipPhone`.
    static let chipHeight: CGFloat = 36
    /// The split pill's chevron segment.
    static let chevronWidth: CGFloat = 40

    var body: some View {
        HStack(spacing: 8) {
            if let status = step.status {
                statusChip(status)
                actionView
                if let review = step.review { reviewChip(review) }
            }
            if step.portalCount > 0 {
                chip(action: { show(.portals(sessionId: viewModel.session.id)) }) {
                    Image(systemName: "globe")
                    Text(step.portalCount == 1 ? "Open portal" : "\(step.portalCount) portals")
                }
            }
            if step.assetCount > 0 {
                chip(action: { show(.assets(sessionId: viewModel.session.id)) }) {
                    Image(systemName: "folder")
                    Text(step.assetCount == 1 ? "1 asset" : "\(step.assetCount) assets")
                }
            }
        }
        .animation(.smooth(duration: 0.2), value: step)
        // A prompt is spent once the state it answered has moved on, or once
        // the turn it started has ended.
        .onChange(of: step.headline?.key) { _, key in
            if let prompted, prompted.key != key { self.prompted = nil }
        }
        .onChange(of: viewModel.isRunning) { was, running in
            if was, !running { prompted = nil }
        }
        .onDisappear { deferredMerge.cancel() }
        .confirmationDialog(
            choosing?.title ?? "",
            isPresented: Binding(
                get: { choosing != nil },
                set: { if !$0 { choosing = nil } }
            ),
            titleVisibility: .visible,
            presenting: choosing
        ) { choice in
            ForEach(choice.options) { option in
                Button(option.label) { send(option) }
            }
            if choice.forceMerge {
                Button("Force merge", role: .destructive) { confirmingForceMerge = true }
            }
            Button("Cancel", role: .cancel) {}
        }
        .confirmationDialog(
            "Force merge #\(viewModel.prDetails?.number ?? 0)?",
            isPresented: $confirmingForceMerge,
            titleVisibility: .visible
        ) {
            Button("Force merge", role: .destructive) { forceMerge() }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text(forceMergeMessage)
        }
        .alert(
            "Couldn't do that",
            isPresented: Binding(
                get: { actionError != nil },
                set: { if !$0 { actionError = nil } }
            )
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(actionError ?? "")
        }
    }

    // MARK: - State

    @ViewBuilder
    private func statusChip(_ status: SessionNextStep.Status) -> some View {
        switch status {
        case .changes(let totals):
            chip(action: { show(.changes(sessionId: viewModel.session.id)) }) {
                Text("+\(SessionNextStep.compact(totals.additions))")
                    .foregroundStyle(OS1VisualStyle.greenInk)
                Text("−\(SessionNextStep.compact(totals.deletions))")
                    .foregroundStyle(OS1VisualStyle.redInk)
            }
            .monospacedDigit()
            .accessibilityLabel(
                "\(totals.files) changed file\(totals.files == 1 ? "" : "s"), \(totals.additions) lines added, \(totals.deletions) removed"
            )
            .accessibilityHint("Opens the changes")
        case .shipped(let sha):
            chip(action: { show(.changes(sessionId: viewModel.session.id)) }) {
                Image(systemName: "paperplane.fill")
                    .foregroundStyle(OS1VisualStyle.green)
                Text("Shipped")
                Text(sha)
                    .foregroundStyle(OS1VisualStyle.textFaint)
                    .monospaced()
            }
        case .pr(let number, let state, _, let label, let tone, _):
            chip(action: { show(.review(sessionId: viewModel.session.id)) }) {
                WebIcon(
                    kind: state == "MERGED" ? .gitMerge : .pullRequest,
                    size: 16,
                    color: Self.color(tone)
                )
                .frame(width: 16, height: 16)
                Text(verbatim: "#\(number)")
                    .foregroundStyle(OS1VisualStyle.text)
                    .monospacedDigit()
                Text(label)
            }
            .accessibilityLabel("Pull request \(number), \(label)")
            .accessibilityHint("Opens the pull request")
        }
    }

    private func reviewChip(_ review: SessionNextStep.Review) -> some View {
        chip(action: { show(.review(sessionId: viewModel.session.id)) }) {
            WebIcon(kind: .robot, size: 16, color: OS1VisualStyle.textDim)
                .frame(width: 16, height: 16)
            switch review {
            case .reviewing:
                ShimmerText("Reviewing")
            case .result(let score, let label):
                if let score {
                    Text(verbatim: "\(score)/5")
                        .foregroundStyle(
                            score >= 4 ? OS1VisualStyle.greenInk
                                : score == 3 ? OS1VisualStyle.yellowInk : OS1VisualStyle.redInk
                        )
                        .monospacedDigit()
                }
                Text(label)
            }
        }
        .accessibilityLabel("\(AppBrand.productName) review")
    }

    // MARK: - Action

    @ViewBuilder
    private var actionView: some View {
        if let prompted, prompted.key == step.headline?.key {
            actionChip(disabled: true, action: {}) {
                ShimmerText(prompted.label)
            }
        } else if deferredMerge.phase == .scheduled {
            actionChip(action: { deferredMerge.cancel() }) {
                Image(systemName: "arrow.uturn.backward")
                Text("Undo merge")
                if let seconds = deferredMerge.secondsLeft {
                    Text(verbatim: "\(seconds)")
                        .foregroundStyle(OS1VisualStyle.textDim)
                        .monospacedDigit()
                }
            }
        } else if deferredMerge.phase == .running || busy == "merge" {
            actionChip(disabled: true, action: {}) { ShimmerText("Merging…") }
        } else if let action = step.action {
            switch action {
            case .ship(let main, let direct, let options):
                splitPill(
                    symbol: direct ? "paperplane" : "arrow.trianglehead.pull",
                    label: main.label,
                    action: { send(main) },
                    choice: Choice(
                        id: "ship",
                        title: "Ship this change",
                        options: options
                    )
                )
            case .prompt(let prompt, _):
                actionChip(action: { send(prompt) }) {
                    Image(systemName: Self.symbol(for: prompt.id))
                    Text(prompt.label)
                }
            case .archive:
                actionChip(disabled: busy != nil, action: archive) {
                    Image(systemName: "archivebox")
                    Text(busy == "archive" ? "Archiving…" : "Archive")
                }
            case .push:
                actionChip(disabled: busy != nil, action: push) {
                    Image(systemName: "arrow.up")
                    Text(busy == "push" ? "Pushing…" : "Push")
                }
            case .pull(let fromBase):
                actionChip(disabled: busy != nil, action: { pull(fromBase: fromBase) }) {
                    Image(systemName: "arrow.down")
                    Text(busy == "pull" ? "Pulling…" : "Pull")
                }
            case .retry:
                actionChip(action: { viewModel.loadPr() }) {
                    Image(systemName: "arrow.clockwise")
                    Text("Retry")
                }
            case .merge:
                actionChip(disabled: busy != nil, action: merge) {
                    Image(systemName: "arrow.trianglehead.merge")
                    Text("Merge")
                }
            case .autoMerge(let canForce):
                let label = busy == "auto-merge" ? "Turning on…" : "Auto-merge"
                if canForce {
                    splitPill(
                        symbol: nil,
                        label: label,
                        disabled: busy != nil,
                        action: autoMerge,
                        choice: Choice(id: "merge", title: "Merge options", options: [], forceMerge: true)
                    )
                } else {
                    actionChip(disabled: busy != nil, action: autoMerge) { Text(label) }
                }
            case .forceMerge:
                actionChip(disabled: busy != nil, action: {
                    choosing = Choice(id: "merge", title: "Merge options", options: [], forceMerge: true)
                }) {
                    Text("Merge")
                    Image(systemName: "chevron.down")
                        .font(.caption.weight(.semibold))
                }
            }
        }
    }

    private static func symbol(for promptId: String) -> String {
        switch promptId {
        case "fix-checks": "wrench.and.screwdriver"
        case "resolve": "arrow.triangle.2.circlepath"
        default: "text.bubble"
        }
    }

    private func send(_ prompt: SessionNextStep.Prompt) {
        Haptics.play(.send)
        prompted = Prompted(key: step.headline?.key, label: prompt.working)
        viewModel.sendQuickReply(prompt.text)
    }

    private func run(_ name: String, _ work: @escaping @MainActor () async throws -> Void) {
        guard busy == nil else { return }
        busy = name
        Task {
            defer { busy = nil }
            do {
                try await work()
                await viewModel.refreshPr()
                await model.load(
                    sessionId: viewModel.session.id,
                    repo: viewModel.session.effectiveRepo,
                    hasPr: viewModel.prDetails != nil
                )
            } catch {
                actionError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            }
        }
    }

    private var repoParam: String? {
        let repo = viewModel.session.repo ?? ""
        return repo.isEmpty ? nil : repo
    }

    private func push() {
        let id = viewModel.session.id
        let repo = repoParam
        run("push") { try await OS1API.gitPush(sessionId: id, repo: repo) }
    }

    private func pull(fromBase: Bool) {
        let id = viewModel.session.id
        let repo = repoParam
        run("pull") { try await OS1API.gitPull(sessionId: id, repo: repo, fromBase: fromBase) }
    }

    private func archive() {
        Haptics.play(.selection)
        if navigation.canArchive {
            navigation.archive()
            return
        }
        let id = viewModel.session.id
        run("archive") { try await OS1API.setArchived(sessionId: id, archived: true) }
    }

    private func autoMerge() {
        run("auto-merge") { try await viewModel.autoMergePr() }
    }

    /// Squash after the undo window, as the web's deferred merge does.
    private func merge() {
        Haptics.play(.selection)
        deferredMerge.schedule {
            try await viewModel.mergePr()
        } completion: { result in
            if case .failure(let error) = result {
                actionError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            }
        }
    }

    private func forceMerge() {
        let headSha = viewModel.prDetails?.headRefOid
        deferredMerge.schedule {
            try await viewModel.forceMergePr(headSha: headSha)
        } completion: { result in
            if case .failure(let error) = result {
                actionError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            }
        }
    }

    private var forceMergeMessage: String {
        guard let pr = viewModel.prDetails else { return "" }
        let base = pr.baseRefName ?? "the base branch"
        let bypasses = pr.forceMergeBypasses
        let skipping = bypasses.isEmpty ? "" : ", skipping \(bypasses.joined(separator: ", "))"
        return "Squash into \(base) now\(skipping), using your GitHub permissions."
    }

    private func show(_ panel: SessionPanel) {
        guard openPanel.isAvailable else { return }
        Haptics.play(.selection)
        openPanel(panel)
    }

    // MARK: - Pills

    private static func color(_ tone: PrHeadline.Tone) -> Color {
        switch tone {
        case .green: OS1VisualStyle.green
        case .purple: OS1VisualStyle.purple
        case .red: OS1VisualStyle.red
        case .yellow: OS1VisualStyle.yellow
        case .muted: OS1VisualStyle.textDim
        }
    }

    /// A state chip: dim label, medium weight, the quick replies' material.
    private func chip(
        action: @escaping () -> Void,
        @ViewBuilder _ content: () -> some View
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 6) { content() }
                .font(.subheadline.weight(.medium))
                .foregroundStyle(OS1VisualStyle.textDim)
                .lineLimit(1)
                .padding(.horizontal, 14)
                .frame(height: Self.chipHeight)
                .pillSurface()
                .frame(minHeight: 44)
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .fixedSize()
    }

    /// The action: the same chip in full ink and a stronger weight.
    private func actionChip(
        disabled: Bool = false,
        action: @escaping () -> Void,
        @ViewBuilder _ content: () -> some View
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 6) { content() }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(OS1VisualStyle.text)
                .lineLimit(1)
                .padding(.horizontal, 14)
                .frame(height: Self.chipHeight)
                .pillSurface()
                .frame(minHeight: 44)
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(disabled)
        .fixedSize()
    }

    /// An action and the chevron holding its alternatives in one capsule, so
    /// the chevron reads as part of the action rather than a loose glyph
    /// beside it. Each half is its own button, split by a hairline; the
    /// chevron's options open as a bottom action sheet.
    private func splitPill(
        symbol: String?,
        label: String,
        disabled: Bool = false,
        action: @escaping () -> Void,
        choice: Choice
    ) -> some View {
        HStack(spacing: 0) {
            Button(action: action) {
                HStack(spacing: 6) {
                    if let symbol { Image(systemName: symbol) }
                    Text(label)
                }
                .padding(.leading, 14)
                .padding(.trailing, 12)
                .frame(height: Self.chipHeight)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Rectangle()
                .fill(OS1VisualStyle.replyPillEdge)
                .frame(width: 1, height: 18)
                .accessibilityHidden(true)
            Button {
                Haptics.play(.selection)
                choosing = choice
            } label: {
                Image(systemName: "chevron.down")
                    .font(.footnote.weight(.semibold))
                    .frame(width: Self.chevronWidth, height: Self.chipHeight)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(choice.title)
        }
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(OS1VisualStyle.text)
        .lineLimit(1)
        .pillSurface()
        .frame(minHeight: 44)
        .disabled(disabled)
        .fixedSize()
    }
}

private extension View {
    /// The quick-reply pills' fill, edge and lift (`replySuggestionRow`).
    func pillSurface() -> some View {
        background(Capsule().fill(OS1VisualStyle.composerSurface))
            .overlay { Capsule().strokeBorder(OS1VisualStyle.replyPillEdge, lineWidth: 1) }
            .clipShape(Capsule())
            .shadow(color: .black.opacity(0.06), radius: 5, y: 2)
    }
}
#endif
