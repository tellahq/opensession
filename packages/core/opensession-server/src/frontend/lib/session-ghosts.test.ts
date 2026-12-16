import { expect, test } from "bun:test";
import { holdSessionGhosts, sessionGhostsJustShown } from "./session-ghosts";

test("the viewer keeps ghosts that are or were just on screen", () => {
  expect(sessionGhostsJustShown()).toBe(false);
  const release = holdSessionGhosts();
  expect(sessionGhostsJustShown()).toBe(true);
  release();
  expect(sessionGhostsJustShown()).toBe(true);
  expect(sessionGhostsJustShown(Date.now() + 1000)).toBe(false);
});
