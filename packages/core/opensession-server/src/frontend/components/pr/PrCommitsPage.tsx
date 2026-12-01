import { useState } from "react";
import { relativeTime } from "../../lib/api/request";
import { prCommitDays } from "../../lib/pr-commit-days";
import type { Provider } from "../../lib/provider";
import type { PrCommit, PrDetails } from "../../lib/types";
import { Button } from "../../ui/button";
import { Tooltip } from "../../ui/tooltip";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../../ui/dialog-styles";
import { sx } from "../../ui/sx";
import {
  color,
  corner,
  font,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { IconArrowUpRight, IconDotsHorizontal } from "../icons";
import { UserAvatar } from "../UserAvatar";
import { CopyTextButton } from "./CopyTextButton";
import { CommitIcon } from "./PrViews";

/**
 * A pull request's Commits tab, in GitHub's shape: the commits by day, each
 * a row with its headline, who wrote it and when, and its short sha.
 */
export function PrCommitsPage({
  pr,
  provider,
  commitNotes,
}: {
  pr: PrDetails;
  provider: Provider;
  /** The host keeps git notes on commits (code.storage). */
  commitNotes?: boolean;
}) {
  const days = prCommitDays(pr.commits ?? []);
  return (
    <main {...stylex.props(styles.main)}>
      <div
        {...stylex.props(
          styles.column,
          // An undated list sits right under the tabs, whose edge is its own.
          (!!days[0]?.label || days.length === 0) && styles.columnTop,
        )}
      >
        {days.length === 0 && (
          <p {...sx(styles.empty, SELECTABLE)}>No commits yet.</p>
        )}
        {days.map((day) => (
          <section key={day.label || "undated"} {...stylex.props(styles.day)}>
            {/* Undated commits need no heading: "Commits" would only repeat
                the tab above. */}
            {day.label && (
              <h2 {...sx(styles.dayLabel, SELECTABLE)}>
                <span {...stylex.props(styles.dayGlyph)}>
                  <CommitIcon />
                </span>
                Commits on {day.label}
              </h2>
            )}
            <ol {...stylex.props(styles.list, !!day.label && styles.listTop)}>
              {day.commits.map((commit) => (
                <CommitRow
                  key={commit.oid}
                  commit={commit}
                  pr={pr}
                  provider={provider}
                  commitNotes={commitNotes}
                />
              ))}
            </ol>
          </section>
        ))}
      </div>
    </main>
  );
}

function CommitRow({
  commit,
  pr,
  provider,
  commitNotes,
}: {
  commit: PrCommit;
  pr: PrDetails;
  provider: Provider;
  commitNotes?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const body = commit.messageBody?.trim();
  const href =
    provider.key === "github" && pr.url
      ? `${pr.url}/commits/${commit.oid}`
      : undefined;
  return (
    <li {...stylex.props(styles.row)}>
      <div {...stylex.props(styles.grow)}>
        <div {...stylex.props(styles.headlineLine)}>
          {href ? (
            <a
              {...stylex.props(styles.headline, styles.headlineLink)}
              href={href}
              target="_blank"
              rel="noopener"
              title={commit.messageHeadline}
            >
              {commit.messageHeadline}
            </a>
          ) : (
            <span
              {...stylex.props(styles.headline)}
              title={commit.messageHeadline}
            >
              {commit.messageHeadline}
            </span>
          )}
          {body && (
            <Button
              variant="quiet"
              size="sm"
              aria-expanded={open}
              aria-label={open ? "Hide description" : "Show description"}
              icon={<IconDotsHorizontal size={20} aria-hidden />}
              onClick={() => setOpen(!open)}
            />
          )}
        </div>
        {open && body && <pre {...stylex.props(styles.body)}>{body}</pre>}
        {commitNotes &&
          commit.notes?.map((note) => (
            <p {...sx(styles.note, SELECTABLE)} key={note.ref}>
              {note.text}
            </p>
          ))}
        <div {...stylex.props(styles.byline)}>
          <UserAvatar
            name={commit.author || "Unknown"}
            login={provider.key === "github" ? commit.author : null}
            size={16}
            edge={false}
          />
          <span {...stylex.props(styles.author)}>
            {commit.author || "Unknown"}
          </span>
          {commit.authoredDate && (
            <time
              dateTime={commit.authoredDate}
              title={new Date(commit.authoredDate).toLocaleString()}
            >
              committed {relativeTime(commit.authoredDate)}
            </time>
          )}
        </div>
      </div>
      <div {...stylex.props(styles.tools)}>
        <code {...stylex.props(styles.sha)}>{commit.oid.slice(0, 7)}</code>
        <CopyTextButton text={commit.oid} label="Copy full sha" />
        {href && (
          <Tooltip label={`Open on ${provider.name}`}>
            <Button
              variant="quiet"
              size="sm"
              aria-label={`Open commit ${commit.oid.slice(0, 7)} on ${provider.name}`}
              icon={<IconArrowUpRight size={20} />}
              render={<a href={href} target="_blank" rel="noopener" />}
            />
          </Tooltip>
        )}
      </div>
    </li>
  );
}

const styles = stylex.create({
  main: {
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    backgroundColor: color.page,
  },
  column: {
    display: "flex",
    width: "100%",
    flexDirection: "column",
    gap: space.s24,
    paddingTop: 0,
    paddingBottom: space.s24,
  },
  columnTop: { paddingTop: space.s24 },
  empty: {
    margin: 0,
    paddingBlock: space.s40,
    textAlign: "center",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  day: { display: "flex", flexDirection: "column", gap: space.s8 },
  dayLabel: {
    margin: 0,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s24,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  dayGlyph: { display: "inline-flex", color: color.faint },
  list: {
    margin: 0,
    listStyle: "none",
    overflow: "hidden",
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    padding: 0,
  },
  listTop: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.divider,
  },
  /** A commit; the rule between two is its own top edge. */
  row: {
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s12,
    paddingInline: space.s24,
    paddingBlock: space.s12,
    borderTopStyle: "solid",
    borderTopWidth: { default: stroke.hairline, ":first-child": 0 },
    borderTopColor: color.divider,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  grow: { minWidth: 0, flex: 1 },
  headlineLine: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
  },
  headline: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  headlineLink: {
    textDecorationLine: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
    color: {
      default: color.fg,
      ":hover": { default: color.fg, [media.hover]: color.link },
    },
  },
  body: {
    margin: 0,
    marginTop: space.s8,
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  note: {
    margin: 0,
    marginTop: space.s6,
    whiteSpace: "pre-wrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  byline: {
    marginTop: space.s4,
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  author: { fontWeight: weight.strong, color: color.fg },
  tools: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
  sha: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s4,
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
});
