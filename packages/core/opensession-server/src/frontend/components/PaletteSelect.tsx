import React, { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button } from "../ui/button";
import { Select } from "../ui/input";
import { Menu } from "../ui/menu";
import { cn } from "../ui/cn";
import { space } from "../ui/tokens.stylex";
import { isApple } from "../lib/platform";

export type PaletteSelectOption = {
  value: string;
  label: string;
  menuLabel?: string;
  /** Optional leading icon shown before the label in the desktop menu. */
  icon?: React.ReactNode;
  /**
   * Multi-select pickers only: this row can be picked on its own but never
   * alongside another, so the modifier falls through to a plain pick.
   */
  singleOnly?: boolean;
};

/**
 * A row after the options that does something other than pick one: opens a
 * dialog, starts a flow. Rendered below a divider on desktop and as the last
 * entry of the phone's native menu, where choosing it runs `onSelect` and
 * leaves the picked value where it was.
 */
export type PaletteSelectAction = {
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
};

const styles = stylex.create({
  /** The label truncates rather than widening the header. On a desktop the
   *  wash hangs past the card's content edge, so the glyph, not the wash,
   *  lines up with the prompt below it. */
  trigger: { minWidth: 0, maxWidth: "100%" },
  hang: { marginInlineStart: `calc(-1 * ${space.s12})` },
});

/** The phone select's value for the action row. A NUL can't be a repo
 *  id, a model id, or anything else a caller would list. */
const ACTION_VALUE = "\0action";

type Props = {
  value: string;
  options: PaletteSelectOption[];
  onChange: (value: string) => void;
  action?: PaletteSelectAction;
  /**
   * Values picked alongside `value`, in the order they were added. Passing
   * `onToggleExtra` turns the menu multi-select: the platform's command
   * modifier adds or removes a row and leaves the menu open, while a plain
   * click still picks one row and closes.
   */
  extraValues?: string[];
  onToggleExtra?: (value: string) => void;
  /** Footer line under the rows: the gesture has nowhere else to announce itself. */
  multiHint?: string;
  isPhone: boolean;
  /** The picked option's glyph, leading the label. */
  icon?: React.ReactNode;
  /** A menu caret after the label, when there is a choice to make. */
  caret?: boolean;
  /** The trigger's label: the picked option, and anything riding with it. */
  children: React.ReactNode;
  ariaLabel: string;
  title?: string;
  disabled?: boolean;
  align?: "start" | "center" | "end";
};

export function PaletteSelect({
  value,
  options,
  onChange,
  action,
  extraValues,
  onToggleExtra,
  multiHint,
  isPhone,
  icon,
  caret,
  children,
  ariaLabel,
  title,
  disabled,
  align = "start",
}: Props) {
  // Owned here because a multi-select pick has to leave the menu up: Base UI
  // closes on `Menu.Item`'s own click, and `closeOnClick` is a per-item prop
  // rather than something the handler can decide, so the close is ours to
  // make. Single-select pickers behave exactly as they did.
  const [open, setOpen] = useState(false);

  // The trigger is a ghost button: the palette's title on a desktop, the
  // sheet's title bar between its two discs on a phone.
  const trigger = (
    <Button
      variant="ghost"
      size={isPhone ? "md" : "lg"}
      icon={icon}
      // The repo's tile is its colour; it does not dim like a glyph.
      iconTone="full"
      caret={caret}
      xstyle={[styles.trigger, !isPhone && styles.hang]}
      render={isPhone ? <span /> : undefined}
    />
  );

  if (isPhone) {
    return (
      <div className="relative flex min-w-0 max-w-full" title={title}>
        {React.cloneElement(trigger, undefined, children)}
        {/* An invisible native select stacked over the trigger, so we get a
            real OS menu without hand-rolling a popover. There is no modifier
            on a phone, so this stays single-select; a second repo is added
            from the session's own repo menu instead. */}
        <Select
          className="absolute inset-0 h-full min-h-0 cursor-pointer appearance-none opacity-0 disabled:cursor-default"
          value={value}
          onChange={(e) => {
            if (e.target.value === ACTION_VALUE) action?.onSelect();
            else onChange(e.target.value);
          }}
          disabled={disabled}
          aria-label={ariaLabel}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
          {action && <option value={ACTION_VALUE}>{action.label}</option>}
        </Select>
      </div>
    );
  }

  const picked = new Set([value, ...(extraValues || [])]);

  function pick(option: PaletteSelectOption, additive: boolean) {
    if (additive && onToggleExtra && !option.singleOnly) {
      onToggleExtra(option.value);
      return;
    }
    onChange(option.value);
    setOpen(false);
  }

  return (
    <Menu.Root open={open} onOpenChange={setOpen}>
      <Menu.Trigger
        title={title}
        disabled={disabled}
        aria-label={ariaLabel}
        render={trigger}
      >
        {children}
      </Menu.Trigger>
      <Menu.Popup
        align={align}
        sideOffset={6}
        className="max-w-[min(360px,calc(100vw-1rem))]"
      >
        {options.map((option) => {
          const selected = picked.has(option.value);
          return (
            <Menu.Item
              key={option.value}
              closeOnClick={false}
              // Base UI hands a keyboard Enter to this same handler (as
              // the keyboard event, not a synthesized click), so the
              // modifier form works from the keyboard too.
              onClick={(e) => pick(option, isApple ? e.metaKey : e.ctrlKey)}
              // A hair of air between rows: more than one can be picked
              // here, and two selected rows that touch read as one block
              // with a pinched waist rather than as two repos.
              className={cn(
                "mt-0.5 justify-between gap-3 first:mt-0",
                selected && "bg-hover",
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {option.icon && (
                  <span className="flex shrink-0 text-dim" aria-hidden="true">
                    {option.icon}
                  </span>
                )}
                <span className="min-w-0 truncate">
                  {option.menuLabel ?? option.label}
                </span>
              </span>
              <Menu.Check on={selected} className="text-dim" />
            </Menu.Item>
          );
        })}
        {action && (
          <>
            <Menu.Separator />
            <Menu.Item
              onClick={() => {
                setOpen(false);
                action.onSelect();
              }}
              className="gap-2.5"
            >
              {action.icon && (
                <span className="flex shrink-0 text-dim" aria-hidden="true">
                  {action.icon}
                </span>
              )}
              <span className="min-w-0 truncate">{action.label}</span>
            </Menu.Item>
          </>
        )}
        {onToggleExtra &&
          multiHint && (
            // `w-0 min-w-full` keeps this line out of the popup's own width:
            // the hint changes as you pick, so a popup sized to it would be
            // one width teaching the gesture and another naming the repos.
            // The rows decide how wide the menu is; the hint wraps inside it.
            <div className="w-0 min-w-full px-2.5 pt-1.5 pb-0.5 text-supporting leading-snug text-faint">
              {multiHint}
            </div>
          )}
      </Menu.Popup>
    </Menu.Root>
  );
}
