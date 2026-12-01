import { BELL_CUT, BELL_DOT, BELL_GLYPH } from "../../lib/inbox-classes";
import { Dot } from "../../ui/status";
import { IconBell } from "../icons";

/** The bell, with an accent dot on its shoulder while anything is unread
 *  (the count is in the trigger's label and the Unread tab). */
export function BellGlyph({ unread }: { unread: boolean }) {
  if (!unread) return <IconBell size={22} />;
  return (
    <span className={BELL_GLYPH}>
      <IconBell size={22} className={BELL_CUT} />
      <Dot tone="accent" className={BELL_DOT} />
    </span>
  );
}
