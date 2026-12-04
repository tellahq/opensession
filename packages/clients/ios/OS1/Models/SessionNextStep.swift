import Foundation

/// Where a session's PR and branch stand, as one line. The native port of the
/// web's `deriveHeadline` (src/frontend/lib/pr-headline.ts), without the
/// stacked-PR branch, which the native PR details do not carry.
struct PrHeadline: Equatable {
    enum Key: String, Equatable {
        case merged, closed, conflicts, failing, running, draft
        case changesRequested, blocked, ready, ahead, behind, behindBase
        case noPr, unavailable, rateLimited, clean
    }

    enum Tone: Equatable { case green, purple, red, yellow, muted }

    /// A PR read that failed: plainly, or on a rate limit that ends by itself.
    enum Unavailable: Equatable { case none, failed, rateLimited }

    let key: Key
    let label: String
    let tone: Tone

    static func derive(
        pr: PrDetails?,
        git: SessionNextStep.Git?,
        unavailable: Unavailable = .none
    ) -> PrHeadline {
        let shared = git?.sharedCheckout ?? false
        let ahead = git?.ahead ?? 0
        let behind = git?.behind ?? 0
        if let pr {
            if pr.state == "MERGED" { return .init(key: .merged, label: "Merged", tone: .purple) }
            if pr.state == "CLOSED" { return .init(key: .closed, label: "Closed", tone: .muted) }
            if !shared, ahead > 0 {
                return .init(key: .ahead, label: "Ahead by \(commits(ahead))", tone: .yellow)
            }
            if pr.mergeable == "CONFLICTING" {
                return .init(key: .conflicts, label: "Merge conflicts", tone: .red)
            }
            let ranks = (pr.checks ?? []).map(\.rank)
            let failed = ranks.filter { $0 == .failure }.count
            let pending = ranks.filter { $0 == .pending }.count
            if failed > 0 {
                return .init(key: .failing, label: "\(checks(failed)) failed", tone: .red)
            }
            if pending > 0 {
                return .init(key: .running, label: "\(checks(pending)) pending…", tone: .yellow)
            }
            if pr.isDraft == true { return .init(key: .draft, label: "Draft", tone: .muted) }
            if pr.reviewDecision == "CHANGES_REQUESTED" {
                return .init(key: .changesRequested, label: "Changes requested", tone: .red)
            }
            if pr.mergeStateStatus == "BLOCKED" {
                if pr.autoMerge != nil {
                    return .init(key: .blocked, label: "Merges when ready", tone: .green)
                }
                return .init(
                    key: .blocked,
                    label: pr.reviewDecision == "REVIEW_REQUIRED" ? "Review required" : "Blocked",
                    tone: .yellow
                )
            }
            return .init(key: .ready, label: "Ready to merge", tone: .green)
        }
        if shared { return .init(key: .clean, label: "Up to date", tone: .muted) }
        switch unavailable {
        case .rateLimited:
            return .init(key: .rateLimited, label: "GitHub rate limited", tone: .muted)
        case .failed:
            return .init(key: .unavailable, label: "PR status unavailable", tone: .yellow)
        case .none:
            break
        }
        if behind > 0 {
            return .init(key: .behind, label: "Behind by \(commits(behind))", tone: .yellow)
        }
        if ahead > 0 || (git?.uncommittedFiles ?? 0) > 0 {
            return .init(key: .noPr, label: "No PR open", tone: .muted)
        }
        if let git, git.behindBase > 0 {
            return .init(
                key: .behindBase,
                label: "\(commits(git.behindBase)) behind \(git.baseBranch)",
                tone: .muted
            )
        }
        if let branch = git?.branch, !branch.isEmpty {
            return .init(key: .noPr, label: "No PR open", tone: .muted)
        }
        return .init(key: .clean, label: "Up to date", tone: .muted)
    }

    private static func commits(_ n: Int) -> String { "\(n) commit\(n == 1 ? "" : "s")" }
    private static func checks(_ n: Int) -> String { "\(n) check\(n == 1 ? "" : "s")" }
}

/// The session's next step, at the front of the reply row over the composer:
/// where the work stands and the one thing to do about it. The native port of
/// the web's `SessionNextStep` and `PrStatusBar`'s `next` variant.
///
/// - Changes and no PR: the change count, then Create PR or Ship.
/// - A PR: its number and headline, then Fix checks, Resolve, Push, Pull,
///   Merge or Auto-merge, or nothing while there is only waiting; the agent's
///   own review of it after that.
/// - Landed: Merged, or Shipped after a direct ship, then Archive.
/// - Then Open portal and the assets, while there are any.
/// - Nothing changed: nothing.
///
/// Pure: the view loads the inputs and draws what this derives.
struct SessionNextStep: Equatable {
    /// The branch against its upstream and base (`GET …/git-status`).
    struct Git: Equatable {
        var branch: String?
        var ahead = 0
        var behind = 0
        var behindBase = 0
        var baseBranch = "main"
        var uncommittedFiles = 0
        var sharedCheckout = false
    }

    /// The worktree diff's size, summed over the session's repositories.
    struct Totals: Equatable {
        var additions = 0
        var deletions = 0
        var files = 0
    }

    struct Input: Equatable {
        var pr: PrDetails?
        /// The first PR read has answered, with a PR, none, or a failure.
        var prLoaded = false
        var prUnavailable: PrHeadline.Unavailable = .none
        var git: Git?
        var gitLoaded = false
        /// nil until the diff has loaded.
        var totals: Totals?
        var ship: SessionShipInfo.Details?
        var running = false
        var archived = false
        var portalCount = 0
        var assetCount = 0
    }

    /// The chip that says where the work stands.
    enum Status: Equatable {
        case changes(Totals)
        case shipped(sha: String)
        case pr(number: Int, state: String?, isDraft: Bool, label: String, tone: PrHeadline.Tone, opensChecks: Bool)
    }

    /// A prompt the action sends to the session's agent, and what its pill
    /// reads while that prompt is in hand.
    struct Prompt: Equatable, Identifiable {
        var id: String
        var label: String
        var working: String
        var text: String
    }

    enum Action: Equatable {
        /// Create PR or Ship, with the other ways to hand the work over
        /// behind the chevron.
        case ship(main: Prompt, direct: Bool, options: [Prompt])
        case prompt(Prompt, danger: Bool)
        case archive
        case push
        case pull(fromBase: Bool)
        case retry
        case merge
        /// Branch protection holds the merge: let the host land it once the
        /// rules pass, with Force merge behind the chevron when allowed.
        case autoMerge(canForce: Bool)
        /// Only Force merge gets it through.
        case forceMerge
    }

    /// The agent's own review of the PR.
    enum Review: Equatable {
        case reviewing
        case result(score: Int?, label: String)
    }

    var status: Status?
    var headline: PrHeadline?
    var action: Action?
    var review: Review?
    var portalCount = 0
    var assetCount = 0

    var isEmpty: Bool { status == nil && portalCount == 0 && assetCount == 0 }

    static func derive(_ input: Input) -> SessionNextStep {
        var step = SessionNextStep(portalCount: input.portalCount, assetCount: input.assetCount)
        let pr = input.pr
        // Nothing until the PR read (and, without a PR, the branch read) has
        // answered: a row that pops in and changes its mind is worse than one
        // a moment late.
        guard input.prLoaded, pr != nil || input.gitLoaded else { return step }

        let headline = PrHeadline.derive(pr: pr, git: input.git, unavailable: input.prUnavailable)
        step.headline = headline
        let count: Status? = if pr == nil, let totals = input.totals,
                                totals.additions + totals.deletions > 0 {
            .changes(totals)
        } else {
            nil
        }
        // Shipped straight to the default branch and nothing new since: the
        // work has landed, so the step is Archive, as after a merge.
        let latestShip = pr == nil ? input.ship?.latestShip : nil
        let landed = pr == nil && count == nil && latestShip != nil
            && input.totals != nil && !input.running
        if let pr {
            let checksOpen = pr.isOpen && !(pr.checks ?? []).isEmpty
            step.status = .pr(
                number: pr.number,
                state: pr.state,
                isDraft: pr.isDraft == true,
                label: headline.label,
                tone: headline.tone,
                opensChecks: checksOpen
            )
        } else if let count {
            step.status = count
        } else if landed, let latestShip {
            step.status = .shipped(sha: latestShip.shortSha)
        }
        guard step.status != nil else { return step }

        if let pr, pr.state == "OPEN" {
            if pr.reviewActive == true {
                step.review = .reviewing
            } else if let review = pr.osReview {
                let score = review.stale == true ? nil : review.confidence
                let label: String = if review.stale == true {
                    "New commits"
                } else if let findings = review.findings, findings > 0 {
                    "\(findings) finding\(findings == 1 ? "" : "s")"
                } else {
                    "No findings"
                }
                step.review = .result(score: score, label: label)
            }
        }

        // While a turn runs only the state shows: an action then would act
        // on half a change.
        guard !input.running else { return step }
        if pr == nil, landed {
            step.action = input.archived ? nil : .archive
            return step
        }
        step.action = action(for: headline, pr: pr, input: input)
        return step
    }

    private static func action(
        for headline: PrHeadline,
        pr: PrDetails?,
        input: Input
    ) -> Action? {
        let base = pr?.baseRefName.flatMap { $0.isEmpty ? nil : $0 }
            ?? input.git?.baseBranch ?? "main"
        let number = pr?.number ?? 0
        switch headline.key {
        case .merged:
            return input.archived ? nil : .archive
        case .ahead:
            return .push
        case .behind:
            return .pull(fromBase: false)
        case .behindBase:
            return .pull(fromBase: true)
        case .conflicts:
            return .prompt(Prompt(
                id: "resolve",
                label: "Resolve",
                working: "Resolving",
                text: "The PR has merge conflicts with \(base). Rebase this branch on the latest origin/\(base), resolve the conflicts, and push."
            ), danger: true)
        case .failing:
            return .prompt(Prompt(
                id: "fix-checks",
                label: "Fix checks",
                working: "Fixing",
                text: "Investigate the failing checks on PR #\(number), fix the failures, run the relevant tests, commit the changes, and push them."
            ), danger: true)
        case .changesRequested:
            return .prompt(Prompt(
                id: "address-feedback",
                label: "Address feedback",
                working: "Addressing feedback",
                text: "Address the requested changes on PR #\(number), run the relevant tests, commit the changes, and push them."
            ), danger: false)
        case .unavailable:
            return .retry
        case .noPr:
            return shipAction(input.ship)
        case .ready:
            return .merge
        case .blocked:
            guard let pr, pr.autoMerge == nil else { return nil }
            let canAuto = pr.canAutoMerge
            let canForce = pr.canForceMerge
            if canAuto { return .autoMerge(canForce: canForce) }
            return canForce ? .forceMerge : nil
        case .closed, .running, .draft, .rateLimited, .clean:
            return nil
        }
    }

    /// Create PR, or Ship where the session ships straight to its default
    /// branch, and what the chevron offers instead.
    static func shipAction(_ ship: SessionShipInfo.Details?) -> Action {
        let extras = (ship?.buttons ?? []).filter { !$0.primary }.map {
            Prompt(id: $0.id, label: $0.label, working: $0.label, text: $0.prompt)
        }
        if let ship, ship.isDirect, ship.checkout == "worktree",
           let direct = ship.buttons.first(where: \.primary) {
            return .ship(
                main: Prompt(id: direct.id, label: "Ship", working: "Shipping", text: direct.prompt),
                direct: true,
                options: [Prompt(
                    id: "pr",
                    label: "Create PR instead",
                    working: "Creating PR",
                    text: "Don't push to \(ship.target). Commit any remaining work, push the branch, and open a PR for it."
                )] + extras
            )
        }
        return .ship(
            main: Prompt(
                id: "create-pr",
                label: "Create PR",
                working: "Creating PR",
                text: "Commit any remaining work, push the branch, and open a PR for it."
            ),
            direct: false,
            options: [Prompt(
                id: "draft",
                label: "Create draft PR",
                working: "Creating PR",
                text: "Commit any remaining work, push the branch, and open a draft PR for it."
            )] + extras
        )
    }

    /// 240, 1.2k, 18k: the chip's width should not grow with the diff.
    static func compact(_ n: Int) -> String {
        if n < 1000 { return String(n) }
        let k = Double(n) / 1000
        if k < 10 {
            let text = String(format: "%.1f", k)
            return (text.hasSuffix(".0") ? String(text.dropLast(2)) : text) + "k"
        }
        return "\(Int(k.rounded()))k"
    }
}
