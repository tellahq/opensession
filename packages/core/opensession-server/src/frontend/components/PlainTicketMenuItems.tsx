import type { PlainLabelType, PlainWorkspaceUser } from "../lib/types";
import { SUPPORT_PRIORITY_GROUPS } from "../lib/sidebar-filter";
import {
  STATUS_LABEL,
  plainStatusIcon,
  plainStatusInk,
} from "../lib/plain-status";
import {
  SNOOZE_OPTIONS,
  type PlainStatusChoice,
  type TicketLabel,
} from "../lib/plain-ticket";
import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import { InlineAlert } from "../ui/state";
import {
  color,
  controlHeight,
  leading,
  space,
  text,
} from "../ui/tokens.stylex";
import { plainScale } from "../lib/channels.stylex";
import { Menu, MenuLabel } from "../ui/menu";
import { IconFlag } from "./icons";
import { UserAvatar } from "./UserAvatar";

/**
 * The rows of a Plain ticket's admin menus. The ticket bar's dropdowns and
 * the queue's right-click submenus render these same parts, so a status or a
 * priority reads the same wherever it is changed. They are Menu parts, which
 * a ContextMenu shares (Base UI builds both on one primitive).
 */

const styles = stylex.create({
  /** A menu's loading or empty line, in a row's place. */
  loaderRow: {
    maxWidth: plainScale.menuWide,
    paddingInline: space.s10,
    paddingBlock: space.s6,
    fontSize: text.label,
    lineHeight: leading.snug,
    color: color.faint,
  },
  loaderAlert: {
    maxWidth: plainScale.menuWide,
    paddingInline: space.s10,
    paddingBlock: space.s6,
  },
  groupLabel: { display: "flex", alignItems: "center", gap: space.s8 },
  /** Holds a row's glyph column open when the row has no glyph. */
  glyphSlot: {
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
  },
  avatarSlot: {
    width: plainScale.menuAvatar,
    height: plainScale.menuAvatar,
    flexShrink: 0,
  },
  checkEnd: { marginLeft: "auto" },
});

/** Todo and Done, then how long to snooze for. Each status row leads with the
 *  glyph and colour its badge wears, so the menu teaches the badge. */
export function PlainStatusItems({
  status,
  onPick,
}: {
  status: string | null | undefined;
  onPick: (status: PlainStatusChoice, durationSeconds?: number) => void;
}) {
  const current = status?.toUpperCase();
  return (
    <>
      {(["TODO", "DONE"] as const).map((s) => {
        const Icon = plainStatusIcon(s);
        return (
          <Menu.Item
            key={s}
            onClick={() => onPick(s === "TODO" ? "todo" : "done")}
          >
            <Icon size={20} className={plainStatusInk(s)} />
            <MenuLabel>{STATUS_LABEL[s]}</MenuLabel>
            <Menu.Check on={current === s} />
          </Menu.Item>
        );
      })}
      <Menu.Separator />
      <Menu.Group>
        <Menu.GroupLabel className={classString(styles.groupLabel)}>
          {(() => {
            const Icon = plainStatusIcon("SNOOZED");
            return <Icon size={20} className={plainStatusInk("SNOOZED")} />;
          })()}
          Snooze for
        </Menu.GroupLabel>
        {SNOOZE_OPTIONS.map((o) => (
          <Menu.Item
            key={o.seconds}
            onClick={() => onPick("snoozed", o.seconds)}
          >
            <span {...stylex.props(styles.glyphSlot)} aria-hidden />
            <MenuLabel>{o.label}</MenuLabel>
          </Menu.Item>
        ))}
      </Menu.Group>
    </>
  );
}

/** Urgent to Low, each flag in its queue lane's colour. */
export function PlainPriorityItems({
  priority,
  onPick,
}: {
  priority: number | null | undefined;
  onPick: (priority: number) => void;
}) {
  return (
    <>
      {SUPPORT_PRIORITY_GROUPS.map((g) => (
        <Menu.Item key={g.p} onClick={() => onPick(g.p)}>
          <IconFlag size={20} className={g.cls} />
          <MenuLabel>{g.label}</MenuLabel>
          <Menu.Check on={priority === g.p} />
        </Menu.Item>
      ))}
    </>
  );
}

export function PlainAssigneeItems({
  assigneeId,
  users,
  error,
  onPick,
}: {
  assigneeId: string | null | undefined;
  users: PlainWorkspaceUser[] | null;
  error: string | null;
  /** null unassigns. */
  onPick: (userId: string | null) => void;
}) {
  if (error)
    return (
      <InlineAlert appearance="plain" xstyle={styles.loaderAlert}>
        {error}
      </InlineAlert>
    );
  if (!users) return <div {...stylex.props(styles.loaderRow)}>Loading…</div>;
  return (
    <>
      {users.map((u) => (
        <Menu.Item key={u.id} onClick={() => onPick(u.id)}>
          <UserAvatar name={u.name} size={18} />
          <MenuLabel>{u.name}</MenuLabel>
          <Menu.Check on={assigneeId === u.id} />
        </Menu.Item>
      ))}
      {assigneeId && (
        <>
          <Menu.Separator />
          <Menu.Item onClick={() => onPick(null)}>
            <span {...stylex.props(styles.avatarSlot)} aria-hidden />
            <MenuLabel>Unassign</MenuLabel>
          </Menu.Item>
        </>
      )}
    </>
  );
}

/** Every label kind, ticked when the ticket carries it. Toggling leaves the
 *  menu open, since a ticket often takes more than one. */
export function PlainLabelItems({
  labels,
  labelTypes,
  error,
  onToggle,
}: {
  labels: TicketLabel[];
  labelTypes: PlainLabelType[] | null;
  error: string | null;
  /** `existing` is the label to remove, or undefined to add the kind. */
  onToggle: (
    labelType: PlainLabelType,
    existing: TicketLabel | undefined,
  ) => void;
}) {
  if (error)
    return (
      <InlineAlert appearance="plain" xstyle={styles.loaderAlert}>
        {error}
      </InlineAlert>
    );
  if (!labelTypes)
    return <div {...stylex.props(styles.loaderRow)}>Loading…</div>;
  if (labelTypes.length === 0)
    return <div {...stylex.props(styles.loaderRow)}>No labels in Plain</div>;
  return (
    <>
      {labelTypes.map((lt) => {
        const existing = labels.find((l) => l.typeId === lt.id);
        return (
          <Menu.CheckboxItem
            key={lt.id}
            checked={!!existing}
            closeOnClick={false}
            onClick={() => onToggle(lt, existing)}
          >
            <MenuLabel>{lt.name}</MenuLabel>
            <Menu.Check
              on={!!existing}
              className={classString(styles.checkEnd)}
            />
          </Menu.CheckboxItem>
        );
      })}
    </>
  );
}
