import type React from "react";
import type { PrTone } from "../../lib/pr-refs";
import * as stylex from "@stylexjs/stylex";
import { PR_STATE_INK } from "../../lib/pr-tone-classes";
import { prScale } from "../../lib/prs.stylex";
import {
  color,
  geometry,
  leading,
  media,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { providerFromUrl } from "../../lib/provider";
import type { PrDetails } from "../../lib/types";
import { Button } from "../../ui/button";
import { Popover } from "../../ui/popover";
import { IconArrowUpRight } from "../icons";
import { PrStateIcon } from "./PrStateIcon";
import { prBodyExcerpt } from "../../lib/pr-body-excerpt";
import { InlineAlert } from "../../ui/state";

/**
 * The session's PR in the new layout's window row: a state glyph and the
 * number, nothing else. The bar stays quiet; the title, where the PR stands
 * and its next step (Merge, Archive once it landed) wait in the hover card.
 */
export function PrHeadChip({
  pr,
  tone,
  label,
  action,
  error,
  onOpenPrTab,
}: {
  pr: PrDetails;
  tone: PrTone;
  /** The headline, as the strip would say it ("Ready to merge"). */
  label: string;
  /** The primary action, shown in the card's footer. */
  action?: React.ReactNode;
  error?: string | null;
  onOpenPrTab?: () => void;
}) {
  const excerpt = prBodyExcerpt(pr.body);
  const provider = providerFromUrl(pr.url);
  const stateGlyph = (
    <span {...stylex.props(styles.inline, PR_STATE_INK[tone])}>
      <PrStateIcon state={pr.state} isDraft={pr.isDraft} size={14} />
    </span>
  );
  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={200}
        closeDelay={120}
        render={
          <Button
            variant="ghost"
            icon={stateGlyph}
            iconTone="full"
            onClick={onOpenPrTab}
            aria-label={`Pull request #${pr.number}: ${label}`}
          />
        }
      >
        {`#${pr.number}`}
      </Popover.Trigger>
      <Popover.Popup
        side="bottom"
        align="end"
        sideOffset={6}
        xstyle={styles.popup}
      >
        <div {...stylex.props(styles.top)}>
          <span {...stylex.props(styles.glyph, PR_STATE_INK[tone])}>
            <PrStateIcon state={pr.state} isDraft={pr.isDraft} />
          </span>
          <div {...stylex.props(styles.body)}>
            <div {...stylex.props(styles.titleLine)}>
              <span {...stylex.props(styles.title)}>{pr.title}</span>{" "}
              <span {...stylex.props(styles.number)}>#{pr.number}</span>
            </div>
            <div {...stylex.props(styles.meta)}>
              {excerpt && (
                <>
                  <span {...stylex.props(styles.excerpt)}>{excerpt}</span>
                  <span {...stylex.props(styles.dot)}>·</span>
                </>
              )}
              <span {...stylex.props(styles.state, PR_STATE_INK[tone])}>
                {label}
              </span>
            </div>
            {error && (
              <InlineAlert appearance="plain" xstyle={styles.error}>
                <span {...stylex.props(styles.clamp)}>{error}</span>
              </InlineAlert>
            )}
          </div>
        </div>
        <div {...stylex.props(styles.foot)}>
          <a
            href={pr.url}
            target="_blank"
            rel="noopener noreferrer"
            {...stylex.props(styles.out)}
          >
            Open on {provider.name}
            <IconArrowUpRight dense size={14} aria-hidden />
          </a>
          {action && <span {...stylex.props(styles.action)}>{action}</span>}
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}

const styles = stylex.create({
  inline: { display: "inline-flex" },
  popup: {
    width: prScale.headCardWidth,
    paddingInline: space.s12,
    paddingTop: space.s10,
    paddingBottom: space.s12,
  },
  top: {
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s8,
  },
  glyph: {
    marginTop: geometry.hairline,
    display: "inline-flex",
    flexShrink: 0,
  },
  body: { minWidth: 0, flex: 1 },
  titleLine: { fontSize: text.label, lineHeight: leading.snug },
  title: { fontWeight: weight.strong, color: color.fg },
  number: { color: color.faint, fontVariantNumeric: "tabular-nums" },
  meta: {
    marginTop: space.s2,
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  excerpt: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.dim,
  },
  dot: { flexShrink: 0, color: color.faint },
  state: { flexShrink: 0, fontWeight: weight.medium },
  error: { marginTop: space.s4 },
  clamp: {
    display: "-webkit-box",
    overflow: "hidden",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
  },
  foot: {
    marginTop: space.s12,
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    paddingLeft: space.s24,
  },
  out: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    textDecorationLine: "none",
    color: {
      default: color.dim,
      ":hover": { default: color.dim, [media.hover]: color.fg },
    },
  },
  action: { marginLeft: "auto", display: "flex", flexShrink: 0 },
});
