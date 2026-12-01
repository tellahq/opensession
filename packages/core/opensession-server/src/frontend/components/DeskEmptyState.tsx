import * as stylex from "@stylexjs/stylex";
import { DESK_SUGGESTIONS, deskSuggestionText } from "../lib/desk";
import { Button } from "../ui/button";
import { color, space, text } from "../ui/tokens.stylex";

const styles = stylex.create({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    paddingInline: space.s8,
  },
  hint: { margin: space.s0, fontSize: text.label, color: color.faint },
  pills: { display: "flex", flexWrap: "wrap", gap: space.s8 },
});

/** Openings for a Desk with no conversation yet. Picking one fills the
 *  composer, it never sends. */
export function DeskEmptyState({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div {...stylex.props(styles.root)}>
      <p {...stylex.props(styles.hint)}>
        Ask about your sessions, start one, or steer one from here.
      </p>
      <div {...stylex.props(styles.pills)}>
        {DESK_SUGGESTIONS.map((suggestion) => (
          <Button
            key={suggestion}
            variant="soft"
            size="sm"
            onClick={() => onPick(deskSuggestionText(suggestion))}
          >
            {suggestion}
          </Button>
        ))}
      </div>
    </div>
  );
}
