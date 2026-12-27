import * as stylex from "@stylexjs/stylex";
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
import { docsScale } from "../../lib/docs.stylex";
import { Button } from "../../ui/button";
import { useConfirm } from "../../ui/confirm";
import { Input } from "../../ui/input";
import { ListRow } from "../../ui/list-row";
import { Page } from "../../ui/page";
import { EmptyState, ListSkeleton, LoadingState } from "../../ui/state";
import { UnderlineTabs } from "../../ui/tabs";
import { toast } from "../../ui/toast";
import {
  color,
  corner,
  leading,
  media,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { IconFileText2, IconPlus, IconSearch } from "../icons";
import { UserAvatar } from "../UserAvatar";
import { DocsTree } from "./DocsTree";

type Tab = "recent" | "pages" | "trash";

function PageGlyph({ icon }: { icon: string | null }) {
  return (
    <span {...stylex.props(styles.glyph)}>
      {icon ? (
        <span {...stylex.props(styles.emoji)}>{icon}</span>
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
    <span {...stylex.props(styles.meta, styles.noShrink)}>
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
  if (activity.isLoading)
    return <ListSkeleton variant="bare" rows={6} label="Loading pages" />;
  const items = activity.data ?? [];
  if (!items.length)
    return (
      <EmptyState title="Nothing edited yet">
        Pages you and your team write show up here.
      </EmptyState>
    );
  return (
    <ul {...stylex.props(styles.list)}>
      {items.map((item) => (
        <li key={`${item.space}:${item.path}`} {...stylex.props(styles.item)}>
          <ListRow align="center" onClick={() => onOpen(item.space, item.path)}>
            <PageGlyph icon={item.icon} />
            <span {...stylex.props(styles.title, styles.label)}>
              {item.title}
            </span>
            <SpaceTag space={item.space} spaces={spaces} />
            <span {...stylex.props(styles.meta, styles.author)}>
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
    <div {...stylex.props(styles.sections)}>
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
      <h2 {...stylex.props(styles.heading)}>{space.label}</h2>
      <div {...stylex.props(styles.outdent)}>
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
    <div {...stylex.props(styles.sections)}>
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
      <h2 {...stylex.props(styles.heading)}>{space.label}</h2>
      {!items.length ? (
        // Still loading draws nothing: the trash is a short list that
        // lands at once, and saying so would only flash.
        !trash.isLoading && (
          <EmptyState placement="list" xstyle={styles.outdent}>
            Nothing in the trash
          </EmptyState>
        )
      ) : (
        <ul {...stylex.props(styles.list)}>
          {items.map((item) => (
            <li key={item.path} {...stylex.props(styles.trashRow)}>
              <PageGlyph icon={null} />
              <span {...stylex.props(styles.title, styles.trashTitle)}>
                {item.title}
              </span>
              <span {...stylex.props(styles.meta, styles.deleted)}>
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
    <ul {...stylex.props(styles.list)}>
      {hits.data.map((hit) => (
        <li key={`${hit.space}:${hit.path}`} {...stylex.props(styles.item)}>
          <ListRow onClick={() => onOpen(hit.space, hit.path)}>
            <PageGlyph icon={hit.icon} />
            <span {...stylex.props(styles.hitLines)}>
              <span {...stylex.props(styles.truncate, styles.label)}>
                {hit.title}
              </span>
              {hit.snippet && (
                <span {...stylex.props(styles.meta, styles.clamp2)}>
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
    <Page
      title="Docs"
      controls={
        <div {...stylex.props(styles.search)}>
          <IconSearch size={20} {...stylex.props(styles.searchGlyph)} />
          <Input
            value={query}
            onChange={(event) => changeQuery(event.target.value)}
            placeholder="Search pages"
            aria-label="Search pages"
            xstyle={styles.searchInput}
            onKeyDown={(event) => {
              if (event.key === "Escape") changeQuery("");
            }}
          />
        </div>
      }
      action={
        <div {...stylex.props(styles.actions)}>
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
    >
      <div {...stylex.props(styles.body)}>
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
    </Page>
  );
}

const styles = stylex.create({
  glyph: {
    display: "inline-flex",
    width: docsScale.glyph,
    height: docsScale.glyph,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.faint,
  },
  emoji: { fontSize: text.body, lineHeight: leading.none },
  noShrink: { flexShrink: 0 },
  meta: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  label: { fontSize: text.label, color: color.fg },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  title: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  /** Rows outdent past the column so their content lines up with the
   *  headings above them. */
  list: {
    display: "flex",
    flexDirection: "column",
    marginBlock: 0,
    marginInline: `calc(-1 * ${space.s12})`,
    padding: 0,
    listStyleType: "none",
  },
  item: { margin: 0, padding: 0 },
  outdent: { marginInline: `calc(-1 * ${space.s12})` },
  author: {
    display: { default: "flex", [media.phone]: "none" },
    flexShrink: 0,
    alignItems: "center",
    gap: space.s6,
  },
  sections: { display: "flex", flexDirection: "column", gap: space.s24 },
  heading: {
    marginBottom: space.s4,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.faint,
  },
  trashRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s12,
    paddingBlock: space.s6,
  },
  trashTitle: { fontSize: text.label, color: color.dim },
  deleted: { flexShrink: 0, display: { default: null, [media.phone]: "none" } },
  hitLines: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
  },
  clamp2: {
    display: "-webkit-box",
    overflow: "hidden",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
  },
  search: {
    position: "relative",
    width: "100%",
    maxWidth: docsScale.searchMax,
  },
  searchGlyph: {
    pointerEvents: "none",
    position: "absolute",
    top: "50%",
    left: space.s12,
    translate: "0 -50%",
    color: color.faint,
  },
  searchInput: { width: "100%", paddingLeft: space.s40 },
  actions: { display: "flex", alignItems: "center", gap: space.s8 },
  body: {
    display: "flex",
    flexDirection: "column",
    gap: space.s16,
    paddingBottom: space.s48,
  },
});
