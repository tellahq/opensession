import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { IconDotsHorizontal, IconX } from "../components/icons";
import { Button } from "./button";
import { Menu } from "./menu";
import {
  color,
  leading,
  media,
  space,
  stroke,
  text,
  weight,
} from "./tokens.stylex";

const styles = stylex.create({
  head: {
    flexShrink: 0,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
    paddingTop: { default: space.s16, [media.phone]: space.s8 },
  },
  titleRow: {
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    gap: space.s12,
    // On a phone a name too long to share the line with the controls keeps
    // the line, and they take the next one.
    flexWrap: { default: null, [media.phone]: "wrap" },
  },
  name: {
    display: "flex",
    minWidth: 0,
    flex: { default: 1, [media.phone]: "auto" },
    alignItems: "flex-start",
    gap: space.s12,
  },
  title: {
    margin: 0,
    minWidth: 0,
    flex: { default: 1, [media.phone]: "auto" },
    overflowWrap: "break-word",
    fontSize: text.title,
    fontWeight: weight.title,
    lineHeight: leading.tight,
    color: color.fg,
  },
  // The 32px controls centre on the title's first line without making the
  // row taller.
  controls: {
    marginBlock: `calc(-1 * ${space.s4})`,
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  noShrink: { flexShrink: 0 },
  description: {
    margin: 0,
    marginTop: space.s8,
    fontSize: text.label,
    lineHeight: leading.box20,
    color: color.dim,
  },
  meta: {
    margin: 0,
    marginTop: space.s4,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  // The views on the hairline. The tabs' plates hang into the gutter so
  // their words start on it; the line itself runs edge to edge.
  views: {
    display: "flex",
    minHeight: space.s40,
    alignItems: "stretch",
    gap: space.s8,
    marginTop: space.s12,
    marginInline: {
      default: `calc(-1 * ${space.s16})`,
      [media.phone]: `calc(-1 * ${space.s12})`,
    },
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    paddingInline: { default: space.s8, [media.phone]: space.s4 },
  },
  viewControls: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s4,
    paddingBlock: space.s4,
  },
});

/**
 * The head of an item opened in a pane beside its list (a database, a goal,
 * an automation), in Review's shape: its name large with its actions on that
 * line, what it is under that, then its views on a hairline that runs the
 * pane's full width.
 */
export function PaneHead({
  leading: before,
  title,
  action,
  menu,
  menuLabel,
  close,
  description,
  meta,
  views,
  viewControls,
}: {
  /** Before the title: Back, where the pane has taken the list's place and
   *  the app bar does not already step out of it. */
  leading?: React.ReactNode;
  title: React.ReactNode;
  /** The item's one button. Everything else goes in `menu`. */
  action?: React.ReactNode;
  /** The item's other actions, as `Menu.Item`s: a destructive one last,
   *  after a separator, in the danger tone. */
  menu?: React.ReactNode;
  /** What the menu button is called ("More goal actions"). */
  menuLabel?: string;
  /** Close, at the end of the line, for a pane that can be shut. */
  close?: React.ReactNode;
  description?: React.ReactNode;
  meta?: React.ReactNode;
  /** The item's views, as `UnderlineTabs`. */
  views?: React.ReactNode;
  /** What the open view offers, at the views' far end. */
  viewControls?: React.ReactNode;
}) {
  return (
    <header {...stylex.props(styles.head)}>
      <div {...stylex.props(styles.titleRow)}>
        <div {...stylex.props(styles.name)}>
          {before}
          <h2 {...stylex.props(styles.title)}>{title}</h2>
        </div>
        {(action || menu || close) && (
          <div {...stylex.props(styles.controls)}>
            {action}
            {menu && (
              <Menu.Root>
                <Menu.Trigger
                  render={
                    <Button
                      size="md"
                      xstyle={styles.noShrink}
                      icon={<IconDotsHorizontal size={20} />}
                      aria-label={menuLabel}
                      title="More actions"
                    />
                  }
                />
                <Menu.Popup align="end">{menu}</Menu.Popup>
              </Menu.Root>
            )}
            {close}
          </div>
        )}
      </div>
      {description && (
        <p {...stylex.props(styles.description)}>{description}</p>
      )}
      {meta && <p {...stylex.props(styles.meta)}>{meta}</p>}
      {views && (
        <div {...stylex.props(styles.views)}>
          {views}
          {viewControls && (
            <div {...stylex.props(styles.viewControls)}>{viewControls}</div>
          )}
        </div>
      )}
    </header>
  );
}

/** Close for a pane that can be shut, at the end of its head. */
export function PaneCloseButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="quiet"
      size="md"
      xstyle={styles.noShrink}
      icon={<IconX size={20} />}
      aria-label="Close"
      title="Close"
      onClick={onClick}
    />
  );
}
