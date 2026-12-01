import { ApiError } from "./api/request";
import { errorMessage } from "./error-message";

/**
 * Why a PR read failed, in the shape the PR surfaces show it.
 *
 * A rate limit is not an outage. It ends at a known time, nothing the person
 * presses brings it closer, and the surface reloads on its own when it lifts.
 * So it gets its own headline and says when, instead of "unavailable" and a
 * Retry that fails until the reset.
 */
export type PrLoadProblem =
  | { kind: "rate-limited"; retryAt: number | null; detail: string }
  | { kind: "error"; detail: string };

export function prLoadProblem<Rejected>(
  error: Rejected,
  fallback: string,
  formatTime: (epochMs: number) => string = clockTime,
): PrLoadProblem {
  const message = errorMessage(error, fallback);
  const retryAt =
    error instanceof ApiError && error.retryAt ? error.retryAt : null;
  if (retryAt === null && !/rate.?limit/i.test(message))
    return { kind: "error", detail: message };
  return {
    kind: "rate-limited",
    retryAt,
    detail: retryAt
      ? `PR status refreshes at ${formatTime(retryAt)}.`
      : "PR status refreshes when the limit resets.",
  };
}

function clockTime(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}
