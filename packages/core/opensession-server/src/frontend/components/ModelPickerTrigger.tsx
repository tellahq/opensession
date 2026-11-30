import type * as React from "react";
import { cn } from "../ui/cn";
import { ListRow } from "../ui/list-row";
import { selectTriggerClasses } from "../ui/select-classes";

export type ModelPickerTriggerVariant = "pill" | "menu-row" | "field" | "hero";

/** The menu-row trigger: the full-width model row in session info. */
const MENU_ROW =
  "flex w-full cursor-pointer items-center gap-2 whitespace-nowrap rounded-control border border-line-strong bg-transparent px-3 py-2 text-control-label font-medium text-faint hover:bg-hover hover:text-fg data-[popup-open]:bg-hover data-[popup-open]:text-fg";
/** The hero trigger: the model name centred under a new-session input. */
const HERO =
  "inline-flex min-h-11 min-w-0 max-w-full cursor-pointer items-center rounded-md border-0 bg-transparent px-1.5 text-label font-medium text-dim transition-[color,background-color,scale] hover:bg-hover hover:text-fg active:scale-press data-[popup-open]:bg-hover data-[popup-open]:text-fg";
/** The pill: its caller's palette pill supplies the shape. */
const PILL = "border-transparent hover:border-transparent hover:bg-hover";

/**
 * The control that opens the model menu, in each of the shapes the picker
 * takes: a composer pill, a settings field, a session-info row, or the
 * new-session hero line. The model menu renders its trigger as this
 * (`render={<ModelPickerTrigger … />}`), so the look lives here rather than
 * on the trigger.
 */
export function ModelPickerTrigger({
  variant,
  className,
  ...props
}: React.ComponentProps<"button"> & { variant: ModelPickerTriggerVariant }) {
  return (
    <ListRow
      variant="bare"
      className={cn(
        "focus-ring",
        variant === "menu-row"
          ? MENU_ROW
          : variant === "field"
            ? selectTriggerClasses("md", true)
            : variant === "hero"
              ? HERO
              : PILL,
        className,
      )}
      {...props}
    />
  );
}
