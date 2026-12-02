import { expect, test } from "bun:test";
import { parseCommand, SHRUG } from "./channel-commands";

test("Slack's slash commands Channels runs itself", () => {
  expect(parseCommand("/shrug")).toEqual({ kind: "shrug", text: SHRUG });
  expect(parseCommand("/shrug fine")).toEqual({
    kind: "shrug",
    text: `fine ${SHRUG}`,
  });
  expect(parseCommand("/topic Launch week")).toEqual({
    kind: "topic",
    text: "Launch week",
  });
  expect(parseCommand("/topic")).toEqual({ kind: "topic", text: "" });
  expect(parseCommand(" /mute ")).toEqual({ kind: "mute" });
  expect(parseCommand("/unmute")).toEqual({ kind: "unmute" });
  expect(parseCommand("/leave")).toEqual({ kind: "leave" });
  expect(parseCommand("/part")).toEqual({ kind: "leave" });
});

test("anything else is a message", () => {
  expect(parseCommand("/tmp is full")).toBeUndefined();
  expect(parseCommand("/mute please")).toBeUndefined();
  expect(parseCommand("hello /shrug")).toBeUndefined();
  expect(parseCommand("/remind me")).toBeUndefined();
});

test("the / list opens only at the start of a message", async () => {
  const { commandContextAt, commandMatches } =
    await import("./channel-commands");
  expect(commandContextAt("/", 1)).toEqual({ start: 0, query: "" });
  expect(commandContextAt("/mu", 3)).toEqual({ start: 0, query: "mu" });
  expect(commandContextAt("/topic hi", 9)).toBeNull();
  expect(commandContextAt("a /mu", 5)).toBeNull();
  expect(commandMatches("mu").map((c) => c.name)).toEqual(["mute"]);
  expect(commandMatches("").length).toBe(5);
  expect(commandMatches("zz")).toEqual([]);
  const { commandsFor } = await import("./channel-commands");
  const dm = commandsFor({ channel: false, member: true });
  expect(dm.map((c) => c.name)).toEqual(["shrug", "mute", "unmute"]);
  expect(commandsFor({ channel: true, member: false }).length).toBe(4);
  expect(commandMatches("le", dm)).toEqual([]);
  const { THREAD_COMMANDS } = await import("./channel-commands");
  expect(THREAD_COMMANDS.map((c) => c.name)).toEqual(["shrug"]);
});
