import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Tooltip } from "../ui/tooltip";
import { IconSearch } from "./icons";
import {
  controlHeight,
  layer,
  media,
  motion,
  space,
} from "../ui/tokens.stylex";
import { searchField } from "../lib/sidebar.stylex";

const styles = stylex.create({
  root: {
    position: "relative",
    display: "flex",
    flexShrink: 0,
    width: { default: controlHeight.md, [media.phone]: controlHeight.touch },
    transitionProperty: { default: "width", [media.reducedMotion]: "none" },
    transitionDuration: motion.standard,
    transitionTimingFunction: motion.ease,
  },
  rootOpen: {
    width: searchField.rest,
    minWidth: searchField.min,
    flexShrink: 100,
  },
  // The field's box, laid over the glyph. A wrapper carries the fade, so
  // the field keeps its own transitions.
  fieldBox: {
    position: "absolute",
    inset: space.s0,
    transitionProperty: { default: "opacity", [media.reducedMotion]: "none" },
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  fieldShut: { pointerEvents: "none", opacity: 0 },
  // The text starts just past the glyph. A longhand, so it outranks the
  // field's inline padding.
  field: {
    paddingLeft: { default: space.s32, [media.phone]: space.s40 },
    "::-webkit-search-cancel-button": { display: "none" },
  },
  // Placement the Button sets none of, so a separate class is safe.
  glyph: { position: "relative", zIndex: layer.sticky },
  glyphOpen: { pointerEvents: "none" },
});

/**
 * A list page's search: one quiet glyph beside the page name that grows into
 * a field, into the flexible space before the trailing filters. A non-empty
 * search stays open when focus moves on, so the active filter remains
 * visible; Escape clears and closes it.
 *
 * The glyph Button stays in flow and sets the row's height, so the field
 * laid over it is always the control height: 32px on desktop and the 44px
 * touch height on a phone. The field's text starts just past the glyph.
 */
export function ExpandingSearch({
  label,
  query,
  onQueryChange,
}: {
  /** "Search issues": the field's and the glyph's accessible name. */
  label: string;
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const [active, setActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const expanded = active || query.length > 0;

  useEffect(() => {
    if (active) inputRef.current?.focus();
  }, [active]);

  return (
    <div {...stylex.props(styles.root, expanded && styles.rootOpen)}>
      <div {...stylex.props(styles.fieldBox, !expanded && styles.fieldShut)}>
        <Input
          ref={inputRef}
          className={stylex.props(styles.field).className}
          type="search"
          aria-label={label}
          placeholder={`${label}…`}
          value={query}
          tabIndex={expanded ? 0 : -1}
          onFocus={() => setActive(true)}
          onBlur={() => setActive(false)}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            onQueryChange("");
            setActive(false);
            event.currentTarget.blur();
          }}
          spellCheck={false}
        />
      </div>
      <Tooltip label="Search" side="bottom">
        <Button
          variant={expanded ? "quiet" : "ghost"}
          icon={<IconSearch size={20} />}
          className={
            stylex.props(styles.glyph, expanded && styles.glyphOpen).className
          }
          aria-label={label}
          aria-expanded={expanded}
          aria-hidden={expanded || undefined}
          tabIndex={expanded ? -1 : 0}
          onClick={() => setActive(true)}
        />
      </Tooltip>
    </div>
  );
}
