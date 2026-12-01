import { expect, test } from "bun:test";
import { ApiError } from "./api/request";
import { prLoadProblem } from "./pr-load-problem";

const at = (ms: number) => `T${ms}`;

test("a rate limit with a known reset says when PR status returns", () => {
  const error = new ApiError(
    "GitHub's API rate limit has been reached. Try again after it resets.",
    502,
    1_700_000_000_000,
  );
  expect(prLoadProblem(error, "fallback", at)).toEqual({
    kind: "rate-limited",
    retryAt: 1_700_000_000_000,
    detail: "PR status refreshes at T1700000000000.",
  });
});

test("a rate limit without a reset time still reads as a wait", () => {
  const error = new ApiError(
    "GitHub's API rate limit has been reached. Try again after it resets.",
    502,
  );
  expect(prLoadProblem(error, "fallback", at)).toEqual({
    kind: "rate-limited",
    retryAt: null,
    detail: "PR status refreshes when the limit resets.",
  });
});

test("any other failure keeps the server's reason", () => {
  const error = new ApiError(
    "GitHub authentication failed. Check the GitHub connection.",
    502,
  );
  expect(prLoadProblem(error, "fallback", at)).toEqual({
    kind: "error",
    detail: "GitHub authentication failed. Check the GitHub connection.",
  });
  expect(prLoadProblem("nope", "fallback", at)).toEqual({
    kind: "error",
    detail: "fallback",
  });
});
