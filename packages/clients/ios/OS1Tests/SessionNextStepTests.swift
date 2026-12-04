import XCTest
@testable import OS1

/// The next-step row over the composer: the native mirror of the web's
/// `SessionNextStep` and `PrStatusBar` `next` variant.
final class SessionNextStepTests: XCTestCase {
    private func pr(_ json: String) -> PrDetails {
        try! JSONDecoder().decode(PrDetails.self, from: Data(json.utf8))
    }

    private let passing = #""checks":[{"name":"ci","status":"COMPLETED","conclusion":"SUCCESS"}]"#

    private func noPr(
        totals: SessionNextStep.Totals? = .init(additions: 240, deletions: 12, files: 3),
        git: SessionNextStep.Git? = .init(branch: "feature", uncommittedFiles: 2),
        ship: SessionShipInfo.Details? = nil,
        running: Bool = false
    ) -> SessionNextStep.Input {
        SessionNextStep.Input(
            pr: nil, prLoaded: true, git: git, gitLoaded: true,
            totals: totals, ship: ship, running: running
        )
    }

    private func withPr(_ json: String, running: Bool = false) -> SessionNextStep.Input {
        SessionNextStep.Input(pr: pr(json), prLoaded: true, running: running)
    }

    private func ship(direct: Bool, ships: [DirectShip] = [], extra: Bool = false) -> SessionShipInfo.Details {
        var buttons = [ShipButton(
            id: "ship", label: direct ? "Ship" : "Create PR", prompt: "Ship it to main.", primary: true
        )]
        if extra { buttons.append(ShipButton(id: "sync", label: "Sync branch", prompt: "Sync the branch.")) }
        return SessionShipInfo.Details(
            repo: "acme/app", target: "main", checkout: "worktree",
            mode: direct ? "direct" : "pull-request", requested: direct ? "direct" : "pull-request",
            reason: "repository", openPr: nil, buttons: buttons, ships: ships
        )
    }

    // MARK: - No PR

    func testChangesWithoutAPrOfferCreatePrWithDraftBehindTheChevron() {
        let step = SessionNextStep.derive(noPr(ship: ship(direct: false, extra: true)))
        XCTAssertEqual(step.status, .changes(.init(additions: 240, deletions: 12, files: 3)))
        guard case .ship(let main, let direct, let options) = step.action else {
            return XCTFail("expected a ship action, got \(String(describing: step.action))")
        }
        XCTAssertFalse(direct)
        XCTAssertEqual(main.label, "Create PR")
        XCTAssertEqual(main.text, "Commit any remaining work, push the branch, and open a PR for it.")
        XCTAssertEqual(options.map(\.label), ["Create draft PR", "Sync branch"])
    }

    func testDirectShipModeOffersShipWithCreatePrInstead() {
        let step = SessionNextStep.derive(noPr(ship: ship(direct: true)))
        guard case .ship(let main, let direct, let options) = step.action else {
            return XCTFail("expected a ship action")
        }
        XCTAssertTrue(direct)
        XCTAssertEqual(main.label, "Ship")
        XCTAssertEqual(main.text, "Ship it to main.")
        XCTAssertEqual(options.first?.label, "Create PR instead")
        XCTAssertTrue(options.first?.text.hasPrefix("Don't push to main.") == true)
    }

    func testARunningTurnShowsTheStateWithoutAnAction() {
        let step = SessionNextStep.derive(noPr(running: true))
        XCTAssertNotNil(step.status)
        XCTAssertNil(step.action)
    }

    func testNothingChangedDrawsNothing() {
        let step = SessionNextStep.derive(noPr(
            totals: .init(), git: .init(branch: "feature")
        ))
        XCTAssertNil(step.status)
        XCTAssertNil(step.action)
        XCTAssertTrue(step.isEmpty)
    }

    func testPortalsAndAssetsShowWithoutAStep() {
        var input = noPr(totals: .init(), git: .init(branch: "feature"))
        input.portalCount = 1
        input.assetCount = 3
        let step = SessionNextStep.derive(input)
        XCTAssertNil(step.status)
        XCTAssertFalse(step.isEmpty)
    }

    func testWaitsForTheFirstReads() {
        var input = noPr()
        input.prLoaded = false
        XCTAssertNil(SessionNextStep.derive(input).status)
        input.prLoaded = true
        input.gitLoaded = false
        XCTAssertNil(SessionNextStep.derive(input).status)
    }

    func testADirectShipWithACleanTreeIsShippedThenArchive() {
        let landed = DirectShip(
            repo: "acme/app", branch: "feature", target: "main", sha: "abcdef1234567",
            commits: ["one"], pushedAt: "2026-12-04T10:00:00Z", shippedAt: "2026-12-04T10:01:00Z"
        )
        let step = SessionNextStep.derive(noPr(
            totals: .init(), git: .init(branch: "feature"), ship: ship(direct: true, ships: [landed])
        ))
        XCTAssertEqual(step.status, .shipped(sha: "abcdef1"))
        XCTAssertEqual(step.action, .archive)
    }

    // MARK: - A PR

    func testFailingChecksOfferFixChecks() {
        let step = SessionNextStep.derive(withPr(#"""
        {"number":612,"state":"OPEN","checks":[{"name":"ci","status":"COMPLETED","conclusion":"FAILURE"}]}
        """#))
        guard case .pr(let number, _, _, let label, let tone, let opensChecks) = step.status else {
            return XCTFail("expected a PR status")
        }
        XCTAssertEqual(number, 612)
        XCTAssertEqual(label, "1 check failed")
        XCTAssertEqual(tone, .red)
        XCTAssertTrue(opensChecks)
        guard case .prompt(let prompt, let danger) = step.action else {
            return XCTFail("expected Fix checks")
        }
        XCTAssertTrue(danger)
        XCTAssertEqual(prompt.label, "Fix checks")
        XCTAssertTrue(prompt.text.contains("PR #612"))
    }

    func testPendingChecksHaveNoAction() {
        let step = SessionNextStep.derive(withPr(#"""
        {"number":3,"state":"OPEN","checks":[{"name":"ci","status":"IN_PROGRESS"}]}
        """#))
        XCTAssertEqual(step.headline?.label, "1 check pending…")
        XCTAssertNil(step.action)
    }

    func testConflictsOfferResolveAgainstTheBase() {
        let step = SessionNextStep.derive(withPr(
            #"{"number":3,"state":"OPEN","mergeable":"CONFLICTING","baseRefName":"develop"}"#
        ))
        guard case .prompt(let prompt, _) = step.action else { return XCTFail("expected Resolve") }
        XCTAssertEqual(prompt.label, "Resolve")
        XCTAssertTrue(prompt.text.contains("origin/develop"))
    }

    func testRequestedChangesOfferAddressFeedback() {
        let step = SessionNextStep.derive(withPr(
            #"{"number":3,"state":"OPEN","reviewDecision":"CHANGES_REQUESTED",\#(passing)}"#
        ))
        guard case .prompt(let prompt, let danger) = step.action else { return XCTFail() }
        XCTAssertEqual(prompt.label, "Address feedback")
        XCTAssertFalse(danger)
    }

    func testCommitsAheadOfThePrOfferPush() {
        var input = withPr(#"{"number":3,"state":"OPEN",\#(passing)}"#)
        input.git = .init(branch: "feature", ahead: 2)
        let step = SessionNextStep.derive(input)
        XCTAssertEqual(step.headline?.label, "Ahead by 2 commits")
        XCTAssertEqual(step.action, .push)
    }

    func testAReadyPrOffersMerge() {
        let step = SessionNextStep.derive(withPr(#"{"number":3,"state":"OPEN",\#(passing)}"#))
        XCTAssertEqual(step.headline?.key, .ready)
        XCTAssertEqual(step.action, .merge)
    }

    func testABlockedPrOffersAutoMergeWithForceBehindTheChevron() {
        let step = SessionNextStep.derive(withPr(
            #"{"number":3,"state":"OPEN","mergeStateStatus":"BLOCKED",\#(passing)}"#
        ))
        XCTAssertEqual(step.action, .autoMerge(canForce: true))
        let noForce = SessionNextStep.derive(withPr(
            #"{"number":3,"state":"OPEN","mergeStateStatus":"BLOCKED","capabilities":{"forceMerge":false},\#(passing)}"#
        ))
        XCTAssertEqual(noForce.action, .autoMerge(canForce: false))
        let queued = SessionNextStep.derive(withPr(
            #"{"number":3,"state":"OPEN","mergeStateStatus":"BLOCKED","autoMerge":{"method":"squash"},\#(passing)}"#
        ))
        XCTAssertEqual(queued.headline?.label, "Merges when ready")
        XCTAssertNil(queued.action)
    }

    func testAMergedPrOffersArchiveUntilArchived() {
        var input = withPr(#"{"number":3,"state":"MERGED"}"#)
        XCTAssertEqual(SessionNextStep.derive(input).action, .archive)
        input.archived = true
        XCTAssertNil(SessionNextStep.derive(input).action)
    }

    func testTheAgentsReviewIsItsOwnChip() {
        let scored = SessionNextStep.derive(withPr(
            #"{"number":3,"state":"OPEN","osReview":{"confidence":4,"findings":2},\#(passing)}"#
        ))
        XCTAssertEqual(scored.review, .result(score: 4, label: "2 findings"))
        let clean = SessionNextStep.derive(withPr(
            #"{"number":3,"state":"OPEN","osReview":{"confidence":5,"findings":0},\#(passing)}"#
        ))
        XCTAssertEqual(clean.review, .result(score: 5, label: "No findings"))
        let stale = SessionNextStep.derive(withPr(
            #"{"number":3,"state":"OPEN","osReview":{"confidence":2,"stale":true},\#(passing)}"#
        ))
        XCTAssertEqual(stale.review, .result(score: nil, label: "New commits"))
        let running = SessionNextStep.derive(withPr(
            #"{"number":3,"state":"OPEN","reviewActive":true,"osReview":{"confidence":2}}"#
        ))
        XCTAssertEqual(running.review, .reviewing)
        let merged = SessionNextStep.derive(withPr(
            #"{"number":3,"state":"MERGED","osReview":{"confidence":2}}"#
        ))
        XCTAssertNil(merged.review)
    }

    func testAFailedPrReadOffersRetryNotCreatePr() {
        var input = noPr()
        input.prUnavailable = .failed
        XCTAssertEqual(SessionNextStep.derive(input).action, .retry)
        input.prUnavailable = .rateLimited
        XCTAssertNil(SessionNextStep.derive(input).action)
    }

    func testCompactCounts() {
        XCTAssertEqual(SessionNextStep.compact(240), "240")
        XCTAssertEqual(SessionNextStep.compact(1000), "1k")
        XCTAssertEqual(SessionNextStep.compact(1234), "1.2k")
        XCTAssertEqual(SessionNextStep.compact(18_400), "18k")
    }
}
