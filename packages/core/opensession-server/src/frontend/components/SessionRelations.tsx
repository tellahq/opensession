import * as stylex from "@stylexjs/stylex";
import type { UnifiedSession } from "../lib/types";
import { Button } from "../ui/button";
import { Menu } from "../ui/menu";
import { Tooltip } from "../ui/tooltip";
import { IconArrowDownRight } from "./icons";
import { ThreadCardSummary } from "./threads/ThreadCards";
import { space } from "../ui/tokens.stylex";
import { viewerPopup } from "../lib/viewer.stylex";

const styles = stylex.create({
  popup: { width: viewerPopup.workersMenu },
  /** A thread card's summary row: wider and taller than a plain menu row.
   *  Longhands, so they settle over the menu row's own `gap` and
   *  `paddingBlock` whatever the sheet order. */
  item: {
    columnGap: space.s12,
    rowGap: space.s12,
    paddingTop: space.s6,
    paddingBottom: space.s6,
  },
});

/**
 * The DOWNWARD half of a session's orchestrator/executor tree: the workers this
 * session delegated to, derived by the caller from the sessions list (each
 * carries this session's id as its `parentSessionId`). Hopping down into one
 * and steering it is the whole point of making the engines interchangeable.
 *
 * The upward half is not a chip. A worker's header renders its parent as a
 * breadcrumb crumb before the title (repo > session > worker, see
 * SessionViewer), because "where am I" belongs in the path, not in a chip after
 * the name.
 */

/** A session a header links to: the parent crumb on a worker's header. */
export interface RelatedSession {
  id: string;
  title: string;
  model?: string;
  isRunning?: boolean;
}

export function SessionRelations({
  workers,
  onOpen,
}: {
  workers: UnifiedSession[];
  onOpen: (id: string) => void;
}) {
  if (workers.length === 0) return null;
  const workerLabel = `${workers.length} delegated worker${workers.length > 1 ? "s" : ""}`;
  const newestFirst = [...workers].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );

  return (
    <Menu.Root>
      {/* Count only: the arrow already says "delegated to", and the
          accessible name spells it out. The Button primitive, like the
          header's other controls, so its height, pill, ink and open wash
          match theirs instead of a hand-made chip's. */}
      <Tooltip label={workerLabel} side="bottom">
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              size="md"
              aria-label={workerLabel}
              icon={<IconArrowDownRight size={20} />}
            />
          }
        >
          {workers.length}
        </Menu.Trigger>
      </Tooltip>
      <Menu.Popup
        align="start"
        className={stylex.props(styles.popup).className}
      >
        {/* GroupLabel MUST live inside a Group: bare it throws Base UI
            error #31 and white-screens the app on open. */}
        <Menu.Group>
          <Menu.GroupLabel>Delegated workers</Menu.GroupLabel>
          {/* The same row the thread cards and Started here draw: the robot
              with its state dot, the title and the status line, so a worker
              reads the same wherever it is listed. */}
          {newestFirst.map((worker) => (
            <Menu.Item
              key={worker.id}
              className={stylex.props(styles.item).className}
              onClick={() => onOpen(worker.id)}
            >
              <ThreadCardSummary thread={worker} />
            </Menu.Item>
          ))}
        </Menu.Group>
      </Menu.Popup>
    </Menu.Root>
  );
}
