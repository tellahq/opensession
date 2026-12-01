import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { PR_STATE_INK } from "../../lib/pr-tone-classes";
import { prScale } from "../../lib/prs.stylex";
import {
  color,
  font,
  leading,
  media,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import type { PrTone } from "../../lib/pr-refs";
import { stackLayersTopFirst } from "../../lib/pr-stack";
import { prPath } from "../../lib/share-link";
import type { PrDetails, PrStackLayer } from "../../lib/types";
import { Button } from "../../ui/button";
import { Popover } from "../../ui/popover";
import { IconArrowUpRight, IconStack } from "../icons";
import { StackNode, StackRail } from "./StackRail";

/**
 * The stack, from the status strip: a chip reading `position/size` that opens
 * the whole stack on hover or click.
 *
 * The review panel already has a stack map (pr/Stack.tsx), but the strip is
 * where a person decides whether to merge — and merging a layer takes every
 * layer under it along, so the strip has to be able to show what "every layer
 * under it" actually is without leaving the session. Rows are drawn top-first
 * with the trunk as the last node, the way github.com draws a stack.
 */

/* The rail and its nodes live in ./StackRail so this component stays focused
   on the popup and its navigation rows. */

function StackRow({
  layer,
  current,
  first,
  repo,
  onOpenPr,
  onNavigate,
}: {
  layer: PrStackLayer;
  current: boolean;
  first: boolean;
  repo?: string;
  onOpenPr?: (repo: string, branch: string) => void;
  onNavigate: () => void;
}) {
  // Layers open in this session's review panel, not on github.com — the arrow
  // on the right is the way out. Falls back to the GitHub URL when the repo id
  // is unknown, so a row is never a dead end.
  const inApp = repo ? prPath(repo, layer.headRefName) : null;
  // "You are here" is painted as a wash, not a surface: bg-surface is an
  // absolute colour and lands *lighter* than the popup's panel in light mode.
  return (
    <li
      {...stylex.props(styles.row, current ? styles.current : styles.hoverable)}
    >
      <StackRail first={first}>
        <StackNode state={layer.state} isDraft={layer.isDraft} />
      </StackRail>
      <a
        {...stylex.props(styles.link)}
        href={inApp || layer.url}
        {...(inApp ? {} : { target: "_blank", rel: "noopener" })}
        aria-current={current ? "true" : undefined}
        onClick={(e) => {
          // Modified clicks keep native new-tab behavior.
          if (e.metaKey || e.ctrlKey || e.shiftKey) return;
          onNavigate();
          if (!inApp || !onOpenPr) return;
          e.preventDefault();
          onOpenPr(repo!, layer.headRefName);
        }}
      >
        <span
          {...stylex.props(
            styles.line,
            styles.title,
            current && styles.titleCurrent,
          )}
        >
          {layer.title}
        </span>
        <span {...stylex.props(styles.line, styles.meta)}>
          #{layer.number} · {layer.headRefName}
        </span>
      </a>
      <Button
        variant="quiet"
        size="sm"
        icon={<IconArrowUpRight size={20} />}
        xstyle={styles.center}
        render={<a href={layer.url} target="_blank" rel="noopener" />}
        aria-label={`Open #${layer.number} on GitHub`}
      />
    </li>
  );
}

export function PrStackChip({
  pr,
  tone,
  headline,
  repo,
  onOpenPr,
}: {
  pr: PrDetails;
  tone: PrTone;
  /** The strip's own headline, repeated as the popup's title so the popup
   *  says what merging the stack would mean, not just what is in it. */
  headline: string;
  /** Registered repo id, for in-app links to the other layers. */
  repo?: string;
  onOpenPr?: (repo: string, branch: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const stack = pr.stack;
  if (!stack) return null;
  const layers = stackLayersTopFirst(stack);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        openOnHover
        delay={200}
        closeDelay={120}
        render={
          <Button
            icon={<IconStack size={20} />}
            aria-label={`Stack #${stack.number}: layer ${stack.position} of ${stack.size}`}
          />
        }
      >
        {`${stack.position}/${stack.size}`}
      </Popover.Trigger>
      <Popover.Popup
        side="bottom"
        align="start"
        sideOffset={6}
        xstyle={styles.popup}
      >
        {/* The strip's headline, in the strip's tone: the popup opens under a
				    green chip and has to keep saying what the green means. */}
        <div {...stylex.props(styles.headline, PR_STATE_INK[tone])}>
          {headline}
        </div>
        <ul {...stylex.props(styles.list)}>
          {layers.map((layer, i) => (
            <StackRow
              key={layer.number}
              layer={layer}
              current={layer.number === pr.number}
              first={i === 0}
              repo={repo}
              onOpenPr={onOpenPr}
              onNavigate={() => setOpen(false)}
            />
          ))}
          {/* The trunk: not a layer, just where the bottom one lands. */}
          <li {...stylex.props(styles.row, styles.trunk)}>
            <StackRail last>
              <StackNode />
            </StackRail>
            <span {...stylex.props(styles.trunkName)}>{stack.baseRefName}</span>
          </li>
        </ul>
      </Popover.Popup>
    </Popover.Root>
  );
}

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  row: {
    display: "flex",
    alignItems: "stretch",
    gap: space.s10,
    paddingRight: space.s6,
    paddingLeft: space.s12,
  },
  // "You are here" is a wash, not a surface: an absolute colour lands
  // lighter than the popup's panel in light mode.
  current: { backgroundColor: color.hover },
  hoverable: {
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  trunk: { paddingBlock: space.s8 },
  link: {
    minWidth: 0,
    flex: 1,
    paddingBlock: space.s8,
    textDecorationLine: "none",
  },
  line: { display: "block", ...truncate, lineHeight: leading.snug },
  title: { fontSize: text.label, fontWeight: weight.medium, color: color.fg },
  titleCurrent: { fontWeight: weight.strong },
  meta: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  center: { alignSelf: "center" },
  popup: {
    display: "flex",
    maxHeight: prScale.stackPopupHeight,
    width: prScale.stackPopupWidth,
    flexDirection: "column",
    overflow: "hidden",
    padding: 0,
  },
  headline: {
    flexShrink: 0,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    paddingInline: space.s12,
    paddingBlock: space.s10,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
  },
  list: {
    margin: 0,
    display: "flex",
    listStyle: "none",
    flexDirection: "column",
    overflowY: "auto",
    padding: 0,
  },
  trunkName: {
    minWidth: 0,
    flex: 1,
    ...truncate,
    fontFamily: font.mono,
    fontSize: text.label,
    color: color.faint,
  },
});
