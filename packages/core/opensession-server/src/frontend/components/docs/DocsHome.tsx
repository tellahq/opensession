import { useRef, useState } from "react";
import useSWR from "swr";
import type { DocsSpaceInfo } from "../../../shared/docs/types";
import {
  createDocsPage,
  deleteDocsForever,
  refreshDocs,
  restoreDocsTrash,
  searchDocs,
  useDocsActivity,
  useDocsTrash,
  useDocsTree,
} from "../../lib/api/docs";
import { formatRelative } from "../../lib/docs-time";
import { Button } from "../../ui/button";
import { useConfirm } from "../../ui/confirm";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { PageLayout } from "../../ui/page";
import { EmptyState, LoadingState } from "../../ui/state";
import { UnderlineTabs } from "../../ui/tabs";
import { toast } from "../../ui/toast";
import { IconFileText2, IconPlus, IconSearch } from "../icons";
import { UserAvatar } from "../UserAvatar";
import { DocsTree } from "./DocsTree";

type Tab = "recent" | "pages" | "trash";

function PageGlyph({ icon }: { icon: string | null }) {
  return (
    <span className="inline-flex size-5.5 shrink-0 items-center justify-center text-faint">
      {icon ? (
        <span className="text-body leading-none">{icon}</span>
      ) : (
        <IconFileText2 size={20} />
      )}
    </span>
  );
}

function SpaceTag({
  space,
  spaces,
}: {
  space: string;
  spaces: DocsSpaceInfo[];
}) {
  return (
    <span className="shrink-0 text-meta text-faint">
      {spaces.find((s) => s.id === space)?.label ?? space}
    </span>
  );
}

function Recent({
  spaces,
  onOpen,
}: {
  spaces: DocsSpaceInfo[];
  onOpen: (space: string, path: string) => void;
}) {
  const activity = useDocsActivity();
  if (activity.isLoading) return <LoadingState>Loading pages</LoadingState>;
  const items = activity.data ?? [];
  if (!items.length)
    return (
      <EmptyState title="Nothing edited yet">
        Pages you and your team write show up here.
      </EmptyState>
    );
  return (
    <ul className="-mx-3 m-0 flex list-none flex-col p-0">
      {items.map((item) => (
        <li key={`${item.space}:${item.path}`} className="m-0 p-0">
          <ListRow align="center" onClick={() => onOpen(item.space, item.path)}>
            <PageGlyph icon={item.icon} />
            <span className="min-w-0 flex-1 truncate text-label text-fg">
              {item.title}
            </span>
            <SpaceTag space={item.space} spaces={spaces} />
            <span className="flex shrink-0 items-center gap-1.5 text-meta text-faint phone:hidden">
              <UserAvatar name={item.author.name} size={18} />
              {formatRelative(item.at)}
            </span>
          </ListRow>
        </li>
      ))}
    </ul>
  );
}

function AllPages({
  spaces,
  onOpen,
}: {
  spaces: DocsSpaceInfo[];
  onOpen: (space: string, path: string) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      {spaces.map((space) => (
        <SpacePages
          key={space.id}
          space={space}
          spaces={spaces}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

function SpacePages({
  space,
  spaces,
  onOpen,
}: {
  space: DocsSpaceInfo;
  spaces: DocsSpaceInfo[];
  onOpen: (space: string, path: string) => void;
}) {
  const tree = useDocsTree(space.id);
  return (
    <section>
      <h2 className="mb-1 text-label font-medium text-faint">{space.label}</h2>
      <div className="-mx-3">
        <DocsTree
          space={space.id}
          spaces={spaces}
          entries={tree.data ?? []}
          activePath={null}
          onOpen={onOpen}
        />
      </div>
    </section>
  );
}

function Trash({ spaces }: { spaces: DocsSpaceInfo[] }) {
  return (
    <div className="flex flex-col gap-6">
      {spaces.map((space) => (
        <SpaceTrash key={space.id} space={space} />
      ))}
    </div>
  );
}

function SpaceTrash({ space }: { space: DocsSpaceInfo }) {
  const trash = useDocsTrash(space.id);
  const [confirm, confirmDialog] = useConfirm();
  const items = trash.data ?? [];
  const restore = async (path: string) => {
    try {
      await restoreDocsTrash(space.id, path);
      refreshDocs(space.id);
      toast("Page restored");
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Could not restore the page.",
        { variant: "error" },
      );
    }
  };
  return (
    <section>
      <h2 className="mb-1 text-label font-medium text-faint">{space.label}</h2>
      {!items.length ? (
        <div className="py-1.5 text-meta text-faint">
          {trash.isLoading ? "Loading" : "Nothing in the trash"}
        </div>
      ) : (
        <ul className="-mx-3 m-0 flex list-none flex-col p-0">
          {items.map((item) => (
            <li
              key={item.path}
              className="flex items-center gap-2 rounded-control px-3 py-1.5"
            >
              <PageGlyph icon={null} />
              <span className="min-w-0 flex-1 truncate text-label text-dim">
                {item.title}
              </span>
              <span className="shrink-0 text-meta text-faint phone:hidden">
                Deleted {formatRelative(item.deletedAt).toLowerCase()}
              </span>
              <Button
                size="sm"
                variant="soft"
                onClick={() => void restore(item.path)}
              >
                Restore
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  confirm({
                    title: `Delete ${item.title} forever?`,
                    description:
                      "Its history stays in the space's git log, but it leaves the trash.",
                    confirmLabel: "Delete forever",
                    destructive: true,
                    onConfirm: () => {
                      void deleteDocsForever(space.id, item.path)
                        .then(() => refreshDocs(space.id))
                        .catch(() =>
                          toast("Could not delete it.", { variant: "error" }),
                        );
                    },
                  })
                }
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
      {confirmDialog}
    </section>
  );
}

function SearchResults({
  query,
  spaces,
  onOpen,
}: {
  query: string;
  spaces: DocsSpaceInfo[];
  onOpen: (space: string, path: string) => void;
}) {
  const hits = useSWR(
    query.trim() ? `docs:search:${query}` : null,
    () => searchDocs(query, { limit: 40 }),
    {
      keepPreviousData: true,
    },
  );
  if (!hits.data) return <LoadingState>Searching</LoadingState>;
  if (!hits.data.length)
    return (
      <EmptyState title="No pages match">
        Try another word, or a page's title.
      </EmptyState>
    );
  return (
    <ul className="-mx-3 m-0 flex list-none flex-col p-0">
      {hits.data.map((hit) => (
        <li key={`${hit.space}:${hit.path}`} className="m-0 p-0">
          <ListRow onClick={() => onOpen(hit.space, hit.path)}>
            <PageGlyph icon={hit.icon} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-label text-fg">{hit.title}</span>
              {hit.snippet && (
                <span className="line-clamp-2 text-meta text-faint">
                  {hit.snippet}
                </span>
              )}
            </span>
            <SpaceTag space={hit.space} spaces={spaces} />
          </ListRow>
        </li>
      ))}
    </ul>
  );
}

/** The front page of Docs: search, new page, what changed, every page, trash. */
export function DocsHome({
  spaces,
  onOpen,
}: {
  spaces: DocsSpaceInfo[];
  onOpen: (space: string, path: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("recent");
  const [query, setQuery] = useState("");
  // What is searched: the query once typing pauses.
  const [search, setSearch] = useState("");
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const changeQuery = (next: string) => {
    setQuery(next);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setSearch(next), 150);
  };
  const privateSpace = spaces.find((s) => s.kind === "personal");
  const teamSpace = spaces.find((s) => s.kind === "team");

  const create = async (space: DocsSpaceInfo | undefined) => {
    if (!space) return;
    try {
      const page = await createDocsPage(space.id, { title: "Untitled" });
      refreshDocs(space.id);
      onOpen(space.id, page.path);
    } catch {
      toast("Could not create the page.", { variant: "error" });
    }
  };

  return (
    <PageLayout
      title="Docs"
      description="Pages for you and your team, stored as Markdown in git."
      actions={
        <div className="flex items-center gap-2">
          {privateSpace && (
            <Button variant="soft" onClick={() => void create(privateSpace)}>
              Private page
            </Button>
          )}
          <Button
            variant="primary"
            icon={<IconPlus size={20} />}
            onClick={() => void create(teamSpace ?? privateSpace)}
          >
            New page
          </Button>
        </div>
      }
      filters={
        <div className="flex w-full flex-col gap-3">
          <div className="relative w-full">
            <IconSearch
              size={20}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint"
            />
            <Input
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
              placeholder="Search pages"
              aria-label="Search pages"
              className="w-full pl-10"
              onKeyDown={(event) => {
                if (event.key === "Escape") changeQuery("");
              }}
            />
          </div>
          {!query.trim() && (
            <UnderlineTabs.Root
              value={tab}
              onValueChange={(value) =>
                setTab(
                  value === "pages"
                    ? "pages"
                    : value === "trash"
                      ? "trash"
                      : "recent",
                )
              }
              label="Docs"
            >
              <UnderlineTabs.Tab value="recent">Recent</UnderlineTabs.Tab>
              <UnderlineTabs.Tab value="pages">All pages</UnderlineTabs.Tab>
              <UnderlineTabs.Tab value="trash">Trash</UnderlineTabs.Tab>
            </UnderlineTabs.Root>
          )}
        </div>
      }
    >
      <div className="pb-12">
        {query.trim() ? (
          <SearchResults query={search} spaces={spaces} onOpen={onOpen} />
        ) : tab === "recent" ? (
          <Recent spaces={spaces} onOpen={onOpen} />
        ) : tab === "pages" ? (
          <AllPages spaces={spaces} onOpen={onOpen} />
        ) : (
          <Trash spaces={spaces} />
        )}
      </div>
    </PageLayout>
  );
}
