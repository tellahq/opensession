import { afterEach, expect, test } from "bun:test";
import { afterNextPaint } from "./after-paint";

const realRaf = globalThis.requestAnimationFrame;
const realCancel = globalThis.cancelAnimationFrame;
let frames: (() => void)[] = [];

function stubFrames() {
  frames = [];
  globalThis.requestAnimationFrame = (cb) => {
    frames.push(() => cb(performance.now()));
    return frames.length;
  };
  globalThis.cancelAnimationFrame = (id) => {
    frames[id - 1] = () => {};
  };
}

afterEach(() => {
  globalThis.requestAnimationFrame = realRaf;
  globalThis.cancelAnimationFrame = realCancel;
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("runs in a task after the frame, never inside it", async () => {
  stubFrames();
  const calls: string[] = [];
  afterNextPaint(() => calls.push("ran"));
  await tick();
  expect(calls).toEqual([]);
  for (const frame of frames) frame();
  calls.push("frame done");
  await tick();
  expect(calls).toEqual(["frame done", "ran"]);
});

test("cancel stops it before and after the frame", async () => {
  stubFrames();
  let ran = 0;
  afterNextPaint(() => ran++)();
  const late = afterNextPaint(() => ran++);
  for (const frame of frames) frame();
  late();
  await tick();
  expect(ran).toBe(0);
});

test("a page that paints no frames still gets the call", async () => {
  stubFrames();
  let ran = 0;
  afterNextPaint(() => ran++);
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(ran).toBe(1);
  for (const frame of frames) frame();
  await tick();
  expect(ran).toBe(1);
});
