import * as stylex from "@stylexjs/stylex";
import { useIsPhone } from "../../hooks/useIsPhone";
import { fetchFeedFilterOptions, relativeTime } from "../../lib/api";
import {
  SIDEBAR_RAIL,
  SIDEBAR_ROW_TITLE,
  sidebarBandAction,
  sidebarRowActions,
  sidebarRowTime,
  sidebarStyles,
  sidebarWsAction,
} from "../../lib/sidebar-classes";
import { SELECTABLE } from "../../ui/dialog-styles";
import { classString, sx } from "../../ui/sx";
import {
  color,
  geometry,
  leading,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { repoMenuScale } from "../../lib/sidebar.stylex";
import { laneCtxEntries, useRowCtxMenu } from "../../lib/sidebar-ctx";
import {
  SUPPORT_PRIORITY_DOT,
  dget,
  type FeedFilterValues,
} from "../../lib/sidebar-filter";
import { mineStatus } from "../../lib/sidebar-lanes";
import {
  MINE_STATUS_META,
  type Group,
  type LaneChoice,
} from "../../lib/sidebar-types";
import { shortTime } from "../../lib/time";
import type {
  FeedDescriptor,
  FeedFilterSpec,
  FeedItem,
  SupportThread,
  UnifiedSession,
} from "../../lib/types";
import { cn } from "../../ui/cn";
import { Menu } from "../../ui/menu";
import { Popover } from "../../ui/popover";
import { Tooltip } from "../../ui/tooltip";
import {
  CardFooter,
  RowCardPopup,
  SupportRowCard,
  useRowHoverCard,
} from "../SidebarRowCards";
import { IconCheck, IconFilter, IconPin } from "../icons";
import { SidebarCtxMenu } from "../sidebar/SidebarCtxMenu";
import React, { useEffect, useEffectEvent, useState } from "react";
import { SidebarRowButton } from "./SidebarRowButton";

const styles = stylex.create({
  dot: {
    width: geometry.dotInline,
    height: geometry.dotInline,
    borderRadius: radius.pill,
  },
  unread: { fontWeight: weight.strong, color: color.fg },
  cardTitle: {
    marginTop: space.s4,
    fontSize: text.label,
    lineHeight: leading.tight,
    fontWeight: weight.strong,
  },
  cardPreview: {
    marginTop: space.s4,
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 4,
    fontSize: text.label,
    lineHeight: leading.snug,
    color: color.dim,
  },
  linked: {
    flexShrink: 0,
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.dim,
  },
  checkSlot: {
    display: "flex",
    width: space.s16,
    height: space.s16,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  popup: { minWidth: repoMenuScale.minWidth },
  loading: {
    paddingInline: space.s12,
    paddingBlock: space.s4,
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.faint,
  },
});

// A Support row: one TODO Plain ticket, single-line in the workspace rows'
// exact shape. The rail dot wears the linked session's status (the ticket's
// priority when no session exists yet), the right edge shows the last status
// change; customer/assignee/preview live in the hover card. Hovering floats a
// "mark done" action over the right edge. Its own component rather than a
// render helper because the card needs a hook per row.
export function SupportRow({
  thread: t,
  session,
  active,
  pinned,
  onTogglePin,
  onOpen,
  onMarkDone,
  onSetStatus,
}: {
  thread: SupportThread;
  session: UnifiedSession | null;
  active: boolean;
  /** Pinned into the sidebar's Pinned band (per-user, like workspace pins). */
  pinned: boolean;
  onTogglePin: () => void;
  onOpen: () => void;
  onMarkDone: () => void;
  /** Claim the ticket's session into your lanes (null = back to derived) —
	    only present once a session exists for the thread. */
  onSetStatus?: (status: LaneChoice | null) => void;
}) {
  const isPhone = useIsPhone();
  const card = useRowHoverCard();
  const menu = useRowCtxMenu(card.close);
  const customer = t.customer.name || t.customer.email || "Unknown";
  const label = t.title || customer;
  const dot =
    (session
      ? MINE_STATUS_META.find((m) => m.key === mineStatus(session))?.dotColor
      : SUPPORT_PRIORITY_DOT[t.priority ?? 2]) || "var(--text-faint)";
  return (
    <Popover.Root {...card.rootProps}>
      <Popover.Trigger
        {...card.triggerProps}
        render={
          <SidebarRowButton
            row={{
              layout: "rail",
              selected: active,
              chips: 3,
            }}
            data-sidebar-row=""
            data-ws-row=""
            data-selected={active || undefined}
            onClick={onOpen}
            onContextMenu={menu.onContextMenu}
            aria-label={label}
          />
        }
      >
        <span className={SIDEBAR_RAIL}>
          <span
            {...stylex.props(styles.dot)}
            style={{ backgroundColor: dot }}
          />
        </span>
        <span className={SIDEBAR_ROW_TITLE}>{label}</span>
        {!isPhone && t.statusChangedAt && (
          <span
            className={sidebarRowTime({ reveal: true })}
            aria-label={new Date(t.statusChangedAt).toLocaleString()}
          >
            {shortTime(t.statusChangedAt)}
          </span>
        )}
        {/* Hover actions: the same pin + finish pair the workspace rows
				    wear — pin keeps the ticket in the Pinned band, the check
				    marks it done in Plain. */}
        <span className={sidebarRowActions()}>
          <span
            role="button"
            tabIndex={0}
            className={sidebarWsAction(pinned ? "on" : "plain")}
            aria-label={pinned ? "Unpin ticket" : "Pin ticket"}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.stopPropagation();
                onTogglePin();
              }
            }}
          >
            <IconPin size={20} fill={pinned ? "currentColor" : "none"} />
          </span>
          <Tooltip label="Mark done in Plain">
            <span
              role="button"
              tabIndex={0}
              className={sidebarWsAction("done")}
              aria-label="Mark done in Plain"
              onClick={(e) => {
                e.stopPropagation();
                onMarkDone();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.stopPropagation();
                  onMarkDone();
                }
              }}
            >
              <IconCheck size={20} />
            </span>
          </Tooltip>
        </span>
      </Popover.Trigger>
      <RowCardPopup>
        <SupportRowCard thread={t} session={session} />
      </RowCardPopup>
      {menu.ctxMenu && (
        <SidebarCtxMenu
          x={menu.ctxMenu.x}
          y={menu.ctxMenu.y}
          onClose={menu.close}
          entries={[
            {
              kind: "item",
              icon: (
                <IconPin size={20} fill={pinned ? "currentColor" : "none"} />
              ),
              label: pinned ? "Unpin" : "Pin",
              onClick: onTogglePin,
            },
            ...laneCtxEntries(session, onSetStatus),
            { kind: "sep" },
            {
              kind: "item",
              icon: <IconCheck size={20} />,
              label: "Mark done in Plain",
              onClick: onMarkDone,
            },
          ]}
        />
      )}
    </Popover.Root>
  );
}

// A feed row: one external object (e.g. a linked video) in the workspace rows'
// exact shape — the generic sibling of SupportRow (the feeds design). The
// rail dot wears the linked session's status (the feed lane's color, else
// faint, when no session exists yet); the hover card carries the preview.
export function FeedRow({
  feed,
  item,
  session,
  active,
  pinned,
  onTogglePin,
  onOpen,
  onSetStatus,
}: {
  feed: FeedDescriptor;
  item: FeedItem;
  session: UnifiedSession | null;
  active: boolean;
  /** Pinned into the sidebar's Pinned band (per-user, like ticket pins). */
  pinned: boolean;
  onTogglePin: () => void;
  onOpen: () => void;
  /** Claim the item's session into your lanes (null = back to derived) —
	    only present once a session exists for the item. */
  onSetStatus?: (status: LaneChoice | null) => void;
}) {
  const isPhone = useIsPhone();
  const card = useRowHoverCard();
  const menu = useRowCtxMenu(card.close);
  const lane = feed.lanes?.find((l) => l.key === item.lane);
  // Per-viewer unread (e.g. Slack read cursors) renders Slack-style: bold
  // title + accent dot.
  const unread = item.meta?.unread === true;
  const dot =
    (session
      ? MINE_STATUS_META.find((m) => m.key === mineStatus(session))?.dotColor
      : lane?.dot) || (unread ? "var(--accent)" : "var(--text-faint)");
  const ts = item.ts ? new Date(item.ts).toISOString() : null;
  return (
    <Popover.Root {...card.rootProps}>
      <Popover.Trigger
        {...card.triggerProps}
        render={
          <SidebarRowButton
            row={{
              layout: "rail",
              selected: active,
              chips: 3,
            }}
            data-sidebar-row=""
            data-ws-row=""
            data-selected={active || undefined}
            onClick={onOpen}
            onContextMenu={menu.onContextMenu}
            aria-label={item.title}
          />
        }
      >
        <span className={SIDEBAR_RAIL}>
          <span
            {...stylex.props(styles.dot)}
            style={{ backgroundColor: dot }}
          />
        </span>
        <span
          className={classString(sidebarStyles.title, unread && styles.unread)}
        >
          {item.title}
        </span>
        {!isPhone && ts && (
          <span
            className={sidebarRowTime({ reveal: true })}
            aria-label={new Date(ts).toLocaleString()}
          >
            {shortTime(ts)}
          </span>
        )}
        <span className={sidebarRowActions()}>
          <span
            role="button"
            tabIndex={0}
            className={sidebarWsAction(pinned ? "on" : "plain")}
            aria-label={pinned ? "Unpin" : "Pin"}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.stopPropagation();
                onTogglePin();
              }
            }}
          >
            <IconPin size={20} fill={pinned ? "currentColor" : "none"} />
          </span>
        </span>
      </Popover.Trigger>
      <RowCardPopup>
        <div {...stylex.props(styles.cardTitle)}>{item.title}</div>
        {item.preview && (
          <div {...sx(styles.cardPreview, SELECTABLE)}>{item.preview}</div>
        )}
        <CardFooter
          time={ts ? `Updated ${relativeTime(ts)}` : ""}
          timeTitle={ts ? new Date(ts).toLocaleString() : undefined}
        >
          {session && (
            <span {...stylex.props(styles.linked)}>Linked session</span>
          )}
        </CardFooter>
      </RowCardPopup>
      {menu.ctxMenu && (
        <SidebarCtxMenu
          x={menu.ctxMenu.x}
          y={menu.ctxMenu.y}
          onClose={menu.close}
          entries={[
            {
              kind: "item",
              icon: (
                <IconPin size={20} fill={pinned ? "currentColor" : "none"} />
              ),
              label: pinned ? "Unpin" : "Pin",
              onClick: onTogglePin,
            },
            ...laneCtxEntries(session, onSetStatus),
          ]}
        />
      )}
    </Popover.Root>
  );
}

/** A band heading's filter: a span, because the heading it sits in is a
 *  button already, so it takes the button role and focus itself. Accent at
 *  rest while a filter is set. */
function BandFilterAction({
  active,
  className,
  ...props
}: Omit<React.ComponentProps<"span">, "role"> & {
  active: boolean;
}) {
  return (
    <span
      role="button"
      tabIndex={0}
      {...props}
      // `className` is what Menu.Trigger hands in (its `focus-ring`): kept
      // beside the action's look rather than replacing it.
      className={cn(sidebarBandAction(active), className)}
    />
  );
}

export function FeedFilterMenu({
  feed,
  values,
  rawItems,
  currentUser,
  onSet,
  onHide,
}: {
  feed: FeedDescriptor;
  values: FeedFilterValues;
  rawItems: FeedItem[];
  currentUser: string;
  onSet: (key: string, value: string) => void;
  onHide: () => void;
}) {
  const [argOptions, setArgOptions] = useState<
    Record<string, { value: string; label: string }[]>
  >({});
  const [opened, setOpened] = useState(false);
  const argSpecs = (feed.filters || []).filter((f) => f.mode !== "meta");
  const metaSpecs = (feed.filters || []).filter((f) => f.mode === "meta");
  const loadArgOptions = useEffectEvent(() => {
    for (const spec of argSpecs) {
      if (argOptions[spec.key]) continue;
      fetchFeedFilterOptions(feed.id, spec.key)
        .then((options) =>
          setArgOptions((prev) => ({ ...prev, [spec.key]: options })),
        )
        .catch(() => {});
    }
  });
  useEffect(() => {
    if (!opened) return;
    loadArgOptions();
  }, [opened, feed.id]);

  const active = Object.entries(values).some(
    ([k, v]) => v && !(k === "__sort" && v === "recent"),
  );
  const item = (
    key: string,
    label: string,
    value: string,
    selected: boolean,
  ) => (
    <Menu.Item
      key={`${key}:${value}`}
      onClick={() => onSet(key, selected ? "" : value)}
    >
      <span {...stylex.props(styles.checkSlot)}>
        {selected && <IconCheck size={20} />}
      </span>
      <span {...stylex.props(styles.label)}>{label}</span>
    </Menu.Item>
  );
  // meta options derived from the current items (plus static prepends);
  // a "Me" shortcut appears when the viewer's first name is among them.
  const metaOptions = (spec: FeedFilterSpec) => {
    const out = new Map<string, string>();
    for (const o of spec.options || []) out.set(o.value, o.label);
    for (const it of rawItems) {
      const v = dget(it.meta, spec.field);
      const els = Array.isArray(v) ? v : v != null ? [v] : [];
      for (const el of els) {
        const value = String(dget(el, spec.optionsFromItems?.value) ?? "");
        const label = String(dget(el, spec.optionsFromItems?.label) ?? value);
        if (value) out.set(value, label);
      }
    }
    return [...out.entries()].map(([value, label]) => ({ value, label }));
  };
  const meFirst = currentUser.trim().toLowerCase().split(/\s+/)[0];
  return (
    <Menu.Root onOpenChange={setOpened}>
      <Menu.Trigger
        render={
          <BandFilterAction
            active={active}
            aria-label={`Filter ${feed.title}`}
            title={`Filter ${feed.title}`}
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          />
        }
      >
        <IconFilter size={20} />
      </Menu.Trigger>
      <Menu.Popup align="end" sideOffset={5} xstyle={styles.popup}>
        {metaSpecs.map((spec) => {
          const options = metaOptions(spec);
          const me = options.find(
            (o) => o.label.toLowerCase().split(/\s+/)[0] === meFirst,
          );
          const sel = values[spec.key] || "";
          return (
            <Menu.Group key={spec.key}>
              <Menu.GroupLabel>{spec.label}</Menu.GroupLabel>
              {item(spec.key, "Any", "", sel === "")}
              {me && item(spec.key, "Me", me.value, sel === me.value)}
              {options
                .filter((o) => o.value !== me?.value)
                .map((o) => item(spec.key, o.label, o.value, sel === o.value))}
            </Menu.Group>
          );
        })}
        {argSpecs.map((spec) => {
          const options = argOptions[spec.key];
          const sel = values[spec.key] || "";
          return (
            <Menu.Group key={spec.key}>
              <Menu.GroupLabel>{spec.label}</Menu.GroupLabel>
              {item(spec.key, "Any", "", sel === "")}
              {options === undefined ? (
                <div {...stylex.props(styles.loading)}>Loading…</div>
              ) : (
                options.map((o) =>
                  item(spec.key, o.label, o.value, sel === o.value),
                )
              )}
            </Menu.Group>
          );
        })}
        <Menu.Group>
          <Menu.GroupLabel>Linked session</Menu.GroupLabel>
          {item("__session", "Any", "", !values.__session)}
          {item(
            "__session",
            "With session",
            "with",
            values.__session === "with",
          )}
          {item(
            "__session",
            "Without session",
            "without",
            values.__session === "without",
          )}
        </Menu.Group>
        {!feed.lanes?.length && (
          <Menu.Group>
            <Menu.GroupLabel>Sort</Menu.GroupLabel>
            {(
              feed.sortOptions || [
                { value: "recent", label: "Most recent" },
                { value: "oldest", label: "Oldest first" },
                { value: "title", label: "Title" },
              ]
            ).map((o, i) =>
              item(
                "__sort",
                o.label,
                o.value,
                (values.__sort || feed.sortOptions?.[0]?.value || "recent") ===
                  o.value,
              ),
            )}
          </Menu.Group>
        )}
        <Menu.Separator />
        <Menu.Item onClick={onHide}>Hide from sidebar</Menu.Item>
      </Menu.Popup>
    </Menu.Root>
  );
}
