import * as stylex from "@stylexjs/stylex";
import type { Route } from "../lib/app-route";
import { Automations, Goals, Security } from "./DeferredPanes";

const styles = stylex.create({
  pane: {
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: 1,
    justifyContent: "center",
    overflowY: "auto",
  },
});

/**
 * Automations, Goals and Security: the pages with a route of their own.
 * Settings hosts them in its content column. The new layout shows them as
 * pages of the app instead (Library lists them), where `pane` gives them the
 * centred, scrolling box Settings' column otherwise is, and
 * `topbarActionsEl` is the slot of the bar naming the page at the top of the
 * panel, where each page's button goes.
 */
export function ToolPage({
  route,
  navigate,
  pane = false,
  topbarActionsEl,
}: {
  route: Route;
  navigate: (next: Route) => void;
  pane?: boolean;
  topbarActionsEl?: HTMLElement | null;
}) {
  const openSession = (id: string) => navigate({ view: "session", id });
  const page =
    route.view === "automations" ? (
      <Automations
        onOpenSession={openSession}
        selectedId={route.id}
        onSelect={(id) =>
          navigate({ view: "automations", id: id || undefined })
        }
        topbarActionsEl={topbarActionsEl}
      />
    ) : route.view === "security" ? (
      <Security onOpenSession={openSession} topbarActionsEl={topbarActionsEl} />
    ) : route.view === "goals" ? (
      <Goals
        onOpenSession={openSession}
        selectedId={route.id}
        onSelect={(id) => navigate({ view: "goals", id: id || undefined })}
        topbarActionsEl={topbarActionsEl}
      />
    ) : null;
  if (!pane || !page) return page;
  return <div {...stylex.props(styles.pane)}>{page}</div>;
}
