import XCTest
@testable import OS1

/// Mirrors session-viewer-send.test.ts: a plain send while a new session's
/// workspace is still being prepared steers instead of queueing behind the
/// opening turn, and an explicit pick still wins.
final class WorkspacePreparingSendTests: XCTestCase {
    func testPlainSendSteersWhileWorkspacePreparing() {
        XCTAssertEqual(
            SessionViewModel.sendBusyMode(override: nil, preference: nil, workspacePreparing: true),
            "steer"
        )
        XCTAssertEqual(
            SessionViewModel.sendBusyMode(override: nil, preference: "queue", workspacePreparing: true),
            "steer"
        )
    }

    func testPlainSendQueuesOnceTheWorkspaceIsReady() {
        XCTAssertEqual(
            SessionViewModel.sendBusyMode(override: nil, preference: nil, workspacePreparing: false),
            "queue"
        )
        XCTAssertEqual(
            SessionViewModel.sendBusyMode(override: nil, preference: "steer", workspacePreparing: false),
            "steer"
        )
    }

    func testExplicitQueueStaysQueueWhilePreparing() {
        XCTAssertEqual(
            SessionViewModel.sendBusyMode(override: "queue", preference: nil, workspacePreparing: true),
            "queue"
        )
    }
}
