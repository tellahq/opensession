import { expect, test } from "bun:test";
import { hourCycleForZone, timeZoneRegion } from "./timezone-region";

test("a time zone names its country, old names included", () => {
  expect(timeZoneRegion("Europe/Amsterdam")).toBe("NL");
  expect(timeZoneRegion("America/New_York")).toBe("US");
  expect(timeZoneRegion("Asia/Calcutta")).toBe("IN");
  expect(timeZoneRegion("Europe/Kiev")).toBe("UA");
  expect(timeZoneRegion("Mars/Olympus")).toBeUndefined();
});

test("the clock follows where the computer is, not the browser's language", () => {
  expect(hourCycleForZone("Europe/Amsterdam")).toBe("h23");
  expect(hourCycleForZone("Europe/Berlin")).toBe("h23");
  expect(hourCycleForZone("America/Sao_Paulo")).toBe("h23");
  expect(hourCycleForZone("America/Los_Angeles")).toBe("h12");
  expect(hourCycleForZone("Australia/Sydney")).toBe("h12");
  expect(hourCycleForZone("UTC")).toBeUndefined();
});
