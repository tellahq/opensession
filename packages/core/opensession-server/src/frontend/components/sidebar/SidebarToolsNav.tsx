import * as stylex from "@stylexjs/stylex";
import React from "react";
import type { TeamMember } from "../TeamPresence";
import { TeamLensMenu } from "../TeamPresence";
import { IconEyeOff } from "../icons";
import { OrganizationSwitcher } from "../OrganizationSwitcher";
import { sidebarToolRow } from "../../lib/sidebar-classes";
import { CAP_LABEL } from "../../lib/cap-label";
import { cn } from "../../ui/cn";
import { classString } from "../../ui/sx";
import { SidebarToolRow } from "./SidebarRowButton";
import type { SidebarToolId } from "../../lib/sidebar-tools";
import type { SupportSurface } from "../../lib/support-surface";
import { ContextMenu, MENU_ICON } from "../../ui/menu";
import { SidebarToolRows, type SidebarMenuTool } from "./SidebarToolsMenu";
import { toolGlyph } from "./sidebar-tools-model";
import { sidebarToolMarker, teamLensMarker } from "../../lib/sidebar.stylex";
import { CountBadge } from "../../ui/badge";
import {
  color,
  geometry,
  media,
  sidebarScale,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";

const styles = stylex.create({
  glyph: {
    display: "inline-flex",
    color: {
      default: color.faint,
      [stylex.when.ancestor(":hover", sidebarToolMarker)]: {
        default: null,
        [media.hover]: color.dim,
      },
    },
  },
  glyphActive: { color: color.dim },
  // Centred on the row whatever row wears this body: a `ListRow` (the
  // Channels and place lists) aligns its children to the top, which put a
  // cap-trimmed label at the glyph's top edge.
  centered: { alignSelf: "center" },
  // Both counts end on the row's trailing edge. Something waiting on you
  // is the app's one inline count badge; a plain tally (how many unread,
  // how many drafts) is set apart by ink alone, like Needs you's count.
  count: { marginLeft: "auto" },
  // In the badge's column: as wide as its circle, the digits centred in it
  // on their cap band, so a tally and a badge on the next row line up.
  tally: {
    flexShrink: 0,
    minWidth: geometry.countBadgeInline,
    marginLeft: "auto",
    textAlign: "center",
    textBox: "trim-both cap alphabetic",
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  // `--sidebar-nav-x` is the sidebar's own (SIDEBAR_NAV_X); the strip reads
  // it rather than setting one, so the tools sit on the same edges as the
  // lists under them.
  nav: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    paddingInline: sidebarScale.navXVar,
    paddingTop: { default: space.s8, [media.desktop]: space.s2 },
    paddingBottom: space.s6,
  },
  phoneHidden: { display: { default: null, [media.phone]: "none" } },
  label: {
    minWidth: 0,
    flex: "1 1 0%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  teamRow: { position: "relative" },
  // Placement the Button's layout styles don't take; it sets none of these
  // (its padding is inline only), so a separate class is safe.
  teamLens: {
    position: "absolute",
    right: space.s8,
    top: "50%",
    translate: "0 -50%",
    paddingBlock: { default: null, [media.phone]: space.s10 },
    // The faces ring themselves in the surface under the trigger.
    "--team-face-ring": {
      default: sidebarScale.faceRing,
      ":is([data-popup-open])": color.rowChip,
      [stylex.when.ancestor(":hover", teamLensMarker)]: color.rowChip,
    },
  },
});

export interface SidebarToolsNavItem {
  id: SidebarToolId;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
  title?: string;
  count?: number;
}

/** One row of the tools strip (see `sidebarToolRow`). The new layout's
 *  place lists and the channels list wear it too. */
export function sidebarToolRowClass(active: boolean) {
  return sidebarToolRow(active);
}

export function SidebarToolRowBody({
  icon,
  label,
  count,
  countLabel,
  tally,
  active,
}: {
  icon: React.ReactNode;
  label: string;
  /** Something waiting on you (new mentions, tasks): the accent badge. */
  count?: number;
  /** What the badge counts, for a screen reader ("2 new mentions"). */
  countLabel?: string;
  /** A plain number of things (unread conversations, drafts): faint. */
  tally?: number;
  active: boolean;
}) {
  return (
    <>
      <span
        {...stylex.props(
          styles.glyph,
          styles.centered,
          active && styles.glyphActive,
        )}
      >
        {toolGlyph(icon, 22)}
      </span>
      {/* Cap band, so the word centres on the glyph beside it rather than
          its line box, whose descender space put the letters high. */}
      <span className={cn(CAP_LABEL, classString(styles.centered))}>
        {label}
      </span>
      {count ? (
        <CountBadge
          inline
          count={count}
          label={countLabel ?? String(count)}
          className={classString(styles.count, styles.centered)}
        />
      ) : tally ? (
        <span {...stylex.props(styles.tally, styles.centered)}>{tally}</span>
      ) : null}
    </>
  );
}

export function SidebarToolsNav({
  connected,
  isPhone,
  tools,
  menuTools,
  team,
  personLensValue,
  personLensName,
  onOpenSettings,
  onSetToolVisible,
  onSetSupportSurface,
  onPickPerson,
}: {
  connected: boolean;
  isPhone: boolean;
  tools: SidebarToolsNavItem[];
  menuTools: SidebarMenuTool[];
  team: TeamMember[];
  personLensValue: string;
  personLensName: string;
  onOpenSettings: () => void;
  onSetToolVisible: (id: SidebarToolId, shown: boolean) => void;
  onSetSupportSurface: (surface: SupportSurface) => void;
  onPickPerson: (person: string) => void;
}) {
  return (
    <nav
      // One vertical list at every width: the sidebar is a column of rows.
      // The organization row leads on desktop, pulled closer to the fixed
      // top bar; phones keep the original spacing.
      {...stylex.props(styles.nav)}
    >
      <div {...stylex.props(styles.phoneHidden)}>
        <OrganizationSwitcher
          connected={connected}
          onOpenSettings={onOpenSettings}
        />
      </div>
      {tools.map((tool) => {
        const rowBody = (
          <SidebarToolRowBody
            icon={tool.icon}
            label={tool.label}
            count={tool.count}
            active={tool.active}
          />
        );
        // Right-click drops this tool from the strip, the same gesture
        // the feed headers use to hide themselves, and opens the chooser
        // that puts any of them back. Desktop only: phones have no
        // right-click, and the chooser is itself desktop-only, so a
        // stray long-press there would only be recoverable from
        // Settings.
        const row = isPhone ? (
          <SidebarToolRow
            key={tool.id}
            active={tool.active}
            onClick={() => tool.onClick()}
            title={tool.title}
          >
            {rowBody}
          </SidebarToolRow>
        ) : (
          <ContextMenu.Root key={tool.id}>
            <ContextMenu.Trigger
              render={
                <SidebarToolRow
                  active={tool.active}
                  onClick={() => tool.onClick()}
                  title={tool.title}
                />
              }
            >
              {rowBody}
            </ContextMenu.Trigger>
            {/* This menu is now the only place that chooses which tools
                show, since the band heading that held the menu is gone.
                "Remove from toolbar" leads, about the row you opened the
                menu on: the list under it can do the same thing by
                unticking that row, but the command names the tool you
                already aimed at, which is the common case and the one
                worth a click rather than a read. "Hide tools from sidebar"
                used to close the menu, and it went: it was the same decision
                as unticking every row, a step further than anyone reaches
                for by accident. */}
            <ContextMenu.Popup>
              <ContextMenu.Item
                onClick={() => onSetToolVisible(tool.id, false)}
              >
                <IconEyeOff size={20} className={MENU_ICON} />
                <span {...stylex.props(styles.label)}>Remove from toolbar</span>
              </ContextMenu.Item>
              <ContextMenu.Separator />
              <ContextMenu.Group>
                <ContextMenu.GroupLabel>Show in toolbar</ContextMenu.GroupLabel>
                {/* The same SidebarToolRows the sidebar's own right-click
                    menu lists, so the two menus cannot drift: each wears the
                    mark it wears in the sidebar, the tick sits at the trailing
                    edge, and Support stays a submenu of surfaces rather than a
                    tick. */}
                <SidebarToolRows
                  tools={menuTools}
                  onToggleTool={onSetToolVisible}
                  onSetSupport={onSetSupportSurface}
                />
              </ContextMenu.Group>
            </ContextMenu.Popup>
          </ContextMenu.Root>
        );
        // Feed carries the team at its right edge, with every face shown
        // neutrally, and lets you pick up someone's sidebar without
        // leaving the row you're on. The pile opens the same lens menu
        // the Feed page's own chips write, so the row is both a way in
        // and the shortcut past it. It has to be a sibling of the row,
        // not a child: a button can't nest one. Phones carry it too,
        // now that the tools are rows there rather than cards: the row
        // has the width for a pile at its right edge, and the pile is
        // its own target laid over it rather than a hover reveal, so a
        // tap on a face opens the lens and a tap anywhere else opens
        // Feed.
        if (tool.id !== "feed" || team.length === 0) return row;
        return (
          <div key={tool.id} {...stylex.props(teamLensMarker, styles.teamRow)}>
            {row}
            <TeamLensMenu
              members={team}
              size={20}
              max={4}
              // The ring is opaque so the face behind cannot bleed into
              // the gap. Match whichever sidebar surface the trigger is
              // currently painted on.
              ring="var(--team-face-ring)"
              compact
              side="right"
              align="start"
              value={personLensValue}
              label={personLensName}
              onPick={onPickPerson}
              // Phones pad the trigger out to the row's own height so
              // the faces are a thumb-sized target rather than a 24px
              // one. It stays a pill either way, so the padding is only
              // reach: nothing about it reads larger at rest.
              className={stylex.props(styles.teamLens).className}
            />
          </div>
        );
      })}
    </nav>
  );
}
