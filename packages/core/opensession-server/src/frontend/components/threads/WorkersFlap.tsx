import { useIsPhone } from "../../hooks/useIsPhone";
import { useNavigation } from "../../hooks/useNavigation";
import { openThreadTab } from "../../lib/thread-tabs";
import { threadState } from "../../lib/session-threads";
import type { UnifiedSession } from "../../lib/types";
import { composerFlap } from "../../ui/composer-flap";
import { ListRow } from "../../ui/list-row";
import { Dot } from "../../ui/status";
import { sx } from "../../ui/sx";
import { ThreadCardSummary } from "./ThreadCards";
import { useThreadActivity } from "./useThreadActivity";

/** Rows shown before the rest fold into a count. */
const MAX_ROWS = 3;

/**
 * The workspace's live workers, on a flap above the composer. A worker keeps
 * the workspace busy after its parent's turn has ended, and its thread card
 * has long scrolled out of view by then, so this is where you see that
 * something is still running and get to it in one click. Each row is the
 * thread card's row: robot with its state dot, title, and the step it is on.
 */
export function WorkersFlap({ workers }: { workers: UnifiedSession[] }) {
  const working = workers.filter(
    (worker) => threadState(worker) === "working",
  ).length;
  const waiting = workers.length - working;
  const label = [
    working > 0 && `${working} ${working === 1 ? "worker" : "workers"} running`,
    waiting > 0 && `${waiting} waiting for an answer`,
  ]
    .filter(Boolean)
    .join(" · ");
  const hidden = workers.length - MAX_ROWS;
  return (
    <section
      {...sx(composerFlap.flap, "w-full gap-1")}
      aria-label={label}
      data-workers-flap
    >
      {/* The live dot breathes like the run-status flap's, so something
          still going reads at a glance, not only on reading the rows. */}
      <div className="flex items-center gap-2 text-label font-semibold text-fg">
        <Dot
          tone={working > 0 ? "yellow" : "blue"}
          className="animate-agents"
        />
        {label}
      </div>
      <div className="-mx-2 flex flex-col">
        {workers.slice(0, MAX_ROWS).map((worker) => (
          <WorkerRow key={worker.id} worker={worker} />
        ))}
      </div>
      {hidden > 0 && (
        <div className="text-meta font-medium text-faint">+{hidden} more</div>
      )}
    </section>
  );
}

function WorkerRow({ worker }: { worker: UnifiedSession }) {
  const navigation = useNavigation();
  const phone = useIsPhone();
  const activity = useThreadActivity(
    worker.id,
    threadState(worker) === "working",
  );
  return (
    <ListRow
      className="items-center gap-3 rounded-lg px-2 py-1.5 font-sans"
      aria-label={`Open thread: ${worker.title}`}
      onClick={() => {
        // A tab of its own beside the conversation on desktop, the same as
        // the thread card under the turn; a phone opens it as its own page.
        if (!phone) openThreadTab(worker.id);
        navigation.openSession(worker.id);
      }}
    >
      <ThreadCardSummary thread={worker} activity={activity} />
    </ListRow>
  );
}
