import { expect, mock, test } from "bun:test";
import React, { type ReactElement, type ReactNode } from "react";
import { SIDEBAR_SWIPE_ROW } from "../../lib/sidebar-classes";
import type { WsRow } from "../../lib/sidebar-types";
import { classString, type Styles } from "../../ui/sx";

Object.assign(globalThis, {
  window: {
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    matchMedia: () => ({ matches: false }),
    setInterval: () => 0,
  },
  localStorage: {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  },
  document: {
    documentElement: { dataset: {}, style: { colorScheme: "" } },
    querySelector: () => null,
    addEventListener: () => {},
    visibilityState: "visible",
  },
});

const { WorkspaceDraftIndicator } = await import("./WorkspaceDraftIndicator");
// These tests inspect the element tree directly without a React dispatcher.
mock.module("../../lib/calm-layout", () => ({ useCalmLayout: () => false }));

const { WorkspaceRow } = await import("./WorkspaceRow");

interface ClickEvent {
  stopPropagation: () => void;
}

interface TreeProps {
  children?: ReactNode;
  className?: string;
  xstyle?: Styles;
  onClick?: (event: ClickEvent) => void;
  "data-sidebar-item-key"?: string;
  "data-swipe-action"?: string;
  "data-unread"?: boolean;
}

function collectElements(node: ReactNode, elements: ReactElement<TreeProps>[]) {
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement<TreeProps>(child)) return;
    elements.push(child);
    collectElements(child.props.children, elements);
  });
}

test("renders workspace row state and wires row and swipe actions", () => {
  const row: WsRow = {
    key: "workspace:draft",
    workspace: null,
    name: "Draft workspace",
    sessions: [],
    status: "pending",
    lastActivity: "2026-09-01T08:00:00.000Z",
    createdAt: "2026-09-01T08:00:00.000Z",
    unread: true,
    running: false,
    owner: "jaap",
  };
  let activated = 0;
  let closedSwipe = 0;
  let deleted = 0;
  let pinned = 0;
  let stopped = 0;

  const rendered = WorkspaceRow({
    row,
    presentation: {
      inbox: false,
      active: true,
      isPhone: true,
      isDraft: true,
      hasSectionHeading: true,
      groupsByRepo: false,
      repoName: "opensession",
      runStartSeenMs: null,
      snoozed: false,
      snoozeIso: null,
      timePreference: "off",
      shipsDirectlyToMain: false,
      pinned: true,
      tint: null,
    },
    context: {
      editing: null,
      currentUser: "Jaap",
      mePersonKey: "jaap",
      teamViewing: [],
    },
    swipe: { offset: 72, action: "star", dragging: false, dragSide: null },
    shortcuts: { pinShortcutKeys: ["⌘", "P"] },
    events: {
      onActivate: () => activated++,
      onMouseEnter: () => {},
      onMouseLeave: () => {},
      onMouseDown: () => {},
      onTouchStart: () => {},
      onTouchMove: () => {},
      onTouchEnd: () => {},
      onTouchCancel: () => {},
      onContextMenu: () => {},
    },
    actions: {
      onCloseSwipe: () => closedSwipe++,
      onTogglePin: () => pinned++,
      onToggleSnooze: () => {},
      onArchive: () => {},
      onDeleteDraft: () => deleted++,
      onConfirmDeleteDraft: (onConfirm) => onConfirm(),
      onOpenMention: () => {},
      onStartWorkspaceRename: () => {},
      onStartSessionRename: () => {},
      onKeepInSidebar: () => {},
    },
  });
  if (!React.isValidElement<TreeProps>(rendered))
    throw new Error("WorkspaceRow did not return a React element");
  const tree = rendered;

  const elements: ReactElement<TreeProps>[] = [tree];
  collectElements(tree.props.children, elements);
  const draftAction = elements.find(
    (element) => element.props["data-swipe-action"] === "delete",
  );
  const pinAction = elements.find(
    (element) => element.props["data-swipe-action"] === "star",
  );
  const rowButton = elements.find(
    (element) =>
      element.props["data-sidebar-item-key"] === "workspace:workspace:draft",
  );

  expect(tree.props.className).toBe(SIDEBAR_SWIPE_ROW);
  // A rail row: StyleX names the class `<file>__<styles>.<key>` under test.
  expect(classString(rowButton?.props.xstyle)).toContain(
    "sidebarStyles.rowRail",
  );
  expect(rowButton?.props["data-unread"]).toBe(true);
  expect(
    elements.some((element) => element.type === WorkspaceDraftIndicator),
  ).toBe(true);

  const event = { stopPropagation: () => stopped++ };
  draftAction?.props.onClick?.(event);
  pinAction?.props.onClick?.(event);
  rowButton?.props.onClick?.(event);

  expect({ activated, closedSwipe, deleted, pinned, stopped }).toEqual({
    activated: 1,
    closedSwipe: 2,
    deleted: 1,
    pinned: 1,
    stopped: 2,
  });
});

test("a snoozed row's leading swipe wakes it instead of pinning", () => {
  const row: WsRow = {
    key: "workspace:parked",
    workspace: null,
    name: "Parked workspace",
    sessions: [],
    status: "pending",
    lastActivity: "2026-09-01T08:00:00.000Z",
    createdAt: "2026-09-01T08:00:00.000Z",
    unread: false,
    running: false,
    owner: "jaap",
  };
  let closedSwipe = 0;
  let pinned = 0;
  let unsnoozed = 0;

  const rendered = WorkspaceRow({
    row,
    presentation: {
      inbox: true,
      active: false,
      isPhone: true,
      isDraft: false,
      hasSectionHeading: true,
      groupsByRepo: false,
      repoName: "opensession",
      runStartSeenMs: null,
      snoozed: true,
      snoozeIso: "someday",
      timePreference: "off",
      shipsDirectlyToMain: false,
      pinned: false,
      tint: null,
    },
    context: {
      editing: null,
      currentUser: "Jaap",
      mePersonKey: "jaap",
      teamViewing: [],
    },
    swipe: { offset: 72, action: "star", dragging: false, dragSide: null },
    shortcuts: { pinShortcutKeys: ["⌘", "P"] },
    events: {
      onActivate: () => {},
      onMouseEnter: () => {},
      onMouseLeave: () => {},
      onMouseDown: () => {},
      onTouchStart: () => {},
      onTouchMove: () => {},
      onTouchEnd: () => {},
      onTouchCancel: () => {},
      onContextMenu: () => {},
    },
    actions: {
      onCloseSwipe: () => closedSwipe++,
      onTogglePin: () => pinned++,
      onToggleSnooze: () => unsnoozed++,
      onArchive: () => {},
      onDeleteDraft: () => {},
      onConfirmDeleteDraft: (onConfirm) => onConfirm(),
      onOpenMention: () => {},
      onStartWorkspaceRename: () => {},
      onStartSessionRename: () => {},
      onKeepInSidebar: () => {},
    },
  });
  if (!React.isValidElement<TreeProps>(rendered))
    throw new Error("WorkspaceRow did not return a React element");

  const elements: ReactElement<TreeProps>[] = [rendered];
  collectElements(rendered.props.children, elements);
  const wakeAction = elements.find(
    (element) => element.props["data-swipe-action"] === "unsnooze",
  );
  const pinAction = elements.find(
    (element) => element.props["data-swipe-action"] === "star",
  );

  expect(pinAction).toBeUndefined();
  // StyleX names a class `<file>__<styles>.<key>` under test.
  expect(classString(wakeAction?.props.xstyle)).toContain(
    "sidebarStyles.swipeUnsnooze",
  );
  wakeAction?.props.onClick?.({ stopPropagation: () => {} });
  expect({ closedSwipe, pinned, unsnoozed }).toEqual({
    closedSwipe: 1,
    pinned: 0,
    unsnoozed: 1,
  });
});
