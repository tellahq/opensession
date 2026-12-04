import XCTest
@testable import OS1

/// The error body of `GET /api/sessions/:id/pr`, read the way the web's
/// `lib/pr-load-problem.ts` reads it.
final class PrLoadFailureTests: XCTestCase {
    func testRateLimitBodyCarriesTheReset() {
        let body = Data(#"{"error":"API rate limit exceeded for installation.","retryAt":1764606600000}"#.utf8)
        let failure = PrLoadFailure(status: 502, body: body)
        XCTAssertEqual(failure.status, 502)
        XCTAssertEqual(failure.message, "API rate limit exceeded for installation.")
        XCTAssertEqual(failure.retryAt, Date(timeIntervalSince1970: 1_764_606_600))
        XCTAssertTrue(failure.isRateLimited)
        XCTAssertEqual(failure.errorDescription, "API rate limit exceeded for installation.")
    }

    func testRateLimitMessageWithoutResetStillCounts() {
        let failure = PrLoadFailure(status: 502, body: Data(#"{"error":"GitHub GraphQL rate-limited"}"#.utf8))
        XCTAssertNil(failure.retryAt)
        XCTAssertTrue(failure.isRateLimited)
    }

    func testOtherFailuresAreNotRateLimits() {
        let failure = PrLoadFailure(status: 502, body: Data(#"{"error":"Bad credentials"}"#.utf8))
        XCTAssertFalse(failure.isRateLimited)
        XCTAssertEqual(failure.errorDescription, "Bad credentials")

        let html = PrLoadFailure(status: 503, body: Data("<html>busy</html>".utf8))
        XCTAssertNil(html.message)
        XCTAssertNil(html.retryAt)
        XCTAssertFalse(html.isRateLimited)
        XCTAssertEqual(html.errorDescription, "Server returned HTTP 503.")
    }

    func testRateLimitDetailSaysWhenStatusRefreshes() {
        let known = PrRateLimit(retryAt: Date(timeIntervalSince1970: 0))
        XCTAssertEqual(known.detail(formatTime: { _ in "17:30" }), "PR status refreshes at 17:30.")
        XCTAssertEqual(PrRateLimit(retryAt: nil).detail(), "PR status refreshes when the limit resets.")
    }
}
