import {
  SIDEBAR_NAV_X,
  SIDEBAR_PLACE_DENSITY_VARS,
  SIDEBAR_PLACE_TITLE,
  SIDEBAR_PLACE_TITLE_GAP,
} from "../../lib/sidebar-classes";
import { useSlackConversations } from "../../lib/slack-conversations";
import { cn } from "../../ui/cn";
import { EmptyState } from "../../ui/state";
import { ConversationList } from "./ConversationList";
import { YouMenu } from "./YouMenu";

/**
 * The sidebar in the Channels place: its title, then the person's Slack
 * conversations. It takes the whole column, the way the session list does
 * in Sessions, and scrolls under the fixed title.
 */
export function ChannelsSidebar({
  density,
  activeId,
  onOpen,
}: {
  density: string;
  activeId?: string;
  onOpen: (id: string) => void;
}) {
  const { payload, error } = useSlackConversations(true);
  return (
    <nav
      aria-label="Channels"
      data-density={density}
      className={cn(
        "flex min-h-0 w-full flex-1 flex-col",
        SIDEBAR_PLACE_DENSITY_VARS,
        SIDEBAR_NAV_X,
      )}
    >
      <div
        className={cn(
          SIDEBAR_PLACE_TITLE,
          SIDEBAR_PLACE_TITLE_GAP,
          "flex h-[var(--sidebar-band-slot)] shrink-0 items-center gap-2 pr-2 pl-4",
        )}
      >
        <span className="flex-1">Channels</span>
        {payload?.connected && <YouMenu />}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--sidebar-nav-x)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {payload && !payload.connected ? (
          // The same empty state Sessions shows with nothing to list.
          <EmptyState className="mx-4 my-8 py-0">
            Connect your Slack account to see your channels here.
          </EmptyState>
        ) : (
          <ConversationList
            conversations={payload?.conversations ?? []}
            activeId={activeId}
            loading={!payload && !error}
            error={error}
            onOpen={onOpen}
          />
        )}
      </div>
    </nav>
  );
}
