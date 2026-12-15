import * as stylex from "@stylexjs/stylex";
import { automationBriefFor, briefPrStatus } from "../lib/automation-brief";
import { BASE_PATH } from "../lib/base";
import type { UnifiedSession } from "../lib/types";
import { renderMarkdown } from "../lib/markdown";
import { markdownStyles } from "../lib/markdown-classes";
import { warmAgo } from "../lib/time";
import { Card } from "../ui/card";
import { Dot } from "../ui/status";
import {
  color,
  corner,
  geometry,
  leading,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { IconRobot } from "./icons";
import { MarkdownBody, useMarkdownRepo } from "./MarkdownBody";
import { useCurrentUser } from "./UserPicker";
import { WalkthroughMedia } from "./WalkthroughCard";

/**
 * Closes an automation run's chat with what it is about: which automation
 * made it and when, the plain summary its walkthrough opens with, the
 * before/after, and where its PR stands for you. A run reaches people through
 * Needs review, and they have not followed its work, so the chat says what it
 * is before they read the agent's log. It sits at the end, where opening the
 * session lands. Merging stays with the PR pills above the composer.
 * Renders nothing for any other session.
 */
export function AutomationBrief({ session }: { session: UnifiedSession }) {
  const repo = useMarkdownRepo();
  const currentUser = useCurrentUser();
  const brief = automationBriefFor(session, currentUser, BASE_PATH);
  if (!brief) return null;
  const { pr, walkthrough } = brief;
  const hasMedia = !!(walkthrough?.video || walkthrough?.shots?.length);
  return (
    <Card
      as="section"
      aria-label={`About this ${brief.automation} run`}
      xstyle={styles.card}
    >
      <div {...stylex.props(styles.source)}>
        <IconRobot size={20} className={stylex.props(styles.glyph).className} />
        <a href={brief.href} {...stylex.props(styles.link, styles.name)}>
          {brief.automation}
        </a>
        <span {...stylex.props(styles.faint)}>·</span>
        <span {...stylex.props(styles.faint)}>{warmAgo(brief.ranAt)}</span>
      </div>

      {brief.lead ? (
        <MarkdownBody
          html={renderMarkdown(brief.lead, { repo })}
          markdown={{ repo }}
          // `markdown` is the hook base-markdown.css styles it by.
          className={`markdown ${stylex.props(markdownStyles.root, styles.lead).className}`}
        />
      ) : (
        pr?.title && <p {...stylex.props(styles.lead)}>{pr.title}</p>
      )}

      {walkthrough && hasMedia && (
        <div {...stylex.props(styles.media)}>
          <WalkthroughMedia walkthrough={walkthrough} />
        </div>
      )}

      {pr && (
        <div {...stylex.props(styles.status)}>
          {pr.waitingOnYou && <Dot tone="accent" size="sm" />}
          <span {...stylex.props(pr.waitingOnYou && styles.waiting)}>
            {briefPrStatus(pr)}
          </span>
          <span {...stylex.props(styles.faint)}>·</span>
          {pr.url ? (
            <a
              href={pr.url}
              target="_blank"
              rel="noreferrer"
              {...stylex.props(styles.link)}
            >
              #{pr.number}
            </a>
          ) : (
            <span>#{pr.number}</span>
          )}
        </div>
      )}
    </Card>
  );
}

const styles = stylex.create({
  card: {
    marginInline: "auto",
    marginTop: space.s8,
    marginBottom: space.s24,
    width: "100%",
    maxWidth: geometry.sessionColumn,
    padding: space.s16,
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
  },
  source: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    minWidth: 0,
    fontSize: text.label,
    lineHeight: leading.box20,
    color: color.dim,
  },
  glyph: { flexShrink: 0, color: color.faint },
  name: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: weight.medium,
  },
  faint: { flexShrink: 0, color: color.faint },
  lead: {
    margin: 0,
    fontSize: text.body,
    lineHeight: leading.relaxed,
    textWrap: "pretty",
    overflowWrap: "anywhere",
    color: color.fg,
  },
  media: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
  },
  status: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    lineHeight: leading.box20,
    color: color.dim,
  },
  waiting: { fontWeight: weight.medium, color: color.fg },
  link: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    textDecorationLine: "none",
    transitionProperty: "color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
});
