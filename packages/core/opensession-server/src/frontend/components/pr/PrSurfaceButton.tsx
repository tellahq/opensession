import type { PrTone } from "../../lib/pr-refs";
import * as stylex from "@stylexjs/stylex";
import { PR_STATE_INK } from "../../lib/pr-tone-classes";
import { opacity } from "../../ui/tokens.stylex";
import { Button } from "../../ui/button";
import { Tooltip } from "../../ui/tooltip";
import { IconSidebarRight } from "../icons";
import { PrStateIcon } from "./PrStateIcon";

/**
 * The new layout's side panel button while the session has PRs: the PR's
 * state glyph and number beside the panel glyph, one control. The session's
 * other PRs (stack layers, attached repos, linked PRs) ride in the same pill
 * as a dimmer `+N` rather than a chip of their own: the panel it opens lists
 * every one of them. It opens the summary card or the docked panel
 * (lib/workspace-summary-open), whose top band says where the PRs stand and
 * carries their action, so it needs no hover card of its own.
 */
export function PrSurfaceButton({
  number,
  state,
  isDraft,
  more = 0,
  tone,
  label,
  pressed,
  onToggle,
}: {
  /** The session's own PR. Without one the pill counts the others. */
  number?: number;
  /** Glyph state: the own PR's, or the series' when there is none. */
  state: string;
  isDraft?: boolean;
  /** The session's other PRs. */
  more?: number;
  tone: PrTone;
  /** The headline, as the strip would say it ("Ready to merge"). */
  label: string;
  /** The card is up. */
  pressed: boolean;
  onToggle: () => void;
}) {
  const head = number ? `#${number}` : `${more} PR${more === 1 ? "" : "s"}`;
  const extra = number && more > 0 ? `+${more}` : null;
  const named = extra ? `${head} and ${more} more` : head;
  return (
    <Tooltip label={`${named} · ${label}`}>
      <Button
        variant="ghost"
        size="md"
        iconTone="full"
        icon={
          // `flex`, not an inline span: inline, the glyph rests on the
          // line's baseline and sits ~2px above the label's center.
          <span {...stylex.props(styles.glyph, PR_STATE_INK[tone])}>
            <PrStateIcon state={state} isDraft={isDraft} size={14} />
          </span>
        }
        trailing={<IconSidebarRight size={22} />}
        aria-pressed={pressed}
        aria-label={`Pull requests ${named}: ${label}. Toggle side panel`}
        onClick={onToggle}
      >
        {/* A plain string keeps the Button's cap-height label trim. With
            `+N` the two are flex items, so the Button's own gap is their
            spacing and `+N` needs no margin of its own. */}
        {extra ? (
          <>
            {head}
            <span {...stylex.props(styles.more)}>{extra}</span>
          </>
        ) : (
          head
        )}
      </Button>
    </Tooltip>
  );
}

const styles = stylex.create({
  glyph: { display: "flex" },
  // The other PRs read as part of the number, one step back.
  more: {
    fontVariantNumeric: "tabular-nums",
    opacity: opacity.quiet,
  },
});
