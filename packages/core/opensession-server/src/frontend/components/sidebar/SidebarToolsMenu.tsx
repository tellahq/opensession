import * as stylex from "@stylexjs/stylex";
import React from "react";
import type { SidebarToolId } from "../../lib/sidebar-tools";
import {
  DEFAULT_SUPPORT_PLACEMENT,
  SUPPORT_PLACEMENT_OPTIONS,
  SUPPORT_SURFACE_OPTIONS,
  type SupportSurface,
} from "../../lib/support-surface";
import { ContextMenu, Menu, MENU_ICON, MenuLabel } from "../../ui/menu";
import { cn } from "../../ui/cn";
import { IconDotsHorizontal, IconSliders } from "../icons";
import { Button } from "../../ui/button";
import { color, controlHeight, space } from "../../ui/tokens.stylex";
import { DimCheck } from "./DimCheck";
import { toolGlyph } from "./sidebar-tools-model";

/**
 * The sidebar's own right-click menu: every tool and every source, ticked when
 * it is showing. Hidden entries are the point — this is the only place a tool
 * or a source that took itself off the sidebar can be put back without going
 * to Settings. Rows stay open on click, so turning three of them on is one
 * gesture rather than three right-clicks.
 *
 * A real context menu rather than the hand-written popup the row menus still
 * use (SidebarCtxMenu), because this one carries a submenu, and a submenu is
 * where a hand-written popup stops being worth it: keyboard walking, the safe
 * triangle across the gap to the flyout, touch, and the exit transition all
 * come with the primitive.
 *
 * It has to be a ContextMenu rather than a Menu opened at a point: Base UI
 * only hands a menu its node in the floating tree through a trigger or a
 * context-menu context, and without one the submenu opens as a SIBLING of its
 * own parent, which closes the parent the moment you reach for it.
 */

const styles = stylex.create({
  iconSlot: { display: "inline-flex", flexShrink: 0 },
  row: { position: "relative" },
  surface: {
    flexShrink: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.faint,
  },
  dotsGap: { width: controlHeight.sm, flexShrink: 0 },
  // 40px in from the popup's right edge, just inside the tick.
  dots: {
    position: "absolute",
    top: "50%",
    right: space.s40,
    translate: "0 -50%",
  },
});

/** A tool glyph in the menu's 20px icon column, in the menu's icon ink
 *  (MENU_ICON, no property of the slot's). */
function IconSlot({ icon }: { icon: React.ReactNode }) {
  return (
    <span className={cn(stylex.props(styles.iconSlot).className, MENU_ICON)}>
      {toolGlyph(icon, 20)}
    </span>
  );
}

export type SidebarMenuTool = {
  id: SidebarToolId;
  label: string;
  icon: React.ReactNode;
  shown: boolean;
  /** Set on Support, and only Support: it names which of two surfaces its
   * queue lives on, so the row is a submenu of three states rather than a
   * tick. It keeps its place among the tools. */
  surface?: SupportSurface;
};

export type SidebarMenuSource = {
  id: string;
  label: string;
  icon: React.ReactNode;
  shown: boolean;
};

const check = (on: boolean) => <DimCheck on={on} />;

/**
 * The tool list itself, shared by the two menus that offer it: this one and
 * the one on a tool row in the rail. They are different menus around the same
 * decision, and when each drew its own rows they drifted — the row menu ticked
 * Support like an ordinary tool, which it is not.
 */
export function SidebarToolRows({
  tools,
  onToggleTool,
  onSetSupport,
}: {
  tools: SidebarMenuTool[];
  onToggleTool: (id: SidebarToolId, shown: boolean) => void;
  onSetSupport: (surface: SupportSurface) => void;
}) {
  return (
    <>
      {tools.map((tool) =>
        tool.surface ? (
          // Support switches on and off from the row like every other tool.
          // It is the one tool with somewhere to be, so where it goes is a ⋯
          // on the row rather than a third row of the same switch.
          //
          // The ⋯ is a SIBLING of the row, laid over it, not a control
          // inside it: a press inside a menu item is that item's press, so
          // nested it opened the placement menu and switched Support off in
          // the same click. Out here each is its own target, and the row
          // keeps its tick at the trailing edge, in the column every other
          // row ticks in.
          <div key={tool.id} {...stylex.props(styles.row)}>
            <ContextMenu.CheckboxItem
              checked={tool.surface !== "off"}
              onCheckedChange={(shown) =>
                onSetSupport(shown ? DEFAULT_SUPPORT_PLACEMENT : "off")
              }
            >
              <IconSlot icon={tool.icon} />
              <MenuLabel>{tool.label}</MenuLabel>
              {tool.surface !== "off" && (
                <span {...stylex.props(styles.surface)}>
                  {
                    SUPPORT_SURFACE_OPTIONS.find(
                      (option) => option.value === tool.surface,
                    )?.label
                  }
                </span>
              )}
              {/* The gap the ⋯ is drawn in. It is not in the row's flow —
								    a control inside a menu item eats that item's click — so
								    the row holds a place for it, and the tick keeps the
								    trailing edge, in the column every other row ticks in. */}
              <span {...stylex.props(styles.dotsGap)} aria-hidden="true" />
              {check(tool.surface !== "off")}
            </ContextMenu.CheckboxItem>
            {/* A menu of its own rather than a submenu of this row: Base UI
							    submenus open on hover and IGNORE a mouse click
							    (`ignoreMouse: openOnHover` in MenuSubmenuTrigger), and a ⋯
							    is a thing you click. Nested inside the popup it still
							    registers as a child menu, so opening it leaves the menu it
							    sits in up. */}
            <Menu.Root>
              <Menu.Trigger
                // A control on a row, not a row: the small quiet icon
                // Button, in the gap the row holds for it, just inside the
                // tick.
                render={
                  <Button
                    variant="quiet"
                    size="sm"
                    icon={<IconDotsHorizontal size={20} />}
                    // Placement the Button's layout styles don't take; it
                    // sets none of these, so a separate class is safe.
                    className={stylex.props(styles.dots).className}
                    aria-label="Where support tickets live"
                  />
                }
              />
              {/* The ⋯ is inset from the popup's right edge by `right-10`, so
									    the offset clears the popup rather than the button:
									    40px of inset plus the 4px gap. Any less and this menu
									    opens over the tick it is about. */}
              <Menu.Popup side="right" align="start" sideOffset={44}>
                {/* One queue, one place: the band and the tool are two
									    doors onto the same tickets, and both at once would
									    list them twice. Off is not here — that is the row's
									    own tick. */}
                <Menu.RadioGroup
                  value={tool.surface}
                  onValueChange={(value) => {
                    const placement = SUPPORT_PLACEMENT_OPTIONS.find(
                      (option) => option.value === value,
                    );
                    if (placement) onSetSupport(placement.value);
                  }}
                >
                  {SUPPORT_PLACEMENT_OPTIONS.map((option) => (
                    <Menu.RadioItem key={option.value} value={option.value}>
                      <MenuLabel>{option.label}</MenuLabel>
                      {check(tool.surface === option.value)}
                    </Menu.RadioItem>
                  ))}
                </Menu.RadioGroup>
              </Menu.Popup>
            </Menu.Root>
          </div>
        ) : (
          <ContextMenu.CheckboxItem
            key={tool.id}
            checked={tool.shown}
            onCheckedChange={(shown) => onToggleTool(tool.id, shown)}
          >
            {/* The glyphs are drawn at the sidebar's 22px rail size; the
							    menu's icon column is 20, the size every other row uses. */}
            <IconSlot icon={tool.icon} />
            <MenuLabel>{tool.label}</MenuLabel>
            {check(tool.shown)}
          </ContextMenu.CheckboxItem>
        ),
      )}
    </>
  );
}

export function SidebarToolsMenu({
  tools,
  sources,
  onToggleTool,
  onSetSupport,
  onToggleSource,
  onCustomize,
}: {
  tools: SidebarMenuTool[];
  sources: SidebarMenuSource[];
  onToggleTool: (id: SidebarToolId, shown: boolean) => void;
  onSetSupport: (surface: SupportSurface) => void;
  onToggleSource: (id: string, shown: boolean) => void;
  onCustomize: () => void;
}) {
  return (
    <ContextMenu.Popup>
      <ContextMenu.Group>
        <ContextMenu.GroupLabel>Tools</ContextMenu.GroupLabel>
        <SidebarToolRows
          tools={tools}
          onToggleTool={onToggleTool}
          onSetSupport={onSetSupport}
        />
      </ContextMenu.Group>
      {sources.length > 0 && (
        <>
          <ContextMenu.Separator />
          <ContextMenu.Group>
            <ContextMenu.GroupLabel>Sources</ContextMenu.GroupLabel>
            {sources.map((source) => (
              <ContextMenu.CheckboxItem
                key={source.id}
                checked={source.shown}
                onCheckedChange={(shown) => onToggleSource(source.id, shown)}
              >
                <span {...stylex.props(styles.iconSlot)}>
                  {toolGlyph(source.icon, 20)}
                </span>
                <MenuLabel>{source.label}</MenuLabel>
                {check(source.shown)}
              </ContextMenu.CheckboxItem>
            ))}
          </ContextMenu.Group>
        </>
      )}
      <ContextMenu.Separator />
      <ContextMenu.Item onClick={onCustomize}>
        <IconSliders size={20} className={MENU_ICON} />
        <MenuLabel>Customize sidebar</MenuLabel>
      </ContextMenu.Item>
    </ContextMenu.Popup>
  );
}
