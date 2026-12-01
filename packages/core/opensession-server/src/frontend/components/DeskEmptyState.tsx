import { DESK_SUGGESTIONS, deskSuggestionText } from "../lib/desk";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/state";
import { IconDesk } from "./icons";

/** A Desk with no conversation yet: what it is for, and a few openings. */
export function DeskEmptyState({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-12">
      <EmptyState
        icon={<IconDesk size={22} />}
        title="Desk"
        action={
          <div className="flex max-w-md flex-wrap justify-center gap-2">
            {DESK_SUGGESTIONS.map((suggestion) => (
              <Button
                key={suggestion}
                variant="soft"
                size="sm"
                onClick={() => onPick(deskSuggestionText(suggestion))}
              >
                {suggestion}
              </Button>
            ))}
          </div>
        }
      >
        Ask what's happening across your sessions, start new ones, or steer one
        from here.
      </EmptyState>
    </div>
  );
}
