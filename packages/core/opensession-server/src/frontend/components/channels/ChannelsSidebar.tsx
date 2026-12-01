import * as stylex from "@stylexjs/stylex";
import { classString } from "../../ui/sx";
import { sidebarScale, space } from "../../ui/tokens.stylex";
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
        classString(styles.nav),
        SIDEBAR_PLACE_DENSITY_VARS,
        SIDEBAR_NAV_X,
      )}
    >
      <div
        className={cn(
          SIDEBAR_PLACE_TITLE,
          SIDEBAR_PLACE_TITLE_GAP,
          classString(styles.title),
        )}
      >
        <span {...stylex.props(styles.grow)}>Channels</span>
        {payload?.connected && <YouMenu />}
      </div>
      <div {...stylex.props(styles.scroll)}>
        {payload && !payload.connected ? (
          // The same empty state Sessions shows with nothing to list.
          <EmptyState
            style={{
              marginInline: space.s16,
              marginBlock: space.s32,
              paddingBlock: 0,
            }}
          >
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

const styles = stylex.create({
  nav: {
    display: "flex",
    minHeight: 0,
    width: "100%",
    flex: "1 1 0%",
    flexDirection: "column",
  },
  title: {
    display: "flex",
    height: sidebarScale.bandSlotVar,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    paddingRight: space.s8,
    paddingLeft: space.s16,
  },
  grow: { flex: "1 1 0%" },
  scroll: {
    minHeight: 0,
    flex: "1 1 0%",
    overflowY: "auto",
    paddingInline: sidebarScale.navXVar,
    scrollbarWidth: "none",
    "::-webkit-scrollbar": { display: "none" },
  },
});
