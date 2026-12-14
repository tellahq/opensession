import * as stylex from "@stylexjs/stylex";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { workspaceBranchList } from "../lib/pr-workspace";
import { useCalmLayout } from "../lib/calm-layout";
import { useWorkspaceRecord } from "../lib/workspace-records";
import {
  useShortcutKeys,
  useShortcutLabel,
} from "../hooks/useShortcutBindings";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import { Reorder, useReducedMotion } from "motion/react";
import type { UnifiedSession } from "../lib/types";
import { TAB_COLORS, colorHex } from "../lib/tab-colors";
import {
  Menu,
  ContextMenu,
  MENU_ICON,
  MenuLabel,
  MenuSubmenuArrow,
} from "../ui/menu";
import { Input } from "../ui/input";
import { Dot, StatusDot } from "../ui/status";
import { sessionPath, absoluteLink, copyToClipboard } from "../lib/share-link";
import { copySessionTranscript } from "../lib/transcript-copy";
import {
  IconCollapse,
  IconChevronDown,
  IconCopy,
  IconExpand,
  IconFile,
  IconHistory,
  IconLink,
  IconListCircles,
  IconPencil,
  IconPlus,
  IconSidebarLeft,
  IconSidebarRight,
  IconTrash,
  IconX,
} from "./icons";
import { ArchivedSessionItems } from "./ArchivedSessionItems";
import { DeleteSessionDialog } from "./DeleteSessionDialog";
import { useAncestorFlag } from "../hooks/useAncestorFlag";
import { useIsPhone } from "../hooks/useIsPhone";
import { UserAvatar } from "./UserAvatar";
import {
  tabCloseSlot,
  tabStyles as t,
  type TabWidth,
} from "../lib/session-tab-classes";
import { tabStripMarker } from "../lib/shell.stylex";
import { SessionTab } from "./session-tabs/SessionTab";
import {
  animateEmptyTabClose,
  animateEmptyTabOpen,
  prepareEmptyTabOpen,
  settleTabSlide,
  TAB_SLIDE_LAYOUT,
} from "./session-tabs/empty-tab-morph";
import { duration } from "../ui/motion";
import { useTabReorder } from "./session-tabs/useTabReorder";
import { SessionDraftIndicator } from "./session-tabs/SessionDraftIndicator";
import { shouldShowTabStrip } from "../lib/split-tabs";
import { movesToPanel } from "../lib/workspace-pane-tabs";
import { sessionNeverRan } from "../lib/landing-session";
import { offsetWithin } from "../lib/offset-within";
import type { SessionTabsProps, ViewTab } from "../lib/session-tabs-types";
import { registerTabMenuSlot } from "../lib/tab-menu-slot";

interface SessionTabStyle extends React.CSSProperties {
  "--tab-color"?: string;
}

/**
 * The tab strip is scoped to ONE Workspace: it shows the sibling sessions of the
 * currently-open session (every session sharing its `workspaceId`/workspace). It
 * renders once a workspace has TWO or more sessions, or has a pane or a closed
 * session to offer. A lone session with nothing else needs no strip, so the
 * "+ New tab" affordance moves next to the session title in SessionViewer's
 * header instead (and ⌘⌥N does the same thing). A pre-migration standalone
 * session (empty list) likewise renders nothing.
 *
 * There is no pinning here anymore (pinning moved to the sidebar). Right-click
 * opens a context menu (rename / copy concise or full transcript / copy link /
 * tab color / close / delete); double-click the title also renames the session. The +
 * button starts a new session in this workspace sharing its worktree;
 * right-clicking + offers the other modes (stacked worktree / ask).
 *
 * Sessions and view panes (Review, Assets, …) are ONE draggable row: every tab is
 * a Reorder.Item, so a pane can be dragged among the sessions and the whole
 * arrangement is what the parent persists per workspace.
 */
/**
 * A non-session pane (Review, …) surfaced in the strip. It starts after the session
 * tabs and is draggable from there like any session tab.
 */
type TabMember =
  | { kind: "session"; id: string; session: UnifiedSession }
  | { kind: "view"; id: string; view: ViewTab };

function ReorderTabItem({
  tabKey,
  nextActive,
  draggable,
  dragging,
  sliding,
  attached,
  lead,
  tabColor,
  onPointerDown,
  onDragStart,
  onDragEnd,
  onClickCapture,
  children,
}: {
  tabKey: string;
  nextActive: boolean;
  draggable: boolean;
  dragging: boolean;
  /** A tab is opening or closing, and this one slides with it. */
  sliding: boolean;
  attached?: boolean;
  /** An attached strip's first tab, and whether it stands on a split's
   *  divider (`trailing`) or on the panel's left edge (`leading`). */
  lead?: "leading" | "trailing" | null;
  /** The tab's swatch, which an attached tab's flares take their fill from. */
  tabColor?: string | null;
  onPointerDown: (key: string, event: React.PointerEvent) => void;
  onDragStart: (key: string) => void;
  onDragEnd: (key: string) => void;
  onClickCapture: (event: React.MouseEvent) => void;
  children: React.ReactNode;
}) {
  return (
    <Reorder.Item
      as="div"
      value={tabKey}
      data-tab-key={tabKey}
      data-next-active={nextActive ? "" : undefined}
      style={attached && tabColor ? flareStyle(tabColor) : undefined}
      dragListener={draggable}
      onPointerDown={(event) => onPointerDown(tabKey, event)}
      onDragStart={() => onDragStart(tabKey)}
      onDragEnd={() => onDragEnd(tabKey)}
      whileDrag={{ scale: 1.02, zIndex: 3 }}
      transition={sliding ? TAB_SLIDE_LAYOUT : undefined}
      onClickCapture={onClickCapture}
      // `session-tab-reorder`: the phone strip and DETAIL_PANE count tabs by it.
      className={`session-tab-reorder ${
        stylex.props(
          attached
            ? [
                t.itemAttached,
                !!tabColor && t.itemAttachedColored,
                lead === "leading" && t.itemAttachedLead,
                lead === "trailing" && t.itemAttachedLeadTrailing,
                dragging && t.itemAttachedDragging,
              ]
            : [t.item, dragging && t.itemDragging],
        ).className ?? ""
      }`}
    >
      {children}
    </Reorder.Item>
  );
}

function flareStyle(tabColor: string): SessionTabStyle {
  return { "--tab-color": tabColor };
}

/** Apply the edge fade only when the title is genuinely clipped. Keeping this
 * as a DOM attribute avoids rerendering the full tab strip for presentation. */
function TabTitle({
  children,
  inlineControls,
  onDoubleClick,
}: {
  children: React.ReactNode;
  inlineControls?: boolean;
  onDoubleClick?: React.MouseEventHandler<HTMLSpanElement>;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const title = ref.current;
    if (!title) return;
    const sync = () =>
      title.toggleAttribute(
        "data-overflow",
        title.scrollWidth - title.clientWidth > 1,
      );
    const observer = new ResizeObserver(sync);
    observer.observe(title);
    sync();
    return () => observer.disconnect();
  }, [children]);

  return (
    <span
      ref={ref}
      {...stylex.props(t.title, !inlineControls && t.titleUnderClose)}
      onDoubleClick={onDoubleClick}
    >
      {children}
    </span>
  );
}

/** Where the session viewer portals its ⋯ menu (lib/tab-menu-slot). */
function TabMenuSlot({ sessionId }: { sessionId: string }) {
  const [el, setEl] = useState<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!el) return;
    return registerTabMenuSlot(sessionId, el);
  }, [sessionId, el]);
  return <span ref={setEl} {...stylex.props(t.contents)} />;
}

export function SessionTabs({
  content,
  layout = {},
  actions,
}: SessionTabsProps) {
  const calm = useCalmLayout();
  const {
    sessions: tabs,
    archivedSessions: archived,
    activeSessionId: activeId,
    colors,
    viewers,
    order: tabOrder,
    views: viewTabs,
  } = content;
  const tabsWorkspace = useWorkspaceRecord(
    tabs.find((session) => session.workspaceId)?.workspaceId ?? null,
  );
  const {
    inSplit,
    attached,
    showHistory = true,
    morphingSessionId,
    morphOrigin,
    moveAcrossSide,
    trailing,
    focusPane,
  } = layout;
  const {
    selectSession: onSelect,
    setColor: onSetColor,
    reorder: onReorderTabs,
    previewSplit: onSplitDrag,
    dropIntoSplit: onSplitDrop,
    moveAcross: onMoveAcross,
    moveToPanel: onMoveToPanel,
    selectView: onSelectView,
    closeView: onCloseView,
    newSession: onNewSession,
    newSessionOnBranch: onNewSessionOnBranch,
    rename: onRename,
    close: onClose,
    delete: onDelete,
    restore: onRestore,
    toast: onToast,
  } = actions;
  const copyTranscriptLabel = useShortcutLabel("session-copy-transcript");
  const closeLabel = useShortcutLabel("session-close");
  const focusPaneKeys = useShortcutKeys("pane-focus");
  const reducedMotion = useReducedMotion();
  const [editKey, setEditKey] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<UnifiedSession | null>(null);
  const [deleting, setDeleting] = useState(false);
  // On phones the +/history controls ride INSIDE the scroll (see below) so the
  // tab strip claims the full width instead of losing it to pinned chrome; on
  // desktop they stay pinned after the last tab. Icons run a touch bigger on
  // touch for an easier hit.
  const isPhone = useIsPhone();
  const ctrlIconSize = isPhone ? 24 : 20;
  // After every commit, before paint: a tab that just opened or closed has
  // moved the tabs after it and the +, which slide from where they were
  // (empty-tab-morph).
  useLayoutEffect(() => settleTabSlide());
  // Meanwhile the tabs skip their own layout animation, which would move
  // them again on another curve. Only for the slide: a drag still uses it.
  const [tabsSliding, setTabsSliding] = useState(false);
  useEffect(() => {
    if (!tabsSliding) return;
    const timer = setTimeout(
      () => setTabsSliding(false),
      duration.large * 1000,
    );
    return () => clearTimeout(timer);
  }, [tabsSliding]);

  // A lone unsplit tab has nowhere to move. Split bars remain draggable so their
  // final tab can cross into the other column.
  const tabDragEnabled =
    !isPhone && (inSplit || tabs.length + viewTabs.length > 1);
  const sessionTabWidth: TabWidth | undefined =
    !attached || isPhone
      ? undefined
      : !inSplit && tabs.length + viewTabs.length === 1
        ? "solo"
        : "shared";
  const {
    draftOrder,
    dropSlot,
    groupRef,
    handleReorder,
    handleItemPointerDown,
    handleItemDragStart,
    handleItemDragEnd,
    handleItemClickCapture,
  } = useTabReorder({
    enabled: tabDragEnabled,
    editingId: editKey,
    onReorder: onReorderTabs,
    onSplitDrag,
    onSplitDrop,
  });

  // Sessions and view panes are one draggable row: the same drag that moves a
  // session moves Review or Assets, and a pane can end up anywhere among the
  // sessions. Natural order (sessions, then panes in the order the parent built
  // them) is the fallback; the arrangement is the in-flight drag draft while
  // dragging, else the parent's saved `tabOrder`. A tab that arrives mid-drag
  // — or that no order mentions yet — keeps its natural place at the end
  // rather than being dropped.
  const members: TabMember[] = [
    ...tabs.map((session): TabMember => ({
      kind: "session",
      id: session.id,
      session,
    })),
    ...viewTabs.map((view): TabMember => ({ kind: "view", id: view.id, view })),
  ];
  const rank = new Map(
    (draftOrder ?? tabOrder).map((id, i) => [id, i] as const),
  );
  const orderedMembers = members
    .map((member, natural) => ({ member, natural }))
    .sort((a, b) => {
      const ra = rank.get(a.member.id);
      const rb = rank.get(b.member.id);
      if (ra === rb) return a.natural - b.natural;
      if (ra === undefined) return 1;
      if (rb === undefined) return -1;
      return ra - rb;
    })
    .map((entry) => entry.member);
  const orderedKeys = orderedMembers.map((member) => member.id);
  const activeTopId =
    activeId ?? viewTabs.find((tab) => tab.active)?.id ?? null;

  // With enough tabs the strip overflows and scrolls, so the tab that just
  // became active can sit outside the visible window — opening a Review pane
  // would foreground a tab you can't see. Nudge it just inside the edge (not
  // centered) so its neighbours stay as context. Keyed on the selection only:
  // re-running as sibling tabs come and go would yank the strip back while
  // someone is scrolled away reading it.
  //
  // The target is absolute and measured in layout terms. Clicking a tab that
  // is cut off at an edge focuses it, and the browser scrolls it in by itself
  // first; a smooth scroll relative to that offset landed short. Reorder's
  // layout animation then slides the tabs back from where they were, so a
  // tab's on-screen rect is not where it sits either. The open tab also grows
  // once its ⋯ menu mounts, so it is revealed again as its size settles.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = scrollRef.current;
    const group = groupRef.current;
    if (!box || !group || !activeTopId) return;
    const tab = box.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!tab) return;
    const reveal = () => {
      // Clear the edge fade so the tab doesn't come to rest under it.
      const pad = 28;
      const start =
        group.getBoundingClientRect().left -
        box.getBoundingClientRect().left -
        box.clientLeft +
        box.scrollLeft +
        offsetWithin(tab, group);
      const end = start + tab.offsetWidth;
      const left =
        start - pad < box.scrollLeft
          ? start - pad
          : end + pad > box.scrollLeft + box.clientWidth
            ? end + pad - box.clientWidth
            : null;
      if (left === null) return;
      box.scrollTo({
        left: Math.max(0, Math.min(left, box.scrollWidth - box.clientWidth)),
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(tab);
    const settled = window.setTimeout(() => observer.disconnect(), 1000);
    return () => {
      observer.disconnect();
      window.clearTimeout(settled);
    };
  }, [activeTopId, groupRef]);

  // Flag whether the strip actually has anywhere to scroll, which gates its
  // edge fades. Those are driven by a CSS scroll timeline, and a timeline that
  // goes INACTIVE (closing a tab, widening the pane until everything fits)
  // holds its last value instead of reverting — without this gate a strip that
  // no longer scrolls keeps a stale fade dimming its first tab. Written
  // straight to the DOM rather than through state: it's presentation only, and
  // re-rendering the strip on every step of a pane drag would be wasteful.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const sync = () =>
      box.toggleAttribute(
        "data-overflow",
        box.scrollWidth - box.clientWidth > 1,
      );
    // The box catches pane resizes; its children catch the content growing
    // (a tab added, or a title that got longer).
    const observer = new ResizeObserver(sync);
    observer.observe(box);
    for (const child of box.children) observer.observe(child);
    sync();
    return () => observer.disconnect();
  }, [tabs.length, viewTabs.length]);

  function commitRename() {
    if (editKey !== null) onRename(editKey, draft.trim());
    setEditKey(null);
  }

  async function deleteSession(cleanWorktree: boolean) {
    if (!deleteTarget || !onDelete || deleting) return;
    setDeleting(true);
    const deleted = await Promise.resolve()
      .then(() => onDelete(deleteTarget, cleanWorktree))
      .then(() => true)
      .catch((error) => {
        onToast(error instanceof Error ? error.message : "Delete failed");
        return false;
      });
    setDeleting(false);
    if (deleted) setDeleteTarget(null);
  }

  // Closed sessions of this workspace, if there are any to offer.
  const hasHistory = showHistory && archived.length > 0;

  // One tab of either kind → no strip. The pane header already names a lone
  // Chat, Review or other view, and carries the + that the hidden strip would
  // have owned. A session plus Review remains a real two-way choice.
  const [stripEl, setStripEl] = useState<HTMLDivElement | null>(null);
  const shown = shouldShowTabStrip(
    tabs.length + viewTabs.length,
    inSplit,
    false,
    attached,
  );
  // The strip under the top bar flags the app and its pane, so the top bar's
  // divider and the phone header's scroll edge can stand down for it.
  const docked = shown && !attached;
  useAncestorFlag(stripEl, ".app", "data-session-tabs", docked);
  useAncestorFlag(stripEl, ".detail-pane", "data-session-tabs", docked);
  if (!shown) return null;

  function closeEmptySession(
    button: HTMLButtonElement,
    session: UnifiedSession,
  ) {
    if (!reducedMotion && !isPhone) {
      setTabsSliding(true);
      animateEmptyTabClose(button);
    }
    onClose(session);
  }

  // Plain-click shares the workspace worktree. The standard context menu owns
  // right-click positioning, dismissal, focus and keyboard behavior.
  // Other branches this workspace's sessions work on (a coordinator's
  // threads, stacked tabs), each a place a new session can join.
  const activeBranch = tabs.find((s) => s.id === activeId)?.branch;
  const otherBranches = tabsWorkspace
    ? workspaceBranchList(tabsWorkspace).filter(
        (ref) => ref.branch !== activeBranch,
      )
    : [];
  const newTabButton = onNewSession && (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        render={
          <Button
            variant="ghost"
            size="sm"
            icon={<IconPlus size={ctrlIconSize} />}
            // What the strip's edge fade keys on while the + is pointed at.
            data-tab-new=""
            xstyle={[t.controlPlace, attached && !calm && t.controlAttached]}
            {...stylex.props(t.control)}
            aria-label="New session in this workspace"
            title="New session. Shares this workspace's worktree (right-click for options)"
            onClick={(event) => {
              const animate = event.detail > 0 && !reducedMotion && !isPhone;
              const rect = animate
                ? event.currentTarget.getBoundingClientRect()
                : null;
              if (animate) {
                setTabsSliding(true);
                prepareEmptyTabOpen(event.currentTarget);
              }
              onNewSession(
                "share",
                rect
                  ? {
                      left: rect.left,
                      top: rect.top,
                      width: rect.width,
                      height: rect.height,
                    }
                  : undefined,
              );
            }}
          />
        }
      />
      <ContextMenu.Popup xstyle={t.menuWide}>
        <ContextMenu.Item onClick={() => onNewSession("share")}>
          New session · share worktree
        </ContextMenu.Item>
        <ContextMenu.Item onClick={() => onNewSession("stack")}>
          New session · stacked worktree
        </ContextMenu.Item>
        <ContextMenu.Item onClick={() => onNewSession("ask")}>
          New session · ask (no worktree)
        </ContextMenu.Item>
        {onNewSessionOnBranch &&
          otherBranches.map((ref) => (
            <ContextMenu.Item
              key={`${ref.repo}:${ref.branch}`}
              onClick={() => onNewSessionOnBranch(ref)}
            >
              <MenuLabel>New session · on {ref.branch}</MenuLabel>
            </ContextMenu.Item>
          ))}
      </ContextMenu.Popup>
    </ContextMenu.Root>
  );

  // Focus pane: this column takes the whole pane, and the same control (or
  // ⌘⇧↵) brings the other one back.
  const focusPaneLabel = focusPane?.zoomed ? "Show both panes" : "Focus pane";
  const focusPaneButton = focusPane && !isPhone && (
    <Tooltip label={focusPaneLabel} shortcut={focusPaneKeys ?? undefined}>
      <Button
        variant="ghost"
        size="sm"
        icon={
          focusPane.zoomed ? (
            <IconCollapse size={20} />
          ) : (
            <IconExpand size={20} />
          )
        }
        aria-label={focusPaneLabel}
        aria-pressed={focusPane.zoomed}
        xstyle={[
          t.controlPlace,
          t.controlFixed,
          attached && !calm && t.controlAttached,
        ]}
        {...stylex.props(t.control)}
        onClick={focusPane.toggle}
      />
    </Tooltip>
  );

  // History: every archived (closed) session of this workspace, in one list.
  // Clicking a row opens the session read-only-ish (it gets a tab while viewed);
  // the ⟲ restores it into the strip for good.
  const historyMenu = hasHistory && (
    <Menu.Root>
      {/* `data-tab-history`: it moves with the + (empty-tab-morph). */}
      <span data-tab-history="" {...stylex.props(t.historySlot)}>
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              size="sm"
              icon={<IconHistory size={ctrlIconSize} />}
              aria-label="Archived sessions"
              title="Archived sessions"
            />
          }
        />
      </span>
      <Menu.Popup align="end" sideOffset={4} xstyle={t.menuWide}>
        <ArchivedSessionItems
          sessions={archived}
          onSelect={onSelect}
          onRestore={onRestore}
        />
      </Menu.Popup>
    </Menu.Root>
  );

  return (
    <div
      ref={setStripEl}
      {...stylex.props(
        tabStripMarker,
        attached ? t.stripAttached : [t.strip, !inSplit && t.stripClimb],
        attached && calm && t.calmStrip,
        calm && isPhone && t.calmBand,
      )}
      role="tablist"
      // What the drag hit tests look for (TAB_STRIP_SELECTOR).
      data-tab-strip=""
      data-trailing-strip={trailing ? "" : undefined}
    >
      <div
        {...stylex.props(
          t.scroll,
          inSplit && t.scrollSplit,
          attached && !calm && t.scrollAttached,
          attached && !calm && !trailing && t.scrollAttachedLead,
        )}
        ref={scrollRef}
      >
        <Reorder.Group
          as="div"
          axis="x"
          ref={groupRef}
          {...stylex.props(t.group, attached && !calm && t.groupAttached)}
          values={orderedKeys}
          onReorder={handleReorder}
        >
          {/* First child so the tabs sliding over it paint on top. */}
          {dropSlot && (
            <div
              {...stylex.props(t.dropSlot)}
              style={{
                left: dropSlot.left,
                width: dropSlot.width,
              }}
              aria-hidden="true"
            />
          )}
          {orderedMembers.map((member, memberIndex) => {
            const key = member.id;
            // A separator belongs only between two inactive tabs. The active
            // surface supplies both of its own edges.
            const nextActive =
              orderedMembers[memberIndex + 1]?.id === activeTopId;
            const lead =
              memberIndex === 0 ? (trailing ? "trailing" : "leading") : null;
            // A view pane (Review, Assets, …): the same draggable item as a
            // session, minus the rename/color/transcript menu it has no use for.
            if (member.kind === "view") {
              const v = member.view;
              return (
                <ReorderTabItem
                  key={key}
                  tabKey={key}
                  nextActive={calm || nextActive}
                  draggable={tabDragEnabled && editKey !== key}
                  dragging={dropSlot?.key === key}
                  sliding={tabsSliding}
                  attached={attached && !calm}
                  lead={lead}
                  onPointerDown={handleItemPointerDown}
                  onDragStart={handleItemDragStart}
                  onDragEnd={handleItemDragEnd}
                  onClickCapture={handleItemClickCapture}
                >
                  <ContextMenu.Root
                    disabled={!onMoveToPanel || !movesToPanel(v.id)}
                  >
                    <ContextMenu.Trigger
                      render={
                        <SessionTab
                          view
                          active={v.active}
                          waiting={false}
                          colored={false}
                          attached={attached}
                          calm={calm}
                          onClick={() => onSelectView(v.id)}
                          title={v.label}
                        />
                      }
                    >
                      {v.dotTone && <Dot tone={v.dotTone} size="sm" />}
                      {v.icon && (
                        <span {...stylex.props(t.viewIcon)} aria-hidden="true">
                          {v.icon}
                        </span>
                      )}
                      <TabTitle inlineControls={calm}>{v.label}</TabTitle>
                      {v.closable !== false && (
                        <span {...stylex.props(tabCloseSlot(isPhone || calm))}>
                          <Button
                            variant="ghost"
                            size="xs"
                            icon={<IconX size={16} dense aria-hidden="true" />}
                            aria-label={`Close ${v.label}`}
                            title={`Close ${v.label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onCloseView(v.id);
                            }}
                          />
                        </span>
                      )}
                    </ContextMenu.Trigger>
                    {onMoveToPanel && (
                      <ContextMenu.Popup finalFocus={false}>
                        <ContextMenu.Item onClick={() => onMoveToPanel(v.id)}>
                          <IconSidebarRight size={20} className={MENU_ICON} />
                          <MenuLabel>Move to side panel</MenuLabel>
                        </ContextMenu.Item>
                      </ContextMenu.Popup>
                    )}
                  </ContextMenu.Root>
                </ReorderTabItem>
              );
            }
            const session = member.session;
            const waiting = !!session.waitingForInput;
            const hex = colorHex(colors[key]);
            // An untouched tab morphs back into a + when it closes. A workspace
            // can hold any number of them; the + stays put beside the strip.
            const empty =
              session.source === "opensession" && sessionNeverRan(session);
            const openingEmpty = key === morphingSessionId && !!morphOrigin;
            const emptyVisual = empty || openingEmpty;
            // The new layout's open tab carries the session's ⋯ menu before
            // its close, both in flow and always shown.
            const menuInTab = !!attached && !isPhone && key === activeId;

            const titleContent =
              editKey === key ? (
                <Input
                  size="inline"
                  xstyle={t.rename}
                  value={draft}
                  autoFocus
                  onChange={(e) => setDraft(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitRename();
                    else if (e.key === "Escape") setEditKey(null);
                    e.stopPropagation();
                  }}
                />
              ) : (
                <TabTitle
                  inlineControls={calm || menuInTab}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setDraft(session.title);
                    setEditKey(key);
                  }}
                >
                  {session.title}
                </TabTitle>
              );
            const closeControl = (
              <Button
                variant="ghost"
                size="xs"
                icon={<IconX size={16} dense aria-hidden="true" />}
                aria-label="Close session"
                title="Close session"
                onClick={(e) => {
                  e.stopPropagation();
                  if (empty) closeEmptySession(e.currentTarget, session);
                  else onClose(session);
                }}
              />
            );
            // The open tab's close sits in flow beside its ⋯; every other
            // tab's rides the slot over the title's end.
            const closeButton = menuInTab ? (
              closeControl
            ) : (
              <span
                {...stylex.props(tabCloseSlot(isPhone || calm, emptyVisual))}
              >
                {closeControl}
              </span>
            );
            const style: SessionTabStyle = {};
            if (hex) style["--tab-color"] = hex;
            if (emptyVisual) {
              style.overflow = "hidden";
              style.transition = "none";
            }
            return (
              <ReorderTabItem
                key={key}
                tabKey={key}
                nextActive={calm || nextActive}
                draggable={tabDragEnabled && editKey !== key}
                dragging={dropSlot?.key === key}
                sliding={tabsSliding}
                attached={attached && !calm}
                lead={lead}
                tabColor={hex}
                onPointerDown={handleItemPointerDown}
                onDragStart={handleItemDragStart}
                onDragEnd={handleItemDragEnd}
                onClickCapture={handleItemClickCapture}
              >
                <ContextMenu.Root>
                  <ContextMenu.Trigger
                    render={
                      <SessionTab
                        ref={(node) => {
                          if (!openingEmpty || !node) return;
                          animateEmptyTabOpen(node);
                        }}
                        active={key === activeId}
                        waiting={waiting}
                        colored={!!hex}
                        attached={attached}
                        calm={calm}
                        closeRoom={emptyVisual && !menuInTab}
                        width={sessionTabWidth}
                        style={style}
                        onClick={() => onSelect(session)}
                        title={session.title}
                      />
                    }
                  >
                    {waiting ? (
                      <StatusDot state="waiting" />
                    ) : (
                      session.isRunning && <StatusDot state="running" />
                    )}
                    {titleContent}
                    {/* Who else is in this tab. The sidebar's workspace row shows
							    the same faces for the whole strip, which says a teammate
							    is in here somewhere; on the tab it says where. Shown on
							    the open tab too — being in the same session as someone is
							    exactly what you want to know. */}
                    {(() => {
                      const here = viewers?.[key] || [];
                      if (!here.length) return null;
                      const shown = here.slice(0, 2);
                      const rest = here.length - shown.length;
                      const label = `${here.join(", ")} ${here.length > 1 ? "are" : "is"} here`;
                      return (
                        <span
                          {...stylex.props(t.faces)}
                          aria-label={label}
                          title={label}
                        >
                          {shown.map((viewer) => (
                            <UserAvatar
                              key={viewer}
                              name={viewer}
                              size={14}
                              xstyle={t.face}
                            />
                          ))}
                          {rest > 0 && (
                            <span
                              {...stylex.props(t.facesMore)}
                              aria-hidden="true"
                            >
                              +{rest}
                            </span>
                          )}
                        </span>
                      );
                    })()}
                    {/* Unsent draft in a sibling session (the active tab's draft is
							    already on screen in the composer — no pencil needed). */}
                    {key !== activeId && (
                      <SessionDraftIndicator sessionId={key} />
                    )}
                    {menuInTab ? (
                      <span {...stylex.props(t.inlineControls)}>
                        <TabMenuSlot sessionId={key} />
                        {closeButton}
                      </span>
                    ) : (
                      closeButton
                    )}
                  </ContextMenu.Trigger>
                  {/* finalFocus=false: "Rename session" mounts the inline rename
							    input (autoFocus) — the closing menu must not steal focus
							    back to the tab. */}
                  <ContextMenu.Popup xstyle={t.menuWide} finalFocus={false}>
                    <ContextMenu.Item
                      onClick={() => {
                        setDraft(session.title);
                        setEditKey(key);
                      }}
                    >
                      <IconPencil size={20} className={MENU_ICON} />
                      <MenuLabel>Rename session</MenuLabel>
                    </ContextMenu.Item>
                    {/* The cross-bar drag, spelled out: a bar down to its last
								    tab has no room to show a drag, and this is also the
								    only way back for someone who never found the gesture. */}
                    {onMoveAcross && (
                      <ContextMenu.Item onClick={() => onMoveAcross(key)}>
                        {moveAcrossSide === "left" ? (
                          <IconSidebarLeft size={20} className={MENU_ICON} />
                        ) : (
                          <IconSidebarRight size={20} className={MENU_ICON} />
                        )}
                        <MenuLabel>Move to {moveAcrossSide} side</MenuLabel>
                      </ContextMenu.Item>
                    )}
                    <ContextMenu.Separator />
                    <ContextMenu.SubmenuRoot>
                      <ContextMenu.SubmenuTrigger>
                        <IconCopy size={20} className={MENU_ICON} />
                        <MenuLabel>Copy transcript</MenuLabel>
                        <MenuSubmenuArrow />
                      </ContextMenu.SubmenuTrigger>
                      <Menu.Popup>
                        <Menu.Item
                          onClick={() =>
                            void copySessionTranscript(
                              session,
                              "concise",
                              onToast,
                            )
                          }
                        >
                          <IconListCircles size={20} className={MENU_ICON} />
                          <MenuLabel>Concise</MenuLabel>
                          {key === activeId && copyTranscriptLabel && (
                            <Menu.Shortcut>{copyTranscriptLabel}</Menu.Shortcut>
                          )}
                        </Menu.Item>
                        <Menu.Item
                          onClick={() =>
                            void copySessionTranscript(session, "full", onToast)
                          }
                        >
                          <IconFile size={20} className={MENU_ICON} />
                          <MenuLabel>Full</MenuLabel>
                        </Menu.Item>
                      </Menu.Popup>
                    </ContextMenu.SubmenuRoot>
                    <ContextMenu.Item
                      onClick={() =>
                        copyToClipboard(
                          absoluteLink(sessionPath(session)),
                          () => onToast("Link copied"),
                        )
                      }
                    >
                      <IconLink size={20} className={MENU_ICON} />
                      <MenuLabel>Copy link</MenuLabel>
                    </ContextMenu.Item>
                    <ContextMenu.Separator />
                    {/* Tab color. A swatch click bubbles to the Item, which
								    closes the menu — the Item itself does nothing. */}
                    <ContextMenu.Item xstyle={t.swatchRow}>
                      {TAB_COLORS.map((c) => (
                        <Button
                          key={c.key}
                          variant="ghost"
                          size="sm"
                          icon={
                            <span
                              {...stylex.props(t.swatch)}
                              style={{ background: c.hex }}
                            />
                          }
                          aria-pressed={colors[key] === c.key}
                          aria-label={c.label}
                          title={c.label}
                          onClick={() => onSetColor(key, c.key)}
                        />
                      ))}
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={
                          <span {...stylex.props(t.swatch, t.swatchNone)} />
                        }
                        aria-pressed={!colors[key]}
                        aria-label="No color"
                        title="No color"
                        onClick={() => onSetColor(key, null)}
                      />
                    </ContextMenu.Item>
                    <ContextMenu.Separator />
                    <ContextMenu.Item onClick={() => onClose(session)}>
                      <IconX size={20} className={MENU_ICON} />
                      <MenuLabel>Close tab</MenuLabel>
                      {key === activeId && closeLabel && (
                        <ContextMenu.Shortcut>
                          {closeLabel}
                        </ContextMenu.Shortcut>
                      )}
                    </ContextMenu.Item>
                    {onDelete && (
                      <ContextMenu.Item
                        tone="danger"
                        onClick={() => setDeleteTarget(session)}
                      >
                        <IconTrash size={20} />
                        <MenuLabel>Delete session</MenuLabel>
                      </ContextMenu.Item>
                    )}
                  </ContextMenu.Popup>
                </ContextMenu.Root>
              </ReorderTabItem>
            );
          })}
        </Reorder.Group>
        {/* Phone: the +/history controls scroll WITH the tabs so the strip
					    uses the full width — nothing pinned eating horizontal room. */}
        {isPhone && newTabButton}
        {isPhone && historyMenu}
      </div>
      {/* Desktop: the "+" sits OUTSIDE the scroll so it's pinned and always
				    visible — never scrolled off when the tabs overflow a narrow pane. */}
      {calm && orderedMembers.length > 1 && (
        <span {...stylex.props(t.picker)}>
          <Menu.Root>
            <Menu.Trigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  xstyle={[t.controlFixed, t.controlPlace]}
                  aria-label="All tabs"
                  title="All tabs"
                  icon={<IconChevronDown size={20} />}
                />
              }
            />
            <Menu.Popup align="end" sideOffset={4}>
              {orderedMembers.map((member) => (
                <Menu.Item
                  key={member.id}
                  aria-current={member.id === activeTopId || undefined}
                  onClick={() =>
                    member.kind === "view"
                      ? onSelectView(member.id)
                      : onSelect(member.session)
                  }
                >
                  <MenuLabel>
                    {member.kind === "view"
                      ? member.view.label
                      : member.session.title}
                  </MenuLabel>
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Root>
        </span>
      )}
      {!isPhone && newTabButton}
      {focusPaneButton}
      {!isPhone && (
        // Attached, history follows the + instead of sitting at the far end
        // of a row it now shares with the header's own controls.
        <div
          {...stylex.props(t.actions, attached && !calm && t.actionsAttached)}
        >
          {historyMenu}
        </div>
      )}
      {deleteTarget && (
        <DeleteSessionDialog
          open
          onOpenChange={(open) => {
            if (!open && !deleting) setDeleteTarget(null);
          }}
          hasWorktree={Boolean(
            deleteTarget.worktreeDir && deleteTarget.mode !== "ask",
          )}
          deleting={deleting}
          onDelete={(cleanWorktree) => void deleteSession(cleanWorktree)}
        />
      )}
    </div>
  );
}
