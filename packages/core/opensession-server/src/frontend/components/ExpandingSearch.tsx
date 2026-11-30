import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Input } from "../ui/input";
import { Tooltip } from "../ui/tooltip";
import { IconSearch } from "./icons";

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
    <div
      className={cn(
        "relative flex shrink-0 transition-[width] duration-standard ease-standard motion-reduce:transition-none",
        expanded ? "w-[200px] min-w-[90px] shrink-[100]" : "w-8 phone:w-11",
      )}
    >
      <Input
        ref={inputRef}
        className={cn(
          "absolute inset-0 pl-8 phone:pl-10 [&::-webkit-search-cancel-button]:hidden",
          "transition-opacity duration-micro ease-standard motion-reduce:transition-none",
          expanded ? "opacity-100" : "pointer-events-none opacity-0",
        )}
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
      <Tooltip label="Search" side="bottom">
        <Button
          variant="ghost"
          icon={<IconSearch size={20} />}
          className={cn(
            "relative z-sticky",
            expanded && "pointer-events-none text-faint",
          )}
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
