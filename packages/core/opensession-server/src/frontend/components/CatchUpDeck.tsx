import * as stylex from "@stylexjs/stylex";
import { sx } from "../ui/sx";
import {
  color,
  geometry,
  layer,
  leading,
  media,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { catchUpScale } from "../lib/pages.stylex";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import type {
  UnifiedSession,
  Workspace,
  TranscriptEntry,
  WSClientMessage,
} from "../lib/types";
import {
  fetchTranscript,
  fetchModels,
  fetchProviderAccounts,
  type ModelOption,
  type ProviderAccountOption,
} from "../lib/api";
import { Button } from "../ui/button";
import { Page } from "../ui/page";
import { useIsPhone } from "../hooks/useIsPhone";
import { InlineAlert, TranscriptSkeleton } from "../ui/state";
import { ListRow } from "../ui/list-row";
import { getReads, isUnread, markRead } from "../lib/reads";
import { TranscriptBlocks } from "./TranscriptBlocks";
import { SessionReplyComposer } from "./SessionReplyComposer";
import { useCurrentUser } from "./UserPicker";
import { shortTime, elapsedSince } from "../lib/time";
import { DeckPeek, SwipeCard } from "../ui/swipe-deck";
import { PulseDot } from "../ui/status";
import {
  PhoneTopBar,
  PhoneTopBarAction,
  PhoneTopBarTitle,
} from "../ui/top-bar";
import { IconArchive, IconChevronLeft, IconPlus } from "./icons";
import { errorMessage } from "../lib/error-message";

/**
 * Catch-up deck — a Slack-style "swipe through your unread" card stack. Each
 * card is one of your unread workspaces: you can read the full conversation and
 * reply inline, then act to advance:
 *   swipe left  / Archive      → archive the workspace, next
 *   swipe right / Mark as read → mark it read, next
 *   tap up      / Keep unread  → skip without changing state, next
 *   reply                      → sends the message, marks read, next
 * The queue is snapshotted once (frozen) so marking-read / archiving / live
 * activity doesn't reshuffle the cards out from under you as you go.
 */

const DEFAULT_REPO = "repository";

type Action = "archive" | "read" | "keep";

interface CatchupCard {
  key: string;
  workspaceId: string | null;
  name: string;
  sessions: UnifiedSession[]; // createdAt asc
  repo: string;
  owner: string;
  lastActivity: string;
}

/** The session a read/reply lands on: the freshest one in the workspace. */
function replyTarget(card: CatchupCard): UnifiedSession {
  return card.sessions.reduce((best, c) =>
    c.lastActivity > best.lastActivity ? c : best,
  );
}

interface Props {
  sessions: UnifiedSession[];
  workspaces: Workspace[];
  /** WebSocket sender — used to post a reply into a session. */
  send: (msg: WSClientMessage) => void;
  connected: boolean;
  /** Archive every session in a workspace (reuses App's archive handler). */
  onArchive: (sessions: UnifiedSession[]) => void;
  /** Open the real session behind a card. */
  onOpenSession: (id: string) => void;
  /** Start a fresh workspace (opens the new-session palette). */
  onNewWorkspace: () => void;
  /** Leave the deck (back / done). */
  onExit: () => void;
}

export function CatchUpDeck({
  sessions,
  workspaces,
  send,
  connected,
  onArchive,
  onOpenSession,
  onNewWorkspace,
  onExit,
}: Props) {
  const currentUser = useCurrentUser();
  const isPhone = useIsPhone();

  // Model / subscription options for the reply composer (fetched once, shared
  // across cards). Empty until they load — the composer degrades gracefully.
  const [models, setModels] = useState<ModelOption[]>([]);
  const [defaultModel, setDefaultModel] = useState("");
  const [modelLoadError, setModelLoadError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<ProviderAccountOption[]>([]);
  const [accountLoadError, setAccountLoadError] = useState<string | null>(null);
  useEffect(() => {
    fetchModels()
      .then((m) => {
        setModels(m.models);
        setDefaultModel(m.default);
      })
      .catch((cause: unknown) =>
        setModelLoadError(errorMessage(cause, "Could not load models")),
      );
    fetchProviderAccounts({
      onPoolError: (cause) =>
        setAccountLoadError(
          errorMessage(cause, "Could not load provider accounts"),
        ),
    })
      .then(setAccounts)
      .catch((cause: unknown) =>
        setAccountLoadError(
          errorMessage(cause, "Could not load provider accounts"),
        ),
      );
  }, []);

  // The unread queue is snapshotted once and then frozen — subsequent refreshes
  // (from our own mark-read / archive / reply, or live WS activity) must not
  // reorder or drop cards mid-swipe. It's frozen on the first render where the
  // session list has actually loaded, NOT on the very first mount: a deep-link
  // to <base>/catchup mounts before `sessions` arrives, and freezing []
  // there would strand the deck on "All caught up" forever.
  const [frozen, setFrozen] = useState<CatchupCard[] | null>(null);
  const live = (() => {
    const reads = getReads();
    const me = currentUser.toLowerCase();
    const unread = sessions.filter(
      (s) =>
        !s.archived &&
        !s.automation &&
        // The Desk is a summonable overlay you already read as you talk to
        // it (⌘J), not work to catch up on.
        !s.desk &&
        // A spawned worker is an implementation detail of its parent, the
        // same rule the workspace rows apply, so it never puts a card in
        // the queue on its own.
        !s.parentSessionId &&
        !!s.startedBy &&
        s.startedBy.toLowerCase() === me &&
        isUnread(s, reads),
    );
    const groups = new Map<string, UnifiedSession[]>();
    const order: string[] = [];
    for (const s of unread) {
      const key = s.workspaceId ? `ws:${s.workspaceId}` : `session:${s.id}`;
      if (!groups.has(key)) {
        groups.set(key, []);
        order.push(key);
      }
      groups.get(key)!.push(s);
    }
    const out = order.map((key): CatchupCard => {
      const sessions = groups
        .get(key)!
        .slice()
        .sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
      const wsId = key.startsWith("ws:") ? key.slice(3) : null;
      const ws = wsId ? workspaces.find((p) => p.id === wsId) : null;
      return {
        key,
        workspaceId: wsId,
        // Workspace name first, the same rule the sidebar rows follow: the
        // server stamps it on every session, so a card is titled correctly
        // before the workspace list has loaded.
        name:
          ws?.name ||
          sessions.find((c) => c.workspaceName)?.workspaceName ||
          sessions[0].title,
        sessions,
        repo: sessions[0].repo || DEFAULT_REPO,
        owner: sessions[0].startedBy || "",
        lastActivity: sessions.reduce(
          (m, c) => (c.lastActivity > m ? c.lastActivity : m),
          "",
        ),
      };
    });
    out.sort((a, b) =>
      (b.lastActivity || "").localeCompare(a.lastActivity || ""),
    );
    return out;
  })();
  const cards = frozen ?? live;
  // Freeze once the list has loaded (even to an empty queue — that's a
  // genuine "all caught up"). While it's still empty we keep recomputing.
  useEffect(() => {
    if (frozen === null && sessions.length > 0) setFrozen(live);
  }, [frozen, sessions.length, live]);

  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<Action | null>(null);
  const card = cards[index];
  const total = cards.length;
  const remaining = total - index;

  function act(action: Action) {
    if (!card) return;
    if (action === "read") {
      for (const c of card.sessions) markRead(c.id, c.lastActivity);
    } else if (action === "archive") {
      onArchive(card.sessions);
    }
    setDir(action);
    setIndex((i) => i + 1);
  }

  // After a reply is sent (by the card's composer, into the freshest session),
  // mark the workspace read and advance — same as a right-swipe.
  function onReplied() {
    if (card) act("read");
  }

  // Keyboard: ←/→ act, ↑ skip, esc leaves. (Space is left for the composer.)
  // The subscription is stable; the Effect Event reads the current card and
  // callbacks without tearing down the window listener on every swipe.
  const handleDeckKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape") return onExit();
    if (!card) return;
    // Don't hijack arrows while typing a reply.
    if (
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLInputElement
    )
      return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      act("archive");
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      act("read");
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      act("keep");
    }
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => handleDeckKey(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const done = index >= total;
  const next = cards[index + 1];

  const deck = (
    // `isolate` scopes the z-indexes the two bars use to hold the card stack
    // under them, so they cannot climb over the app's own chrome.
    <div {...stylex.props(styles.catchUpDeckStack)}>
      {/* Header: back + "N Left" counter + new-workspace (Slack-style). This is
			    the deck's only top bar — the app's mobile back bar is suppressed for
			    the catch-up view — so it carries the safe-area top inset itself.
			    The chevron is that suppressed bar's stand-in and stays phone-only:
			    on desktop the sidebar (and its ‹ caret) is always there, no other
			    view offers a back control, and the pane's left edge belongs to the
			    collapsed-sidebar controls. Esc still leaves the deck.

			    It owns a fill and sits above the card stack: a dragged card tilts
			    up to 9°, which lifts its top corner well past its own box (65px on
			    a desktop-width card), and the up-fling of Keep unread crosses the
			    whole row. Cards pass UNDER the bar instead of over it, so the
			    counter stays readable through every swipe. */}
      {/* On desktop the deck is a Page: its header row names it, counts what
          is left and holds the + (below). */}
      {isPhone && (
        <PhoneTopBar xstyle={styles.bar}>
          <PhoneTopBarAction
            onClick={onExit}
            title="Back"
            aria-label="Back"
            icon={<IconChevronLeft size={24} />}
          />
          <PhoneTopBarTitle xstyle={styles.barTitle}>
            {done ? "All caught up" : `${remaining} Left`}
          </PhoneTopBarTitle>
          <PhoneTopBarAction
            xstyle={styles.pushRight}
            onClick={onNewWorkspace}
            title="New workspace"
            aria-label="New workspace"
            icon={<IconPlus size={24} />}
          />
        </PhoneTopBar>
      )}

      {!done && (modelLoadError || accountLoadError) && (
        <div {...stylex.props(styles.catchUpDeckStack2)}>
          {modelLoadError && (
            <InlineAlert onDismiss={() => setModelLoadError(null)}>
              {modelLoadError}
            </InlineAlert>
          )}
          {accountLoadError && (
            <InlineAlert onDismiss={() => setAccountLoadError(null)}>
              {accountLoadError}
            </InlineAlert>
          )}
        </div>
      )}

      {done ? (
        <CaughtUp total={total} onExit={onExit} />
      ) : (
        <div {...stylex.props(styles.catchUpDeckRow)}>
          {/* Peek of the next card behind the top one, for depth. */}
          {next && (
            <DeckPeek className={stylex.props(styles.cardBox).className} />
          )}
          <AnimatePresence initial={false} custom={dir}>
            {/* Exit flings left for archive, right for read, up for skip;
						    the card is already absolutely positioned, so no popOnExit. */}
            <SwipeCard
              key={card.key}
              className={stylex.props(styles.cardBox, styles.cardAbs).className}
              custom={dir}
              exitFor={(a) =>
                a === "archive"
                  ? "left"
                  : a === "read"
                    ? "right"
                    : a === "keep"
                      ? "up"
                      : null
              }
              exitDistance={560}
              stampLeft="Archive"
              stampRight="Read"
              onSwipeLeft={() => act("archive")}
              onSwipeRight={() => act("read")}
            >
              <CardBody
                card={card}
                connected={connected}
                models={models}
                defaultModel={defaultModel}
                accounts={accounts}
                send={send}
                currentUser={currentUser}
                onOpen={() => onOpenSession(replyTarget(card).id)}
                onReplied={onReplied}
              />
            </SwipeCard>
          </AnimatePresence>
        </div>
      )}

      {/* Action bar (works without gestures; mirrors the screenshot). Above
			    the card stack for the same reason the header is: a tilted card
			    reaches past its own box at both ends. */}
      {!done && (
        <div {...stylex.props(styles.actionBar)}>
          <Button
            size="xl"
            xstyle={styles.grow}
            onClick={() => act("keep")}
            title="Keep unread (↑)"
          >
            Keep unread
          </Button>
          <Button
            variant="danger"
            size="xl"
            onClick={() => act("archive")}
            title="Archive (←)"
            aria-label="Archive"
          >
            <IconArchive size={20} />
          </Button>
          <Button
            /* Strong green, not `primary` — this is the affirmative half of
						   the pair, not the app's accent CTA, and it commits rather
						   than proposes, because it's the deck's dominant action. */
            variant="success-strong"
            size="xl"
            xstyle={styles.grow}
            onClick={() => act("read")}
            title="Mark as read (→)"
          >
            Mark as read
          </Button>
        </div>
      )}
    </div>
  );
  if (isPhone) return deck;
  return (
    <Page
      title="Catch up"
      count={done ? null : remaining}
      scroll={false}
      action={
        <Button
          variant="primary"
          icon={<IconPlus size={20} />}
          onClick={onNewWorkspace}
        >
          New workspace
        </Button>
      }
    >
      {deck}
    </Page>
  );
}

function CardBody({
  card,
  connected,
  models,
  defaultModel,
  accounts,
  send,
  currentUser,
  onOpen,
  onReplied,
}: {
  card: CatchupCard;
  connected: boolean;
  models: ModelOption[];
  defaultModel: string;
  accounts: ProviderAccountOption[];
  send: (msg: WSClientMessage) => void;
  currentUser: string;
  onOpen: () => void;
  onReplied: () => void;
}) {
  const target = replyTarget(card);
  const [entries, setEntries] = useState<TranscriptEntry[] | null>(null);
  const [transcriptError, setTranscriptError] = useState<string | null>(null);
  const scrollElRef = useRef<HTMLDivElement | null>(null);
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null,
  );
  const contentElRef = useRef<HTMLDivElement | null>(null);
  const [nodesVersion, setNodesVersion] = useState(0);
  // These callback refs update state, so their identities must remain stable:
  // React detaches an old callback ref with null before attaching a new one.
  const [setScrollEl] = useState(() => (node: HTMLDivElement | null) => {
    if (scrollElRef.current === node) return;
    scrollElRef.current = node;
    setScrollElement(node);
    setNodesVersion((version) => version + 1);
  });
  const [setContentEl] = useState(() => (node: HTMLDivElement | null) => {
    if (contentElRef.current === node) return;
    contentElRef.current = node;
    setNodesVersion((version) => version + 1);
  });
  const pinned = useRef(true);
  const shouldMaintainEnd = () => pinned.current;

  useEffect(() => {
    let alive = true;
    setEntries(null);
    setTranscriptError(null);
    pinned.current = true;
    fetchTranscript(target.id)
      .then((e) => {
        if (alive) setEntries(e);
      })
      .catch((cause: unknown) => {
        if (!alive) return;
        setTranscriptError(errorMessage(cause, "Could not load transcript"));
        setEntries([]);
      });
    return () => {
      alive = false;
    };
  }, [target.id]);

  // Open on the newest message (the unread part), like Slack lands you at the
  // bottom of the thread — and STAY there. One scroll-to-bottom when the
  // entries land is not enough: markdown, syntax highlighting, images and the
  // live ticker all resolve after that paint, and each one grows the
  // transcript under a scroll position that was correct when it was set,
  // leaving the last message below the fold. Follow the content until the
  // reader scrolls away from the bottom themselves.
  useEffect(() => {
    const scrollEl = scrollElRef.current;
    const contentEl = contentElRef.current;
    if (!scrollEl || !contentEl) return;
    // Wrapped in an object so the closures below mutate a property, not a
    // captured binding (which the compiler rejects).
    const pos = { last: scrollEl.scrollTop };
    const toBottom = () => {
      scrollEl.scrollTop = scrollEl.scrollHeight;
      pos.last = scrollEl.scrollTop;
    };
    toBottom();
    // Unpin on the reader moving UP, never on distance alone. A running
    // session grows between our scroll and the event it fires, so measuring
    // "am I at the bottom" in the handler reads our own catch-up as the
    // reader walking away, and the card stops following after one tick.
    const onScroll = () => {
      const top = scrollEl.scrollTop;
      if (top < pos.last - 1) pinned.current = false;
      else if (scrollEl.scrollHeight - scrollEl.clientHeight - top <= 24)
        pinned.current = true;
      pos.last = top;
    };
    scrollEl.addEventListener("scroll", onScroll, { passive: true });
    const observer = new ResizeObserver(() => {
      if (pinned.current) toBottom();
    });
    observer.observe(contentEl);
    observer.observe(scrollEl);
    return () => {
      observer.disconnect();
      scrollEl.removeEventListener("scroll", onScroll);
    };
  }, [nodesVersion]);

  const meta = [
    card.repo,
    card.sessions.length > 1 ? `${card.sessions.length} sessions` : null,
    card.lastActivity ? shortTime(card.lastActivity) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <ListRow
        xstyle={styles.cardHead}
        onClick={onOpen}
        title="Open the full session"
      >
        <span {...stylex.props(styles.cardBodyTitle)}>{card.name}</span>
        <span {...stylex.props(styles.cardBodyMuted)}>{meta}</span>
      </ListRow>

      {/* touch-pan-y so vertical gestures scroll the transcript but horizontal
			    ones bubble up to the card's drag handler (otherwise the scroll
			    container eats the swipe on touch devices). */}
      <div ref={setScrollEl} {...sx(styles.cardBodyBox, "catchup-scroll")}>
        {/* One wrapper so the bottom-pin has a single box to measure: a
				    ResizeObserver on the scroll container itself never sees its
				    content grow. */}
        <div ref={setContentEl}>
          {transcriptError ? (
            <InlineAlert onDismiss={() => setTranscriptError(null)}>
              {transcriptError}
            </InlineAlert>
          ) : entries === null ? (
            <TranscriptSkeleton />
          ) : entries.length === 0 ? (
            <div {...stylex.props(styles.cardBodyMuted2)}>No messages yet.</div>
          ) : (
            <TranscriptBlocks
              entries={entries}
              owner={card.owner}
              scrollElement={scrollElement}
              shouldMaintainEnd={shouldMaintainEnd}
            />
          )}
          {/* Live "still working" ticker: while the session we're reading is mid-run,
					    show a pulsing dot + elapsed clock at the bottom of the transcript so
					    the card reads as in-progress (mirrors SessionViewer's busy row). */}
          {target.isRunning && <CatchupWorking target={target} />}
        </div>
      </div>

      {/* Stop pointerdown from reaching the card's drag handler so typing,
          the menus and text selection never start a swipe. */}
      <div
        {...stylex.props(styles.cardBodyBox2)}
        onPointerDownCapture={(e) => e.stopPropagation()}
      >
        <SessionReplyComposer
          target={target}
          catalog={{ connected, models, defaultModel, accounts, send }}
          onReplied={onReplied}
        />
      </div>
    </>
  );
}

/**
 * Live "still working" ticker shown at the tail of a card's transcript while the
 * session is mid-run. Self-ticks once a second so the re-render stays inside this
 * tiny node. Anchors to the run's start (runStartedAt, which survives a refresh),
 * falling back to lastActivity for external runs that never stamped one.
 */
function CatchupWorking({ target }: { target: UnifiedSession }) {
  const raw = target.runStartedAt || target.lastActivity;
  const t = raw ? Date.parse(raw) : NaN;
  const since = Number.isNaN(t) ? Date.now() : t;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div {...stylex.props(styles.catchupWorkingRow)}>
      <PulseDot />
      <span>Working</span>
      <span {...stylex.props(styles.catchupWorkingText)}>
        {elapsedSince(since, now)}
      </span>
    </div>
  );
}

function CaughtUp({ total, onExit }: { total: number; onExit: () => void }) {
  return (
    <div {...stylex.props(styles.caughtUpStack)}>
      <div {...stylex.props(styles.caughtUpBox)}>✨</div>
      <div {...stylex.props(styles.caughtUpTitle)}>All caught up</div>
      <div {...stylex.props(styles.caughtUpMuted)}>
        {total > 0
          ? `You went through ${total} workspace${total === 1 ? "" : "s"}.`
          : "Nothing unread right now."}
      </div>
      <Button size="lg" xstyle={styles.doneAction} onClick={onExit}>
        Done
      </Button>
    </div>
  );
}

const styles = stylex.create({
  bar: {
    position: "relative",
    zIndex: layer.sticky,
    width: "100%",
    backgroundColor: color.page,
    paddingInline: space.s16,
    paddingTop: catchUpScale.barTop,
    paddingBottom: space.s12,
    height: { default: null, [media.phone]: "auto" },
  },
  barTitle: {
    position: "absolute",
    left: "50%",
    translate: "-50% 0",
    fontSize: text.label,
    lineHeight: leading.label,
    fontWeight: weight.strong,
  },
  pushRight: { marginInlineStart: "auto" },
  cardBox: {
    insetInline: space.s16,
    top: space.s4,
    bottom: space.s20,
  },
  cardAbs: { position: "absolute" },
  actionBar: {
    position: "relative",
    zIndex: layer.sticky,
    display: "flex",
    width: "100%",
    maxWidth: geometry.pageDefault,
    flexShrink: 0,
    alignItems: "stretch",
    gap: space.s10,
    backgroundColor: color.page,
    paddingInline: space.s16,
    paddingBottom: geometry.pagePadBottom,
  },
  grow: { flex: 1 },
  // ListRow's row look on the card's own square, ruled header.
  cardHead: {
    flexShrink: 0,
    borderRadius: 0,
    flexDirection: "column",
    gap: space.s2,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.line,
    paddingInline: space.s20,
    paddingBlock: space.s14,
  },
  doneAction: { marginTop: space.s8 },
  catchUpDeckStack: {
    isolation: "isolate",
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    backgroundColor: color.page,
  },
  catchUpDeckStack2: {
    display: "flex",
    width: "100%",
    maxWidth: geometry.pageDefault,
    flexDirection: "column",
    gap: space.s8,
    paddingInline: space.s16,
  },
  catchUpDeckRow: {
    position: "relative",
    display: "flex",
    width: "100%",
    maxWidth: geometry.pageDefault,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingInline: space.s16,
    paddingBottom: space.s16,
  },
  cardBodyTitle: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 1,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  cardBodyMuted: {
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.faint,
  },
  cardBodyBox: {
    minHeight: 0,
    flex: 1,
    touchAction: "pan-y",
    overflowY: "auto",
    paddingInline: space.s16,
    paddingBlock: space.s12,
  },
  cardBodyMuted2: {
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.faint,
  },
  cardBodyBox2: {
    flexShrink: 0,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderColor: color.line,
    padding: space.s10,
  },
  catchupWorkingRow: {
    marginTop: space.s8,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s4,
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.faint,
  },
  catchupWorkingText: {
    fontVariantNumeric: "tabular-nums",
  },
  caughtUpStack: {
    display: "flex",
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s12,
    paddingInline: space.s24,
    textAlign: "center",
  },
  caughtUpBox: {
    fontSize: text.glyphHero,
    lineHeight: leading.hero,
  },
  caughtUpTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  caughtUpMuted: {
    maxWidth: geometry.measureNarrow,
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.dim,
  },
});
