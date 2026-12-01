import { msgSystemRow } from "../lib/msg-classes";
import { TranscriptLoadingStatus } from "./TranscriptLoadingStatus";

/** The transcript's top slot: the history-loading status while older entries
 * load, and nothing after. */
export function HistoryLoadingSlot({
  historyLoading = false,
}: {
  historyLoading?: boolean;
}) {
  if (!historyLoading) return null;
  return (
    <div className={msgSystemRow} data-history-loading>
      <TranscriptLoadingStatus />
    </div>
  );
}
