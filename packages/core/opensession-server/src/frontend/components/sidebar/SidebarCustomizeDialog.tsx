import * as stylex from "@stylexjs/stylex";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { Reorder } from "motion/react";
import { useIsPhone } from "../../hooks/useIsPhone";
import type { SidebarToolId } from "../../lib/sidebar-tools";
import { Modal } from "../../ui/modal";
import { ResponsiveDialog, SheetIconButton } from "../../ui/sheet";
import { Switch } from "../../ui/switch";
import { IconGripVertical, IconX } from "../icons";
import { RepoTile, repoLabel } from "../RepoTile";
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
  tracking,
  weight,
} from "../../ui/tokens.stylex";
import { customizeRowMarker, customizeScale } from "../../lib/sidebar.stylex";
import { sidebarStyles } from "../../lib/sidebar-classes";

import { toolGlyph } from "./sidebar-tools-model";

const styles = stylex.create({
  section: { marginInline: `calc(-1 * ${space.s8})` },
  sectionLabel: {
    margin: space.s0,
    marginBottom: space.s6,
    paddingInline: space.s8,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.faint,
  },
  plate: {
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.panel,
      [media.phone]: color.settingsPlate,
    },
  },
  empty: {
    margin: space.s0,
    paddingInline: space.s8,
    paddingBlock: space.s16,
    fontSize: text.label,
    color: color.faint,
  },
  list: { padding: space.s2 },
  row: {
    display: "flex",
    minHeight: {
      default: controlHeight.lg,
      [media.phone]: controlHeight.touch,
    },
    cursor: { default: "grab", ":active": "grabbing" },
    userSelect: "none",
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: color.panel,
      [media.phone]: color.settingsPlate,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    paddingInline: space.s6,
    paddingBlock: space.s6,
    fontSize: text.itemTitle,
    color: color.fg,
  },
  slot: {
    display: "flex",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  grip: {
    color: {
      default: color.faint,
      [stylex.when.ancestor(":hover", customizeRowMarker)]: {
        default: null,
        [media.hover]: color.dim,
      },
    },
  },
  icon: { color: color.dim },
  label: {
    minWidth: 0,
    flex: "1 1 0%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  action: { flexShrink: 0 },
  // On a phone the switch is a 26px control in a 44px row: its target
  // reaches 12px above and below it.
  switchTarget: {
    "::after": {
      content: { default: null, [media.phone]: "''" },
      position: "absolute",
      insetInline: space.s0,
      insetBlock: `calc(-1 * ${space.s12})`,
    },
  },
  sheetHead: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s24,
    paddingBottom: space.s16,
    paddingTop: space.s2,
  },
  sheetTitle: {
    margin: space.s0,
    minWidth: 0,
    flex: "1 1 0%",
    fontSize: text.dialogTitle,
    fontWeight: weight.strong,
    lineHeight: leading.tight,
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  // SheetBody's own scroll, with this sheet's padding.
  sheetBody: {
    minHeight: 0,
    overflowY: "auto",
    overscrollBehavior: "contain",
    display: "flex",
    flex: "1 1 0%",
    flexDirection: "column",
    gap: space.s20,
    paddingInline: space.s24,
    paddingBottom: space.s24,
  },
  sheet: { maxHeight: customizeScale.sheetMaxHeight },
});

/** The desktop dialog's cap and its gap between header and sections. Inline,
 *  so they beat Modal.Content's own (it takes no StyleX of a caller's). */
const MODAL_FIT: React.CSSProperties = { maxHeight: "80dvh", gap: "12px" };

type OrderItem<T extends string> = {
  id: T;
  label: string;
  icon: React.ReactNode;
  action?: React.ReactNode;
};

function OrderSection<T extends string>({
  label,
  items,
  onCommit,
}: {
  label: string;
  items: OrderItem<T>[];
  onCommit: (order: T[]) => void;
}) {
  const signature = items.map((item) => item.id).join("\u0000");
  const [order, setOrder] = useState<T[]>(() => items.map((item) => item.id));
  const orderRef = useRef(order);
  const committedRef = useRef(signature);
  const [announcement, setAnnouncement] = useState("");

  const resyncFromItems = useEffectEvent(() => {
    const next = items.map((item) => item.id);
    setOrder(next);
    orderRef.current = next;
    committedRef.current = signature;
  });
  useEffect(() => {
    resyncFromItems();
  }, [signature]);

  const byId = new Map(items.map((item) => [item.id, item]));

  function setDraft(next: T[]) {
    orderRef.current = next;
    setOrder(next);
  }

  function commit() {
    const next = orderRef.current;
    const nextSignature = next.join("\u0000");
    if (nextSignature === committedRef.current) return;
    committedRef.current = nextSignature;
    onCommit(next);
  }

  function move(id: T, offset: number) {
    const next = [...orderRef.current];
    const from = next.indexOf(id);
    const to = Math.max(0, Math.min(next.length - 1, from + offset));
    if (from < 0 || from === to) return;
    next.splice(from, 1);
    next.splice(to, 0, id);
    setDraft(next);
    committedRef.current = next.join("\u0000");
    onCommit(next);
    setAnnouncement(`${byId.get(id)?.label ?? id} moved to position ${to + 1}`);
  }

  return (
    <section
      {...stylex.props(styles.section)}
      aria-labelledby={`sidebar-order-${label.toLowerCase()}`}
    >
      <h3
        id={`sidebar-order-${label.toLowerCase()}`}
        {...stylex.props(styles.sectionLabel)}
      >
        {label}
      </h3>
      {order.length === 0 ? (
        // Left-aligned like the rows it stands in for.
        <p {...stylex.props(styles.plate, styles.empty)}>
          No {label.toLowerCase()} available.
        </p>
      ) : (
        <Reorder.Group
          as="div"
          axis="y"
          values={order}
          onReorder={setDraft}
          {...stylex.props(styles.plate, styles.list)}
          role="list"
        >
          {order.map((id, index) => {
            const item = byId.get(id);
            if (!item) return null;
            return (
              <Reorder.Item
                as="div"
                key={id}
                value={id}
                onDragEnd={commit}
                whileDrag={{ scale: 1.015, zIndex: 2 }}
                {...stylex.props(
                  styles.row,
                  focusStyles.ring,
                  customizeRowMarker,
                )}
                role="listitem"
                tabIndex={0}
                aria-label={`${item.label}, position ${index + 1} of ${order.length}. Use the up and down arrow keys to move it.`}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key !== "ArrowUp" && event.key !== "ArrowDown")
                    return;
                  event.preventDefault();
                  move(id, event.key === "ArrowUp" ? -1 : 1);
                }}
              >
                <span {...stylex.props(styles.slot, styles.grip)}>
                  <IconGripVertical size={20} />
                </span>
                {/* Shared geometry keeps every tool and repository label
								    on the same vertical line. */}
                <span {...stylex.props(styles.slot, styles.icon)}>
                  {toolGlyph(item.icon, 20)}
                </span>
                <span {...stylex.props(styles.label)}>{item.label}</span>
                {item.action && (
                  <span
                    {...stylex.props(styles.action)}
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    {item.action}
                  </span>
                )}
              </Reorder.Item>
            );
          })}
        </Reorder.Group>
      )}
      <div {...stylex.props(sidebarStyles.srOnly)} aria-live="polite">
        {announcement}
      </div>
    </section>
  );
}

export function SidebarCustomizeDialog({
  open,
  onOpenChange,
  tools,
  repositories,
  onToolOrderChange,
  onRepositoryOrderChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tools: Array<
    OrderItem<SidebarToolId> & {
      shown: boolean;
      onShownChange: (shown: boolean) => void;
    }
  >;
  repositories: string[];
  onToolOrderChange: (order: SidebarToolId[]) => void;
  onRepositoryOrderChange: (order: string[]) => void;
}) {
  const isPhone = useIsPhone();
  const sections = (
    <>
      <OrderSection
        label="Tools"
        items={tools.map((tool) => ({
          ...tool,
          action: (
            <Switch
              size="sm"
              className={stylex.props(styles.switchTarget).className}
              checked={tool.shown}
              onCheckedChange={tool.onShownChange}
              aria-label={`${tool.shown ? "Hide" : "Show"} ${tool.label} in sidebar`}
            />
          ),
        }))}
        onCommit={onToolOrderChange}
      />
      <OrderSection
        label="Repositories"
        items={repositories.map((repo) => ({
          id: repo,
          label: repoLabel(repo),
          icon: <RepoTile name={repo} size={20} />,
        }))}
        onCommit={onRepositoryOrderChange}
      />
    </>
  );

  if (isPhone) {
    return (
      <ResponsiveDialog
        open={open}
        onClose={() => onOpenChange(false)}
        phone
        label="Customize sidebar"
        sheetXstyle={styles.sheet}
      >
        <div {...stylex.props(styles.sheetHead)}>
          <h2 {...stylex.props(styles.sheetTitle)}>Customize sidebar</h2>
          <SheetIconButton
            aria-label="Close"
            onClick={() => onOpenChange(false)}
          >
            <IconX />
          </SheetIconButton>
        </div>
        <div {...stylex.props(styles.sheetBody)}>{sections}</div>
      </ResponsiveDialog>
    );
  }

  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Content width="xl" style={MODAL_FIT}>
        <Modal.Header title="Customize sidebar" />
        {sections}
      </Modal.Content>
    </Modal.Root>
  );
}
