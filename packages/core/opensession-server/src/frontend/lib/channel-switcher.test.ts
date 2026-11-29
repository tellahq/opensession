import { expect, test } from "bun:test";
import { stepConversation, switcherEntries } from "./channel-switcher";

test("the palette lists unread first, channels with a #", () => {
  const entries = switcherEntries([
    { id: "C1", name: "general", kind: "channel" },
    { id: "D1", name: "Ada", kind: "dm", unread: true },
    { id: "C2", name: "design", kind: "private" },
  ]);
  expect(entries.map((e) => e.label)).toEqual(["Ada", "#design", "#general"]);
  expect(entries[0]?.description).toBe("Direct message, unread");
});

test("Option+Up and Down step through the sidebar and wrap", () => {
  const order = ["C1", "C2", "D1"];
  expect(stepConversation(order, "C2", 1)).toBe("D1");
  expect(stepConversation(order, "D1", 1)).toBe("C1");
  expect(stepConversation(order, "C1", -1)).toBe("D1");
  expect(stepConversation(order, undefined, 1)).toBe("C1");
  expect(stepConversation([], "C1", 1)).toBeUndefined();
});
