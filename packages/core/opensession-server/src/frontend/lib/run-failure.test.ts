import { describe, expect, test } from "bun:test";
import { runFailureText } from "./run-failure";

describe("runFailureText", () => {
  test("drops Bun's fetch hint from a transport failure", () => {
    expect(
      runFailureText(
        "Run host projection failed: Session kernel service request failed: ECONNRESET: The socket connection was closed unexpectedly. For more information, pass `verbose: true` in the second argument to fetch()",
      ),
    ).toBe(
      "Run host projection failed: Session kernel service request failed: ECONNRESET: The socket connection was closed unexpectedly.",
    );
  });

  test("leaves other messages alone", () => {
    expect(runFailureText("Usage limit reached")).toBe("Usage limit reached");
  });
});
