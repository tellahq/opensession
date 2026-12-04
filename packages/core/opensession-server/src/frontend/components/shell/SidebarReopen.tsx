import * as stylex from "@stylexjs/stylex";
import { appShellStyles as shell } from "../../lib/app-shell-classes";
import { Button } from "../../ui/button";
import { Tooltip } from "../../ui/tooltip";
import { IconSidebarLeft } from "../icons";

/**
 * Floating re-open control, shown only while the desktop sidebar is
 * collapsed (CSS-gated). Mirrors the brand-row toggle so the sidebar can
 * always be brought back.
 */
export function SidebarReopen({
  shown,
  onToggle,
}: {
  shown: boolean;
  onToggle: () => void;
}) {
  return (
    <Tooltip label="Show sidebar" side="right" shortcut={["⌘", "B"]}>
      {/* `top` matches the open row's center, accounting for its 1px
          bottom divider; `left` is the same 8px anchor the open sidebar's
          brand row uses. */}
      <span {...stylex.props(shell.reopen, shown && shell.reopenShown)}>
        <Button
          variant="ghost"
          size="md"
          className={stylex.props(shell.reopenButton).className}
          icon={
            <IconSidebarLeft size={24} {...stylex.props(shell.reopenGlyph)} />
          }
          onClick={onToggle}
          aria-label="Show sidebar"
        />
      </span>
    </Tooltip>
  );
}
