import type * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { color, media, space } from "../ui/tokens.stylex";
import { wsRowMarker } from "../lib/workspace.stylex";
import { Button } from "../ui/button";
import { WorkspaceSummaryRow } from "./WorkspaceSummaryRow";
import { Menu } from "../ui/menu";
import { Tooltip } from "../ui/tooltip";
import { wsSummary } from "../lib/workspace-summary-classes";
import { IconPeople, IconPlus } from "./icons";

const styles = stylex.create({
  addGlyph: {
    color: color.faint,
  },
  addLabel: {
    color: color.dim,
  },
  addPlus: {
    flexShrink: 0,
    color: {
      default: color.faint,
      [stylex.when.ancestor(":hover", wsRowMarker)]: {
        default: null,
        [media.hover]: color.fg,
      },
    },
  },
  // Parked at the heading's right end, its glyph on the rows' right edge.
  end: {
    marginInlineStart: "auto",
    marginInlineEnd: `calc(-1 * ${space.s6})`,
  },
});

/**
 * The "+" at the right end of a summary section heading (Review,
 * Collaborators). Adding someone is an action on the section, so it sits on
 * the heading rather than taking a row of its own.
 */
export function WorkspaceSummaryAdd({
  label,
  disabled,
  children,
}: {
  label: string;
  disabled?: boolean;
  /** The picker's menu items. */
  children: React.ReactNode;
}) {
  return (
    <Menu.Root>
      <Tooltip label={label}>
        <Menu.Trigger
          disabled={disabled}
          render={
            <Button
              variant="quiet"
              size="sm"
              aria-label={label}
              xstyle={styles.end}
              icon={<IconPlus size={20} />}
            />
          }
        />
      </Tooltip>
      <Menu.Popup align="end" sideOffset={6}>
        {children}
      </Menu.Popup>
    </Menu.Root>
  );
}

/**
 * An empty section (no reviewers yet) as one row instead of a
 * heading. A lone heading reads as the label of whatever row comes next, so
 * the empty case carries its own glyph like every other row, and the whole
 * row opens the picker.
 *
 * `ws-summary-add-row` is a selector hook: under the PR band the summary card
 * gives the row a section's gap (WorkspaceSummary.tsx), since flush against
 * the band it read as part of the PR.
 */
export function WorkspaceSummaryAddRow({
  label,
  action,
  disabled,
  children,
}: {
  /** The section's name, shown as the row's label. */
  label: string;
  /** What the "+" does, for its accessible name. */
  action: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger
        render={<WorkspaceSummaryRow kind="add" />}
        disabled={disabled}
        aria-label={action}
      >
        <span {...stylex.props(wsSummary.rail)}>
          <IconPeople size={20} {...stylex.props(styles.addGlyph)} />
        </span>
        <span {...stylex.props(wsSummary.label, styles.addLabel)}>{label}</span>
        <IconPlus size={20} {...stylex.props(styles.addPlus)} />
      </Menu.Trigger>
      <Menu.Popup align="end" sideOffset={6}>
        {children}
      </Menu.Popup>
    </Menu.Root>
  );
}
