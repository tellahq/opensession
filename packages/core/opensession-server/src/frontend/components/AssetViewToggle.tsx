import type { AssetViewMode } from "../lib/asset-view-mode";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { IconViewGrid, IconViewList } from "./icons";

const OPTIONS = [
  { mode: "preview" as const, label: "Show previews", icon: IconViewGrid },
  { mode: "list" as const, label: "Show as list", icon: IconViewList },
];

/**
 * Pictures or rows, for the two places a session's assets are shown: the
 * workspace summary card and the Workspace panel.
 *
 * It stays up in the Assets heading like any row's own action: a control
 * that appears only under the pointer can't be found on touch or at a glance.
 */
export function AssetViewToggle({
  mode,
  onChange,
  className,
}: {
  mode: AssetViewMode;
  onChange: (mode: AssetViewMode) => void;
  className?: string;
}) {
  return (
    <span className={cn("flex shrink-0 items-center gap-0.5", className)}>
      {OPTIONS.map((option) => {
        const active = option.mode === mode;
        return (
          <Button
            key={option.mode}
            variant="quiet"
            size="sm"
            icon={<option.icon size={20} />}
            aria-pressed={active}
            aria-label={option.label}
            title={option.label}
            onClick={(event) => {
              // Both headings sit in surfaces where a click means "open what
              // this row is about", so the toggle keeps its click.
              event.stopPropagation();
              onChange(option.mode);
            }}
          />
        );
      })}
    </span>
  );
}
