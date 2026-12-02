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
