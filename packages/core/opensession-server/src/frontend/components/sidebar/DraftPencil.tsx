import * as stylex from "@stylexjs/stylex";
import { draftPreview } from "../../lib/draft-preview";
import { loadDraft } from "../../lib/drafts";
import { sidebarStyles } from "../../lib/sidebar-classes";
import { opacity, space, weight } from "../../ui/tokens.stylex";
import { Tooltip } from "../../ui/tooltip";
import { IconPencil } from "../icons";

const styles = stylex.create({
  label: {
    display: "flex",
    maxWidth: "100%",
    minWidth: 0,
    alignItems: "baseline",
  },
  labelHead: { flexShrink: 0, fontWeight: weight.strong },
  labelText: {
    marginLeft: space.s4,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  shrink0: { flexShrink: 0 },
  attachments: { flexShrink: 0, whiteSpace: "pre", opacity: opacity.quiet },
  offsetGap: { marginLeft: space.s6 },
  offsetAuto: { marginLeft: "auto" },
});

/** What the draft says, so hovering the pencil answers "what did I leave
 *  here?" without opening the session. */
export function DraftTooltipLabel({ draftKey }: { draftKey: string }) {
  const { text, attachments } = draftPreview(loadDraft(draftKey));
  // One line: the sentence trims to the tooltip's width, and the closing
  // quote and attachment count stay outside the trim.
  return (
    <span {...stylex.props(styles.label)}>
      <span {...stylex.props(styles.labelHead)}>Draft</span>
      {text && (
        <>
          <span {...stylex.props(styles.labelText)}>“{text}</span>
          <span {...stylex.props(styles.shrink0)}>”</span>
        </>
      )}
      {attachments && (
        <span {...stylex.props(styles.attachments)}>{` · ${attachments}`}</span>
      )}
    </span>
  );
}

/** Slack-style pencil on a session row that holds an unsent draft. */
export function DraftPencil({
  draftKey,
  offset,
}: {
  draftKey: string;
  /** `gap`: 6px after whatever pushed it right. `auto`: it does the pushing. */
  offset: "gap" | "auto";
}) {
  return (
    <Tooltip label={<DraftTooltipLabel draftKey={draftKey} />}>
      <span
        {...stylex.props(
          sidebarStyles.draft,
          offset === "gap" ? styles.offsetGap : styles.offsetAuto,
        )}
        data-ws-draft=""
        role="img"
        aria-label="Unsent draft. Return to finish it."
      >
        <IconPencil size={20} />
      </span>
    </Tooltip>
  );
}
