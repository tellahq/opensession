import * as stylex from "@stylexjs/stylex";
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
import {
  pickVersion,
  shownVersion,
  type VersionPick,
} from "../../lib/docs-history";
import { formatRelative } from "../../lib/docs-time";
import { docsScale } from "../../lib/docs.stylex";
import { useIsPhone } from "../../hooks/useIsPhone";
import { Button } from "../../ui/button";
import { ListRow } from "../../ui/list-row";
import { Modal } from "../../ui/modal";
import {
  EmptyState,
  ListSkeleton,
  Skeleton,
  SkeletonBar,
} from "../../ui/state";
import { toast } from "../../ui/toast";
import {
  color,
  corner,
  geometry,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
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
      <Modal.Content width="3xl" xstyle={styles.dialog}>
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
  const [picked, setPicked] = useState<VersionPick | null>(null);
  const entries = history.data ?? [];
  const shown = shownVersion(picked, entries);
  const sha = shown?.sha ?? null;
  const version = useSWR(
    sha ? `docs:version:${space}:${path}:${sha}` : null,
    () => fetchDocsVersion(space, path, sha!),
  );
  const [restoring, setRestoring] = useState(false);

  const restore = async () => {
    if (!shown) return;
    setRestoring(true);
    const ok = await restoreDocsVersion(
      space,
      path,
      shown.sha,
      shown.page,
    ).then(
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
        <ListSkeleton
          variant="bare"
          rows={5}
          lines={2}
          label="Loading history"
        />
      ) : !entries.length ? (
        <EmptyState title="No versions yet">
          Changes show up here once they are saved.
        </EmptyState>
      ) : (
        <div
          {...stylex.props(
            styles.split,
            isPhone ? styles.splitPhone : styles.splitDesktop,
          )}
        >
          <div
            {...stylex.props(
              styles.list,
              isPhone ? styles.listPhone : styles.listDesktop,
            )}
          >
            {entries.map((entry, index) => (
              <ListRow
                key={entry.sha}
                align="center"
                aria-current={entry.sha === sha ? "true" : undefined}
                onClick={() => setPicked(pickVersion(entries, entry.sha))}
              >
                <UserAvatar name={entry.author.name} size={22} />
                <span {...stylex.props(styles.lines)}>
                  <span {...stylex.props(styles.truncate, styles.label)}>
                    {index === 0 ? "Current version" : formatRelative(entry.at)}
                  </span>
                  <span {...stylex.props(styles.truncate, styles.meta)}>
                    {entry.author.name} · {entry.message.split("\n")[0]}
                  </span>
                </span>
              </ListRow>
            ))}
          </div>
          <div {...stylex.props(styles.preview)}>
            {body === null ? (
              <Skeleton label="Loading version">
                <div {...stylex.props(styles.ghostLines)}>
                  <SkeletonBar width="42%" line="figure" />
                  {PROSE_WIDTHS.map((width) => (
                    <SkeletonBar key={width} width={width} line="supporting" />
                  ))}
                </div>
              </Skeleton>
            ) : (
              <MarkdownBody
                // The document prose hooks (styles/markdown-doc.css).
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

const PROSE_WIDTHS = ["88%", "94%", "71%", "83%", "56%"];

const styles = stylex.create({
  /** Keeps the desktop cap on a phone too, where the sheet would run to
   *  its own taller cap. */
  dialog: { maxHeight: geometry.dialogMaxHeight },
  split: { display: "flex", minHeight: 0, gap: space.s16 },
  splitPhone: { flexDirection: "column" },
  splitDesktop: { height: docsScale.historyHeight },
  list: {
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    overflowY: "auto",
  },
  listPhone: { maxHeight: docsScale.historyListPhone },
  listDesktop: { width: docsScale.historyList },
  lines: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  label: { fontSize: text.label, color: color.fg },
  meta: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  preview: {
    minHeight: 0,
    minWidth: 0,
    flex: 1,
    overflowY: "auto",
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    paddingInline: space.s24,
    paddingBlock: space.s20,
  },
  ghostLines: { display: "flex", flexDirection: "column", gap: space.s8 },
});
