/**
 * The note a fence gets when its renderer will not load.
 *
 * The heavy renderers (mermaid, vega, the artifact frame, the slides deck)
 * are content-hashed chunks a fence `import()`s on first use. A tab opened
 * before a frontend promotion still asks for the chunk names its own bundle
 * was built with, and once the server has retired that release the import
 * rejects. The fence used to stay plain code with no word about why, which
 * reads as a diagram that does not parse rather than a page that is behind.
 * This says which, under the fence, with the refresh that fixes it, and asks
 * the version poll to look now so the app's own update nudge (UpdatePill)
 * shows at the same moment instead of on its next tick.
 *
 * Built as DOM for the same reason the blocks are: the body is an innerHTML
 * string, so there is no element for React to own. The fence itself is left
 * where it is for shiki, the way any declined upgrade leaves it.
 */

import * as stylex from "@stylexjs/stylex";
import { classString } from "../ui/sx";
import {
  color,
  corner,
  focus,
  leading,
  media,
  motion,
  radius,
  space,
  weight,
} from "../ui/tokens.stylex";
import { richBlock } from "./blocks.stylex";
import type { FenceUpgradeContext } from "./fence-upgraders";
import { recheckFrontendVersion } from "./frontend-version";

/** The note's hook: a repeat pass looks for it to avoid stacking a second. */
const NOTE_CLASS = "md-fence-stale";

/**
 * It sits tight under the code block it explains, in the supporting size,
 * with the same accent button the update nudge (UpdatePill) uses so the two
 * read as one message.
 */
const styles = stylex.create({
  note: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    rowGap: space.s6,
    columnGap: space.s10,
    marginTop: richBlock.staleNoteTop,
    marginInline: 0,
    marginBottom: space.s10,
    fontSize: richBlock.noteText,
    lineHeight: leading.box16,
    color: color.dim,
  },
  refresh: {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    minHeight: richBlock.control28,
    paddingBlock: 0,
    paddingInline: space.s10,
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: { default: color.accent, ":hover": color.accentHover },
    color: color.onAccent,
    font: "inherit",
    fontWeight: weight.strong,
    cursor: "pointer",
    transitionProperty: "background",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    outline: { default: null, ":focus-visible": richBlock.focusAccent },
    outlineOffset: { default: null, ":focus-visible": focus.offset },
    // A finger gets the 44px target without the button growing to it: the
    // hit area extends 8px above and below the 28px box.
    "::before": {
      content: { default: null, [media.phone]: '""' },
      position: { default: null, [media.phone]: "absolute" },
      insetBlock: { default: null, [media.phone]: richBlock.staleHitBleed },
      insetInline: { default: null, [media.phone]: 0 },
    },
  },
});
/** The copy control's wrapper (lib/code-copy.ts), around a fence whose
 *  block keeps its controls. Named here so the note lands under the whole
 *  block rather than between the code and its buttons. */
const CODE_WRAP_SELECTOR = ".md-code-wrap";

/**
 * Put the note under `pre`. The upgrader then returns false as for any
 * declined upgrade; the fence is untouched. Safe to call from a superseded
 * pass: it checks `alive` itself.
 *
 * `renderer` names what did not arrive, capitalised as the sentence's
 * subject: "The diagram renderer".
 */
export function noteFenceLoadFailure(
  { pre, root, alive }: Pick<FenceUpgradeContext, "pre" | "root" | "alive">,
  renderer: string,
): void {
  if (!alive() || !root.contains(pre)) return;
  const block = pre.closest(CODE_WRAP_SELECTOR) ?? pre;
  // A theme flip resets the body and runs the pass again; a second pass over
  // an un-reset body must not stack a second note.
  if (block.nextElementSibling?.classList.contains(NOTE_CLASS)) return;
  const note = document.createElement("div");
  note.className = `${NOTE_CLASS} ${classString(styles.note)}`;
  note.setAttribute("role", "status");
  const text = document.createElement("span");
  text.textContent = `${renderer} didn't load. Refresh to update.`;
  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.className = classString(styles.refresh);
  refresh.textContent = "Refresh";
  refresh.addEventListener("click", () => location.reload());
  note.append(text, refresh);
  block.after(note);
  void recheckFrontendVersion();
}
