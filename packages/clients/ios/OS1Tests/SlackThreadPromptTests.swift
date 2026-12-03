import XCTest
@testable import OS1

/// Same fixtures as the web's `lib/slack-thread-prompt.test.ts`, so both
/// clients read a Slack-started prompt the same way.
final class SlackThreadPromptTests: XCTestCase {
    private let prompt = [
        "Ada Lovelace asked in a Slack thread:",
        "",
        "---",
        "",
        "**Grace Hopper**: when I double-click the text it doesn't let me edit cc **@Ada Lovelace** [attached: Recording 14.38.mp4]",
        "",
        "**Ada Lovelace**: **@Agent** investigate",
        "",
        "---",
        "",
        "investigate",
        "",
        "Attached files:",
        "- Recording 14.38.mp4 (video/quicktime) — saved to disk, path below",
    ].joined(separator: "\n")

    func testSplitsTheThreadFromTheAskAndDropsThePlumbing() {
        XCTAssertEqual(
            SlackThreadPrompt.parse(prompt),
            SlackThreadPrompt(
                asker: "Ada Lovelace",
                // The mention itself repeats the ask, so the card leaves it out.
                messages: [
                    .init(
                        author: "Grace Hopper",
                        text: "when I double-click the text it doesn't let me edit cc **@Ada Lovelace**",
                        files: ["Recording 14.38.mp4"]
                    ),
                ],
                request: "investigate"
            )
        )
    }

    func testKeepsTheMentionWhenItSaysMoreThanTheAsk() {
        let parsed = SlackThreadPrompt.parse(prompt.replacingOccurrences(
            of: "**@Agent** investigate",
            with: "**@Agent** investigate, start with Safari"
        ))
        XCTAssertEqual(parsed?.messages.map(\.author), ["Grace Hopper", "Ada Lovelace"])
    }

    func testReadsUnresolvedIdsMultiParagraphMessagesAndTheAskNote() {
        let parsed = SlackThreadPrompt.parse([
            "Ada asked in a Slack thread:",
            "",
            "---",
            "[U0123ABC]: first line",
            "",
            "second paragraph",
            "---",
            "",
            "why?",
            "",
            "Investigate and answer the question. Do not change repository code unless asked. Runtime verification is allowed when needed.",
        ].joined(separator: "\n"))
        XCTAssertEqual(parsed?.request, "why?")
        XCTAssertEqual(parsed?.messages, [
            .init(author: "U0123ABC", text: "first line\n\nsecond paragraph", files: []),
        ])
    }

    func testDropsTheUploadsAndReplyNotesASlackTurnEndsWith() {
        let parsed = SlackThreadPrompt.parse([
            prompt,
            "",
            "[The user attached 1 file(s), saved to disk — read them with your file tools if relevant:",
            "- Recording 14.38.mp4: /srv/uploads/os-1/ab12-Recording_14.38.mp4",
            "]",
            "",
            "This turn came from Slack. Your final reply is delivered to that thread automatically; do not post it yourself. Keep the reply concise.",
            "",
        ].joined(separator: "\n"))
        XCTAssertEqual(parsed?.request, "investigate")
        XCTAssertEqual(parsed?.messages.count, 1)
    }

    func testLeavesOrdinaryMessagesAlone() {
        XCTAssertNil(SlackThreadPrompt.parse("Fix the build\n\n---\n\nthanks"))
    }

    func testStripDeliveryNotesDropsOnlyATrailingAttachmentNote() {
        XCTAssertEqual(
            SlackThreadPrompt.stripDeliveryNotes(
                "look at this\n\nAttached files:\n- a.pdf (application/pdf) — saved to disk, path below"
            ),
            "look at this"
        )
        XCTAssertEqual(
            SlackThreadPrompt.stripDeliveryNotes("Attached files: none yet"),
            "Attached files: none yet"
        )
    }

    func testPlaceVideosPlaysAVideoInTheMessageThatPostedIt() throws {
        let thread = try XCTUnwrap(SlackThreadPrompt.parse(prompt))
        let staged = "/media?path=%2Fdata%2Fuploads%2Fos-1%2Fab12-Recording_14.38.mp4"
        let other = "/media?path=%2Ftmp%2Fother.mp4"
        let placed = thread.placeVideos([staged, other])
        XCTAssertEqual(placed.placed, ["Recording 14.38.mp4": staged])
        XCTAssertEqual(placed.rest, [other])
    }
}
