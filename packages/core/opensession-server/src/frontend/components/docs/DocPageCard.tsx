import * as stylex from "@stylexjs/stylex";
import { useState, useSyncExternalStore } from "react";
import { frontmatterValue } from "../../../shared/docs/markdown";
import { pageTitle, TEAM_SPACE } from "../../../shared/docs/paths";
import { useDocsTree } from "../../lib/api/docs";
import { caretColor, type CollabStatus } from "../../lib/docs-collab";
import { docsPageSession } from "../../lib/docs-page-session";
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

/**
 * A Docs page an agent wrote, under the turn that wrote it: the live page
 * itself, so a person edits it in place with everyone else on it, and
 * opens it in Docs for the whole page.
 */
export function DocPageCard({ space, path }: { space: string; path: string }) {
  const navigation = useNavigation();
  const userName = useCurrentUser();
  // Where the page is now: the transcript names where the agent wrote it,
  // and a rename or move since then is followed here, so the card keeps
  // the same live connection instead of opening the old path again.
  const [current, setCurrent] = useState(path);
  // The same live connection the page in Docs uses, so the two never
  // disagree.
  const session = docsPageSession(space, current);
  const { provider, generation, status, unsaved, synced, frontmatter, gone } =
    useSyncExternalStore(
      (changed) => session.subscribe(changed, setCurrent),
      session.getSnapshot,
    );
  const tree = useDocsTree(space);
  const title = pageTitle(current);
  const icon = frontmatterValue(frontmatter, "icon");
  const where = space === TEAM_SPACE ? "Team" : "Private";
  const state = gone ? null : statusLabel(status, unsaved);
  const user = {
    name: userName || "You",
    color: caretColor(userName || "You"),
  };
  const open = (target: string) => navigation.openDocs({ space, path: target });

  return (
    <section aria-label={`Docs page ${title}`} {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.head)}>
        <span aria-hidden="true" {...stylex.props(styles.glyph)}>
          {icon || <IconFileText2 size={20} />}
        </span>
        <span {...stylex.props(styles.titles)}>
          <span {...stylex.props(styles.title)}>{title}</span>
          <span {...stylex.props(styles.meta)}>
            {state ? `${where} · ${state}` : where}
          </span>
        </span>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Open ${title} in Docs`}
          onClick={() => open(current)}
        >
          Open
        </Button>
      </div>
      <div {...stylex.props(styles.body)}>
        {gone ? (
          <p {...stylex.props(styles.gone)}>{gone}</p>
        ) : (
          <>
            {!synced && (
              <Skeleton label="Loading page">
                <div {...stylex.props(styles.lines)}>
                  {LOADING_WIDTHS.map((width) => (
                    <SkeletonBar key={width} width={width} line="supporting" />
                  ))}
                </div>
              </Skeleton>
            )}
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
      </div>
    </section>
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
