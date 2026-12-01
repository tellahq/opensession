import { describe, expect, test } from "bun:test";
import {
  beginShellResize,
  isShellResizing,
  subscribeShellResize,
} from "./shell-resize";

describe("shell resize", () => {
  test("tells subscribers when the first drag starts and the last one ends", () => {
    const heard: boolean[] = [];
    const unsubscribe = subscribeShellResize(() =>
      heard.push(isShellResizing()),
    );
    expect(isShellResizing()).toBe(false);
    const endSidebar = beginShellResize();
    const endPanel = beginShellResize();
    expect(isShellResizing()).toBe(true);
    endSidebar();
    endSidebar();
    expect(isShellResizing()).toBe(true);
    endPanel();
    expect(isShellResizing()).toBe(false);
    expect(heard).toEqual([true, false]);
    unsubscribe();
    beginShellResize()();
    expect(heard).toEqual([true, false]);
  });
});
