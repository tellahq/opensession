import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { useIsPhone } from "../hooks/useIsPhone";
import { useScrollEdge } from "../hooks/useScrollEdge";
import { cn } from "./cn";
import { PageLargeHead } from "./page-header";
import { sx } from "./sx";
import { appBodyMarker } from "./markers.stylex";
import { paneScale, platform } from "../lib/shell.stylex";
import {
  color,
  geometry,
  layer,
  leading,
  media,
  motion,
  space,
  text,
  tracking,
  weight,
} from "./tokens.stylex";

/**
 * Every main page of the app (Feed, Notifications, Pull requests, Automations,
 * Analytics…) is a `Page`: one header row at the top of the panel, then the
 * page's content. The header row is the window row's height, and holds the
 * page's name with an optional count, the page's own controls right after
 * it, and its one primary action at the right end. Nothing else heads a page:
 * no sentence under the title, no second bar. What a sentence used to say is
 * the count, or the empty state.
 *
 * Two widths. A list (`width="column"`) reads in one centred column, the same
 * column on every list page, with the title on the rows' left edge. A
 * workspace (`width="full"`: Analytics, Databases, a conversation) spans the
 * panel under the same header row, its content in a `PageSpan` so it starts
 * under the title. `width="narrow"` is the column at reading
 * width, for a list of documents you open and read (Meetings).
 *
 * The row draws a hairline only once content has scrolled under it.
 *
 * A phone keeps the app's own top bar, so there the name is the large title
 * at the top of the content, which the bar picks up once it scrolls away
 * (hooks/useLargeTitle.ts), with the action beside it and the controls under
 * it.
 */
export type PageWidth = "column" | "narrow" | "full";

const styles = stylex.create({
  root: {
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: "1",
    flexDirection: "column",
    backgroundColor: color.page,
  },
  header: {
    position: "relative",
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    height: geometry.pageHeaderRow,
    // Clear the floating sidebar control while the sidebar is closed (a
    // longhand, so it outranks a full-width header's inline padding).
    paddingLeft: {
      default: null,
      [stylex.when.ancestor(":is([data-sidebar-collapsed])", appBodyMarker)]:
        paneScale.collapsedNav,
      // In the desktop shell the pane starts under the traffic lights, so
      // it clears them too (what the minibar leaves of them).
      ":is(html.wco .app-body.sidebar-collapsed *):not(:is([data-minibar] ~ * *))":
        platform.collapsedInset,
      ":is(html.wco .app-body.sidebar-collapsed [data-minibar] ~ * *)":
        platform.collapsedInsetMinibar,
    },
    // The hairline that only shows once something is under it.
    "::after": {
      content: "''",
      pointerEvents: "none",
      position: "absolute",
      insetInline: space.s0,
      bottom: space.s0,
      height: geometry.hairline,
      backgroundColor: color.divider,
      opacity: 0,
      transitionProperty: "opacity",
      transitionDuration: motion.micro,
      transitionTimingFunction: motion.ease,
    },
    ":is([data-scrolled])::after": { opacity: 1 },
  },
  headerFull: { paddingInline: space.s20 },
  // What spans the panel starts at the header row's inset, so it begins
  // under the page's name at every window width.
  span: {
    width: "100%",
    paddingInline: { default: space.s20, [media.phone]: space.s16 },
    paddingBottom: space.s48,
  },
  spanCapped: { maxWidth: geometry.pageSpan },
  row: {
    display: "flex",
    minWidth: 0,
    width: "100%",
    alignItems: "center",
    gap: space.s12,
  },
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageWide,
    paddingInline: space.s24,
  },
  columnNarrow: { maxWidth: geometry.pageNarrow },
  titleGroup: {
    display: "flex",
    minWidth: 0,
    flexShrink: 0,
    alignItems: "baseline",
    gap: space.s8,
  },
  title: {
    margin: space.s0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.title,
    fontWeight: weight.heading,
    letterSpacing: tracking.tight,
    lineHeight: leading.tight,
    color: color.fg,
  },
  count: {
    fontSize: text.title,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  controls: {
    display: "flex",
    minWidth: 0,
    flex: "1",
    alignItems: "center",
    gap: space.s8,
  },
  action: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    marginInlineStart: "auto",
  },
  scroll: {
    minHeight: 0,
    width: "100%",
    flex: "1",
    overflowY: "auto",
    // The header centres its column across the whole pane; a scrollbar that
    // takes room would pull the body's column half its width left of it.
    scrollbarGutter: "stable both-edges",
  },
  // A full-width header starts at the pane's edge, so the body under it
  // keeps no gutter on that side.
  scrollFull: { scrollbarGutter: "stable" },
  columnBody: {
    paddingTop: space.s8,
    paddingBottom: geometry.pageBottom,
  },
  // The content's own header row is the first thing in the column.
  columnBodyHeaded: { paddingTop: space.s0 },
  // A header row inside the scroller, held at its top: the page's fill
  // covers the rows passing under it.
  headerSticky: {
    position: "sticky",
    top: space.s0,
    zIndex: layer.sticky,
    backgroundColor: color.page,
  },
  fill: {
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: "1",
    flexDirection: "column",
  },
  // Phone: the large title, then the controls, at the top of the content.
  phoneScroll: {
    minHeight: 0,
    width: "100%",
    flex: "1",
    overflowY: "auto",
  },
  phoneColumn: {
    paddingInline: space.s16,
    paddingTop: geometry.pagePhoneTop,
    paddingBottom: space.s48,
  },
  phoneHeadBare: {
    paddingInline: space.s16,
    paddingTop: geometry.pagePhoneTop,
  },
  phoneControls: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    marginBottom: space.s16,
    overflowX: "auto",
    scrollbarWidth: "none",
  },
});

/** The header row's hook: the desktop shell's drag region (`wco-chrome`,
 *  base-platform.css). The hairline answers `data-scrolled`, set by
 *  useScrollEdge. */
const HEADER_HOOKS = "wco-chrome";

export interface PageProps {
  /** Left out by a page whose content names itself: a Settings panel shown
   *  as a page (ui/settings.tsx `SettingsAsPage`), whose own header becomes
   *  this row, held at the top of the scroller. */
  title?: string;
  /** How many there are, in faint ink after the name ("Notifications 3"). */
  count?: number | string | null;
  /** The page's own controls: search, filters, a segmented switch. They sit
   *  right after the title and take the row's free width. */
  controls?: React.ReactNode;
  /** The page's one primary action, at the row's right end. */
  action?: React.ReactNode;
  width?: PageWidth;
  /** False for a page that scrolls its own panes (a split, a deck, a chart
   *  workspace): the body is then a flex column filling the panel, and the
   *  page marks its own scroller `data-page-scroll` for the hairline. */
  scroll?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export function Page({
  title,
  count,
  controls,
  action,
  width = "column",
  scroll = true,
  className,
  children,
}: PageProps) {
  const isPhone = useIsPhone();
  const column = width !== "full";

  if (isPhone) {
    const head = (
      <>
        <PageLargeHead title={title} count={count} action={action} />
        {controls && (
          <div {...stylex.props(styles.phoneControls)}>{controls}</div>
        )}
      </>
    );
    if (!scroll)
      return (
        <div {...sx(styles.root, className)}>
          <div {...stylex.props(styles.phoneHeadBare)}>{head}</div>
          <div {...stylex.props(styles.fill)}>{children}</div>
        </div>
      );
    return (
      <div {...sx(styles.root, className)}>
        <div data-page-scroll {...stylex.props(styles.phoneScroll)}>
          <div {...stylex.props(styles.phoneColumn)}>
            {head}
            {children}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div {...sx(styles.root, className)}>
      {title !== undefined && (
        <PageHeaderRow
          title={title}
          count={count}
          controls={controls}
          action={action}
          width={width}
        />
      )}
      {scroll ? (
        <div
          data-page-scroll
          {...stylex.props(styles.scroll, !column && styles.scrollFull)}
        >
          {column ? (
            <div
              {...stylex.props(
                styles.column,
                width === "narrow" && styles.columnNarrow,
                styles.columnBody,
                title === undefined && styles.columnBodyHeaded,
              )}
            >
              {children}
            </div>
          ) : (
            <PageSpan>{children}</PageSpan>
          )}
        </div>
      ) : (
        <div {...stylex.props(styles.fill)}>{children}</div>
      )}
    </div>
  );
}

/** The body of a page that spans the panel (Analytics, ChartMogul, Library's
 *  home): on the header row's inset, so its cards start under the page's
 *  name. `Page width="full"` draws it; a page with its own scroller
 *  (`scroll={false}`) puts it inside. */
export function PageSpan({
  capped = true,
  children,
}: {
  /** False while a centred state (a setup form, an empty page) stands in for
   *  the cards, so it rests in the middle of the whole panel. */
  capped?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div {...stylex.props(styles.span, capped && styles.spanCapped)}>
      {children}
    </div>
  );
}

export interface PageHeaderRowProps {
  title: React.ReactNode;
  /** Before the title: the Back control of a page inside a page (one
   *  repository under Repositories). */
  leading?: React.ReactNode;
  count?: PageProps["count"];
  controls?: React.ReactNode;
  action?: React.ReactNode;
  width?: PageWidth;
  /** Inside the page's scroller rather than above it (a Settings panel shown
   *  as a page), held at the top as the rows scroll under it. */
  sticky?: boolean;
}

/** A page's header row on desktop: `Page` draws it above its content, and a
 *  Settings panel shown as a page draws it as its own first row. */
export function PageHeaderRow({
  title,
  leading,
  count,
  controls,
  action,
  width = "column",
  sticky = false,
}: PageHeaderRowProps) {
  const [bar, setBar] = React.useState<HTMLElement | null>(null);
  useScrollEdge(bar, "[data-page-scroll]");
  const column = width !== "full" && !sticky;
  const hasCount = count !== undefined && count !== null && count !== "";
  return (
    <header
      ref={setBar}
      {...sx(
        [
          styles.header,
          width === "full" && styles.headerFull,
          sticky && styles.headerSticky,
        ],
        HEADER_HOOKS,
      )}
    >
      <div
        {...stylex.props(
          styles.row,
          column && styles.column,
          column && width === "narrow" && styles.columnNarrow,
        )}
      >
        {leading}
        <div {...stylex.props(styles.titleGroup)}>
          <h1 {...stylex.props(styles.title)}>{title}</h1>
          {hasCount && <span {...stylex.props(styles.count)}>{count}</span>}
        </div>
        <div {...stylex.props(styles.controls)}>{controls}</div>
        {action && <div {...stylex.props(styles.action)}>{action}</div>}
      </div>
    </header>
  );
}

interface PageSectionProps extends React.ComponentPropsWithoutRef<"div"> {
  contentWidth?: "narrow" | "default" | "wide" | "full";
}

const sectionStyles = stylex.create({
  section: { marginInline: "auto", width: "100%" },
  narrow: { maxWidth: geometry.pageNarrow },
  default: { maxWidth: geometry.pageDefault },
  wide: { maxWidth: geometry.pageWide },
  full: { maxWidth: "none" },
});

export function PageSection({
  contentWidth = "default",
  className,
  ...props
}: PageSectionProps) {
  return (
    <div
      {...sx([sectionStyles.section, sectionStyles[contentWidth]], className)}
      {...props}
    />
  );
}
