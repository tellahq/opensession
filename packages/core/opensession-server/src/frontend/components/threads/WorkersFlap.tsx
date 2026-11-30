import { useIsPhone } from "../../hooks/useIsPhone";
import { useNavigation } from "../../hooks/useNavigation";
import { openThreadTab } from "../../lib/thread-tabs";
import { threadState } from "../../lib/session-threads";
import type { UnifiedSession } from "../../lib/types";
import { composerFlap } from "../../ui/composer-flap";
import { ListRow } from "../../ui/list-row";
import { Dot } from "../../ui/status";
import { sx } from "../../ui/sx";
import { useThreadActivity } from "./useThreadActivity";

/** Rows shown before the rest fold into a count. */
const MAX_ROWS = 3;

/**
 * The workspace's live workers, on a flap above the composer. A worker keeps
 * the workspace busy after its parent's turn has ended, and its thread card
 * has long scrolled out of view by then, so this is where you see that
 * something is still running and get to it in one click. One line per
 * worker: the live dot, its title, and the step it is on.
 */
export function WorkersFlap({ workers }: { workers: UnifiedSession[] }) {
  const hidden = workers.length - MAX_ROWS;
  return (
    <section
      {...sx(composerFlap.flap, "w-full gap-0")}
      aria-label={`${workers.length} running ${workers.length === 1 ? "worker" : "workers"}`}
      data-workers-flap
    >
      {workers.slice(0, MAX_ROWS).map((worker) => (
        <WorkerRow key={worker.id} worker={worker} />
      ))}
      {hidden > 0 && (
        <div className="py-0.5 text-meta font-medium text-faint">
          +{hidden} more
        </div>
      )}
    </section>
  );
}

function WorkerRow({ worker }: { worker: UnifiedSession }) {
  const navigation = useNavigation();
  const phone = useIsPhone();
  const working = threadState(worker) === "working";
  const activity = useThreadActivity(worker.id, working);
  const detail = working ? activity : "Waiting for an answer";
  return (
    // A list row hung past the flap's padding by its own, so the text keeps
    // the flap's edge and the hover wash reaches past it.
    <ListRow
      className="-mx-2 w-[calc(100%+16px)] items-center gap-2 px-2 py-1 text-label font-medium"
      aria-label={`Open worker: ${worker.title}`}
      onClick={() => {
        // A tab of its own beside the conversation on desktop, the same as
        // the thread card under the turn; a phone opens it as its own page.
        if (!phone) openThreadTab(worker.id);
        navigation.openSession(worker.id);
      }}
    >
      {/* Breathes on the run-status flap's rhythm; blue when it is
          stopped on a question for you. */}
      <Dot tone={working ? "yellow" : "blue"} className="animate-agents" />
      <span className="min-w-0 flex-none truncate text-fg max-w-3/5">
        {worker.title}
      </span>
      {detail && (
        <span
          className="min-w-0 flex-1 truncate text-faint"
          aria-live="polite"
          title={detail}
        >
          {detail}
        </span>
      )}
    </ListRow>
  );
}
