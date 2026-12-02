import * as stylex from "@stylexjs/stylex";
import { prScale } from "../../lib/prs.stylex";
import { color, geometry, space } from "../../ui/tokens.stylex";

/**
 * The rail a stack is drawn on: a node per layer, threaded by a vertical line,
 * top layer first with the trunk as the last node — the way github.com draws a
 * stack.
 *
 * Kept separate from the popover's row composition so the state glyphs and
 * line geometry remain one focused piece.
 */

/** A node on the rail: the layer's state, as a ring rather than a filled dot —
 *  filled circles read as check results, and these are places in a chain. */
export function StackNode({
  state,
  isDraft,
}: {
  state?: string;
  isDraft?: boolean;
}) {
  if (state === "MERGED")
    return (
      <svg
        {...stylex.props(styles.glyph, styles.purple)}
        viewBox="0 0 16 16"
        aria-hidden
      >
        <circle cx="8" cy="8" r="7" fill="currentColor" />
        <path
          d="M4.6 8.2l2.2 2.2 4.6-4.6"
          fill="none"
          stroke="var(--bg-panel)"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  if (state === "CLOSED")
    return (
      <svg
        {...stylex.props(styles.glyph, styles.red)}
        viewBox="0 0 16 16"
        aria-hidden
      >
        <circle
          cx="8"
          cy="8"
          r="7"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <path
          d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  // A draft can't merge, so it gets no check — and neither does the trunk,
  // which is a destination rather than a layer.
  if (isDraft || !state)
    return (
      <svg
        {...stylex.props(styles.glyph, styles.faint)}
        viewBox="0 0 16 16"
        aria-hidden
      >
        <circle
          cx="8"
          cy="8"
          r="7"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        />
      </svg>
    );
  return (
    <svg
      {...stylex.props(styles.glyph, styles.green)}
      viewBox="0 0 16 16"
      aria-hidden
    >
      <circle
        cx="8"
        cy="8"
        r="7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M4.9 8.2l2.1 2.1 4.2-4.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The vertical line through the nodes, drawn as a segment above and below each
 * one so it breaks cleanly around the glyph instead of running behind it (a
 * node punched through with its own background can't sit on a row that changes
 * colour on hover).
 *
 * The rail is a 22px slot, matching the sidebar's leading column, so a stack
 * row's title lands on the same rhythm as other railed rows in the app.
 */
export function StackRail({
  first,
  last,
  children,
}: {
  first?: boolean;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <span {...stylex.props(styles.rail)}>
      <span {...stylex.props(styles.line, first && styles.hidden)} />
      <span {...stylex.props(styles.node)}>{children}</span>
      <span {...stylex.props(styles.line, last && styles.hidden)} />
    </span>
  );
}

const styles = stylex.create({
  glyph: { display: "block", width: space.s16, height: space.s16 },
  purple: { color: color.purple },
  red: { color: color.red },
  faint: { color: color.faint },
  green: { color: color.green },
  rail: {
    display: "flex",
    width: prScale.stackRail,
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "center",
    alignSelf: "stretch",
  },
  line: {
    width: geometry.hairline,
    flex: 1,
    backgroundColor: color.line,
  },
  hidden: { visibility: "hidden" },
  node: { marginBlock: space.s4, flexShrink: 0 },
});
