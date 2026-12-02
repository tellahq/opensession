import { useState } from "react";
import useSWR from "swr";
import { splitFrontmatter } from "../../../shared/docs/markdown";
import {
  fetchDocsHistory,
  fetchDocsVersion,
  refreshDocs,
  restoreDocsVersion,
} from "../../lib/api/docs";
import { renderMarkdown } from "../../lib/markdown";
import { formatRelative } from "../../lib/docs-time";
import { useIsPhone } from "../../hooks/useIsPhone";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";
import { Modal } from "../../ui/modal";
import { EmptyState, LoadingState } from "../../ui/state";
import { toast } from "../../ui/toast";
import { MarkdownBody } from "../MarkdownBody";
import { UserAvatar } from "../UserAvatar";

/**
 * A page's versions, newest first, from its git history. Picking one shows
 * it; Restore makes it the page again (as a new version, so nothing is lost).
 */
export function DocHistoryDialog({
  open,
  space,
  path,
  onClose,
}: {
  open: boolean;
  space: string;
  path: string;
  onClose: () => void;
}) {
  return (
    <Modal.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Modal.Content width="3xl" className="max-h-[85dvh]">
        <Modal.Header title="Version history" />
        <HistoryBody space={space} path={path} onClose={onClose} />
      </Modal.Content>
    </Modal.Root>
  );
}

/** The dialog's body, mounted while it is open: each opening starts on the
 *  latest version. */
function HistoryBody({
  space,
  path,
  onClose,
}: {
  space: string;
  path: string;
  onClose: () => void;
}) {
  const isPhone = useIsPhone();
  const history = useSWR(`docs:history:${space}:${path}`, () =>
    fetchDocsHistory(space, path),
  );
  const [selected, setSelected] = useState<string | null>(null);
  const entries = history.data ?? [];
  const sha = selected ?? entries[0]?.sha ?? null;
  const version = useSWR(
    sha ? `docs:version:${space}:${path}:${sha}` : null,
    () => fetchDocsVersion(space, path, sha!),
  );
  const [restoring, setRestoring] = useState(false);

  const restore = async () => {
    if (!sha) return;
    setRestoring(true);
    const ok = await restoreDocsVersion(space, path, sha).then(
      () => true,
      () => false,
    );
    setRestoring(false);
    if (!ok) {
      toast("Could not restore that version.", { variant: "error" });
      return;
    }
    refreshDocs(space);
    toast("Version restored");
    onClose();
  };

  const isLatest = sha === entries[0]?.sha;
  const body =
    version.data !== undefined ? splitFrontmatter(version.data).body : null;

  return (
    <>
      {history.isLoading ? (
        <LoadingState>Loading history</LoadingState>
      ) : !entries.length ? (
        <EmptyState title="No versions yet">
          Changes show up here once they are saved.
        </EmptyState>
      ) : (
        <div
          className={cn(
            "flex min-h-0 gap-4",
            isPhone ? "flex-col" : "h-[60dvh]",
          )}
        >
          <div
            className={cn(
              "flex shrink-0 flex-col overflow-y-auto",
              isPhone ? "max-h-56" : "w-60",
            )}
          >
            {entries.map((entry, index) => (
              <ListRow
                key={entry.sha}
                align="center"
                aria-current={entry.sha === sha ? "true" : undefined}
                onClick={() => setSelected(entry.sha)}
              >
                <UserAvatar name={entry.author.name} size={22} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-label text-fg">
                    {index === 0 ? "Current version" : formatRelative(entry.at)}
                  </span>
                  <span className="truncate text-meta text-faint">
                    {entry.author.name} · {entry.message.split("\n")[0]}
                  </span>
                </span>
              </ListRow>
            ))}
          </div>
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto rounded-xl bg-panel px-6 py-5">
            {body === null ? (
              <LoadingState>Loading version</LoadingState>
            ) : (
              <MarkdownBody
                className="markdown markdown-doc"
                html={renderMarkdown(body)}
              />
            )}
          </div>
        </div>
      )}
      <Modal.Footer>
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
        <Button
          variant="primary"
          disabled={!sha || isLatest || restoring}
          onClick={() => void restore()}
        >
          Restore this version
        </Button>
      </Modal.Footer>
    </>
  );
}
