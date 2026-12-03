import XCTest
@testable import OS1

/// Which rows draw as your own waiting message (faded, with Edit and Delete),
/// and which emptied rows leave the conversation.
final class PendingMessageTests: XCTestCase {
    private let pending: Set<String> = ["m1", "local-m1"]
    private let teammate = MessageAttribution.Credit(name: "Ada", viaSlack: false)

    private func user(_ id: String, _ text: String? = "hello") -> TranscriptEntry {
        TranscriptEntry(id: id, type: "user", content: text)
    }

    func testYourOwnAcceptedMessageWaitingForARunIsPending() {
        XCTAssertTrue(PendingMessage.isWaiting(user("m1"), pendingDeliveryIds: pending, credit: nil))
    }

    func testAMessageARunPickedUpIsNotPending() {
        XCTAssertFalse(PendingMessage.isWaiting(user("m2"), pendingDeliveryIds: pending, credit: nil))
    }

    func testATeammatesWaitingMessageIsTheirsToTakeBack() {
        XCTAssertFalse(PendingMessage.isWaiting(user("m1"), pendingDeliveryIds: pending, credit: teammate))
    }

    /// The outbox and composer echoes have their own pending treatment.
    func testALocalEchoIsNotAServerAcceptedMessage() {
        XCTAssertFalse(PendingMessage.isWaiting(user("local-m1"), pendingDeliveryIds: pending, credit: nil))
    }

    func testOnlyAPersonsMessageQualifies() {
        let answer = TranscriptEntry(id: "m1", type: "assistant", content: "hi")
        XCTAssertFalse(PendingMessage.isWaiting(answer, pendingDeliveryIds: pending, credit: nil))
        var notice = user("m1")
        notice.notice = EntryNotice(kind: "system", title: "x", tone: "info", body: nil, link: nil, ask: nil, icon: nil)
        XCTAssertFalse(PendingMessage.isWaiting(notice, pendingDeliveryIds: pending, credit: nil))
    }

    func testADeletedMessagesEmptyRowIsDropped() {
        XCTAssertTrue(PendingMessage.isEmptied(user("m1", "")))
        XCTAssertTrue(PendingMessage.isEmptied(user("m1", nil)))
        XCTAssertFalse(PendingMessage.isEmptied(user("m1", "still here")))
        var image = user("m1", "")
        image.images = ["data:image/png;base64,AA=="]
        XCTAssertFalse(PendingMessage.isEmptied(image))
        var boundary = user("m1", "")
        boundary.turnBoundary = true
        XCTAssertFalse(PendingMessage.isEmptied(boundary))
    }
}
