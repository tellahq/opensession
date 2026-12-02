import type { MineStatus } from "./sidebar-types";

export type ActivityBand =
  | "inprogress"
  | "needsaction"
  | "drafts"
  | "recent"
  | "yesterday"
  | "earlier"
  | "merged";

export interface ActivityRow {
  lastActivity: string;
  mention?: string;
  running: boolean;
  status: MineStatus;
  /** Finished work you have not opened since: it waits on you to check it. */
  unread?: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Activity keeps live work separate from idle work in the date-based bands.
    Needs you holds everything waiting on you: a question, a mention, and
    finished work you have not checked yet. Idle rows whose PR landed collect
    in Merged instead of a date band. */
export function activityBandFor(
  row: ActivityRow,
  todayStartMs: number,
  draft: boolean,
  merged = false,
): ActivityBand {
  // Preserve the existing attention priority when a row is both live and blocked.
  if (draft) return "drafts";
  if (row.status === "needsinput" || row.mention) return "needsaction";
  if (row.running) return "inprogress";
  const time = Date.parse(row.lastActivity || "");
  // Unread from today or yesterday only: older unread work is history, and
  // would bury what just finished.
  if (row.unread && time >= todayStartMs - DAY_MS) return "needsaction";
  if (merged) return "merged";

  if (time >= todayStartMs) return "recent";
  if (time >= todayStartMs - DAY_MS) return "yesterday";
  return "earlier";
}

// Opening a row marks it read, which would move it out of Needs you under the
// pointer that just clicked it. The open row keeps the band it had before it
// was opened, and settles once something else is open.
const bandBeforeOpen = new Map<string, ActivityBand>();

/** `band` for a row, except that an open row stays in Needs you. */
export function holdOpenRowBand(
  key: string,
  band: ActivityBand,
  open: boolean,
): ActivityBand {
  if (!open) {
    bandBeforeOpen.set(key, band);
    return band;
  }
  const before = bandBeforeOpen.get(key);
  const idle =
    band === "recent" ||
    band === "yesterday" ||
    band === "earlier" ||
    band === "merged";
  return before === "needsaction" && idle ? "needsaction" : band;
}
