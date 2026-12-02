import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import type { AgentTile, TileMedia, TilePr } from "../../lib/agent-tiles";
import { openLightbox } from "../../lib/media-lightbox";
import { boardScale } from "../../lib/pages.stylex";
import { shortTime } from "../../lib/time";
import type { UnifiedSession } from "../../lib/types";
import { Button } from "../../ui/button";
import { ListRow } from "../../ui/list-row";
import { MediaButton } from "../../ui/media-button";
import { StatusDot } from "../../ui/status";
import { TextShimmer } from "../../ui/text-shimmer";
import {
  color,
  corner,
  leading,
  media,
  motion,
  radius,
  shadow,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import {
  IconCheck,
  IconCheckCircleFilled,
  IconPlay,
  IconReturn,
} from "../icons";
import { PlanChecklist } from "../PlanChecklist";
import {
  SessionReplyComposer,
  type ReplyComposerCatalog,
} from "../SessionReplyComposer";

/**
 * One session on the Board, shaped by where its agent is (lib/agent-tiles):
 * a question with its answers, the plan it is working through, or what it
 * did with the pictures it showed. The whole tile opens the session; the
 * answers, the reply and the pictures are their own controls on top.
 */
export function AgentTileCard({
  tile,
  session,
  catalog,
  onOpen,
  onAnswer,
  onSettle,
}: {
  tile: AgentTile;
  session?: UnifiedSession;
  catalog: ReplyComposerCatalog;
  onOpen: () => void;
  onAnswer: (option: string) => void;
  /** Off the board: read, or replied to. */
  onSettle: () => void;
}) {
  const [replying, setReplying] = useState(false);
  const footer = [
    tile.kind === "working" ? "Working" : tile.title,
    tile.repo,
    shortTime(tile.kind === "working" ? (tile.since ?? tile.at) : tile.at),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article
      aria-label={tile.title}
      data-tile={tile.kind}
      {...stylex.props(
        styles.tile,
        tile.kind === "ask" && styles.ask,
        tile.kind === "working" && styles.working,
      )}
    >
      <ListRow
        variant="bare"
        aria-label={`Open ${tile.title}`}
        onClick={onOpen}
        xstyle={styles.cover}
      />

      {tile.kind === "ask" && (
        <>
          {tile.context && (
            <p {...stylex.props(styles.detail)}>{tile.context}</p>
          )}
          <h3 {...stylex.props(styles.headline)}>{tile.question}</h3>
          {!tile.prose && (
            <div {...stylex.props(styles.controls)}>
              {tile.answerable &&
                tile.options.map((option) => (
                  <Button
                    key={option.label}
                    size="sm"
                    variant={option.recommended ? "primary" : "default"}
                    disabled={!catalog.connected}
                    onClick={() => onAnswer(option.label)}
                  >
                    {option.label}
                  </Button>
                ))}
              {!tile.answerable && (
                <Button size="sm" variant="primary" onClick={onOpen}>
                  Answer in the session
                </Button>
              )}
            </div>
          )}
          {session &&
            (replying ? (
              <div {...stylex.props(styles.controls, styles.reply)}>
                <SessionReplyComposer
                  target={session}
                  placeholder="Reply in your own words"
                  catalog={catalog}
                  onReplied={onSettle}
                />
              </div>
            ) : (
              <div {...stylex.props(styles.controls)}>
                <Button
                  variant="ghost"
                  icon={<IconReturn size={20} />}
                  onClick={() => setReplying(true)}
                >
                  Reply in your own words
                </Button>
              </div>
            ))}
        </>
      )}

      {tile.kind === "working" && (
        <>
          <div {...stylex.props(styles.head)}>
            <span {...stylex.props(styles.mark)}>
              <StatusDot state="running" />
            </span>
            <h3 {...stylex.props(styles.heading)}>{tile.title}</h3>
          </div>
          {tile.plan ? (
            <PlanChecklist items={tile.plan} max={5} live />
          ) : (
            <div {...stylex.props(styles.steps)}>
              <TextShimmer truncate xstyle={[styles.step, styles.shimmer]}>
                {tile.now ?? "Starting"}
              </TextShimmer>
              {tile.work && (
                <span {...stylex.props(styles.work)}>{tile.work}</span>
              )}
            </div>
          )}
          {tile.ask && (
            <p {...stylex.props(styles.ask_)}>
              <span {...stylex.props(styles.you)}>You: </span>
              {tile.ask}
            </p>
          )}
        </>
      )}

      {tile.kind === "result" && (
        <>
          <div {...stylex.props(styles.head)}>
            <span {...stylex.props(styles.mark, styles.done)}>
              <IconCheckCircleFilled size={20} />
            </span>
            <h3 {...stylex.props(styles.headline)}>{tile.headline}</h3>
          </div>
          {tile.detail && <p {...stylex.props(styles.detail)}>{tile.detail}</p>}
          {tile.media.length > 0 && (
            <MediaStrip items={tile.media} title={tile.title} />
          )}
          {tile.pr && <PrLine pr={tile.pr} />}
        </>
      )}

      {tile.kind === "failed" && (
        <>
          <div {...stylex.props(styles.head)}>
            <span {...stylex.props(styles.mark)}>
              <StatusDot state="failed" />
            </span>
            <h3 {...stylex.props(styles.heading)}>{tile.title}</h3>
          </div>
          <p {...stylex.props(styles.error)}>{tile.error}</p>
        </>
      )}

      <div {...stylex.props(styles.footer)}>
        <span {...stylex.props(styles.meta)}>{footer}</span>
        {tile.kind === "result" && (
          <span {...stylex.props(styles.lift)}>
            <Button
              size="sm"
              variant="ghost"
              icon={<IconCheck size={20} />}
              aria-label="Mark as read"
              title="Mark as read"
              onClick={onSettle}
            />
          </span>
        )}
      </div>
    </article>
  );
}

/** What it showed: one picture wide, or up to four in a row. */
function MediaStrip({
  items,
  title,
}: {
  items: readonly TileMedia[];
  title: string;
}) {
  const single = items.length === 1;
  return (
    <div
      {...stylex.props(
        styles.strip,
        single ? styles.strip1 : stripColumns[stripKey(items.length)],
      )}
    >
      {items.map((item, i) => (
        <MediaButton
          key={item.src}
          aria-label={
            item.kind === "video" ? "Play the video" : "Open the picture"
          }
          onClick={(event) =>
            openLightbox(
              items.map((m) => ({ ...m, sessionTitle: title })),
              i,
              event.currentTarget,
            )
          }
          xstyle={[styles.cell, single ? styles.hero : styles.square]}
        >
          {item.kind === "video" ? (
            <>
              <video
                src={`${item.src}#t=0.1`}
                muted
                playsInline
                preload="metadata"
                {...stylex.props(styles.fill)}
              />
              <span {...stylex.props(styles.play)}>
                <IconPlay size={20} />
              </span>
            </>
          ) : (
            <img
              src={item.src}
              alt=""
              loading="lazy"
              {...stylex.props(styles.fill)}
            />
          )}
        </MediaButton>
      ))}
    </div>
  );
}

/** The PR it opened, its size and how its checks stand. */
function PrLine({ pr }: { pr: TilePr }) {
  const checks = pr.checks;
  const merged = pr.state?.toUpperCase() === "MERGED";
  const status = merged
    ? { tone: styles.merged, label: "Merged" }
    : !checks
      ? null
      : checks.failed > 0
        ? { tone: styles.bad, label: `${checks.failed} failing` }
        : checks.pending > 0
          ? { tone: styles.faint, label: "Checks running" }
          : checks.passed > 0
            ? { tone: styles.good, label: "Checks passed" }
            : null;
  return (
    <p {...stylex.props(styles.pr)}>
      <span>#{pr.number}</span>
      {pr.additions !== undefined && (
        <span>
          <span {...stylex.props(styles.good)}>+{pr.additions}</span>{" "}
          <span {...stylex.props(styles.bad)}>−{pr.deletions ?? 0}</span>
        </span>
      )}
      {status && <span {...stylex.props(status.tone)}>{status.label}</span>}
    </p>
  );
}

/** Columns for a strip of two or more; tileMedia caps it at four. */
function stripKey(count: number): 2 | 3 | 4 {
  return count <= 2 ? 2 : count === 3 ? 3 : 4;
}

const stripColumns = stylex.create({
  2: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
  3: { gridTemplateColumns: "repeat(3, minmax(0, 1fr))" },
  4: { gridTemplateColumns: "repeat(4, minmax(0, 1fr))" },
});

const styles = stylex.create({
  tile: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    gap: space.s10,
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s16,
    // Text and pictures let a press fall through to the tile's cover;
    // its controls take it back (`lift`).
    pointerEvents: "none",
    transitionProperty: "box-shadow",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** Waiting on you: a soft accent halo, the one tile that asks to be
   *  looked at first. */
  ask: { boxShadow: shadow.haloAccent },
  working: {},
  /** The whole tile as one press target, under its content. */
  cover: {
    position: "absolute",
    inset: space.s0,
    borderRadius: "inherit",
    ["cornerShape"]: corner.squircle,
    pointerEvents: "auto",
    cursor: "pointer",
    backgroundColor: {
      default: color.transparent,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  lift: { pointerEvents: "auto" },
  controls: {
    position: "relative",
    display: "flex",
    flexWrap: "wrap",
    gap: space.s6,
    pointerEvents: "auto",
  },
  reply: { display: "block" },
  head: {
    position: "relative",
    display: "flex",
    alignItems: "flex-start",
    gap: space.s8,
  },
  mark: {
    display: "grid",
    flexShrink: 0,
    placeItems: "center",
    width: space.s20,
    height: leading.box20,
    color: color.faint,
  },
  done: { color: color.green },
  headline: {
    position: "relative",
    margin: space.s0,
    fontSize: text.body,
    fontWeight: weight.title,
    lineHeight: leading.snug,
    color: color.fg,
    overflowWrap: "anywhere",
  },
  heading: {
    margin: space.s0,
    minWidth: 0,
    fontSize: text.itemTitle,
    fontWeight: weight.title,
    lineHeight: leading.box20,
    color: color.fg,
  },
  detail: {
    position: "relative",
    margin: space.s0,
    fontSize: text.label,
    color: color.dim,
  },
  ask_: {
    position: "relative",
    margin: space.s0,
    fontSize: text.label,
    color: color.dim,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  you: { color: color.faint },
  error: {
    position: "relative",
    margin: space.s0,
    fontSize: text.label,
    color: color.red,
  },
  steps: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    minWidth: 0,
  },
  step: {
    display: "block",
    fontSize: text.label,
    fontWeight: weight.medium,
    lineHeight: leading.box20,
    color: color.fg,
  },
  shimmer: { "--text-shimmer-highlight": color.faint },
  work: {
    fontSize: text.label,
    lineHeight: leading.box20,
    color: color.faint,
  },
  strip: { position: "relative", display: "grid", gap: space.s6 },
  strip1: { gridTemplateColumns: "minmax(0, 1fr)" },
  cell: {
    position: "relative",
    overflow: "hidden",
    pointerEvents: "auto",
    backgroundColor: color.control,
  },
  hero: { aspectRatio: boardScale.heroAspect },
  square: { aspectRatio: boardScale.cellAspect },
  fill: {
    display: "block",
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  play: {
    position: "absolute",
    inset: space.s0,
    display: "grid",
    placeItems: "center",
    backgroundColor: color.scrim,
    color: color.onScrim,
  },
  pr: {
    position: "relative",
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
    margin: space.s0,
    fontSize: text.meta,
    color: color.dim,
    fontVariantNumeric: "tabular-nums",
  },
  good: { color: color.green },
  bad: { color: color.red },
  faint: { color: color.faint },
  merged: { color: color.purple },
  footer: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    minHeight: leading.box20,
  },
  meta: {
    flex: "1 1 0%",
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    color: color.faint,
  },
});
