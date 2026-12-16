import { useEffect, useId, useRef, useState } from "react";
import { markdownStyles } from "../../lib/markdown-classes";
import { useIsPhone } from "../../hooks/useIsPhone";
import { Button } from "../../ui/button";
import * as stylex from "@stylexjs/stylex";
import { prScale } from "../../lib/prs.stylex";
import { appBodyMarker } from "../../ui/markers.stylex";
import { sx } from "../../ui/sx";
import {
  color,
  corner,
  geometry,
  leading,
  media,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../../ui/tokens.stylex";
import { relativeTime } from "../../lib/api/request";
import { renderPrCommentMarkdown } from "../../lib/markdown";
import { formatPrCommentPrompt, stripHtmlComments } from "../../lib/pr-prompts";
import { avatarUrl, type Provider } from "../../lib/provider";
import type { PrComment, PrDetails } from "../../lib/types";

function PrAvatar({ login, provider }: { login: string; provider: Provider }) {
  const src = avatarUrl(login, provider, 56);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  return (
    <span {...stylex.props(styles.avatar)} aria-hidden>
      {src && failedSrc !== src ? (
        <img
          {...stylex.props(styles.avatarImg)}
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        login.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

/** The Comments heading, which the merge box's Comments readout scrolls to. */
export const PR_COMMENTS_HEADING_ID = "pr-overview-comments";

function PrDescriptionCard({ descriptionHtml }: { descriptionHtml: string }) {
  const isPhone = useIsPhone();
  const bodyId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const body = bodyRef.current;
    const preview = previewRef.current;
    if (!isPhone || !body || !preview) return;
    const measure = () => {
      // Keep measuring the full markdown, not a truncated HTML/string preview.
      if (!expanded) setOverflows(body.scrollHeight > preview.clientHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    observer.observe(preview);
    return () => observer.disconnect();
  }, [isPhone, descriptionHtml, expanded]);

  if (!descriptionHtml)
    return (
      <div {...stylex.props(styles.emptyCard)}>
        This pull request has no description.
      </div>
    );
  return (
    <article {...stylex.props(styles.card, styles.descriptionCard)}>
      {/* The identity block above already names the author at both widths,
          so the description carries no byline of its own. On a phone it reads
          as a section of the page rather than a card. */}
      <h2 {...stylex.props(styles.phoneHeading)}>Description</h2>
      <div
        id={bodyId}
        ref={previewRef}
        {...stylex.props(!expanded && styles.preview)}
        // A keyboard user reaching a link below the preview must see it.
        onFocusCapture={() => setExpanded(true)}
      >
        <div
          ref={bodyRef}
          // `markdown` is the container's hook (selection, child trim).
          {...sx(
            [markdownStyles.root, styles.prose, styles.descriptionProse],
            "markdown",
          )}
          dangerouslySetInnerHTML={{ __html: descriptionHtml }}
        />
      </div>
      {isPhone && overflows && (
        <div {...stylex.props(styles.more)}>
          <Button
            variant="ghost"
            aria-controls={bodyId}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "Show less" : "Show more"}
          </Button>
        </div>
      )}
    </article>
  );
}

/**
 * The Overview page's main column: the description, then the conversation.
 * The page's identity header names the author, so the description is the
 * body alone, as on GitHub.
 *
 * It carries no heading of its own — the page tab above it already says where
 * you are, and a second "Conversation" title only pushed the description down.
 */
export function ConversationView({
  descriptionHtml,
  comments,
  provider,
  repo,
  pr,
  onAddToInput,
}: {
  descriptionHtml: string;
  comments: PrComment[];
  provider: Provider;
  /** The repo a bare `#5528` in a comment refers to (see markdown.ts). */
  repo?: string;
  pr?: PrDetails;
  /** Append one comment to the session's composer draft. */
  onAddToInput?: (text: string) => void;
}) {
  return (
    /* `w-full` is load-bearing, not belt-and-braces: this column is a flex item
       and `mx-auto` (an auto cross-axis margin) opts it out of stretching, so
       without it the box sizes to its content and `max-w` becomes a fixed 760px
       that a phone can't fit. */
    <div {...stylex.props(styles.column)}>
      <PrDescriptionCard key={pr?.url} descriptionHtml={descriptionHtml} />

      {comments.length > 0 && (
        <h2
          id={PR_COMMENTS_HEADING_ID}
          {...stylex.props(styles.commentsHeading)}
        >
          Comments{" "}
          <span {...stylex.props(styles.count)}>{comments.length}</span>
        </h2>
      )}
      {comments.length === 0 ? (
        <div {...stylex.props(styles.emptyCard, styles.emptyComments)}>
          No comments yet.
        </div>
      ) : (
        comments.map((comment, index) => {
          const body = stripHtmlComments(comment.body);
          const timestamp = comment.createdAt
            ? new Date(comment.createdAt).toLocaleString()
            : null;
          const age = comment.createdAt
            ? relativeTime(comment.createdAt)
            : null;
          return (
            <article
              /* A grid item's automatic minimum size is its min-content
                 width, so a wide comment (a deploy table, a long path) would
                 otherwise stretch the track past the viewport. */
              {...stylex.props(styles.card, styles.commentCard)}
              key={`${comment.url || comment.createdAt || index}`}
            >
              <div {...stylex.props(styles.commentHead)}>
                <PrAvatar
                  login={comment.author || "Unknown"}
                  provider={provider}
                />
                <div {...stylex.props(styles.grow)}>
                  <div {...stylex.props(styles.author)}>
                    {comment.author || "Unknown"}
                  </div>
                  {age && (
                    <time
                      {...stylex.props(styles.age)}
                      dateTime={comment.createdAt}
                      title={timestamp ?? undefined}
                    >
                      {age}
                    </time>
                  )}
                </div>
                {onAddToInput && pr && (
                  <Button
                    size="sm"
                    variant="quiet"
                    onClick={() =>
                      onAddToInput(formatPrCommentPrompt(comment, pr))
                    }
                  >
                    Add to session
                  </Button>
                )}
                {comment.url && (
                  <a
                    {...stylex.props(styles.out)}
                    href={comment.url}
                    target="_blank"
                    rel="noopener"
                  >
                    Open on GitHub
                  </a>
                )}
              </div>
              <div
                {...sx(
                  [markdownStyles.root, styles.prose, styles.commentProse],
                  "markdown",
                )}
                dangerouslySetInnerHTML={{
                  __html: renderPrCommentMarkdown(body, { repo }),
                }}
              />
            </article>
          );
        })
      )}
    </div>
  );
}

export function CommitIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden
    >
      <path d="M11.5 7.25a3.5 3.5 0 0 0-6.92 0H1.75a.75.75 0 0 0 0 1.5h2.83a3.5 3.5 0 0 0 6.92 0h2.75a.75.75 0 0 0 0-1.5H11.5ZM8 10a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z" />
    </svg>
  );
}

/** The new layout's Review is a tab of the workspace: the description and
 *  comments run as sections of the page between rules, not as cards. */
// (StyleX compiles `stylex.when.ancestor` only inline, so each key below
// spells out the new-layout condition.)

const styles = stylex.create({
  avatar: {
    display: "flex",
    width: prScale.reviewerFace,
    height: prScale.reviewerFace,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.pill,
    backgroundColor: color.active,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.fg,
  },
  avatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: radius.pill,
    objectFit: "cover",
    outlineStyle: "solid",
    outlineWidth: stroke.hairline,
    outlineOffset: prScale.insetHairline,
    outlineColor: color.divider,
  },
  emptyCard: {
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    borderStyle: "dashed",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    paddingInline: space.s16,
    paddingBlock: space.s40,
    textAlign: "center",
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.faint,
  },
  emptyComments: {
    borderRadius: {
      default: radius.card,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    borderStyle: {
      default: "dashed",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "solid",
    },
    borderWidth: {
      default: stroke.hairline,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    borderTopWidth: {
      default: stroke.hairline,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        stroke.hairline,
    },
    borderColor: {
      default: color.line,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        color.divider,
    },
    paddingInline: {
      default: space.s16,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    paddingBlock: {
      default: space.s40,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        space.s24,
    },
    textAlign: {
      default: "center",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "left",
    },
  },
  card: {
    minWidth: 0,
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: tint.line60,
    backgroundColor: color.page,
    boxShadow: shadow.sm,
  },
  /** On a phone the description reads as a section of the page. */
  descriptionCard: {
    borderRadius: {
      default: radius.card,
      [media.phone]: 0,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    borderWidth: {
      default: stroke.hairline,
      [media.phone]: 0,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    backgroundColor: {
      default: color.page,
      [media.phone]: color.transparent,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        color.transparent,
    },
    boxShadow: {
      default: shadow.sm,
      [media.phone]: "none",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
    },
  },
  commentCard: {
    borderRadius: {
      default: radius.card,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    borderWidth: {
      default: stroke.hairline,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    borderTopWidth: {
      default: stroke.hairline,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        stroke.hairline,
    },
    borderColor: {
      default: tint.line60,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        color.divider,
    },
    backgroundColor: {
      default: color.page,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        color.transparent,
    },
    boxShadow: {
      default: shadow.sm,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
    },
  },
  phoneHeading: {
    margin: 0,
    display: { default: "none", [media.phone]: "block" },
    paddingInline: space.s4,
    fontSize: text.body,
    fontWeight: weight.strong,
    color: color.fg,
  },
  preview: {
    maxHeight: { default: null, [media.phone]: prScale.descriptionPreview },
    overflow: { default: null, [media.phone]: "hidden" },
  },
  prose: {
    paddingInline: space.s16,
    paddingBlock: space.s16,
    fontSize: text.body,
    lineHeight: leading.relaxed,
    color: {
      default: color.dim,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: color.fg,
    },
  },
  descriptionProse: {
    paddingInline: {
      default: space.s16,
      [media.phone]: space.s4,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    paddingTop: {
      default: space.s16,
      [media.phone]: space.s8,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    paddingBottom: { default: space.s16, [media.phone]: space.s8 },
    color: {
      default: color.dim,
      [media.phone]: color.fg,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: color.fg,
    },
  },
  commentProse: {
    paddingLeft: {
      default: space.s16,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        space.s40,
    },
    paddingRight: {
      default: space.s16,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    paddingTop: {
      default: space.s16,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: space.s8,
    },
  },
  more: {
    paddingInline: { default: space.s16, [media.phone]: 0 },
    paddingBottom: space.s12,
  },
  /** `width: 100%` is load-bearing: this column is a flex item and its auto
   *  margins opt it out of stretching, so without it the box sizes to its
   *  content and the max width becomes a fixed 760px a phone can't fit. */
  column: {
    marginInline: {
      default: "auto",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    display: "flex",
    width: "100%",
    minWidth: 0,
    maxWidth: {
      default: geometry.pageNarrow,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
    },
    flexDirection: "column",
    gap: space.s16,
  },
  commentsHeading: {
    margin: 0,
    scrollMarginTop: space.s16,
    paddingInline: space.s4,
    paddingTop: space.s8,
    fontSize: text.body,
    fontWeight: weight.strong,
    color: color.fg,
  },
  count: {
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  commentHead: {
    display: "flex",
    alignItems: "center",
    gap: {
      default: space.s8,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        space.s12,
    },
    borderBottomStyle: "solid",
    borderBottomWidth: {
      default: stroke.hairline,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    borderBottomColor: color.divider,
    paddingInline: {
      default: space.s16,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
    paddingTop: {
      default: space.s12,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]:
        space.s16,
    },
    paddingBottom: {
      default: space.s12,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: 0,
    },
  },
  grow: { minWidth: 0, flex: 1 },
  author: {
    fontSize: text.label,
    lineHeight: leading.small,
    fontWeight: weight.strong,
    color: color.fg,
  },
  age: {
    display: "block",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  out: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    textDecorationLine: "none",
    color: {
      default: color.faint,
      ":hover": { default: color.faint, [media.hover]: color.fg },
    },
  },
});
