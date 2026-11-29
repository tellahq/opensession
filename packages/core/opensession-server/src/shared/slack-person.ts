// A Slack person as the profile card shows them.

export interface SlackPerson {
  id: string;
  name: string;
  /** Their Slack display name, when it differs from `name`. */
  displayName?: string;
  title?: string;
  avatarUrl?: string;
  /** IANA zone, for their local time. */
  tz?: string;
  /** Seconds east of UTC. */
  tzOffset?: number;
  statusText?: string;
  /** A unicode emoji, or a custom emoji's image URL. */
  statusEmoji?: string;
  presence?: "active" | "away";
  isBot: boolean;
  /** Deactivated in the workspace. */
  deleted: boolean;
}

/** What a sidebar row shows of a person: whether they are around and their
 *  status emoji. */
export interface SlackPersonStatus {
  id: string;
  presence?: "active" | "away";
  statusEmoji?: string;
  statusText?: string;
}

/** The most people one status request may ask about. */
export const MAX_STATUS_IDS = 40;

/** `ids=U1,U2` as a clean, capped list of Slack user ids. */
export function parseStatusIds(raw: string | null): string[] {
  const ids = (raw ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^[UW][A-Z0-9]+$/.test(id));
  return [...new Set(ids)].slice(0, MAX_STATUS_IDS);
}

/** A card's person cut down to a row's status. */
export function statusOf(person: {
  id: string;
  presence?: "active" | "away";
  statusEmoji?: string;
  statusText?: string;
}): SlackPersonStatus {
  const status: SlackPersonStatus = { id: person.id };
  if (person.presence) status.presence = person.presence;
  if (person.statusEmoji) status.statusEmoji = person.statusEmoji;
  if (person.statusText) status.statusText = person.statusText;
  return status;
}
