import { useCalmLayout } from "../../lib/calm-layout";
import { calmRows } from "./calm-rows";
import * as stylex from "@stylexjs/stylex";
import React from "react";
import type { NavigationActions } from "../../lib/navigation";
import {
  sidebarBandChevron,
  sidebarStyles,
  sidebarWorkspacesBand,
  sidebarWorkspacesTitle,
} from "../../lib/sidebar-classes";
import {
  sidebarBandMarker,
  sidebarWorkspacesHeadMarker,
} from "../../ui/markers.stylex";
import { focusStyles } from "../../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  media,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { lensGlyph } from "../../lib/sidebar.stylex";
import {
  personLensFilter,
  personLensValue,
  setFilter,
  useSidebarFilter,
} from "../../lib/sidebar-filter";
import { setSupportSurface } from "../../lib/support-surface";
import { Tooltip } from "../../ui/tooltip";
import { useTeamPresence } from "../TeamPresence";
import { UserAvatar } from "../UserAvatar";
import {
  IconChevronDown,
  IconDotsHorizontal,
  IconFilter,
  IconPeople,
  IconPlus,
  IconX,
} from "../icons";
import { RepoFilterChip } from "./Filters";
import type { SidebarToolsNavItem } from "./SidebarToolsNav";
import { SidebarToolsNav } from "./SidebarToolsNav";
import { ListRow } from "../../ui/list-row";
import { Button } from "../../ui/button";

interface SidebarChromeState {
  density: string;
  connected: boolean;
  isPhone: boolean;
  borrowedLens: boolean;
  workspacesOpen: boolean;
  repoInline: boolean;
  filterOpen: boolean;
  newSessionKeys: string[] | null;
}

interface SidebarChromeTools {
  tools: SidebarToolsNavItem[];
  menuTools: React.ComponentProps<typeof SidebarToolsNav>["menuTools"];
  team: ReturnType<typeof useTeamPresence>;
  onSetToolVisible: React.ComponentProps<
    typeof SidebarToolsNav
  >["onSetToolVisible"];
}

interface SidebarChromeIdentity {
  filter: ReturnType<typeof useSidebarFilter>;
  currentUser: string;
  personLensName: string;
  repos: string[];
}

interface SidebarChromeRefs {
  headRef: React.RefObject<HTMLDivElement | null>;
  titleRef: React.RefObject<HTMLElement | null>;
  actionsRef: React.RefObject<HTMLDivElement | null>;
  probeRef: React.RefObject<HTMLSpanElement | null>;
  setFilterButton: React.Dispatch<
    React.SetStateAction<HTMLButtonElement | null>
  >;
}

interface SidebarChromeActions {
  navigation: NavigationActions;
  setFilterOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onToggleWorkspaces: () => void;
}

interface SidebarChromeProps {
  state: SidebarChromeState;
  tools: SidebarChromeTools;
  identity: SidebarChromeIdentity;
  refs: SidebarChromeRefs;
  actions: SidebarChromeActions;
}

const styles = stylex.create({
  caption: { fontWeight: weight.heading },
  strip: { display: "block", maxWidth: "100%", minWidth: 0, flex: "none" },
  head: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    width: { default: null, [media.desktop]: "100%" },
  },
  // In someone else's sidebar this row IS the strip: one bar that names
  // whose lanes these are, takes you back out, and carries the header's
  // own actions.
  headLens: {
    minHeight: {
      default: controlHeight.xl,
      [media.phone]: lensGlyph.phoneHeight,
      [media.desktop]: space.s0,
    },
    width: "100%",
    height: { default: null, [media.desktop]: "100%" },
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.blueSoft,
    paddingLeft: { default: space.s12, [media.phone]: space.s14 },
    paddingRight: space.s4,
  },
  lensTitle: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    alignItems: "center",
    gap: space.s8,
    fontSize: { default: text.label, [media.phone]: text.body },
    lineHeight: { default: leading.label, [media.phone]: leading.body },
    color: color.fg,
  },
  lensGlyph: {
    flexShrink: 0,
    translate: {
      default: geometry.opticalNudge,
      [media.phone]: lensGlyph.phoneNudge,
    },
    color: color.dim,
  },
  lensName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: weight.strong,
  },
  toggle: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
    fontFamily: "inherit",
    fontSize: "inherit",
    fontStyle: "inherit",
    fontWeight: "inherit",
    lineHeight: "inherit",
  },
  hidden: { display: "none" },
  spacer: { minWidth: 0, flex: "1 1 0%" },
  actions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s6,
  },
});

export function SidebarChrome({
  state: {
    density,
    connected,
    isPhone,
    borrowedLens,
    workspacesOpen,
    repoInline,
    filterOpen,
    newSessionKeys,
  },
  tools: {
    tools: visibleTools,
    menuTools: sidebarMenuTools,
    team,
    onSetToolVisible: setToolVisible,
  },
  identity: { filter, currentUser, personLensName, repos },
  refs: { headRef, titleRef, actionsRef, probeRef, setFilterButton },
  actions: { navigation, setFilterOpen, onToggleWorkspaces },
}: SidebarChromeProps) {
  // On desktop the minibar holds the organization and the places, so the
  // strip that listed them goes and this heading names the one place left.
  const calm = useCalmLayout();
  const newLayout = !isPhone;
  return (
    <div
      // Desktop lifts this strip out of the scrollport, so it sets the rail's
      // own scales here rather than inheriting them from the scroll root. On
      // phones it is still the scroll's first child and reads the same values
      // twice, which costs nothing: they are one string either way.
      data-density={density}
      {...stylex.props(styles.strip, sidebarStyles.density, sidebarStyles.navX)}
      style={{ order: 0 }}
    >
      {/* The tools carry no heading. "Tools" named a handful of self-evident
      destinations (Home, Reviews, Tasks) sitting at the very top of the
      rail, where nothing else can be confused for them, and it cost a
      caption plus the gap around it before the first thing you can
      click. Phones already listed them bare; desktop matches now.

      Its two jobs moved rather than went: the collapse is gone (it hid
      at most a few rows and a collapsed band left the top of the
      sidebar looking empty), and the ••• menu that chose which tools
      show is now in the right-click menu on any tool row, beside the
      "Remove from toolbar" that already lived there. Take the last
      tool off and the organization selector remains; the sidebar's own
      right-click menu still lists every tool. */}
      {!newLayout && (
        <SidebarToolsNav
          connected={connected}
          isPhone={isPhone}
          tools={visibleTools}
          menuTools={sidebarMenuTools}
          team={team}
          personLensValue={personLensValue(filter.person, currentUser)}
          personLensName={personLensName}
          onOpenSettings={navigation.openSettings}
          onSetToolVisible={setToolVisible}
          onSetSupportSurface={setSupportSurface}
          onPickPerson={(next) =>
            setFilter({ person: personLensFilter(next, currentUser) })
          }
        />
      )}

      <div
        // In the new layout this row is fixed chrome above the scrollport,
        // so nothing pins against it.
        className={sidebarWorkspacesBand({ borrowedLens, newLayout })}
        data-sticky-head
      >
        <div
          // In someone else's sidebar this row is the lens bar. The name was
          // being said twice, once by a strip above the tools, once by this
          // heading, and each said it with its own ✕.
          {...stylex.props(
            sidebarWorkspacesHeadMarker,
            styles.head,
            borrowedLens && styles.headLens,
          )}
          ref={headRef}
        >
          {borrowedLens ? (
            <>
              {/* The bar reports the active lens. Closing it is a separate
              action at the far edge, so the label stays visually stable and
              the close control gets a full touch target. */}
              <div
                {...stylex.props(styles.lensTitle)}
                ref={(element) => {
                  titleRef.current = element;
                }}
              >
                {filter.person === "everyone" ? (
                  <IconPeople size={20} {...stylex.props(styles.lensGlyph)} />
                ) : (
                  filter.person !== "unassigned" && (
                    <UserAvatar name={personLensName} size={20} />
                  )
                )}
                <span {...stylex.props(styles.lensName)}>
                  {filter.person === "everyone"
                    ? "Everyone"
                    : filter.person === "unassigned"
                      ? "Unassigned"
                      : personLensName}
                </span>
              </div>
              <Tooltip label="Back to your workspaces">
                <Button
                  variant="ghost"
                  icon={<IconX size={20} aria-hidden="true" />}
                  onClick={() => setFilter({ person: "me" })}
                  aria-label="Back to your workspaces"
                />
              </Tooltip>
            </>
          ) : (
            <ListRow
              variant="bare"
              xstyle={[
                sidebarBandMarker,
                styles.toggle,
                focusStyles.ringInset,
                // On phones the caption is hidden and the chevron only paints on
                // hover, so while the band is open this button is a 22px row of
                // nothing between the tool cards and the first project. That row
                // is most of what made the strip read bottom-heavy, and an
                // invisible tap target is not an affordance worth its space.
                // Collapsed it stays: the chevron IS visible then
                // (sidebarBandChevron), and it is the only way to
                // open the band back up.
                isPhone && workspacesOpen && styles.hidden,
              ]}
              onClick={() => onToggleWorkspaces()}
              aria-expanded={workspacesOpen}
              title={
                workspacesOpen ? "Collapse workspaces" : "Expand workspaces"
              }
            >
              {/* The heading takes the same inset every other glyphless label
            does, so it starts on the column its repo tiles and lane
            captions do (see
            the band toggle). The sidebar header already reads as
            "Workspaces" on phones, so the in-header title is redundant
            there. */}
              <span
                className={
                  calm
                    ? stylex.props(calmRows.group, styles.caption).className
                    : sidebarWorkspacesTitle({
                        newLayout,
                        hidden: isPhone,
                      })
                }
                ref={(element) => {
                  titleRef.current = element;
                }}
              >
                {newLayout ? "Sessions" : "Workspaces"}
              </span>
              <IconChevronDown
                className={sidebarBandChevron({
                  collapsed: !workspacesOpen,
                  brighten: false,
                })}
                size={20}
                style={{
                  transform: workspacesOpen ? "none" : "rotate(-90deg)",
                }}
              />
            </ListRow>
          )}
          {/* Repo filter chip, inline behind the title when it fits. */}
          {filter.repo !== "all" && repoInline && (
            <RepoFilterChip
              repo={filter.repo}
              repos={repos}
              onClear={() => setFilter({ repo: "all" })}
              onSelect={(v) => setFilter({ repo: v })}
              variant="inline"
            />
          )}
          {/* The active lens label already grows to push its close control to
          this edge. Your own sidebar still needs the flexible spacer. */}
          {!borrowedLens && <div {...stylex.props(styles.spacer)} />}
          {/* Grouped so the pair's combined width can be measured when deciding
          whether the repo chip fits inline. Gone on phones, where filter
          moves to the top bar and the red FAB covers new-session. Gone in a
          borrowed lens too: both act on YOUR sidebar, so grouping or
          starting a session from inside someone else's bar is either a
          no-op you can't see or work filed somewhere you didn't mean. The
          bar keeps the one action that belongs to it, which is leaving. */}
          <div
            {...stylex.props(
              styles.actions,
              (isPhone || borrowedLens) && styles.hidden,
            )}
            ref={actionsRef}
          >
            <span
              {...stylex.props(
                calm && !filterOpen && filter.repo === "all" && calmRows.action,
              )}
            >
              <Tooltip label="Workspace options">
                <Button
                  ref={setFilterButton}
                  variant="ghost"
                  // Lit while its popover is open, as every Button whose popup
                  // is open is. A set filter is already spelled out in the
                  // header (the repo chip) and in the popover itself, so the
                  // button stays a plain glyph.
                  data-popup-open={filterOpen ? "" : undefined}
                  aria-expanded={filterOpen}
                  // A Base UI tooltip is a DESCRIPTION, not a name, so an
                  // icon-only trigger still needs one of its own. The phone twin
                  // below always carried this; the desktop button did not.
                  aria-label="Workspace options"
                  onClick={() => setFilterOpen((o) => !o)}
                  // 22, the scale's standalone step: these are section-header
                  // actions, not the primary buttons or window chrome that take
                  // 24. At 24 the plus drew a 16px span against the 15.5 of the
                  // search glyph in the titlebar row right above, and the
                  // filter is filled bars, so the pair read a step larger than
                  // the row they sit under.
                  icon={
                    calm ? (
                      <IconFilter size={20} />
                    ) : (
                      <IconDotsHorizontal size={22} />
                    )
                  }
                />
              </Tooltip>
            </span>
            {/* ⌘S, not the ⌘⌥N this used to advertise: that chord opens a
            sibling session inside the workspace you have open, while
            this button (onNewSession → the palette) starts one in a new
            workspace. */}
            <Tooltip label="New session" shortcut={newSessionKeys ?? undefined}>
              <Button
                variant="ghost"
                icon={<IconPlus size={22} />}
                aria-label="New session"
                onClick={navigation.openNewWorkspace}
              />
            </Tooltip>
          </div>
          {/* Off-layout probe: measures the chip's natural width so the effect
          above can decide whether it fits inline (never rendered visibly). */}
          {filter.repo !== "all" && (
            <RepoFilterChip repo={filter.repo} variant="probe" ref={probeRef} />
          )}
        </div>
      </div>
    </div>
  );
}
