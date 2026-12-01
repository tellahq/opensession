import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { MINE_STATUS_META, type MineStatus } from "../../lib/sidebar-types";
import { SheetBody, SheetIconButton, SheetItem } from "../../ui/sheet";
import { PhoneTopBar, PhoneTopBarTitle } from "../../ui/top-bar";
import { IconCheck, IconChevronLeft, IconChevronRight } from "../icons";
import { Dot } from "../../ui/status";
import { SELECTABLE } from "../../ui/dialog-styles";
import { sx } from "../../ui/sx";
import {
  color,
  sidebarScale,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { sidebarStyles } from "../../lib/sidebar-classes";

const styles = stylex.create({
  laneMark: {
    display: "grid",
    width: sidebarScale.rail,
    height: sidebarScale.rail,
    flexShrink: 0,
    placeItems: "center",
  },
  value: {
    marginLeft: "auto",
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  // No position of the button's own, so a separate class is safe.
  back: { position: "absolute", left: space.s12 },
  // The title's own size is the bar's: this step is set on its text.
  pageTitle: { fontSize: text.sectionTitle },
  check: { marginLeft: "auto", color: color.dim },
});

export type LanePickerValue = MineStatus | "mixed" | null;

export function lanePickerLabel(value: LanePickerValue): string {
  if (value === "mixed") return "Mixed";
  return MINE_STATUS_META.find((item) => item.key === value)?.label ?? "Auto";
}

export function LaneStatusMark({ value }: { value: LanePickerValue }) {
  const tone = MINE_STATUS_META.find((item) => item.key === value)?.tone;
  return (
    <span {...stylex.props(styles.laneMark)}>
      <Dot tone={tone ?? "faint"} />
    </span>
  );
}

export function SheetDrillInItem({
  icon,
  label,
  value,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  value?: string;
  onClick: () => void;
}) {
  return (
    <SheetItem onClick={onClick}>
      {icon}
      <span>{label}</span>
      <span {...sx(styles.value, SELECTABLE)}>
        {value && (
          <span {...stylex.props(sidebarStyles.truncate)}>{value}</span>
        )}
        <IconChevronRight size={20} />
      </span>
    </SheetItem>
  );
}

export function SheetPageHeader({
  title,
  onBack,
}: {
  title: string;
  onBack: () => void;
}) {
  return (
    <PhoneTopBar>
      <SheetIconButton
        className={stylex.props(styles.back).className}
        onClick={onBack}
        aria-label="Back to actions"
      >
        <IconChevronLeft size={24} />
      </SheetIconButton>
      <PhoneTopBarTitle>
        <span {...stylex.props(styles.pageTitle)}>{title}</span>
      </PhoneTopBarTitle>
    </PhoneTopBar>
  );
}

export function LanePickerPage({
  current,
  onBack,
  onSelect,
}: {
  current: LanePickerValue;
  onBack: () => void;
  onSelect: (status: MineStatus | null) => void;
}) {
  return (
    <>
      <SheetPageHeader title="Status" onBack={onBack} />
      <SheetBody>
        {MINE_STATUS_META.map((item) => (
          <SheetItem key={item.key} onClick={() => onSelect(item.key)}>
            <Dot tone={item.tone} />
            {item.label}
            {current === item.key && (
              <IconCheck size={20} {...stylex.props(styles.check)} />
            )}
          </SheetItem>
        ))}
        <SheetItem onClick={() => onSelect(null)}>
          <Dot tone="line" />
          Auto
          {current === null && (
            <IconCheck size={20} {...stylex.props(styles.check)} />
          )}
        </SheetItem>
      </SheetBody>
    </>
  );
}
