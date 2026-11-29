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
