import { describe, expect, it } from "bun:test";
import { UPLOADS_DIR } from "../uploads";
import { keptScratchCopy } from "./media";

describe("keptScratchCopy", () => {
  it("maps a session's scratch file onto its walkthrough copy", () => {
    expect(
      keptScratchCopy(
        "/home/acme/.opensession/session-scratch/os-abc_1/shots/zoom bar.png",
      ),
    ).toBe(`${UPLOADS_DIR}/walkthrough/os-abc_1/zoom bar.png`);
  });

  it("sanitizes the name the way the walkthrough stages it", () => {
    expect(
      keptScratchCopy("/home/acme/.opensession/session-scratch/os-1/a+b.png"),
    ).toBe(`${UPLOADS_DIR}/walkthrough/os-1/a_b.png`);
  });

  it("leaves other paths alone", () => {
    expect(keptScratchCopy("/tmp/shots/after.png")).toBeNull();
    expect(
      keptScratchCopy("/home/acme/.opensession/session-scratch/.."),
    ).toBeNull();
  });
});
