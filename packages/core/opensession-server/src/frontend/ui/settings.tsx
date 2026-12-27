import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { createPortal } from "react-dom";
import { ModalBackButton } from "./modal";
import { linkRowMarker } from "./markers.stylex";
import { cn } from "./cn";
import { SELECTABLE } from "./dialog-styles";
import { SettingsOnboarding } from "./settings-onboarding";
import { firstMile } from "../lib/onboarding.stylex";
import { markTileClass } from "../lib/mark-tile";
import { Skeleton, SkeletonBar } from "./state";
import { section } from "./section";
import { sx, type Styles } from "./sx";

/** StyleX merged last in the primitive's own stylex.props call, so it wins
 *  by argument order. Layout and spacing; a different LOOK is a named
 *  variant here, where ui-audit can see it. Never StyleX through className. */
type XstyleProp = { xstyle?: Styles };
import { focusStyles } from "./focus-styles";
import {
  IconChevronLeft,
  IconChevronRight,
  IconDotsHorizontal,
} from "../components/icons";
import { Tooltip } from "./tooltip";
import { Button, type ButtonProps } from "./button";
import { PageHeaderRow } from "./page";
import {
  blur,
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  media,
  motion,
  radius,
  shadow,
  space,
  text,
  tracking,
  weight,
} from "./tokens.stylex";

/**
 * True inside the phone settings sheet, which names the section in its own
 * nav bar, so a panel's header leaves its h1 out there.
 */
export const SettingsInSheet = React.createContext(false);

/**
 * True inside a part of a merged Settings page (Keychain on Account, Domains
 * on System). The part's header names a section of the page rather than the
 * page, so it steps down to a section title, and shows in the phone sheet
 * too, whose bar names only the page.
 */
export const SettingsPart = React.createContext(false);

/**
 * The Settings window's back bar, top left of the page column and out of its
 * scroll, mirroring the close button in the right corner. Null anywhere
 * else: a page has its header chevron and the phone sheet its own bar.
 */
export const SettingsBackSlot = React.createContext<HTMLElement | null>(null);

export interface SettingsPageBackTarget {
  /** The page it goes back to ("Preferences"). */
  label: string;
  onClick: () => void;
  /** This page's own name, the breadcrumb's last step. */
  current?: string;
}

/**
 * A sub-page's way back in the Settings window: a round back button in the
 * corner and a breadcrumb beside it, both staying put while the page
 * scrolls. SettingsHeader draws it from `pageBack`; a sub-page still
 * loading, with no header yet, can draw it alone.
 */
export function SettingsPageBack({
  label,
  onClick,
  current,
}: SettingsPageBackTarget) {
  const slot = React.useContext(SettingsBackSlot);
  if (!slot) return null;
  return (
    <>
      {/* The bar floats over the column's top; this keeps the page's title
          clear of it. */}
      <div aria-hidden {...stylex.props(styles.backClearance)} />
      {createPortal(
        <nav aria-label="Breadcrumb" {...stylex.props(styles.backBar)}>
          <span {...stylex.props(styles.backHit)}>
            <ModalBackButton label={label} onClick={onClick} />
          </span>
          <ol {...stylex.props(styles.crumbs)}>
            <li {...stylex.props(styles.backHit)}>
              <Button variant="quiet" size="sm" onClick={onClick}>
                {label}
              </Button>
            </li>
            {current && (
              <>
                <li aria-hidden {...stylex.props(styles.crumbSeparator)}>
                  <IconChevronRight size={20} />
                </li>
                <li aria-current="page" {...stylex.props(styles.crumbCurrent)}>
                  {current}
                </li>
              </>
            )}
          </ol>
        </nav>,
        slot,
      )}
    </>
  );
}

export { SettingsAsPage } from "./settings-as-page";
import { SettingsAsPage } from "./settings-as-page";

export function SettingsPanel({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  const asPage = React.useContext(SettingsAsPage);
  return (
    <div
      {...props}
      {...sx(
        [styles.panel, asPage && styles.panelPage, xstyle],
        className,
        style,
      )}
    />
  );
}

/**
 * A settings page's header: its title, an optional sentence of context, and
 * optional actions on the right. Every panel opens with one, so pages share a
 * top rhythm no matter who wrote them. The h1 hides inside the phone sheet,
 * which already names the section in its own nav bar.
 */
export function SettingsHeader({
  title,
  description,
  actions,
  count,
  controls,
  pageBack,
  className,
  style,
  ...props
}: Omit<React.ComponentPropsWithoutRef<"header">, "title"> & {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** A sub-page's way back (one repository, one kind of memory). As a page
   *  (`SettingsAsPage`) it leads the header row as a chevron; in the
   *  Settings window it is the corner back bar (SettingsPageBack). */
  pageBack?: SettingsPageBackTarget;
  /** As a page, the faint count after the title ("Repositories 3"). */
  count?: number | null;
  /** As a page, the controls after the title (a search field). */
  controls?: React.ReactNode;
}) {
  const inSheet = React.useContext(SettingsInSheet);
  const asPage = React.useContext(SettingsAsPage);
  const part = React.useContext(SettingsPart);
  if (asPage)
    return (
      <PageHeaderRow
        title={title}
        leading={
          pageBack && (
            <Tooltip label={pageBack.label}>
              <Button
                variant="ghost"
                size="sm"
                icon={<IconChevronLeft size={20} />}
                aria-label={`Back to ${pageBack.label}`}
                onClick={pageBack.onClick}
              />
            </Tooltip>
          )
        }
        count={count}
        controls={controls}
        action={actions}
        sticky
      />
    );
  const back = pageBack && !inSheet && <SettingsPageBack {...pageBack} />;
  // In the sheet a page header with only its title would be an empty gap.
  if (inSheet && !part && !description && !actions) return null;
  return (
    <>
      {back}
      <header {...props} {...sx(styles.header, className, style)}>
        <div {...stylex.props(styles.shrinkable)}>
          {part ? (
            <h2 {...stylex.props(styles.pageTitle, styles.partTitle)}>
              {title}
            </h2>
          ) : (
            !inSheet && <h1 {...stylex.props(styles.pageTitle)}>{title}</h1>
          )}
          {description && (
            <p
              {...sx(
                [
                  styles.headerDescription,
                  (part || !inSheet) && styles.belowTitle,
                ],
                SELECTABLE,
              )}
            >
              {description}
            </p>
          )}
        </div>
        {actions && <div {...stylex.props(styles.actions)}>{actions}</div>}
      </header>
    </>
  );
}

/**
 * The label above a group of settings, with optional actions on its right —
 * the group's own "add"/"refresh" buttons. Pages kept re-deriving that row
 * (a flex override here, a local `SectionHeader` there), which is how the
 * groups drifted apart; the slot keeps one shape.
 */
export function SettingsGroupLabel({
  actions,
  count,
  className,
  xstyle,
  style,
  children,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & {
  actions?: React.ReactNode;
  /** How many rows the group holds, faint after its name ("Today 3"). */
  count?: number;
} & XstyleProp) {
  const asPage = React.useContext(SettingsAsPage);
  const onboarding = React.useContext(SettingsOnboarding);
  return (
    <div
      {...props}
      {...sx(
        [
          section.label,
          styles.groupLabel,
          asPage && styles.groupLabelPage,
          xstyle,
          onboarding && styles.groupLabelOnboarding,
        ],
        className,
        style,
      )}
    >
      <span {...stylex.props(styles.shrinkable)}>
        {children}
        {count !== undefined && (
          <span {...stylex.props(styles.groupCount)}>{count}</span>
        )}
      </span>
      {actions && <div {...stylex.props(styles.groupActions)}>{actions}</div>}
    </div>
  );
}

/** The surface every settings group sits on: a soft fill and quiet outline.
 * Together they separate a group from the page, so a page of settings reads as
 * a few blocks rather than a stack of outlined boxes.
 *
 * It is `Card`'s surface with three changes: the corner, the fill and the
 * outline. A settings group is a CONTAINER of rows rather than a single card,
 * and the scale gives a container the largest step: `radius.card` (22px × --rf),
 * the same corner the phone sheet's section list already carries.
 *
 * The fill is `settings-plate`, not `raised`: a page of these is a column of
 * blocks, and at the full L1 grey the column reads as the page's material
 * rather than as a few quiet groups on paper. See base.css.
 *
 * That fill is deliberately below where a fill alone holds a shape, which is
 * why this surface carries a hairline where the house rule says a card should
 * not (see src/frontend/AGENTS.md). The edge REPLACES the weight the fill gave
 * up rather than adding to it: the two together are quieter than the L1 grey
 * was on its own. Do not restore the heavier fill and keep the edge, and do
 * not add the edge back to `Card`, which is borderless for the reason the rule
 * gives.
 *
 * It takes `divider-soft` rather than the `line` the rules inside take. Those
 * are two different jobs at the same scale: a rule between groups has content
 * on both sides and has to be read as a separation, while this one only has to
 * close the block's shape, and the fill under it is already saying where the
 * block is. At the row weight the outline was the loudest thing on the page.
 * `divider-soft` is `line` at a third, so it lands well under the rules it
 * contains and the block reads as one object rather than a frame.
 *
 * First run (`SettingsOnboarding`) lays the plates flat onto its own panel,
 * or, where a card is the step's one control, sets it on a control's plate
 * (`appearance="control"`). */
type SurfaceProps = {
  /** `control`: during first run, the card sits on a button's plate with a
   *  control's edge (the personal GitHub card) rather than going flat with
   *  the plates around it. Elsewhere it is the plate. */
  appearance?: "plate" | "control";
};

/** The onboarding override for a plate, merged last so it wins. */
function useSurfaceOnboarding(
  appearance: SurfaceProps["appearance"],
  shadow = true,
) {
  const onboarding = React.useContext(SettingsOnboarding);
  if (!onboarding) return null;
  if (appearance === "control")
    return [styles.surfaceControl, shadow && styles.surfaceControlShadow];
  return onboarding === "flat" ? styles.surfaceFlat : null;
}

/**
 * The rule between two groups of rows: inset from the card's edges, so it
 * separates the rows without cutting the block in half. An edge-to-edge rule
 * makes every seam as strong as the card's own outline, and a card of eight of
 * them reads as a table rather than a list of settings.
 *
 * It is drawn as a pseudo-element rather than a `border-t`, because a border
 * cannot be inset: it would need padding on the row, which would move the
 * text. `inset-x-5` matches `SettingRow`'s own 20px inline padding, so the
 * rule starts where a title starts and ends where a control ends.
 *
 * It styles the card's children, which a StyleX style on the card cannot
 * reach, so base-global.css draws it off `data-setting-card`. A child that
 * spreads `FULL_RULE` takes a rule the card's full width instead (a well that
 * runs edge to edge, like the device sign-in code).
 */
export const FULL_RULE = { "data-setting-rule": "full" } as const;

/**
 * A settings group's card. Its DIRECT children are separated by an inset rule,
 * so what a rule means is "a different setting begins here." Put rows that
 * answer one question inside a single `SettingGroup` and they sit together
 * with no seam between them.
 *
 * A card whose children are all bare rows still divides every row, which is
 * right for a list of like things (repos, accounts, tools) and wrong for a
 * page of preferences, where consecutive rows are often facets of the same
 * choice.
 */
export function SettingCard({
  className,
  xstyle,
  style,
  appearance,
  ...props
}: React.ComponentProps<"div"> & XstyleProp & SurfaceProps) {
  return (
    <SettingCardSurface
      {...props}
      className={className}
      xstyle={xstyle}
      style={style}
      onboarding={useSurfaceOnboarding(appearance)}
    />
  );
}

function SettingCardSurface({
  className,
  xstyle,
  style,
  onboarding,
  ...props
}: React.ComponentProps<"div"> &
  XstyleProp & { onboarding: Styles | null | undefined }) {
  const asPage = React.useContext(SettingsAsPage);
  return (
    <div
      data-setting-card=""
      {...props}
      {...sx(
        [
          styles.surface,
          styles.clip,
          asPage && styles.surfacePage,
          xstyle,
          onboarding,
        ],
        className,
        style,
      )}
    />
  );
}

/**
 * Rows that answer one question, carried as a single child of `SettingCard`:
 * no rule between them, one rule above the group. "Group by" and "Group by
 * project" are one setting asked twice, not two settings.
 */
export function SettingGroup({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  return <div {...props} {...sx([styles.group, xstyle], className, style)} />;
}

/**
 * The rows of a settings group that hasn't arrived, standing in for the rows
 * it will become.
 *
 * A settings page is a column of groups, and a group that answers with a
 * centred spinner takes its whole block out of the page until it resolves —
 * so a page with three of them is three holes that fill in at different
 * moments, each one shoving what is under it. Ghost rows keep the block's
 * shape, so the page arrives once.
 *
 * Built out of the real `SettingCard` and `SettingRow` rather than beside
 * them: the seams come from SettingCard's own divider rule and the padding from
 * the row itself, so a change to either is inherited here instead of being
 * something to remember. That is what the hand-tuned `rowClassName` on the
 * one call site that nested `ListSkeleton` inside a card was already drifting
 * away from.
 *
 * No ghost control on the right. Every real row has one, but they are all the
 * same right-aligned pill, and a column of identical grey pills reads as
 * broken buttons where ragged text bars read as titles about to arrive — the
 * argument `SKELETON_WIDTHS` makes in ui/state. Controls are `ml-auto`, so
 * nothing on the left moves when they land.
 *
 * A leading tile is the opposite case and `icon` draws one: it sets where the
 * text starts, so leaving it out on a list that has one means every bar slides
 * right as the rows arrive — the one thing a placeholder exists to prevent.
 * Pass the size the real `IconTile` takes; the corner comes from the tile's own
 * rule, so the two can't drift.
 */
export function SettingCardSkeleton({
  rows = 3,
  icon,
  label = "Loading",
  appearance,
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div"> &
  SurfaceProps & {
    rows?: number;
    /** Tile size in px, matching the `IconTile` these rows carry. */
    icon?: number;
    label?: string;
  }) {
  // A control plate's stand-in takes the plate without its cast shadow, at
  // the height of the row it becomes.
  const onboarding = useSurfaceOnboarding(appearance, false);
  return (
    <Skeleton label={label} className={className} {...props}>
      <SettingCardSurface
        onboarding={
          onboarding &&
          appearance === "control" && [onboarding, styles.skeletonControl]
        }
      >
        {GHOST_ROWS.slice(0, rows).map((row) => (
          <GhostRow key={row.title} row={row} icon={icon} />
        ))}
      </SettingCardSurface>
    </Skeleton>
  );
}

/** One row of `SettingCardSkeleton`, for a single row still arriving inside
 *  a card that has already drawn (one integration among loaded ones). */
export function SettingRowSkeleton({
  icon,
  label = "Loading",
  ...props
}: React.ComponentPropsWithoutRef<"div"> & {
  /** Tile size in px, matching the `IconTile` the row carries. */
  icon?: number;
  label?: string;
}) {
  return (
    <Skeleton label={label} {...props}>
      <GhostRow row={GHOST_ROWS[0]!} icon={icon} />
    </Skeleton>
  );
}

function GhostRow({
  row,
  icon,
}: {
  row: (typeof GHOST_ROWS)[number];
  icon: number | undefined;
}) {
  return (
    <div {...stylex.props(styles.row, icon !== undefined && styles.rowTile)}>
      {icon !== undefined && (
        // Inline size, like IconTile's own: the tile scale is a
        // number a caller passes, not a step in the class scale.
        <SkeletonBar
          className={markTileClass(icon)}
          style={{ width: icon, height: icon }}
        />
      )}
      <SettingRowText>
        <SkeletonBar width={row.title} />
        <SkeletonBar width={row.description} line="supporting" />
      </SettingRowText>
    </div>
  );
}

/**
 * A short name over a long sentence, which is the proportion a real settings
 * row has — the title is a repo or a tool, the description is a line of prose
 * about it. Ragged for the reason ui/state gives, and paired rather than drawn
 * from one pool so a title never comes out longer than the sentence under it.
 */
const GHOST_ROWS = [
  { title: "34%", description: "78%" },
  { title: "22%", description: "54%" },
  { title: "41%", description: "67%" },
  { title: "27%", description: "85%" },
  { title: "36%", description: "61%" },
  { title: "24%", description: "73%" },
];

/** A section for content that isn't a list of rows — an editor, a picker, a
 * filter bar. Same surface SettingCard gives rows, so a page of prose sits in
 * the page's rhythm instead of floating on it. */
export function SettingsSection({
  className,
  appearance = "plate",
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> &
  XstyleProp & {
    /** `flat`: a panel inside a dialog rather than a settings plate. No
     *  edge, the panel fill, a tighter 16px pad. */
    appearance?: "plate" | "flat";
  }) {
  const asPage = React.useContext(SettingsAsPage);
  const onboarding = useSurfaceOnboarding("plate");
  return (
    <div
      {...props}
      {...sx(
        [
          styles.surface,
          styles.sectionPad,
          appearance === "flat" && styles.sectionFlat,
          asPage && styles.surfacePage,
          xstyle,
          onboarding,
        ],
        className,
        style,
      )}
    />
  );
}

/**
 * One setting: its label and description on the left, its control on the
 * right. On a phone, text keeps at least 45% of the row and the control takes
 * what is left: a compact control stays beside the text, and one too wide for
 * that wraps onto its own line, right-aligned, rather than truncating its
 * value.
 *
 * Rows are centered, which is right while the text is a title and one line of
 * description. A row that grows past that (an account with usage bars) should
 * pass `items-start`: an avatar and a control floating in the middle of a tall
 * row read as unanchored, and top-aligning ties them to the title they belong
 * to.
 */
export function SettingRow({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  return <div {...props} {...sx([styles.row, xstyle], className, style)} />;
}

export function SettingRowText({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  return <div {...props} {...sx([styles.rowText, xstyle], className, style)} />;
}

export function SettingRowTitle({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  const onboarding = React.useContext(SettingsOnboarding);
  // data-setting-title mirrors data-setting-description below: a hook
  // Settings sets their leading from.
  return (
    <div
      data-setting-title=""
      {...props}
      {...sx(
        [styles.rowTitle, xstyle, onboarding && styles.titleOnboarding],
        className,
        style,
      )}
    />
  );
}

export function SettingRowDescription({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  return (
    <div
      data-setting-description=""
      {...props}
      {...sx([styles.rowDescription, xstyle], cn(SELECTABLE, className), style)}
    />
  );
}

/** The row's control, at the right. On a phone the control's own children
 *  cap at the row's width: base-global.css does that off
 *  `data-setting-control`, since a style on this box cannot reach them. */
export function SettingRowControl({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  return (
    <div
      {...props}
      data-setting-control=""
      {...sx([styles.rowControl, xstyle], className, style)}
    />
  );
}

/**
 * A row that opens a page: a repository, a memory category, anything the
 * settings list drills into. The whole row is the button, padded like a
 * SettingRow so it lines up with the rows around it, with the chevron that
 * says it goes somewhere. `trailing` sits before the chevron (a count, a
 * status chip); on a phone it moves under the text, where the row has the
 * width for it, rather than squeezing the description into a narrow column.
 */
export function SettingLinkRow({
  children,
  leading,
  trailing,
  className,
  type = "button",
  ...props
}: React.ComponentPropsWithoutRef<"button"> & {
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  return (
    <button
      type={type}
      {...props}
      {...sx([linkRowMarker, styles.linkRow, focusStyles.ringInset], className)}
    >
      {leading}
      <span {...stylex.props(styles.rowText)}>
        {children}
        {trailing && (
          <span {...stylex.props(styles.linkTrailingPhone)}>{trailing}</span>
        )}
      </span>
      {trailing && (
        <span {...stylex.props(styles.linkTrailing)}>{trailing}</span>
      )}
      <IconChevronRight size={20} {...stylex.props(styles.linkChevron)} />
    </button>
  );
}

/**
 * A row's state, read before its actions: a dot and a word. Connected rows
 * carry one and unconnected rows carry a Connect button, which is what keeps
 * the two apart at a glance. A row whose only difference is the verb on a
 * neutral button ("Connect" vs "Disconnect") reads as the same row twice.
 */
export function StatusChip({ label, dot }: { label: string; dot: string }) {
  return (
    <span {...stylex.props(styles.chip)}>
      <span {...stylex.props(styles.chipDot)} style={{ background: dot }} />
      {label}
    </span>
  );
}

export function SettingsHint({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  const asPage = React.useContext(SettingsAsPage);
  const onboarding = React.useContext(SettingsOnboarding);
  return (
    <div
      {...props}
      {...sx(
        [
          styles.hint,
          asPage && styles.hintPage,
          xstyle,
          onboarding && styles.hintOnboarding,
        ],
        cn(SELECTABLE, className),
        style,
      )}
    />
  );
}

export function SettingsForm({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  const onboarding = useSurfaceOnboarding("plate");
  return (
    <div
      {...props}
      {...sx(
        [styles.surface, styles.form, xstyle, onboarding],
        className,
        style,
      )}
    />
  );
}

export function SettingsFormTitle({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  const onboarding = React.useContext(SettingsOnboarding);
  return (
    <div
      data-setting-title=""
      {...props}
      {...sx(
        [styles.formTitle, xstyle, onboarding && styles.titleOnboarding],
        className,
        style,
      )}
    />
  );
}

export function SettingsFormRow({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  return <div {...props} {...sx([styles.formRow, xstyle], className, style)} />;
}

export function SettingsField({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"label"> & XstyleProp) {
  return <label {...props} {...sx([styles.field, xstyle], className, style)} />;
}

export function SettingsFormActions({
  className,
  xstyle,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & XstyleProp) {
  return (
    <div {...props} {...sx([styles.formActions, xstyle], className, style)} />
  );
}

/** The Settings window's tinted glass tone (lib/settings-classes panel),
 *  so the back bar takes the window's colour, not the plain page's. */
const WINDOW_TONE = `var(--settings-window-tone, ${color.page})`;

const styles = stylex.create({
  panel: { width: "100%", maxWidth: geometry.settingsColumn },
  panelPage: { maxWidth: "none" },
  // The back bar: the close button's row, mirrored. It sits over the top of
  // the scrolling column on glass of the window's page colour, so rows
  // passing under it soften rather than collide with the crumbs.
  backBar: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    // The close button's own spot, mirrored: 16px in, less the 4px and 6px
    // it is pulled toward the corner (ui/modal close).
    paddingTop: space.s12,
    paddingBottom: space.s16,
    paddingLeft: space.s10,
    // Clear of the close button in the other corner.
    paddingRight: space.s48,
    pointerEvents: "none",
    "::before": {
      content: "''",
      position: "absolute",
      inset: space.s0,
      zIndex: -1,
      backgroundImage: `linear-gradient(to bottom, color-mix(in srgb, ${WINDOW_TONE} 88%, transparent) 0%, color-mix(in srgb, ${WINDOW_TONE} 70%, transparent) 60%, transparent 100%)`,
      backdropFilter: blur.sheetSearch,
      WebkitBackdropFilter: blur.sheetSearch,
      WebkitMaskImage: `linear-gradient(to bottom, ${color.mask} 0%, ${color.mask} 60%, transparent 100%)`,
      maskImage: `linear-gradient(to bottom, ${color.mask} 0%, ${color.mask} 60%, transparent 100%)`,
    },
  },
  // The bar lets clicks through to the page; its controls take them.
  backHit: { pointerEvents: "auto", display: "flex" },
  crumbs: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s2,
    margin: space.s0,
    padding: space.s0,
    listStyle: "none",
  },
  crumbSeparator: { display: "flex", color: color.faint },
  crumbCurrent: {
    minWidth: 0,
    overflow: "hidden",
    paddingInline: space.s6,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  backClearance: { height: space.s32 },
  header: {
    marginBottom: space.s20,
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: space.s16,
    paddingInline: space.s20,
  },
  shrinkable: { minWidth: 0 },
  partTitle: { fontSize: text.title },
  pageTitle: {
    margin: space.s0,
    fontSize: text.pageTitle,
    lineHeight: leading.heading,
    fontWeight: weight.title,
    letterSpacing: tracking.title,
    color: color.fg,
  },
  // 400, like every supporting line: base.css runs the app at 500.
  headerDescription: {
    margin: space.s0,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  belowTitle: { marginTop: space.s6 },
  actions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  // A group's card and the hint under it read as one block, so the space
  // above the next label is what separates the groups.
  groupLabel: {
    marginBottom: space.s8,
    // First on the page only in the phone sheet, which drops the header.
    marginTop: { default: geometry.settingsGroupGap, ":first-child": 0 },
    display: "flex",
    minHeight: space.s24,
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space.s8,
    rowGap: space.s6,
    paddingInline: space.s20,
  },
  // As a Library page: the quiet group label every list there uses
  // (lib/pr-list-classes.ts `groupLabel`), on the page title's edge.
  groupLabelPage: {
    paddingInline: space.s0,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  // First run: the group's label reads as body text.
  groupLabelOnboarding: { fontSize: text.body, color: color.fg },
  groupCount: {
    marginInlineStart: space.s8,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.faint,
  },
  groupActions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s6,
  },
  surface: {
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    borderWidth: geometry.hairline,
    borderStyle: "solid",
    borderColor: color.settingsPlateEdge,
    backgroundColor: color.settingsPlate,
  },
  clip: { overflow: "hidden" },
  // First run: the step's panel is already the surface, so a plate on it
  // goes flat.
  surfaceFlat: {
    borderWidth: 0,
    backgroundColor: color.transparent,
    boxShadow: "none",
    backdropFilter: "none",
  },
  // First run's personal GitHub card (and its stand-in): a button's plate
  // with a control's edge, the one card left standing on the step.
  surfaceControl: {
    borderColor: color.line,
    backgroundColor: color.button,
  },
  surfaceControlShadow: { boxShadow: shadow.sm },
  skeletonControl: { minHeight: firstMile.skeletonCard },
  // As a Library page the plate goes: its rows sit on the page like every
  // other list there (Pull requests, Issues), divided by the same inset
  // rules, and the block outdents by the rows' own padding so their text
  // lines up with the page title.
  surfacePage: {
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: color.transparent,
    marginInline: `calc(-1 * ${space.s20})`,
  },
  sectionPad: { padding: space.s20 },
  sectionFlat: {
    borderWidth: 0,
    backgroundColor: color.panel,
    padding: space.s16,
  },
  group: { display: "flex", flexDirection: "column" },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s16,
    rowGap: space.s10,
    paddingInline: space.s20,
    // 12, not 16: a setting is one line to scan, as a macOS grouped form
    // draws it, and 16 made a card of five switches a page tall.
    paddingBlock: space.s12,
  },
  rowTile: { columnGap: space.s12, rowGap: space.s12 },
  rowText: {
    minWidth: { default: 0, [media.phone]: "45%" },
    flex: "1 1 0%",
  },
  rowTitle: {
    fontSize: text.itemTitle,
    lineHeight: leading.heading,
    fontWeight: weight.medium,
    color: color.fg,
  },
  // First run: a row's title steps up to the dialog title (body on a
  // phone).
  titleOnboarding: {
    fontSize: { default: text.title, [media.phone]: text.body },
  },
  rowDescription: {
    marginTop: space.s4,
    fontSize: { default: text.label, [media.phone]: text.meta },
    fontWeight: weight.regular,
    color: color.dim,
  },
  linkRow: {
    // The <button>'s own line, which Settings retunes to body leading.
    lineHeight: leading.normal,
    display: "flex",
    width: "100%",
    alignItems: "center",
    gap: space.s12,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    paddingInline: space.s20,
    paddingBlock: space.s12,
    borderWidth: 0,
    // No fill on hover, as macOS System Settings draws it: the chevron and
    // the value beside it darken instead (linkRowMarker).
    backgroundColor: color.transparent,
    color: color.fg,
    textAlign: "left",
    cursor: "pointer",
  },
  linkChevron: {
    flexShrink: 0,
    color: {
      default: color.faint,
      [stylex.when.ancestor(":hover", linkRowMarker)]: {
        default: null,
        [media.hover]: color.fg,
      },
    },
    transitionProperty: "color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  // The value a row shows (an email, a time zone) is dim at rest and full
  // ink on hover; a trailing chip that sets its own colour keeps it.
  linkTrailing: {
    display: { default: "flex", [media.phone]: "none" },
    flexShrink: 0,
    alignItems: "center",
    color: {
      default: color.dim,
      [stylex.when.ancestor(":hover", linkRowMarker)]: {
        default: null,
        [media.hover]: color.fg,
      },
    },
    transitionProperty: "color",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  linkTrailingPhone: {
    display: { default: "none", [media.phone]: "flex" },
    marginTop: space.s6,
  },
  rowControl: {
    marginInlineStart: "auto",
    flexShrink: 0,
    maxWidth: "100%",
  },
  chip: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    color: color.dim,
  },
  chipDot: {
    width: geometry.dotSmall,
    height: geometry.dotSmall,
    borderRadius: radius.pill,
  },
  hint: {
    marginTop: space.s8,
    paddingInline: space.s20,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  hintPage: { paddingInline: space.s0 },
  hintOnboarding: { lineHeight: leading.body, color: color.faint },
  form: {
    marginBottom: space.s12,
    display: "flex",
    flexDirection: "column",
    gap: space.s14,
    padding: space.s20,
  },
  formTitle: {
    marginBottom: space.s16,
    fontSize: text.itemTitle,
    lineHeight: leading.heading,
    fontWeight: weight.strong,
    color: color.fg,
  },
  formRow: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [media.small]: "repeat(1, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
  field: {
    marginBottom: space.s12,
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s6,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  formActions: {
    marginTop: space.s4,
    display: "flex",
    justifyContent: "flex-end",
    gap: space.s8,
  },
});

/**
 * The ⋯ that opens a row's overflow menu, as the control it is: a quiet
 * small icon Button (26px, 44px on a phone). Render it as the trigger,
 * `<Menu.Trigger aria-label="Manage …" render={<RowMenuButton />} />`, so
 * every settings row's actions open from the same button.
 */
export function RowMenuButton(props: ButtonProps) {
  return (
    <Button
      variant="quiet"
      size="sm"
      icon={<IconDotsHorizontal size={20} />}
      {...props}
    />
  );
}

/**
 * The plate as a class string, for a list that draws its own rows on it (the
 * phone settings sheet's section list and account card).
 */
export const SETTINGS_PLATE =
  stylex.props(styles.surface, styles.clip).className ?? "";
