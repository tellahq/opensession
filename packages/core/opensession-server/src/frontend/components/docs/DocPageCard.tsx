import * as stylex from "@stylexjs/stylex";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import useSWR from "swr";
import { frontmatterValue } from "../../../shared/docs/markdown";
import { pageTitle, TEAM_SPACE } from "../../../shared/docs/paths";
import type { DocsPagePin } from "../../../shared/docs/types";
import { locateDocsPage, useDocsTree } from "../../lib/api/docs";
import { caretColor, type CollabStatus } from "../../lib/docs-collab";
import { docsPageSession, handOffPin } from "../../lib/docs-page-session";
import { docsScale } from "../../lib/docs.stylex";
import { useNavigation } from "../../hooks/useNavigation";
import { Button } from "../../ui/button";
import { Skeleton, SkeletonBar } from "../../ui/state";
import {
  color,
  corner,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { IconFileText2 } from "../icons";
import { useCurrentUser } from "../UserPicker";
import { DocEditor } from "./DocEditor";

function statusLabel(status: CollabStatus, unsaved: boolean): string | null {
  if (status === "connecting") return null;
  if (status === "offline") return "Offline, changes will sync";
  return unsaved ? "Saving" : null;
}

/** Each card asks where its page is when it mounts, never from a cache:
 *  an answer from before a move or a reused path would open the wrong page. */
let locateCount = 0;
function nextLocate(): number {
  locateCount += 1;
  return locateCount;
}

/**
 * A Docs page an agent wrote, under the turn that wrote it: the live page
 * itself, so a person edits it in place with everyone else on it, and
 * opens it in Docs for the whole page.
 *
 * `version` is the commit the write made. The card finds where that page
 * is now before it connects, so a page renamed since opens at its new
 * path, and a new page made later at the old path is never the one it
 * edits. A result from before versions has none and opens at `path`.
 */
export function DocPageCard({
  space,
  path,
  version,
}: {
  space: string;
  path: string;
  version?: string;
}) {
  const [mount] = useState(nextLocate);
  const located = useSWR(
    version ? ["docs:locate", space, path, version, mount] : null,
    () => locateDocsPage(space, path, version ?? ""),
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
      shouldRetryOnError: false,
    },
  );
  if (!version) return <LivePageCard space={space} path={path} />;
  if (located.data)
    return (
      <LivePageCard space={space} path={located.data} pin={{ path, version }} />
    );
  const missing =
    located.data === null
      ? "This page was deleted, moved out of this space, or replaced."
      : located.error
        ? "Could not find this page."
        : null;
  return (
    <CardFrame
      title={pageTitle(path)}
      where={spaceLabel(space)}
      icon={null}
      onOpen={null}
    >
      {missing ? (
        <p {...stylex.props(styles.gone)}>{missing}</p>
      ) : (
        <LoadingLines />
      )}
    </CardFrame>
  );
}

function spaceLabel(space: string): string {
  return space === TEAM_SPACE ? "Team" : "Private";
}

/** The page, live: its own connection, shared with Docs. */
function LivePageCard({
  space,
  path,
  pin,
}: {
  space: string;
  path: string;
  /** The page as the agent wrote it: the connection opens that page, also
   *  on a reconnect, even if another took this path since the lookup. */
  pin?: DocsPagePin;
}) {
  const navigation = useNavigation();
  const userName = useCurrentUser();
  // Where the page is now. A rename or move while the card is open is
  // followed here, so it keeps the same live connection instead of opening
  // the old path again.
  const [current, setCurrent] = useState(path);
  // The same live connection the page in Docs uses, so the two never
  // disagree.
  const session = docsPageSession(space, current, pin);
  const { provider, generation, status, unsaved, synced, frontmatter, gone } =
    useSyncExternalStore(
      (changed) => session.subscribe(changed, setCurrent),
      session.getSnapshot,
    );
  const tree = useDocsTree(space);
  const title = pageTitle(current);
  const icon = frontmatterValue(frontmatter, "icon");
  const where = spaceLabel(space);
  const state = gone ? null : statusLabel(status, unsaved);
  const user = {
    name: userName || "You",
    color: caretColor(userName || "You"),
  };
  const open = (target: string) => navigation.openDocs({ space, path: target });

  return (
    <CardFrame
      title={title}
      where={state ? `${where} · ${state}` : where}
      icon={icon}
      onOpen={
        gone
          ? null
          : () => {
              // Docs opens this page by its pin too, so a page that took
              // its path since is never the one it opens.
              if (pin) handOffPin(space, current, pin);
              open(current);
            }
      }
    >
      {gone ? (
        <p {...stylex.props(styles.gone)}>{gone}</p>
      ) : (
        <>
          {!synced && <LoadingLines />}
          {provider && (
            <div {...stylex.props(!synced && styles.hidden)}>
              <DocEditor
                key={`${provider.space}:${generation}`}
                provider={provider}
                space={space}
                entries={tree.data ?? []}
                user={user}
                onOpenPage={(_space, target) => open(target)}
                blockHandles={false}
              />
            </div>
          )}
        </>
      )}
    </CardFrame>
  );
}

/** The card's head (icon, title, space, Open) over its scrolling body. */
function CardFrame({
  title,
  where,
  icon,
  onOpen,
  children,
}: {
  title: string;
  where: string;
  icon: string | null;
  onOpen: (() => void) | null;
  children: ReactNode;
}) {
  return (
    <section aria-label={`Docs page ${title}`} {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.head)}>
        <span aria-hidden="true" {...stylex.props(styles.glyph)}>
          {icon || <IconFileText2 size={20} />}
        </span>
        <span {...stylex.props(styles.titles)}>
          <span {...stylex.props(styles.title)}>{title}</span>
          <span {...stylex.props(styles.meta)}>{where}</span>
        </span>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Open ${title} in Docs`}
          disabled={!onOpen}
          onClick={() => onOpen?.()}
        >
          Open
        </Button>
      </div>
      <div {...stylex.props(styles.body)}>{children}</div>
    </section>
  );
}

function LoadingLines() {
  return (
    <Skeleton label="Loading page">
      <div {...stylex.props(styles.lines)}>
        {LOADING_WIDTHS.map((width) => (
          <SkeletonBar key={width} width={width} line="supporting" />
        ))}
      </div>
    </Skeleton>
  );
}

const LOADING_WIDTHS = ["92%", "86%", "64%"];

const styles = stylex.create({
  card: {
    marginTop: space.s8,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
  },
  head: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    paddingBlock: space.s8,
    paddingLeft: space.s16,
    paddingRight: space.s8,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.divider,
  },
  glyph: {
    display: "flex",
    width: docsScale.glyph,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    fontSize: text.itemTitle,
    color: color.dim,
  },
  titles: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
  },
  title: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    lineHeight: leading.box20,
    color: color.fg,
  },
  meta: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    lineHeight: leading.box16,
    color: color.faint,
  },
  /** The page, up to a screenful; Open shows all of it. */
  body: {
    maxHeight: docsScale.cardBodyMax,
    overflowY: "auto",
    overscrollBehavior: "contain",
    paddingBlock: space.s8,
    paddingInline: { default: space.s24, [media.phone]: space.s16 },
  },
  lines: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
    paddingBlock: space.s8,
  },
  hidden: { display: "none" },
  gone: {
    margin: 0,
    paddingBlock: space.s8,
    fontSize: text.label,
    color: color.dim,
  },
});
