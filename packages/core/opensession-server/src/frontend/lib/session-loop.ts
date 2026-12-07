import type { UnifiedSession } from "./types";
import { clockOptions } from "./time";

type SessionLoop = NonNullable<UnifiedSession["loop"]>;

/** When the loop stops by itself, in the viewer's own clock ("14:30"), or
 *  null for an open-ended loop. */
function loopEndTime(loop: SessionLoop): string | null {
  if (!loop.until) return null;
  const until = new Date(loop.until);
  if (Number.isNaN(until.getTime())) return null;
  return until.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
}

/** "Every 15m until 14:30". */
export function loopScheduleLabel(loop: SessionLoop): string {
  const every = `Every ${loop.intervalMinutes}m`;
  const end = loopEndTime(loop);
  return end ? `${every} until ${end}` : every;
}

/** "Until 14:30", or null for an open-ended loop. */
export function loopEndsLabel(loop: SessionLoop): string | null {
  const end = loopEndTime(loop);
  return end ? `Until ${end}` : null;
}

/** The longest name a loop line shows before it cuts at a word. */
const LOOP_NAME_MAX = 36;

/**
 * The loop's name on its line: the title the agent gave it, or else a few
 * words of its prompt. The prompt is the agent writing to itself
 * ("Check-back for Kent: does the review score on acme/app PR #576 move
 * after …"), so the fallback drops the addressing, the question words and
 * the repository path, keeps the first sentence, and cuts it at a word:
 * "Review score on #576 move…". The whole prompt still unfolds on request.
 */
export function loopName(loop: Pick<SessionLoop, "title" | "prompt">): string {
  const title = loop.title?.trim();
  if (title) return title;
  let text = loop.prompt
    .trim()
    // "Check-back for Kent:", "Reminder:", "Scheduled check:" and the like.
    .replace(
      /^[^:\n]{0,40}\b(?:check[- ]?back|check[- ]?in|reminder|note to self|follow[- ]?up|scheduled check|loop)\b[^:\n]*:\s*/i,
      "",
    )
    .split(/\n|[.?!](?:\s|$)/)[0]!
    .replace(/https?:\/\/\S+/g, "")
    // "acme/app PR #576", "acme/app#576", "PR #576" read as "#576".
    .replace(/(?:[\w.-]+\/[\w.-]+\s*)?(?:PR\s*)?#(\d+)/gi, "#$1")
    .replace(
      /^(?:(?:please\s+)?(?:check|see|verify|confirm)(?:\s+(?:whether|if|that))?|whether|does|did|do|is|are|has|have|was|were)\s+/i,
      "",
    )
    .replace(/^(?:the|a|an)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return loop.prompt.trim().slice(0, LOOP_NAME_MAX);
  if (text.length > LOOP_NAME_MAX) {
    const cut = text.slice(0, LOOP_NAME_MAX + 1);
    const space = cut.lastIndexOf(" ");
    text = `${(space > 12 ? cut.slice(0, space) : cut.slice(0, LOOP_NAME_MAX)).replace(/[\s,;:–-]+$/, "")}…`;
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}
