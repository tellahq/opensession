import { expect, test } from "bun:test";
import {
  formatVideoTime,
  fractionAt,
  playerKeyAction,
  rateLabel,
  videoNameFromSrc,
} from "./video-player";

test("reads times the way a player shows them", () => {
  expect(formatVideoTime(7.9)).toBe("0:07");
  expect(formatVideoTime(68.07)).toBe("1:08");
  expect(formatVideoTime(3723)).toBe("1:02:03");
  expect(formatVideoTime(Number.NaN)).toBe("0:00");
  expect(rateLabel(1.5)).toBe("1.5×");
});

test("keys do what video players do, and modifiers leave them alone", () => {
  expect(playerKeyAction({ key: " " })).toEqual({ kind: "toggle" });
  expect(playerKeyAction({ key: "K" })).toEqual({ kind: "toggle" });
  expect(playerKeyAction({ key: "ArrowLeft" })).toEqual({
    kind: "seekBy",
    seconds: -5,
  });
  expect(playerKeyAction({ key: "l" })).toEqual({
    kind: "seekBy",
    seconds: 10,
  });
  expect(playerKeyAction({ key: "5" })).toEqual({
    kind: "seekTo",
    fraction: 0.5,
  });
  expect(playerKeyAction({ key: "f" })).toEqual({ kind: "fullscreen" });
  expect(playerKeyAction({ key: "f", metaKey: true })).toBe(null);
  expect(playerKeyAction({ key: "x" })).toBe(null);
});

test("a pointer's place on the bar stays between the ends", () => {
  expect(fractionAt(150, 100, 200)).toBe(0.25);
  expect(fractionAt(50, 100, 200)).toBe(0);
  expect(fractionAt(400, 100, 200)).toBe(1);
  expect(fractionAt(10, 0, 0)).toBe(0);
});

test("names a video by its file", () => {
  expect(videoNameFromSrc("/media?path=%2Ftmp%2Fdemo%2Fsplit%20clip.mp4")).toBe(
    "split clip.mp4",
  );
  expect(videoNameFromSrc("https://example.test/files/demo.webm")).toBe(
    "demo.webm",
  );
  expect(videoNameFromSrc("/media?path=")).toBe("Video");
});
