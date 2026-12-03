import Foundation

/// A failed `GET /api/sessions/:id/pr`, with what the server said about it.
///
/// The route answers a GitHub failure with `{ error, retryAt? }`: `retryAt`
/// (epoch ms) is set when the failure is a rate limit whose reset the server
/// knows. A rate limit is not an outage. It ends at a known time and nothing
/// the person presses brings it closer, so the PR panel says when PR status
/// refreshes and reloads by itself then, instead of offering a Retry that
/// fails until the reset. Mirrors the web's `lib/pr-load-problem.ts`.
struct PrLoadFailure: LocalizedError, Equatable {
    let status: Int
    let message: String?
    let retryAt: Date?

    init(status: Int, message: String? = nil, retryAt: Date? = nil) {
        self.status = status
        self.message = message
        self.retryAt = retryAt
    }

    /// Reads the error body of a non-2xx answer. A body that is not the
    /// route's JSON keeps the status alone.
    init(status: Int, body: Data) {
        let decoded = try? JSONDecoder().decode(Body.self, from: body)
        let message = decoded?.error?.trimmingCharacters(in: .whitespacesAndNewlines)
        self.status = status
        self.message = message?.isEmpty == false ? message : nil
        self.retryAt = decoded?.retryAt.flatMap { ms in
            ms.isFinite && ms > 0 ? Date(timeIntervalSince1970: ms / 1000) : nil
        }
    }

    /// A rate limit, with or without a known reset. The message check
    /// catches a server that predates `retryAt` or could not read the reset.
    var isRateLimited: Bool {
        if retryAt != nil { return true }
        guard let message else { return false }
        return message.range(of: #"rate.?limit"#, options: [.regularExpression, .caseInsensitive]) != nil
    }

    var errorDescription: String? {
        message ?? OS1API.APIError.http(status).errorDescription
    }

    private struct Body: Decodable {
        let error: String?
        let retryAt: Double?
    }
}

/// The PR panel's rate-limited state: GitHub said no, and `retryAt` is when
/// it will say yes again, if the server knew.
struct PrRateLimit: Equatable {
    let retryAt: Date?

    /// The line under "GitHub rate limited", the web's wording.
    func detail(formatTime: (Date) -> String = PrRateLimit.clockTime) -> String {
        guard let retryAt else { return "PR status refreshes when the limit resets." }
        return "PR status refreshes at \(formatTime(retryAt))."
    }

    static func clockTime(_ date: Date) -> String {
        date.formatted(date: .omitted, time: .shortened)
    }
}

#if DEBUG
extension PrLoadFailure {
    /// `OS1_PR_RATE_LIMITED=<minutes>` answers every PR read with a rate
    /// limit that resets that many minutes after launch (`0`: reset unknown),
    /// so the panel's wait can be captured without exhausting GitHub's quota.
    @MainActor static func screenshotStub() -> PrLoadFailure? {
        guard let raw = ProcessInfo.processInfo.environment["OS1_PR_RATE_LIMITED"],
              let minutes = Double(raw)
        else { return nil }
        return PrLoadFailure(
            status: 502,
            message: "API rate limit exceeded for installation.",
            retryAt: minutes > 0 ? stubLaunch.addingTimeInterval(minutes * 60) : nil
        )
    }

    @MainActor private static let stubLaunch = Date()
}
#endif
