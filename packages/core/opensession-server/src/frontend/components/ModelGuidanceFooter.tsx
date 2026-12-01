import type { ModelGuidance } from "../lib/model-guidance";
import { isTouchPrimary } from "../lib/platform";
import * as stylex from "@stylexjs/stylex";
import { guidance as guidanceGeometry } from "../lib/composer.stylex";
import {
  color,
  leading,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { Dot } from "../ui/status";
import { ModelMark } from "./ModelMark";

export interface ModelGuidancePreview {
  readonly id: string;
  readonly label: string;
  readonly engine?: string;
  readonly guidance: ModelGuidance | null;
}

const styles = stylex.create({
  body: { display: "flex", flexDirection: "column", gap: space.s8 },
  /** A dot column beside the words, so a wrapped point keeps its indent. */
  section: {
    display: "grid",
    gridTemplateColumns: `${space.s16} minmax(0, 1fr)`,
    columnGap: space.s10,
  },
  /** One line box tall, so the dot centres on the heading's first line. */
  dotCell: {
    display: "flex",
    height: guidanceGeometry.lineBox,
    alignItems: "center",
    justifyContent: "center",
    lineHeight: leading.snug,
  },
  words: { minWidth: 0 },
  heading: { fontWeight: weight.medium, lineHeight: leading.snug },
  list: {
    margin: 0,
    marginTop: space.s2,
    display: "flex",
    listStyle: "none",
    flexDirection: "column",
    gap: space.s2,
    padding: 0,
    lineHeight: leading.snug,
  },
  fg: { color: color.fg },
  dim: { color: color.dim },
  faint: { color: color.faint },
  meta: { fontSize: text.meta },
  label: { fontSize: text.label },
  aside: { padding: space.s8 },
  footer: {
    flexShrink: 0,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.divider,
    backgroundColor: tint.raised70,
    paddingBlock: space.s10,
    paddingLeft: space.s14,
    paddingRight: space.s12,
  },
  head: {
    display: "flex",
    alignItems: "center",
    gap: space.s10,
    marginBottom: space.s8,
  },
  headAside: { marginBottom: space.s12 },
  mark: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: space.s16,
    height: space.s16,
    color: color.dim,
  },
  markAside: { width: space.s20, height: space.s20, color: color.fg },
  name: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: weight.medium,
    color: color.fg,
    fontSize: text.meta,
    lineHeight: leading.box16,
  },
  nameAside: { fontSize: text.itemTitle, lineHeight: leading.box20 },
  stack: { display: "grid" },
  /** Every card stacked in one cell: the widest and tallest sets the size. */
  cell: { gridColumnStart: 1, gridRowStart: 1 },
  sizer: {
    visibility: "hidden",
    pointerEvents: "none",
    userSelect: "none",
    display: { default: null, [guidanceGeometry.coarseTouch]: "none" },
  },
  empty: { gridColumnStart: 2, margin: 0, lineHeight: leading.snug },
});

function GuidanceBody({
  guidance,
  roomy,
}: {
  guidance: ModelGuidance;
  /** The side card has the width for label-sized type. */
  roomy?: boolean;
}) {
  const size = roomy ? styles.label : styles.meta;
  return (
    <div {...stylex.props(styles.body)}>
      {guidance.strongAt.length > 0 && (
        <div {...stylex.props(styles.section)}>
          <span aria-hidden="true" {...stylex.props(styles.dotCell, size)}>
            <Dot tone="green" size="sm" />
          </span>
          <div {...stylex.props(styles.words)}>
            <div {...stylex.props(size, styles.heading, styles.fg)}>
              Strong at
            </div>
            <ul {...stylex.props(size, styles.list, styles.dim)}>
              {guidance.strongAt.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {guidance.watchFor.length > 0 && (
        <div {...stylex.props(styles.section)}>
          <span aria-hidden="true" {...stylex.props(styles.dotCell, size)}>
            <Dot tone="yellow" size="sm" />
          </span>
          <div {...stylex.props(styles.words)}>
            <div {...stylex.props(size, styles.heading, styles.dim)}>
              Watch for
            </div>
            <ul {...stylex.props(size, styles.list, styles.faint)}>
              {guidance.watchFor.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Model-picker notes on the hovered or selected model: candid strengths and
 * trade-offs. On a desktop they fill the picker's side panel (`aside`); a
 * phone, which has no hover to preview with, docks them under the list.
 * Every unique guidance card for the menu's models renders as an invisible
 * CSS Grid sizer in the same cell, so moving between models never changes
 * the popup's size or shifts rows under the pointer.
 */
export function ModelGuidanceFooter({
  active,
  sizerGuidances,
  placement = "footer",
}: {
  active: ModelGuidancePreview;
  sizerGuidances: readonly ModelGuidance[];
  placement?: "footer" | "aside";
}) {
  const aside = placement === "aside";
  return (
    <div
      data-model-guidance-footer
      {...stylex.props(aside ? styles.aside : styles.footer)}
    >
      <div {...stylex.props(styles.head, aside && styles.headAside)}>
        <span {...stylex.props(styles.mark, aside && styles.markAside)}>
          <ModelMark
            id={active.id}
            provider={active.engine}
            size={aside ? 18 : undefined}
          />
        </span>
        <span {...stylex.props(styles.name, aside && styles.nameAside)}>
          {active.label}
        </span>
      </div>
      <div {...stylex.props(styles.stack)}>
        {!isTouchPrimary &&
          sizerGuidances.map((guidance) => (
            <div
              key={guidance.summary}
              aria-hidden="true"
              {...stylex.props(styles.cell, styles.sizer)}
            >
              <GuidanceBody guidance={guidance} roomy={aside} />
            </div>
          ))}
        <div {...stylex.props(styles.cell)}>
          {active.guidance ? (
            <GuidanceBody guidance={active.guidance} roomy={aside} />
          ) : (
            <div {...stylex.props(styles.section)}>
              <p
                {...stylex.props(
                  styles.empty,
                  styles.faint,
                  aside ? styles.label : styles.meta,
                )}
              >
                No notes for this model yet.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
