import type React from "react";
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { AGENT_NAME, GITHUB_BOT_NAME } from "../../lib/brand";
import { markdownStyles } from "../../lib/markdown-classes";
import { renderMarkdown } from "../../lib/markdown";
import {
  agentReviewScoreTone,
  cleanCommentMarkdown,
  relTime,
} from "../../lib/agent-review";
import type { PrDetails } from "../../lib/types";
import { toneText } from "../../lib/workspace-summary-classes";
import {
  color,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { MarkdownBody } from "../MarkdownBody";

function initial(name: string): string {
  return (name.trim()[0] || "?").toUpperCase();
}
function hueFor(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return Math.abs(h) % 360;
}

/** The author's real GitHub avatar (a review bot, a deploy bot, a human…),
		served at github.com/<login>.png. Falls back to a lettered brand tile if the
		image 404s or the author isn't a plausible login (e.g. a display name). */
export function CommentAvatar({ author }: { author: string }) {
  const login = (author || "").trim();
  // GitHub usernames/app slugs: alphanumerics with single interior hyphens,
  // ≤39 chars. Skips display names with spaces so we don't 404 on those.
  const canAvatar = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(login);
  const [failed, setFailed] = useState(false);
  if (canAvatar && !failed) {
    return (
      <img
        {...stylex.props(styles.avatar)}
        src={`https://github.com/${login}.png?size=48`}
        alt=""
        aria-hidden
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      {...stylex.props(styles.avatar, styles.avatarInitial)}
      style={{ background: `hsl(${hueFor(login || "?")} 52% 42%)` }}
      aria-hidden
    >
      {initial(login || "?")}
    </span>
  );
}

/**
 * The agent review as a hover card's body: who reviewed and when, the score,
 * and the review comment in full. Review's agent row and the next-step row's
 * review chip both float it; `footer` holds what the card offers to do about
 * the findings.
 */
export function AgentReviewPreview({
  pr,
  repo,
  message,
  author,
  footer,
}: {
  pr: PrDetails;
  repo?: string;
  message: string;
  author?: string;
  footer?: React.ReactNode;
}) {
  const review = pr.osReview;
  const stale = !!review?.stale;
  const score = review?.confidence;
  const reviewedAgo = relTime(review?.at);
  const name = author || GITHUB_BOT_NAME || AGENT_NAME;
  const html = renderMarkdown(cleanCommentMarkdown(message), { repo });
  return (
    <div {...stylex.props(styles.body)}>
      <div {...stylex.props(styles.head)}>
        <CommentAvatar author={name} />
        <div {...stylex.props(styles.who)}>
          <div {...stylex.props(styles.name)}>{name}</div>
          <div {...stylex.props(styles.meta)}>
            Automated review
            {reviewedAgo ? ` · reviewed ${reviewedAgo} ago` : ""}
          </div>
        </div>
        <span
          {...stylex.props(
            styles.score,
            toneText[agentReviewScoreTone(score, stale)],
          )}
        >
          {score ?? "–"}/5
        </span>
      </div>
      <div {...stylex.props(styles.scroll)}>
        <MarkdownBody
          html={html}
          markdown={{ repo }}
          // `review-preview-markdown` is the hook its h3 title and code
          // blocks style off (lib/markdown-classes.ts).
          className={`markdown review-preview-markdown ${
            stylex.props(markdownStyles.root, markdownStyles.reviewPreview)
              .className
          }`}
        />
      </div>
      {footer ? <div {...stylex.props(styles.foot)}>{footer}</div> : null}
    </div>
  );
}

const styles = stylex.create({
  avatar: {
    width: space.s24,
    height: space.s24,
    flexShrink: 0,
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.active,
    objectFit: "cover",
  },
  avatarInitial: {
    display: "grid",
    placeItems: "center",
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.onScrim,
  },
  body: {
    display: "flex",
    minHeight: 0,
    width: "100%",
    flexDirection: "column",
  },
  head: {
    display: "flex",
    alignItems: "center",
    gap: space.s10,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s16,
    paddingBlock: space.s12,
  },
  who: { minWidth: 0, flex: 1 },
  name: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  meta: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  score: {
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.strong,
  },
  scroll: {
    minHeight: 0,
    overflow: "auto",
    paddingInline: space.s16,
    paddingBlock: space.s12,
  },
  foot: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s8,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s10,
  },
});
