import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "./dialog-styles";
import { SettingsInSheet } from "./settings";
import { sx } from "./sx";
import {
  color,
  controlHeight,
  geometry,
  leading,
  media,
  space,
  text,
  tracking,
  weight,
} from "./tokens.stylex";

const styles = stylex.create({
  header: {
    marginBottom: geometry.pageHeaderGap,
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    flexDirection: { default: null, [media.phone]: "column" },
    gap: { default: space.s16, [media.phone]: space.s10 },
  },
  // A place's page title: the weight and tracking of a Settings page's
  // (ui/settings.tsx `pageTitle`), a size up, since it is the page's only
  // heading. Tight leading so the line under it stays close.
  title: {
    margin: space.s0,
    fontSize: text.pageDisplay,
    lineHeight: leading.title,
    fontWeight: weight.title,
    letterSpacing: tracking.title,
    color: color.fg,
  },
  // The phone's large-title row: the title with its count, and the page's
  // one action at the right end. It is a touch target tall whether or not
  // there is an action, so the title sits at the same height on every page.
  largeHead: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    marginBottom: space.s12,
  },
  largeHeadTall: { minHeight: controlHeight.touch },
  largeTitleGroup: {
    display: "flex",
    minWidth: 0,
    flex: "1",
    alignItems: "baseline",
    gap: space.s8,
  },
  largeCount: {
    fontSize: text.title,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  description: {
    marginTop: space.s6,
    fontSize: text.itemTitle,
    fontWeight: weight.regular,
    color: color.faint,
  },
});

export function PageHeader({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return <div {...sx(styles.header, className)} {...props} />;
}

export function PageTitle({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"h2">) {
  // Inside the phone Settings sheet the sheet's own bar names the page, the
  // same rule SettingsHeader keeps, so the name is never printed twice.
  const inSheet = React.useContext(SettingsInSheet);
  if (inSheet) return null;
  return (
    <h2
      // The anchor for the iOS large-title handoff: while this heading is on
      // screen it is the page's name, and the chrome row above stays quiet;
      // once it has scrolled under that row, the row picks the name up. Read
      // by hooks/useLargeTitle.ts, which the app's top bar and the Analytics
      // range bar both call. Nothing else reads it, and it styles nothing.
      data-large-title=""
      {...sx(styles.title, className)}
      {...props}
    />
  );
}

/** A phone page's head: the large title, a faint count after it, and the
 *  page's one action at the right end. `Page` draws it on a phone; a list
 *  that heads a place without being a `Page` (the Support queue) draws the
 *  same one, so every phone page names itself at one size and height. */
export function PageLargeHead({
  leading,
  title,
  count,
  action,
}: {
  /** Before the title: the Back of a page inside a page whose way out is
   *  not a route the app bar's Back steps out of. */
  leading?: React.ReactNode;
  title?: React.ReactNode;
  count?: number | string | null;
  action?: React.ReactNode;
}) {
  // In the Settings sheet the sheet's bar holds the name (PageTitle above),
  // so the row only takes the room its action needs.
  const inSheet = React.useContext(SettingsInSheet);
  const hasCount = count !== undefined && count !== null && count !== "";
  return (
    <div
      {...stylex.props(
        styles.largeHead,
        !inSheet && title !== undefined && styles.largeHeadTall,
      )}
    >
      {leading}
      <div {...stylex.props(styles.largeTitleGroup)}>
        {title !== undefined && <PageTitle>{title}</PageTitle>}
        {hasCount && <span {...stylex.props(styles.largeCount)}>{count}</span>}
      </div>
      {action}
    </div>
  );
}

export function PageDescription({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      {...sx(styles.description, `${SELECTABLE} ${className ?? ""}`)}
      {...props}
    />
  );
}
