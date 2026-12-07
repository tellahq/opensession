import type { Route } from "../../lib/app-route";
import * as stylex from "@stylexjs/stylex";
import { useCallback } from "react";
import type { DocsPagePin } from "../../../shared/docs/types";
import { useDocsSpaces, useDocsTree } from "../../lib/api/docs";
import { Page } from "../../ui/page";
import { ListSkeleton, Skeleton, SkeletonBar } from "../../ui/state";
import { geometry, media, space } from "../../ui/tokens.stylex";
import { useCurrentUser } from "../UserPicker";
import { DocPage } from "./DocPage";
import { DocsHome } from "./DocsHome";

/**
 * The Docs pane: its home page, or one page open for live editing. Loaded as
 * its own chunk, since the editor is the heaviest thing on it.
 */
export function Docs({
  space,
  path,
  onOpen,
  onOpenHome,
  phoneActionsEl,
  onAskAgent,
  pin,
  visit,
}: {
  space?: string;
  path?: string;
  onOpen: (
    space: string,
    path: string,
    options?: { replace?: boolean },
  ) => void;
  onOpenHome: () => void;
  phoneActionsEl?: HTMLElement | null;
  onAskAgent: (prompt: string) => void;
  pin?: DocsPagePin;
  visit?: Route;
}) {
  const userName = useCurrentUser();
  const spaces = useDocsSpaces();
  const tree = useDocsTree(space);
  const open = useCallback((s: string, p: string) => onOpen(s, p), [onOpen]);
  const replace = useCallback(
    (s: string, p: string) => onOpen(s, p, { replace: true }),
    [onOpen],
  );

  if (!spaces.data)
    return space && path ? (
      // A page on its way: its title, then a few lines of prose, in the
      // reading column the page opens in.
      <div {...stylex.props(styles.column)}>
        <Skeleton label="Loading page">
          <div {...stylex.props(styles.lines)}>
            <SkeletonBar width="48%" line="figure" />
            {PROSE_WIDTHS.map((width) => (
              <SkeletonBar key={width} width={width} line="supporting" />
            ))}
          </div>
        </Skeleton>
      </div>
    ) : (
      <Page title="Docs">
        <ListSkeleton variant="bare" rows={6} label="Loading Docs" />
      </Page>
    );
  if (!space || !path) return <DocsHome spaces={spaces.data} onOpen={open} />;
  return (
    <DocPage
      key={space}
      space={space}
      path={path}
      spaces={spaces.data}
      entries={tree.data ?? []}
      userName={userName}
      onOpenPage={open}
      onOpenHome={onOpenHome}
      onReplacePath={replace}
      phoneActionsEl={phoneActionsEl}
      onAskAgent={onAskAgent}
      pin={pin}
      visit={visit}
    />
  );
}

const PROSE_WIDTHS = ["92%", "86%", "64%"];

const styles = stylex.create({
  /** The page's reading column (DocPage), so the ghost sits where it lands. */
  column: {
    width: "100%",
    maxWidth: geometry.pageNarrow,
    marginInline: "auto",
    paddingInline: { default: space.s24, [media.phone]: space.s16 },
    paddingTop: { default: space.s48, [media.phone]: space.s24 },
  },
  lines: { display: "flex", flexDirection: "column", gap: space.s8 },
});
