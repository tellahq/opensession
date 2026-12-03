import * as stylex from "@stylexjs/stylex";

/** Lengths only the Roadmap page measures (components/Roadmap.tsx and
 *  components/roadmap/). */
export const roadmapGeometry = stylex.defineConsts({
  /** A plan or idea row: glyph, face, title over its gist, where it is at.
   *  The first two match the pull request list's (lib/prs.stylex.ts). */
  rowColumns: "22px 24px minmax(0, 1fr) auto",
  /** A row's first line, so the glyph, face and trailing words centre on the
   *  title rather than on the whole row. */
  rowLine: "22px",
  /** The direction's first lines, before Show more. */
  directionClamp: "7lh",
  /** An initiative or idea open beside its list. */
  detailWidth: "min(480px, 46%)",
  /** The detail's scroll end, clear of a phone's home indicator. */
  detailEndPad: "max(24px, env(safe-area-inset-bottom))",
  /** A property's label column in the detail. */
  propertyLabel: "88px",
  /** The empty state's sentence, kept to a readable measure. */
  emptyWidth: "400px",
});
