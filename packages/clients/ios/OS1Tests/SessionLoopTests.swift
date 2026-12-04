import XCTest
@testable import OS1

/// The loop line's name: the native mirror of the web's `loopName`
/// (src/frontend/lib/session-loop.test.ts).
final class SessionLoopTests: XCTestCase {
    func testUsesTheTitleTheAgentGaveTheLoop() {
        XCTAssertEqual(SessionLoop.name(title: "Review score", prompt: "anything"), "Review score")
    }

    func testShortensAnAgentsNoteToItself() {
        XCTAssertEqual(
            SessionLoop.name(
                title: nil,
                prompt: "Check-back for Kent: does the OS review score on acme/app PR #576 move off 2/5 after the fix lands? If so, report it."
            ),
            "OS review score on #576 move off 2/5…"
        )
    }

    func testKeepsAShortPromptWhole() {
        XCTAssertEqual(SessionLoop.name(title: nil, prompt: "Check whether CI on #12 passed."), "CI on #12 passed")
    }

    func testNeverComesBackEmpty() {
        XCTAssertFalse(SessionLoop.name(title: nil, prompt: "Reminder:").isEmpty)
    }

    func testABlankTitleFallsBackToThePrompt() {
        let loop = SessionLoop(prompt: "Verify that the deploy at acme/app#9 finished\nthen report", title: "  ")
        XCTAssertEqual(loop.name, "Deploy at #9 finished")
    }

    func testDecodesTheSessionsLoop() throws {
        let loop = try JSONDecoder().decode(SessionLoop.self, from: Data(#"""
        {"prompt":"Check CI","intervalMinutes":15,"until":"2026-12-04T14:30:00Z","setBy":"agent"}
        """#.utf8))
        XCTAssertEqual(loop.intervalMinutes, 15)
        XCTAssertNil(loop.title)
        XCTAssertEqual(loop.name, "CI")
    }
}
