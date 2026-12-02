import type { PrTone } from "../../lib/pr-refs";
import * as stylex from "@stylexjs/stylex";
import { PR_STATE_INK } from "../../lib/pr-tone-classes";
import type { PrDetails } from "../../lib/types";
import { Button } from "../../ui/button";
import { Tooltip } from "../../ui/tooltip";
import { IconSidebarRight } from "../icons";
import { PrStateIcon } from "./PrStateIcon";

/**
 * The new layout's side panel button while the session has a PR: the PR's
 * state glyph and number beside the panel glyph, one control. It opens the
 * summary card or the docked panel (lib/workspace-summary-open), whose top
 * band says where the PR stands and carries its action, so it needs no hover
 * card of its own.
 */
export function PrSurfaceButton({
  pr,
  tone,
  label,
  pressed,
  onToggle,
}: {
  /** Only what the button draws, so the session list's ref of the PR can
   *  stand in while its details load. */
  pr: Pick<PrDetails, "number" | "state" | "isDraft">;
  tone: PrTone;
  /** The headline, as the strip would say it ("Ready to merge"). */
  label: string;
  /** The card is up. */
  pressed: boolean;
  onToggle: () => void;
}) {
  return (
    <Tooltip label={`#${pr.number} · ${label}`}>
      <Button
        variant="ghost"
        size="md"
        iconTone="full"
        icon={
          // `flex`, not an inline span: inline, the glyph rests on the
          // line's baseline and sits ~2px above the label's center.
          <span {...stylex.props(styles.glyph, PR_STATE_INK[tone])}>
            <PrStateIcon state={pr.state} isDraft={pr.isDraft} size={14} />
          </span>
        }
        trailing={<IconSidebarRight size={22} />}
        aria-pressed={pressed}
        aria-label={`Pull request #${pr.number}: ${label}. Toggle side panel`}
        onClick={onToggle}
      >
        {`#${pr.number}`}
      </Button>
    </Tooltip>
  );
}

const styles = stylex.create({
  glyph: { display: "flex" },
});
