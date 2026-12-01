import { expect, test } from "bun:test";
import {
  decodeMutes,
  encodeMutes,
  lightsUp,
  mentionsCount,
  muteOf,
} from "./channel-mute-model";

test("mutes round-trip and default to all new messages", () => {
  const mutes = decodeMutes('[["C1","nothing"],["C2","mentions"]]')!;
  expect(muteOf(mutes, "C1")).toBe("nothing");
  expect(muteOf(mutes, "C9")).toBe("all");
  mutes.set("C2", "all");
  expect(encodeMutes(mutes)).toBe('[["C1","nothing"]]');
  expect(decodeMutes("nope")).toBeNull();
  expect(decodeMutes('[["C1","loud"]]')).toBeNull();
});

test("mentions only keeps mentions, mute keeps nothing", () => {
  expect([lightsUp("all"), mentionsCount("all")]).toEqual([true, true]);
  expect([lightsUp("mentions"), mentionsCount("mentions")]).toEqual([
    false,
    true,
  ]);
  expect([lightsUp("nothing"), mentionsCount("nothing")]).toEqual([
    false,
    false,
  ]);
});
