// Slack's slash commands that Channels runs itself, typed as the whole
// message: anything else is sent as typed.

export type ChannelCommand =
  | { kind: "shrug"; text: string }
  | { kind: "topic"; text: string }
  | { kind: "mute" }
  | { kind: "unmute" }
  | { kind: "leave" };

export const SHRUG = "¯\\_(ツ)_/¯";

export function parseCommand(input: string): ChannelCommand | undefined {
  const match = /^\/([a-z]+)(?:\s+([\s\S]*))?$/.exec(input.trim());
  if (!match) return undefined;
  const rest = (match[2] ?? "").trim();
  switch (match[1]) {
    case "shrug":
      return { kind: "shrug", text: rest ? `${rest} ${SHRUG}` : SHRUG };
    case "topic":
      return { kind: "topic", text: rest };
    case "mute":
      return rest ? undefined : { kind: "mute" };
    case "unmute":
      return rest ? undefined : { kind: "unmute" };
    case "leave":
    case "part":
      return rest ? undefined : { kind: "leave" };
    default:
      return undefined;
  }
}

export interface CommandInfo {
  name: string;
  /** What follows the name, for the suggestion row. */
  args?: string;
  hint: string;
}

/** The commands as the composer's "/" list offers them. */
export const COMMANDS: readonly CommandInfo[] = [
  { name: "shrug", args: "[message]", hint: `Send ${SHRUG}` },
  { name: "topic", args: "[text]", hint: "Set the channel topic" },
  { name: "mute", hint: "Mute this conversation" },
  { name: "unmute", hint: "Unmute this conversation" },
  { name: "leave", hint: "Leave this channel" },
];

/** A "/" being typed as the very start of the message: its query. */
export function commandContextAt(
  draft: string,
  caret: number,
): { start: number; query: string } | null {
  const typed = draft.slice(0, caret);
  if (!/^\/[a-z]*$/i.test(typed)) return null;
  return { start: 0, query: typed.slice(1).toLowerCase() };
}

/** A thread reply runs only /shrug; any other command text is sent as
 *  typed, so the list offers just that one. */
export const THREAD_COMMANDS: readonly CommandInfo[] = COMMANDS.filter(
  (command) => command.name === "shrug",
);

/** The commands that can run here: /topic in a channel, /leave in a
 *  channel you are in. */
export function commandsFor(where: {
  channel: boolean;
  member: boolean;
}): CommandInfo[] {
  return COMMANDS.filter(
    (command) =>
      (command.name !== "topic" || where.channel) &&
      (command.name !== "leave" || (where.channel && where.member)),
  );
}

export function commandMatches(
  query: string,
  offered: readonly CommandInfo[] = COMMANDS,
): CommandInfo[] {
  return offered.filter((command) => command.name.startsWith(query));
}
