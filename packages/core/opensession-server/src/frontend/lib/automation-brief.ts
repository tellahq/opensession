import type { SessionWalkthrough, UnifiedSession } from "./types";
import { personKey } from "./review-queue";

/**
 * What an automation run is about, for the brief that closes its chat: which
 * automation made it and when, the plain summary its walkthrough opens with,
 * and where its PR stands for you. Someone opening the run from Needs review
 * has not followed the work, so the brief answers "what is this and why does
 * it reach me" before they read anything else.
 */
export interface AutomationBrief {
  automation: string;
  /** The automation's settings page. */
  href: string;
  /** When the run started (ISO). */
  ranAt: string;
  /** The walkthrough's opening paragraph, markdown. Empty without one. */
  lead: string;
  walkthrough?: SessionWalkthrough;
  pr?: {
    number: number;
    url?: string;
    title?: string;
    state: "OPEN" | "MERGED" | "CLOSED";
    /** GitHub still asks you to review it. */
    waitingOnYou: boolean;
  };
}

/** The first paragraph of a markdown writeup: the plain "what changed and
 *  why" the walkthrough tool asks for, without the verification notes. */
export function leadParagraph(markdown: string): string {
  return (
    markdown
      .split(/\n\s*\n/)
      .map((part) => part.trim())
      .find(Boolean) ?? ""
  );
}

export function automationBriefFor(
  session: Pick<
    UnifiedSession,
    | "automation"
    | "automationId"
    | "createdAt"
    | "walkthrough"
    | "prNumber"
    | "prUrl"
    | "prTitle"
    | "prState"
    | "prReviewRequested"
  >,
  currentUser: string,
  basePath = "",
): AutomationBrief | null {
  if (!session.automation) return null;
  // A run that changed nothing reviewable (a report, a triage note) already
  // says everything in its reply.
  if (!session.walkthrough && !session.prNumber) return null;
  const me = personKey(currentUser);
  return {
    automation: session.automation,
    href: `${basePath}/automations/${encodeURIComponent(session.automationId || session.automation)}`,
    ranAt: session.createdAt,
    lead: session.walkthrough ? leadParagraph(session.walkthrough.summary) : "",
    walkthrough: session.walkthrough,
    pr: session.prNumber
      ? {
          number: session.prNumber,
          url: session.prUrl,
          title: session.prTitle,
          state: session.prState || "OPEN",
          waitingOnYou:
            (session.prState || "OPEN") === "OPEN" &&
            !!me &&
            (session.prReviewRequested || []).some(
              (reviewer) => reviewer.toLowerCase() === me,
            ),
        }
      : undefined,
  };
}

/** The brief's closing line, before the PR number. */
export function briefPrStatus(pr: NonNullable<AutomationBrief["pr"]>): string {
  if (pr.state === "MERGED") return "Merged";
  if (pr.state === "CLOSED") return "Closed";
  return pr.waitingOnYou ? "Waiting on your review" : "Open";
}
