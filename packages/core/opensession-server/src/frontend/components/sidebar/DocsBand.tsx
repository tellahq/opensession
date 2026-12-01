import { useEffect, useState } from "react";
import { z } from "zod";
import type { DocsSpaceInfo } from "../../../shared/docs/types";
import {
  createDocsPage,
  refreshDocs,
  useDocsSpaces,
  useDocsTree,
} from "../../lib/api/docs";
import {
  SIDEBAR_BAND_TOGGLE,
  SIDEBAR_INDEPENDENT_SECTION,
  sidebarBandAction,
  sidebarBandChevron,
  sidebarBandHeading,
} from "../../lib/sidebar-classes";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import { DocsTree } from "../docs/DocsTree";
import { IconChevronDown, IconPlus } from "../icons";

const OPEN_KEY = "opensession-docs-band-closed";

function readClosed(): Set<string> {
  try {
    return new Set(
      z
        .array(z.string())
        .catch([])
        .parse(JSON.parse(localStorage.getItem(OPEN_KEY) ?? "[]")),
    );
  } catch {
    return new Set();
  }
}

function SpaceBand({
  space,
  spaces,
  activeSpace,
  activePath,
  open,
  onToggle,
  onOpen,
}: {
  space: DocsSpaceInfo;
  spaces: DocsSpaceInfo[];
  activeSpace: string | null;
  activePath: string | null;
  open: boolean;
  onToggle: () => void;
  onOpen: (space: string, path: string) => void;
}) {
  const tree = useDocsTree(space.id);
  const add = async () => {
    try {
      const page = await createDocsPage(space.id, { title: "Untitled" });
      refreshDocs(space.id);
      onOpen(space.id, page.path);
    } catch {
      toast("Could not create the page.", { variant: "error" });
    }
  };
  return (
    <div className={cn(SIDEBAR_INDEPENDENT_SECTION, "mt-2")}>
      <div className={sidebarBandHeading()} data-sticky-head>
        <ListRow
          variant="bare"
          className={SIDEBAR_BAND_TOGGLE}
          onClick={onToggle}
          title={open ? `Collapse ${space.label}` : `Expand ${space.label}`}
          aria-expanded={open}
        >
          <span className="min-w-0 truncate">{space.label}</span>
          <IconChevronDown
            className={sidebarBandChevron({ collapsed: !open, brighten: true })}
            size={20}
            style={{ transform: open ? "none" : "rotate(-90deg)" }}
          />
          <Tooltip label={`New page in ${space.label}`}>
            <span
              role="button"
              tabIndex={0}
              aria-label={`New page in ${space.label}`}
              className={cn(sidebarBandAction(false), "ml-auto")}
              onClick={(event) => {
                event.stopPropagation();
                void add();
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                event.stopPropagation();
                void add();
              }}
            >
              <IconPlus size={20} />
            </span>
          </Tooltip>
        </ListRow>
      </div>
      {open && (
        <DocsTree
          space={space.id}
          spaces={spaces}
          entries={tree.data ?? []}
          activePath={activeSpace === space.id ? activePath : null}
          onOpen={onOpen}
          emptyHint={
            tree.isLoading
              ? " "
              : space.kind === "team"
                ? "No team pages yet"
                : "No private pages yet"
          }
        />
      )}
    </div>
  );
}

/**
 * Docs in the Library sidebar: one band per space (Team, then your private
 * pages), each a page tree you can open, nest, rename and drag between.
 */
export function DocsBand({
  activeSpace,
  activePath,
  onOpen,
}: {
  activeSpace: string | null;
  activePath: string | null;
  onOpen: (space: string, path: string) => void;
}) {
  const spaces = useDocsSpaces();
  const [closed, setClosed] = useState<Set<string>>(readClosed);
  useEffect(() => {
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify([...closed]));
    } catch {}
  }, [closed]);
  const list = spaces.data ?? [];
  if (!list.length) return null;
  return (
    <>
      {list.map((space) => (
        <SpaceBand
          key={space.id}
          space={space}
          spaces={list}
          activeSpace={activeSpace}
          activePath={activePath}
          open={!closed.has(space.id)}
          onToggle={() =>
            setClosed((prev) => {
              const next = new Set(prev);
              if (next.has(space.id)) next.delete(space.id);
              else next.add(space.id);
              return next;
            })
          }
          onOpen={onOpen}
        />
      ))}
    </>
  );
}
