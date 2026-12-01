import { useCallback } from "react";
import { useDocsSpaces, useDocsTree } from "../../lib/api/docs";
import { LoadingState } from "../../ui/state";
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
    return <LoadingState placement="page">Loading Docs</LoadingState>;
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
    />
  );
}
