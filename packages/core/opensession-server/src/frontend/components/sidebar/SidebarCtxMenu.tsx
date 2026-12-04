import * as stylex from "@stylexjs/stylex";
import { statusMenuIcon } from "../../lib/sidebar-lanes";
import { MINE_STATUS_META, type CtxEntry } from "../../lib/sidebar-types";
import { snoozePresets } from "../../lib/snoozes";
import { ROW_COLORS } from "../../lib/row-colors";
import {
  IconMoon,
  IconPalette,
  IconPeople,
  IconRepo,
  IconStatusRing,
} from "../icons";
import { repoLabel } from "../RepoTile";
import { RepoFlyout } from "./RepoFlyout";
import { repoMenuScale } from "../../lib/sidebar.stylex";
import { UserAvatar } from "../UserAvatar";
import { useWorkspaceCollaborators } from "../WorkspaceCollaborators";
import { useWorkspaceRecord } from "../../lib/workspace-records";
import React from "react";
import { Menu, MENU_ICON } from "../../ui/menu";
import { InlineAlert } from "../../ui/state";
import { cn } from "../../ui/cn";
import { color, radius, space, text, weight } from "../../ui/tokens.stylex";

const styles = stylex.create({
  glyph: { display: "inline-flex" },
  empty: {
    paddingInline: space.s8,
    paddingBlock: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  // The alert's plain look sets no padding, so a separate class is safe.
  alert: { paddingInline: space.s8, paddingBlock: space.s4 },
  slot: { width: space.s20, height: space.s20, flexShrink: 0 },
  swatchSlot: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  swatch: { width: space.s12, height: space.s12, borderRadius: radius.pill },
  contents: { display: "contents" },
  repoPopup: { minWidth: repoMenuScale.minWidth },
});

/** A row's leading glyph, in the menu's quieter ink unless the row is a
 *  destructive one, whose glyph takes the row's red. */
function Glyph({
  children,
  danger,
}: {
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    // MENU_ICON is the menu's icon ink, no property of the glyph box's.
    <span
      className={cn(stylex.props(styles.glyph).className, !danger && MENU_ICON)}
    >
      {children}
    </span>
  );
}

/** A row that opens a flyout: the leading glyph, the label, what the choice
 *  currently says, and the chevron every submenu trigger wears. */
function FlyoutTrigger({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value?: string;
}) {
  return (
    <Menu.SubmenuTrigger>
      <Glyph>{icon}</Glyph>
      <Menu.Label>{label}</Menu.Label>
      {value && <Menu.Shortcut>{value}</Menu.Shortcut>}
      <Menu.SubmenuArrow />
    </Menu.SubmenuTrigger>
  );
}

/** The Collaborators flyout: every teammate with a tick, toggled in place so
 *  several can be added without reopening the menu. */
function CollaboratorsFlyout({
  workspaceId,
  sessionId,
}: {
  workspaceId: string;
  sessionId?: string;
}) {
  const state = useWorkspaceCollaborators(workspaceId, sessionId);
  return (
    <>
      {state?.candidates.length ? (
        state.candidates.map((name) => (
          <Menu.Item
            key={name}
            closeOnClick={false}
            onClick={() => state.toggle(name)}
          >
            <UserAvatar name={name} size={20} edge={false} />
            <Menu.Label>{name}</Menu.Label>
            <Menu.Check on={state.isOn(name)} />
          </Menu.Item>
        ))
      ) : (
        <div {...stylex.props(styles.empty)}>No teammates</div>
      )}
      {state?.error && (
        <InlineAlert appearance="plain" xstyle={styles.alert}>
          {state.error}
        </InlineAlert>
      )}
    </>
  );
}

/**
 * The right-click menu of a sidebar row: a Menu opened at the pointer, its
 * flyouts real submenus, so it moves, reads and answers the keyboard like
 * every other menu in the app.
 */
export function SidebarCtxMenu({
  x,
  y,
  entries,
  onClose,
}: {
  x: number;
  y: number;
  entries: CtxEntry[];
  onClose: () => void;
}) {
  // A zero-size box at the pointer, for the popup to open from.
  const anchor = {
    getBoundingClientRect: () =>
      DOMRect.fromRect({ x, y, width: 0, height: 0 }),
  };
  const collaboratorsEntry = entries.find(
    (e): e is Extract<CtxEntry, { kind: "collaborators" }> =>
      e.kind === "collaborators",
  );
  const collaboratorCount =
    useWorkspaceRecord(collaboratorsEntry?.workspaceId ?? null)?.collaborators
      ?.length ?? 0;

  const row = (entry: CtxEntry, i: number): React.ReactNode => {
    switch (entry.kind) {
      case "sep":
        return <Menu.Separator key={i} />;
      case "label":
        return null;
      case "status":
        return (
          <Menu.SubmenuRoot key={i}>
            <FlyoutTrigger
              icon={<IconStatusRing size={20} />}
              label="Set status"
            />
            <Menu.Popup>
              {MINE_STATUS_META.map((m) => (
                <Menu.Item
                  key={m.key}
                  onClick={() =>
                    entry.onPick(entry.current === m.key ? null : m.key)
                  }
                >
                  {statusMenuIcon(m.key, m.dotColor)}
                  <Menu.Label>{m.label}</Menu.Label>
                  <Menu.Check on={entry.current === m.key} />
                </Menu.Item>
              ))}
              <Menu.Separator />
              <Menu.Item onClick={() => entry.onPick(null)}>
                <span {...stylex.props(styles.slot)} />
                <Menu.Label>Auto (default)</Menu.Label>
                <Menu.Check on={entry.current === null} />
              </Menu.Item>
            </Menu.Popup>
          </Menu.SubmenuRoot>
        );
      case "collaborators":
        return (
          <Menu.SubmenuRoot key={i}>
            <FlyoutTrigger
              icon={<IconPeople size={20} />}
              label="Collaborators"
              value={collaboratorCount ? String(collaboratorCount) : undefined}
            />
            <Menu.Popup>
              <CollaboratorsFlyout
                workspaceId={entry.workspaceId}
                sessionId={entry.sessionId}
              />
            </Menu.Popup>
          </Menu.SubmenuRoot>
        );
      case "color":
        return (
          <Menu.SubmenuRoot key={i}>
            <FlyoutTrigger
              icon={<IconPalette size={20} />}
              label="Color"
              value={ROW_COLORS.find((c) => c.key === entry.current)?.label}
            />
            <Menu.Popup>
              {ROW_COLORS.map((c) => (
                <Menu.Item key={c.key} onClick={() => entry.onPick(c.key)}>
                  <span {...stylex.props(styles.slot, styles.swatchSlot)}>
                    <span
                      {...stylex.props(styles.swatch)}
                      style={{ background: c.hex }}
                    />
                  </span>
                  <Menu.Label>{c.label}</Menu.Label>
                  <Menu.Check on={entry.current === c.key} />
                </Menu.Item>
              ))}
              <Menu.Separator />
              <Menu.Item onClick={() => entry.onPick(null)}>
                <span {...stylex.props(styles.slot)} />
                <Menu.Label>None</Menu.Label>
                <Menu.Check on={entry.current === null} />
              </Menu.Item>
            </Menu.Popup>
          </Menu.SubmenuRoot>
        );
      case "repo":
        return (
          <Menu.SubmenuRoot key={i}>
            <FlyoutTrigger
              icon={<IconRepo size={20} />}
              label="Change repository"
              value={repoLabel(entry.session.repo || "repository")}
            />
            <Menu.Popup xstyle={styles.repoPopup}>
              <RepoFlyout entry={entry} />
            </Menu.Popup>
          </Menu.SubmenuRoot>
        );
      case "snooze":
        return (
          <Menu.SubmenuRoot key={i}>
            <FlyoutTrigger icon={<IconMoon size={20} />} label="Snooze" />
            <Menu.Popup>
              {snoozePresets().map((p) => (
                <Menu.Item key={p.label} onClick={() => entry.onPick(p.until)}>
                  <Menu.Label>{p.label}</Menu.Label>
                </Menu.Item>
              ))}
              {entry.until && (
                <>
                  <Menu.Separator />
                  <Menu.Item onClick={() => entry.onPick(null)}>
                    <Menu.Label>Unsnooze</Menu.Label>
                  </Menu.Item>
                </>
              )}
            </Menu.Popup>
          </Menu.SubmenuRoot>
        );
      default:
        return (
          <Menu.Item
            key={i}
            tone={entry.danger ? "danger" : undefined}
            closeOnClick={!entry.keepOpen}
            onClick={entry.onClick}
          >
            {entry.icon !== undefined && (
              <Glyph danger={entry.danger}>{entry.icon}</Glyph>
            )}
            <Menu.Label>{entry.label}</Menu.Label>
            {entry.shortcut && <Menu.Shortcut>{entry.shortcut}</Menu.Shortcut>}
            {entry.trailing}
          </Menu.Item>
        );
    }
  };

  // A heading names the entries after it, up to the next rule or heading,
  // as a menu group, so a grouped right-click menu reads like every other.
  const body: React.ReactNode[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    if (entry.kind !== "label") {
      body.push(row(entry, i));
      continue;
    }
    const group: React.ReactNode[] = [];
    let j = i + 1;
    for (; j < entries.length; j++) {
      const next = entries[j]!;
      if (next.kind === "sep" || next.kind === "label") break;
      group.push(row(next, j));
    }
    body.push(
      <Menu.Group key={i}>
        <Menu.GroupLabel>{entry.label}</Menu.GroupLabel>
        {group}
      </Menu.Group>,
    );
    i = j - 1;
  }

  return (
    <Menu.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Menu.Popup anchor={anchor} side="bottom" align="start" sideOffset={0}>
        {/* The rows' owners close this menu on any window click; a click
            inside it (a flyout, a row that stays open) is not one. React
            carries it here from the submenus' portals too. */}
        <div
          {...stylex.props(styles.contents)}
          onClick={(e) => e.stopPropagation()}
        >
          {body}
        </div>
      </Menu.Popup>
    </Menu.Root>
  );
}
