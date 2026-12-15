import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { IconChevronDown } from "../components/icons";
import { useIsPhone } from "../hooks/useIsPhone";
import { floatingPill } from "./floating-pill";
import { focusStyles } from "./focus-styles";
import { Menu, MenuLabel } from "./menu";
import {
  BottomSheet,
  SheetBody,
  SheetItem,
  SheetSeparator,
  SheetTitle,
} from "./sheet";

export interface FloatingSplitOption {
  id: string;
  label: string;
  icon?: React.ReactNode;
  /** A few words on the row's trailing edge ("skips review"). */
  hint?: string;
  tone?: "danger";
  onSelect: () => void;
}

/**
 * A floating action chip with its alternatives behind a chevron, in one
 * capsule (`floatingPill.split`): Create PR with draft and ship-to-main
 * behind it, Auto-merge with force merge. The chevron opens a menu above the
 * chip on a pointer and a bottom sheet with thumb-sized rows on a phone,
 * where a menu's rows are too small to pick from.
 */
export function FloatingSplitButton({
  disabled,
  menuLabel,
  options,
  ...action
}: {
  disabled?: boolean;
  /** Names the chevron and heads the phone sheet ("Ship this change"). */
  menuLabel: string;
  options: FloatingSplitOption[];
} & (
  | { main: React.ReactElement }
  | {
      icon?: React.ReactNode;
      label: React.ReactNode;
      title?: string;
      onClick: () => void;
    }
)) {
  const isPhone = useIsPhone();
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const part = (end: "main" | "more") =>
    stylex.props(
      floatingPill.splitPart,
      end === "main" ? floatingPill.splitMain : floatingPill.splitMore,
      focusStyles.ring,
    );
  const chevron = <IconChevronDown dense size={16} />;
  return (
    <span {...stylex.props(floatingPill.split)}>
      {"main" in action ? (
        action.main
      ) : (
        <button
          type="button"
          {...part("main")}
          title={action.title}
          disabled={disabled}
          onClick={action.onClick}
        >
          {action.icon}
          {action.label}
        </button>
      )}
      <span aria-hidden {...stylex.props(floatingPill.splitDivider)} />
      {isPhone ? (
        <>
          <button
            type="button"
            {...part("more")}
            aria-label={menuLabel}
            aria-haspopup="dialog"
            disabled={disabled}
            onClick={() => setSheetOpen(true)}
          >
            {chevron}
          </button>
          {sheetOpen && (
            <BottomSheet label={menuLabel} onClose={() => setSheetOpen(false)}>
              {(dismiss) => (
                <SheetBody>
                  <SheetTitle>{menuLabel}</SheetTitle>
                  {options.map((option) => (
                    <SheetItem
                      key={option.id}
                      tone={option.tone === "danger" ? "danger" : "default"}
                      onClick={() => {
                        option.onSelect();
                        dismiss();
                      }}
                    >
                      {option.icon}
                      <MenuLabel>{option.label}</MenuLabel>
                      {option.hint && (
                        <Menu.Shortcut>{option.hint}</Menu.Shortcut>
                      )}
                    </SheetItem>
                  ))}
                  <SheetSeparator />
                  <SheetItem onClick={dismiss}>
                    <MenuLabel>Cancel</MenuLabel>
                  </SheetItem>
                </SheetBody>
              )}
            </BottomSheet>
          )}
        </>
      ) : (
        <Menu.Root>
          <Menu.Trigger
            render={
              <button
                type="button"
                {...part("more")}
                aria-label={menuLabel}
                title={menuLabel}
                disabled={disabled}
              />
            }
          >
            {chevron}
          </Menu.Trigger>
          <Menu.Popup side="top" align="end" sideOffset={6}>
            {options.map((option) => (
              <Menu.Item
                key={option.id}
                tone={option.tone}
                onClick={option.onSelect}
              >
                {option.icon}
                <MenuLabel>{option.label}</MenuLabel>
                {option.hint && <Menu.Shortcut>{option.hint}</Menu.Shortcut>}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Root>
      )}
    </span>
  );
}
