import type { PrDetails } from "./types";
import type { TextTone } from "./workspace-summary-classes";

/** Clean a GitHub comment body for markdown rendering: drop bot markers and
		link-ref noise, and downgrade raw HTML to equivalent markdown (our renderer
		escapes raw tags for safety, so <h3>/<br>/etc. would otherwise show as
		literal text), while KEEPING real markdown structure (headings, lists,
		tables, code fences, line breaks). */
export function cleanCommentMarkdown(body: string): string {
  return body
    .replace(/<!--[\s\S]*?-->/g, "") // HTML comments (bot markers)
    .replace(/^\s*\[[^\]]+\]:\s*\S+.*$/gm, "") // link-ref defs (Vercel [vc]: #…)
    .replace(
      /<h([1-6])[^>]*>\s*([\s\S]*?)<\/h\1>/gi,
      (_m, _n, t) => `\n### ${t.trim()}\n`,
    )
    .replace(/<br\s*\/?>/gi, "\n") // explicit line breaks
    .replace(/<\/(p|div|li|tr|table|ul|ol|details)>/gi, "\n") // block ends → break
    .replace(/<[^>]+>/g, "") // remaining tags → keep inner text
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A compact age: "now", "5m", "3h", "2d". */
export function relTime(iso?: string): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

/** The agent review's summary comment on the PR, the full text behind its
 *  score: the newest comment carrying the os-review marker. */
export function agentReviewComment(
  pr: PrDetails,
): { author: string; message: string } | undefined {
  if (!pr.osReview) return undefined;
  const comment = [...(pr.comments || [])]
    .reverse()
    .find((c) => c.body.trim().startsWith("<!-- os-review -->"));
  if (!comment) return undefined;
  const message = comment.body.replace(/^\s*<!-- os-review -->\s*/, "");
  return message.trim() ? { author: comment.author, message } : undefined;
}

/** The score's ink: green from 4, yellow at 3, red below, faint once stale. */
export function agentReviewScoreTone(
  score: number | undefined,
  stale: boolean,
): TextTone {
  if (stale) return "faint";
  if (!score) return "dim";
  return score >= 4 ? "green" : score === 3 ? "yellow" : "red";
}
