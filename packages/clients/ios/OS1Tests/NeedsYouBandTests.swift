import XCTest
@testable import OS1

/// The Needs you band, ported from the web's `sidebar-activity.test.ts`
/// ("Needs you" block) so both clients agree on the rule.
final class NeedsYouBandTests: XCTestCase {
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        return calendar
    }

    private let now = Session.parseISO("2026-08-22T12:00:00Z")!

    private func band(
        _ json: String,
        unread: Set<String> = []
    ) throws -> InboxBand? {
        let sessions = try JSONDecoder().decode([Session].self, from: Data(json.utf8))
        return SessionsListViewModel.inboxBands(
            SessionsListViewModel.sidebarWorkspaces(in: sessions),
            isUnread: { unread.contains($0.id) },
            now: now,
            calendar: calendar
        ).first?.band
    }

    func testLabelIsNeedsYou() {
        XCTAssertEqual(InboxBand.needsAction.label, "Needs you")
    }

    func testHoldsFinishedWorkYouHaveNotChecked() throws {
        let row = #"[{"id":"done","lastActivity":"2026-08-22T09:00:00Z"}]"#
        XCTAssertEqual(try band(row), .recent)
        XCTAssertEqual(try band(row, unread: ["done"]), .needsAction)
    }

    func testUnreadFromYesterdayStillNeedsYou() throws {
        let row = #"[{"id":"done","lastActivity":"2026-08-21T09:00:00Z"}]"#
        XCTAssertEqual(try band(row, unread: ["done"]), .needsAction)
    }

    func testUnreadWorkOlderThanYesterdayStaysInItsDateBand() throws {
        let row = #"[{"id":"old","lastActivity":"2026-08-01T10:00:00Z"}]"#
        XCTAssertEqual(try band(row, unread: ["old"]), .earlier)
    }

    func testRunningWorkIsNotNeedsYouReadOrNot() throws {
        let row = #"[{"id":"live","isRunning":true,"lastActivity":"2026-08-22T09:00:00Z"}]"#
        XCTAssertEqual(try band(row, unread: ["live"]), .recent)
    }

    func testUnreadMergedWorkNeedsYouBeforeMerged() throws {
        let row = #"[{"id":"landed","prState":"MERGED","lastActivity":"2026-08-22T09:00:00Z"}]"#
        XCTAssertEqual(try band(row), .merged)
        XCTAssertEqual(try band(row, unread: ["landed"]), .needsAction)
    }

    func testUnreadSpawnedWorkerDoesNotLiftItsParent() throws {
        let row = #"[{"id":"parent","workspaceId":"ws-1","lastActivity":"2026-08-22T08:00:00Z"},{"id":"worker","workspaceId":"ws-1","spawnedBy":"parent","lastActivity":"2026-08-22T09:00:00Z"}]"#
        XCTAssertEqual(try band(row, unread: ["worker"]), .recent)
        XCTAssertEqual(try band(row, unread: ["parent"]), .needsAction)
    }

    func testTheRowYouOpenStaysPutUntilYouOpenAnother() {
        let hold = InboxBandHold()
        XCTAssertEqual(
            hold.band(for: "ws-hold", band: .needsAction, open: false, running: false),
            .needsAction
        )
        // Opened, and so read: it keeps Needs you.
        XCTAssertEqual(
            hold.band(for: "ws-hold", band: .recent, open: true, running: false),
            .needsAction
        )
        // Running again leaves, as it leaves for In progress on the web.
        XCTAssertEqual(
            hold.band(for: "ws-hold", band: .recent, open: true, running: true),
            .recent
        )
        // Another row is open: it settles.
        XCTAssertEqual(
            hold.band(for: "ws-hold", band: .recent, open: false, running: false),
            .recent
        )
    }

    func testHoldThroughInboxBands() throws {
        let sessions = try JSONDecoder().decode(
            [Session].self,
            from: Data(#"[{"id":"done","workspaceId":"ws-1","lastActivity":"2026-08-22T09:00:00Z"}]"#.utf8)
        )
        let rows = SessionsListViewModel.sidebarWorkspaces(in: sessions)
        let hold = InboxBandHold()
        func bandNow(unread: Set<String>, open: String?) -> InboxBand? {
            SessionsListViewModel.inboxBands(
                rows,
                isUnread: { unread.contains($0.id) },
                openWorkspaceId: open,
                hold: hold,
                now: now,
                calendar: calendar
            ).first?.band
        }
        let id = rows[0].id
        XCTAssertEqual(bandNow(unread: ["done"], open: nil), .needsAction)
        XCTAssertEqual(bandNow(unread: [], open: id), .needsAction)
        XCTAssertEqual(bandNow(unread: [], open: "workspace:other"), .recent)
    }
}
