import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import type { WorkspaceOverview } from "./api";
import { runNeedsAttention } from "./sidebar-lanes";
import type { MineStatus } from "./sidebar-types";
import type { UnifiedSession, Workspace } from "./types";
import type { StatusDotState } from "../ui/status";
import { color } from "../ui/tokens.stylex";
import {
  useSessionOverviewResource,
  useWorkspaceOverviewResource,
} from "../hooks/useApiResources";

// The single prominent status line + its dot/tone. Ordering mirrors how a person
// triages: a blocked question first, then live activity, then PR/lifecycle.
//
// `dot` is the live state's StatusDot (waiting, failed, running), or null for
// a resting state, which the hover card shows by its tone alone.
export interface HoverState {
  label: string;
  tone: HoverTone;
  dot: StatusDotState | null;
}

export function hoverState(s: UnifiedSession): HoverState {
  if (s.waitingForInput)
    return {
      label: "Waiting for your input",
      tone: "blue",
      dot: "waiting",
    };
  if (runNeedsAttention(s))
    return {
      label: "Last run failed. Send a prompt to retry.",
      tone: "accent",
      dot: "failed",
    };
  if (s.isRunning)
    return {
      label: "Running",
      tone: "green",
      dot: "running",
    };
  if (s.scriptRunning)
    return {
      label: "Script running",
      tone: "green",
      dot: "running",
    };
  if (s.prState === "MERGED")
    return { label: "Merged", tone: "purple", dot: null };
  if (s.prState === "CLOSED")
    return { label: "PR closed", tone: "dim", dot: null };
  if (s.prState === "OPEN")
    return {
      label: s.prIsDraft ? "Draft PR · in review" : "In review",
      tone: "green",
      dot: null,
    };
  return { label: "Idle", tone: "dim", dot: null };
}

const toneStyles = stylex.create({
  // Accent as text is the readable ink (Tailwind's `text-accent`).
  accent: { color: color.accentInk },
  blue: { color: color.blue },
  green: { color: color.green },
  purple: { color: color.purple },
  yellow: { color: color.yellow },
  red: { color: color.red },
  faint: { color: color.faint },
});

/** A PR's ink by its state, as a StyleX style. */
export function prTone(s: UnifiedSession): StyleXStyles {
  if (s.prState === "MERGED") return toneStyles.purple;
  if (s.prState === "CLOSED") return toneStyles.red;
  return toneStyles.green;
}

/** Status-line colour per hoverState tone. A lookup rather than
 *  `hovercard-state-${tone}`: a class built at runtime can never be proven
 *  unused, so it pins its rules in the stylesheet forever. */
export type HoverTone =
  | "accent"
  | "blue"
  | "green"
  | "purple"
  | "yellow"
  | "dim";

export const TONE_TEXT: Record<HoverTone, StyleXStyles> = {
  accent: toneStyles.accent,
  blue: toneStyles.blue,
  green: toneStyles.green,
  purple: toneStyles.purple,
  yellow: toneStyles.yellow,
  dim: toneStyles.faint,
};
export function prettyReview(d: string): string {
  if (d === "APPROVED") return "approved";
  if (d === "CHANGES_REQUESTED") return "changes requested";
  if (d === "REVIEW_REQUIRED") return "review required";
  return d.toLowerCase().replace(/_/g, " ");
}
export function compactNum(n: number): string {
  if (n >= 10000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/** Keep the card on the failure reason. The status above it already says the
 * run failed and what to do next, so later recovery instructions only repeat
 * that message. The full error remains available through the callout title. */
export function cardRunErrorDetail(message: string): string {
  const detail = message.trim().replace(/^pi:\s*/i, "");
  return detail.match(/^.*?[.!?](?:\s|$)/)?.[0]?.trim() || detail;
}

// ── Workspace hover card ────────────────────────────────────────────────────
// Structural subset of WsRow (declared inside Sidebar) that the card reads.
export interface WsCardRow {
  key: string;
  workspace: Workspace | null;
  name: string;
  sessions: UnifiedSession[];
  status: MineStatus;
  lastActivity: string;
  running: boolean;
}

// The footer's action used to be a class string here, copying ui/button's
// `sm` size by hand. That is how it missed everything the primitive does for
// a label: no focus ring, no press, and a word sitting a pixel high because
// nothing trimmed its line box. It is a <Button> now, so there is nothing to
// keep in this file.

// Overview (description + thumbnails) for a workspace row. Same cache (and
// key) as the right panel's WorkspaceInfo block, so a workspace that's been
// opened paints instantly and vice versa. Shared by the hover card (desktop)
// and the long-press sheet (mobile).
export function useWsOverview(row: WsCardRow): WorkspaceOverview | null {
  const cacheKey =
    row.workspace?.id || `sessions:${row.sessions.map((c) => c.id).join(",")}`;
  const activityKey =
    row.lastActivity || row.sessions.map((c) => c.lastActivity).join(",");
  const { data } = useWorkspaceOverviewResource(
    cacheKey,
    row.workspace?.id ?? null,
    row.sessions.map((session) => ({
      id: session.id,
      title: session.title,
      createdAt: session.createdAt,
      lastActivity: session.lastActivity,
    })),
    {
      enabled: row.sessions.length > 0,
      revision: activityKey,
    },
  );
  return data ?? null;
}

/**
 * The same overview for one session's card: its latest message and its own
 * media. Cached under the key a one-session workspace row uses, so a session
 * chip and that row answer from one fetch.
 */
export function useSessionOverview(
  session: UnifiedSession,
): WorkspaceOverview | null {
  const activityKey = session.lastActivity || "";
  const { data } = useSessionOverviewResource(
    {
      id: session.id,
      title: session.title,
      createdAt: session.createdAt,
      lastActivity: session.lastActivity,
    },
    { revision: activityKey },
  );
  return data ?? null;
}

// The PR that fronts the workspace (the newest session that has one) and how to
// present it: "basically ready to be merged" (open, not draft, checks green,
// no changes requested) turns the main action green; the status bits spell
// out draft/merged/closed, the review decision, and a checks summary.
export function wsPrInfo(row: WsCardRow) {
  const newestFirst = [...row.sessions].sort((a, b) =>
    (b.lastActivity || "").localeCompare(a.lastActivity || ""),
  );
  const prSession = newestFirst.find((c) => c.prUrl);
  const prReady =
    !!prSession &&
    prSession.prState === "OPEN" &&
    !prSession.prIsDraft &&
    prSession.prReviewDecision !== "CHANGES_REQUESTED" &&
    (!prSession.prChecks ||
      prSession.prChecks.total === 0 ||
      (prSession.prChecks.failed === 0 && prSession.prChecks.pending === 0));
  const prStatusBits = prSession
    ? [
        prSession.prState === "OPEN" && prSession.prIsDraft ? "draft" : null,
        prSession.prState === "MERGED" ? "merged" : null,
        prSession.prState === "CLOSED" ? "closed" : null,
        prSession.prReviewDecision
          ? prettyReview(prSession.prReviewDecision)
          : null,
        prSession.prChecks && prSession.prChecks.total > 0
          ? prSession.prChecks.failed > 0
            ? `${prSession.prChecks.failed} failing`
            : prSession.prChecks.pending > 0
              ? `${prSession.prChecks.pending} pending`
              : "checks pass"
          : null,
      ].filter((b): b is string => !!b)
    : [];
  return { prSession, prReady, prStatusBits };
}

/** Stills rendered in the hover card's filmstrip. The strip scrolls, so this
 *  is only a bound on how many images a hover preview loads; the rest are a
 *  "+N" away in the lightbox. */
export const MAX_HOVERCARD_MEDIA = 8;
