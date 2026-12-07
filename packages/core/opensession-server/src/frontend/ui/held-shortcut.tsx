import * as stylex from "@stylexjs/stylex";
import { useModifierHeld } from "../hooks/useModifierHeld";
import { useShortcutLabel } from "../hooks/useShortcutBindings";
import type { ShortcutId } from "../lib/shortcuts";
import { color, weight } from "./tokens.stylex";

const styles = stylex.create({
  keys: {
    fontFamily: "inherit",
    fontSize: "inherit",
    color: color.faint,
    fontWeight: weight.medium,
    fontVariantNumeric: "tabular-nums",
  },
});

/**
 * A control's shortcut at its trailing edge, shown only while the modifier
 * is held (⌘ on Apple, Ctrl elsewhere): the keys are there when you look for
 * them and out of the way otherwise. Nothing on a touch screen, which has
 * no modifier to hold, and nothing for a command with no binding.
 */
export function HeldShortcut({ id }: { id: ShortcutId }) {
  const held = useModifierHeld();
  const label = useShortcutLabel(id);
  if (!held || !label) return null;
  return (
    <kbd aria-hidden {...stylex.props(styles.keys)}>
      {label}
    </kbd>
  );
}
