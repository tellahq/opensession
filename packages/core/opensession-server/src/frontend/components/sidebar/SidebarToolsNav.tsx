import React from "react";
import type { TeamMember } from "../TeamPresence";
import { TeamLensMenu } from "../TeamPresence";
import { IconEyeOff } from "../icons";
import { OrganizationSwitcher } from "../OrganizationSwitcher";
import { sidebarToolRow } from "../../lib/sidebar-classes";
import { SidebarToolRow } from "./SidebarRowButton";
import type { SidebarToolId } from "../../lib/sidebar-tools";
import type { SupportSurface } from "../../lib/support-surface";
import { cn } from "../../ui/cn";
import { ContextMenu, MENU_ICON } from "../../ui/menu";
import { SidebarToolRows, type SidebarMenuTool } from "./SidebarToolsMenu";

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
  active,
}: {
  icon: React.ReactNode;
  label: string;
  count?: number;
  active: boolean;
}) {
  return (
    <>
      <span
        className={cn(
          "inline-flex text-faint [&_svg]:size-5.5",
          active ? "text-dim" : "group-hover:text-dim",
        )}
      >
        {icon}
      </span>
      {label}
      {!!count && (
        // `rounded-full`, not `rounded-capsule`: this pill never
        // carried a corner-shape, and rounded-full is the one
        // radius spelling base.css does NOT squircle.
        <span className="ml-auto rounded-full bg-accent px-1.5 py-px text-meta leading-body font-semibold text-on-accent">
          {count}
        </span>
      )}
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
      className={cn(
        // `--sidebar-nav-x` is the sidebar's own (SIDEBAR_NAV_X); the strip
        // reads it rather than setting one, so the tools sit on the same
        // edges as the lists under them.
        //
        // One vertical list at every width. Phones used to get a
        // horizontally-scrolling line of Slack-home style tap cards, which
        // put the tools in a different language from everything under
        // them: the sidebar is a column of rows, and the cards were a
        // sideways shelf that kept its own tail off the right edge. A list
        // reads the same on both clients, shows every tool at once without
        // a gesture, and takes a quarter of the height per tool.
        //
        // The organization row leads this rail on desktop now that the old
        // heading is gone. Pull it slightly closer to the fixed top bar there;
        // phones keep the original spacing because their first row is a tool.
        "flex flex-col gap-0.5 px-[var(--sidebar-nav-x)] pt-2 pb-1.5 desktop:pt-0.5",
      )}
    >
      <div className="phone:hidden">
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
                <span className="min-w-0 flex-1 truncate">
                  Remove from toolbar
                </span>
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
          <div key={tool.id} className="group/team-lens relative">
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
              className="absolute right-2 top-1/2 -translate-y-1/2 phone:py-2.5 [--team-face-ring:var(--sidebar-bg)] group-hover/team-lens:[--team-face-ring:var(--row-chip)] data-[popup-open]:[--team-face-ring:var(--row-chip)]"
            />
          </div>
        );
      })}
    </nav>
  );
}
