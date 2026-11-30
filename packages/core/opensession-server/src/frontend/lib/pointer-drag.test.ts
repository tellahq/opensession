import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  holdInertFrames,
  POINTER_DRAG_CLASS,
  trackPointerDrag,
} from "./pointer-drag";

const saved = {
  window: Object.getOwnPropertyDescriptor(globalThis, "window"),
  document: Object.getOwnPropertyDescriptor(globalThis, "document"),
};
let win: EventTarget;
let classes: Set<string>;

function pointer(type: string, clientX: number, buttons: number) {
  return Object.assign(new Event(type), { clientX, buttons });
}

beforeEach(() => {
  win = new EventTarget();
  classes = new Set();
  Object.defineProperty(globalThis, "window", {
    value: win,
    configurable: true,
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      body: {
        classList: {
          add: (name: string) => classes.add(name),
          remove: (name: string) => classes.delete(name),
        },
      },
    },
  });
});

afterEach(() => {
  for (const key of ["window", "document"] as const) {
    const descriptor = saved[key];
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

function track() {
  const log: string[] = [];
  const cancel = trackPointerDrag({
    move: (event) => log.push(`move ${event.clientX}`),
    end: () => log.push("end"),
    cancel: () => log.push("cancel"),
  });
  return { log, cancel };
}

describe("trackPointerDrag", () => {
  test("ends once on release and stops listening", () => {
    const { log } = track();
    expect(classes.has(POINTER_DRAG_CLASS)).toBe(true);
    win.dispatchEvent(pointer("pointermove", 10, 1));
    win.dispatchEvent(pointer("pointerup", 10, 0));
    win.dispatchEvent(pointer("pointermove", 20, 0));
    win.dispatchEvent(pointer("pointerup", 20, 0));
    expect(log).toEqual(["move 10", "end"]);
    expect(classes.has(POINTER_DRAG_CLASS)).toBe(false);
  });

  test("a move with no button held ends a drag whose release was missed", () => {
    const { log } = track();
    win.dispatchEvent(pointer("pointermove", 10, 1));
    win.dispatchEvent(pointer("pointermove", 40, 0));
    win.dispatchEvent(pointer("pointermove", 50, 0));
    expect(log).toEqual(["move 10", "end"]);
    expect(classes.has(POINTER_DRAG_CLASS)).toBe(false);
  });

  test("cancel puts things back instead of committing", () => {
    const { log, cancel } = track();
    win.dispatchEvent(pointer("pointermove", 10, 1));
    cancel();
    win.dispatchEvent(pointer("pointerup", 10, 0));
    expect(log).toEqual(["move 10", "cancel"]);
  });

  test("frames stay inert until every overlapping drag lets go", () => {
    const first = holdInertFrames();
    const second = holdInertFrames();
    first();
    first();
    expect(classes.has(POINTER_DRAG_CLASS)).toBe(true);
    second();
    expect(classes.has(POINTER_DRAG_CLASS)).toBe(false);
  });
});
