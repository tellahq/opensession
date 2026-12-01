import type React from "react";
import {
  type CheckVisual,
  checkStatusMeta,
  checkToneStyle,
} from "../lib/pr-checks";
import type { PrCheck } from "../lib/types";
import * as stylex from "@stylexjs/stylex";
import { prScale } from "../lib/prs.stylex";
import { focusStyles } from "../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { Popover } from "../ui/popover";
import { CheckStatusIcon } from "./CheckStatusIcon";

/** A shared checks preview: hover for detail, click its trigger to open Review's Checks tab. */
export function PrChecksPopover({
  checks,
  trigger,
  nested = false,
}: {
  checks: PrCheck[];
  trigger: React.ReactElement;
  /** Keep a parent popup open and paint this hover preview above its layer. */
  nested?: boolean;
}) {
  const order: Record<CheckVisual, number> = {
    failure: 0,
    pending: 1,
    success: 2,
    skipped: 3,
    neutral: 3,
  };
  const sorted = [...checks].sort(
    (a, b) => order[checkStatusMeta(a).kind] - order[checkStatusMeta(b).kind],
  );
  const summary = sorted.reduce(
    (sum, check) => {
      switch (checkStatusMeta(check).kind) {
        case "success":
          sum.passed++;
          break;
        case "failure":
          sum.failed++;
          break;
        case "pending":
          sum.pending++;
          break;
      }
      return sum;
    },
    { passed: 0, failed: 0, pending: 0 },
  );

  return (
    <Popover.Root exclusive={!nested}>
      <Popover.Trigger
        render={trigger}
        openOnHover
        delay={200}
        closeDelay={120}
      />
      <Popover.Popup
        // Base UI inherits a parent popover's portal container. The workspace
        // summary lives in the header actions, whose z-1 stacking context sits
        // below Review's sticky topbar. Escape that context so this child preview
        // can use the shared floating layer above both surfaces.
        portalContainer={
          nested && typeof document !== "undefined" ? document.body : undefined
        }
        side="left"
        align="start"
        sideOffset={10}
        xstyle={styles.popup}
      >
        <div {...stylex.props(styles.head)}>
          <span {...stylex.props(styles.count)}>
            {sorted.length} check{sorted.length === 1 ? "" : "s"}
          </span>
          <span {...stylex.props(styles.summary)}>
            {summary.passed > 0 && (
              <span {...stylex.props(styles.green)}>
                {summary.passed} passed
              </span>
            )}
            {summary.failed > 0 && (
              <span {...stylex.props(styles.red)}>{summary.failed} failed</span>
            )}
            {summary.pending > 0 && (
              <span {...stylex.props(styles.yellow)}>
                {summary.pending} running
              </span>
            )}
          </span>
        </div>
        <div {...stylex.props(styles.list)}>
          {sorted.map((check, i) => {
            const status = checkStatusMeta(check);
            const content = (
              <>
                <span
                  {...stylex.props(styles.mark, checkToneStyle(status.kind))}
                >
                  <CheckStatusIcon kind={status.kind} />
                </span>
                <span {...stylex.props(styles.name)}>{check.name}</span>
                <span {...stylex.props(styles.label)}>{status.label}</span>
              </>
            );
            return check.url ? (
              <a
                key={`${check.name}:${i}`}
                {...stylex.props(
                  styles.row,
                  styles.link,
                  focusStyles.ringInset,
                )}
                href={check.url}
                target="_blank"
                rel="noopener"
              >
                {content}
              </a>
            ) : (
              <div key={`${check.name}:${i}`} {...stylex.props(styles.row)}>
                {content}
              </div>
            );
          })}
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}

const styles = stylex.create({
  popup: {
    display: "flex",
    maxHeight: prScale.stackPopupHeight,
    width: prScale.checksPopupWidth,
    flexDirection: "column",
    overflow: "hidden",
    padding: 0,
  },
  head: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s10,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    backgroundColor: color.page,
    paddingInline: space.s12,
    paddingBlock: space.s8,
  },
  count: { fontSize: text.label, fontWeight: weight.strong, color: color.fg },
  summary: {
    display: "inline-flex",
    gap: space.s8,
    fontSize: text.meta,
    fontWeight: weight.strong,
  },
  green: { color: color.green },
  red: { color: color.red },
  yellow: { color: color.yellow },
  list: { overflowY: "auto", padding: space.s4 },
  /** A check: ListRow's plain row, one line, centred. */
  row: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    textAlign: "left",
    color: color.fg,
  },
  link: {
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    textDecorationLine: "none",
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  mark: {
    display: "inline-flex",
    width: space.s16,
    height: space.s16,
    flexShrink: 0,
  },
  name: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  label: {
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
});
