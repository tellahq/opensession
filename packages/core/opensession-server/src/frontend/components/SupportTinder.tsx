import * as stylex from "@stylexjs/stylex";
import {
  color,
  geometry,
  layer,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import { catchUpScale } from "../lib/pages.stylex";
import React, {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { AnimatePresence } from "motion/react";
import type { PlainThread, SupportThread } from "../lib/types";
import {
  fetchPlainThreadById,
  fetchSupportThreads,
  setPlainThreadSpamApi,
  setPlainThreadStatusApi,
  startPlainTriageApi,
} from "../lib/api";
import { PlainEntryRow, plainThreadUrl } from "./PlainThreadPanel";
import { useCurrentUser } from "./UserPicker";
import { Button } from "../ui/button";
import { DeckDone, DeckPeek, SwipeCard } from "../ui/swipe-deck";
import { dismissToast, toast, type ToastOptions } from "../ui/toast";
import { UNDO_MS, ageLabel, ageTone, shuffle } from "../lib/swipe-deck";
import { errorMessage } from "../lib/error-message";
import { InlineAlert } from "../ui/state";

/**
 * Support Tinder — the swipe deck for the Plain Todo queue, one ticket at
 * a time:
 *   swipe right / Skip  (→ or k) → leave it as-is (status untouched), next
 *   swipe left  / Spam  (← or s) → mark the customer spam (closes thread), next
 *   Session (e) → jump into the ticket's opensession session (reuses the live
 *                 triage session, or boots a fresh triage run if none exists)
 *   Done  (d) → mark the thread Done, next
 *   Plain (o) → open the thread in the Plain app
 *   Back  (b) → previous card · Esc → leave
 * Spam and Done land on the undo stack (z / header ↩ / toast). The deck is
 * shuffled per visit — random order beats the queue's
 * age order here, so old tickets don't wall off the fresh ones.
 */

type Action = "skip" | "spam" | "done";

/** One reversible deck action; `at` is the card's index, for jumping back. */
type UndoEntry =
  | { kind: "spam"; t: SupportThread; at: number }
  | { kind: "done"; t: SupportThread; at: number };

interface Props {
  /** Leave the deck (back / done). */
  onExit: () => void;
  /** Navigate into a session (the Session button resolves one over HTTP). */
  onOpenSession: (id: string) => void;
}

/** Plain thread priorities, as Plain's own UI names them. Filled, not drawn:
 *  the app's chips are a wash of their own tone (lib/plain-status.ts, the
 *  source chips), so an outlined one here read as a different family. */
const PRIORITY = new Map<
  number,
  { label: string; tone: "urgent" | "high" | "normal" | "low" }
>([
  [0, { label: "Urgent", tone: "urgent" }],
  [1, { label: "High", tone: "high" }],
  [2, { label: "Normal", tone: "normal" }],
  [3, { label: "Low", tone: "low" }],
]);

/** The deck's action row keeps a 44px touch target: it is the phone's only
 * path through the queue, and `lg` alone is 36px. */
export function SupportTinder({ onExit, onOpenSession }: Props) {
  const currentUser = useCurrentUser();

  // One fetch per visit; the deck is shuffled once and then frozen — acting
  // on cards never reorders the rest.
  const [deck, setDeck] = useState<SupportThread[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchSupportThreads()
      .then((threads) => {
        if (alive) setDeck(shuffle(threads));
      })
      .catch((e) => {
        if (alive) setError(e.message || String(e));
      });
    return () => {
      alive = false;
    };
  }, []);

  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<Action | null>(null);
  const toastId = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  // The busy flag, readable from long-lived closures (toast undo buttons).
  const busyRef = useRef(false);
  useLayoutEffect(() => {
    busyRef.current = busy;
  });
  // Undo stack, newest last. Lives in a ref so toast/keyboard closures always
  // see the current stack; the length mirror re-renders the header ↩ button.
  const historyRef = useRef<UndoEntry[]>([]);
  const [historyLen, setHistoryLen] = useState(0);
  function pushHistory(e: UndoEntry) {
    historyRef.current.push(e);
    setHistoryLen(historyRef.current.length);
  }

  const cards = deck || [];
  const card: SupportThread | undefined = cards[index];
  const done = deck !== null && index >= cards.length;
  const next = cards[index + 1];

  // The card shows the whole conversation, so timelines are fetched lazily —
  // current card + one ahead — and cached for the visit (back stays instant).
  const [timelines, setTimelines] = useState<
    Record<string, PlainThread | "error">
  >({});
  const fetching = useRef(new Set<string>());
  // Reads the live card objects through an effect event, so the trigger set
  // stays "which cards are in view + what is cached".
  const ensureTimelines = useEffectEvent(() => {
    let alive = true;
    for (const t of [card, next]) {
      if (!t || timelines[t.id] || fetching.current.has(t.id)) continue;
      fetching.current.add(t.id);
      fetchPlainThreadById(t.id)
        .then((thread) => {
          if (alive)
            setTimelines((prev) => ({ ...prev, [t.id]: thread || "error" }));
        })
        .catch(() => {
          if (alive) setTimelines((prev) => ({ ...prev, [t.id]: "error" }));
        });
    }
    return () => {
      alive = false;
    };
  });
  useEffect(() => {
    ensureTimelines();
  }, [card?.id, next?.id, timelines]);

  // A new card always starts at the top (the deck area is one normal scroll).
  const deckScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    deckScrollRef.current?.scrollTo(0, 0);
  }, [index]);

  function showToast(text: string, undo?: () => void) {
    if (toastId.current !== null) dismissToast(toastId.current);
    const options: ToastOptions = { duration: UNDO_MS };
    if (undo) {
      options.variant = "success";
      options.action = { label: "Undo", onClick: undo };
    }
    toastId.current = toast(text, options);
  }
  useEffect(
    () => () => {
      if (toastId.current !== null) dismissToast(toastId.current);
    },
    [],
  );

  function advance(action: Action) {
    setDir(action);
    setIndex((i) => i + 1);
  }

  function customerLabel(t: SupportThread): string {
    return t.customer.name || t.customer.email || "customer";
  }

  function skip() {
    if (!card) return;
    advance("skip");
  }

  function spam() {
    if (!card || busy) return;
    const target = card;
    const at = index;
    setBusy(true);
    setPlainThreadSpamApi(target.id, true, currentUser)
      .then(() => {
        setBusy(false);
        pushHistory({ kind: "spam", t: target, at });
        advance("spam");
        showToast(`Marked ${customerLabel(target)} as spam`, undoLast);
      })
      .catch((e) => {
        setBusy(false);
        showToast(`Spam failed: ${e.message}`);
      });
  }

  function markDone() {
    if (!card || busy) return;
    const target = card;
    const at = index;
    setBusy(true);
    setPlainThreadStatusApi(target.id, "done", { user: currentUser })
      .then(() => {
        setBusy(false);
        pushHistory({ kind: "done", t: target, at });
        advance("done");
        showToast(
          `Marked "${target.title || customerLabel(target)}" Done`,
          undoLast,
        );
      })
      .catch((e) => {
        setBusy(false);
        showToast(`Done failed: ${e.message}`);
      });
  }

  // Jump into the ticket's opensession session. The API reuses the newest
  // live session linked to the thread (instant) or boots a fresh triage run
  // (~15-60s) — keep the button in a visible in-progress state the whole way.
  // Navigating away leaves the deck; the ticket's status is untouched.
  const [opening, setOpening] = useState(false);
  function openSession() {
    if (!card || opening) return;
    const target = card;
    setOpening(true);
    startPlainTriageApi(target.id)
      .then((sessionId) => {
        setOpening(false);
        onOpenSession(sessionId);
      })
      .catch((e) => {
        setOpening(false);
        showToast(`Session failed: ${e.message}`);
      });
  }

  // Reverse the newest action on the stack and jump back to its card. Works
  // any time (z / header ↩ / the toast button) — not just while a toast shows.
  function undoLast() {
    if (busyRef.current) return;
    const entry = historyRef.current[historyRef.current.length - 1];
    if (!entry) return;
    const finish = (msg: string) => {
      historyRef.current.pop();
      setHistoryLen(historyRef.current.length);
      setBusy(false);
      setDir(null);
      setIndex(entry.at);
      showToast(msg);
    };
    const fail = (error: Parameters<typeof errorMessage>[0]) => {
      setBusy(false);
      showToast(`Undo failed: ${errorMessage(error, "unknown error")}`);
    };
    setBusy(true);
    if (entry.kind === "spam") {
      // Plain reopens the customer's threads itself on unmark.
      setPlainThreadSpamApi(entry.t.id, false, currentUser)
        .then(() => finish(`Unmarked ${customerLabel(entry.t)} as spam`))
        .catch(fail);
    } else {
      setPlainThreadStatusApi(entry.t.id, "todo", { user: currentUser })
        .then(() =>
          finish(`Back to Todo: ${entry.t.title || customerLabel(entry.t)}`),
        )
        .catch(fail);
    }
  }

  function back() {
    setDir(null);
    setIndex((i) => Math.max(0, i - 1));
  }

  // Keyboard: →/k skip, ←/s spam, e session, d done, o Plain, b back, z undo;
  // Esc leaves the deck.
  // The keymap reads the latest card and actions through an effect event, so
  // the listener subscribes once.
  const supportKeys = useEffectEvent(function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      return onExit();
    }
    const el = e.target instanceof HTMLElement ? e.target : null;
    if (
      el &&
      (el.tagName === "TEXTAREA" ||
        el.tagName === "INPUT" ||
        el.isContentEditable)
    )
      return;
    // Undo works even on the "Deck done" screen (no card left). Plain z,
    // and ⌘Z/^Z for muscle memory.
    if (e.key === "z") {
      e.preventDefault();
      return undoLast();
    }
    if (!card) return;
    if (e.key === "ArrowRight" || e.key === "k") {
      e.preventDefault();
      skip();
    } else if (e.key === "ArrowLeft" || e.key === "s") {
      e.preventDefault();
      spam();
    } else if (e.key === "e") {
      e.preventDefault();
      openSession();
    } else if (e.key === "d") {
      e.preventDefault();
      markDone();
    } else if (e.key === "o" || e.key === "p") {
      e.preventDefault();
      window.open(plainThreadUrl(card.id), "_blank", "noopener");
    } else if (e.key === "b") {
      e.preventDefault();
      back();
    }
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => supportKeys(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div {...stylex.props(styles.supportTinderStack)}>
      {/* Header: back + "N Left" counter, with the phone-only back chevron. */}
      <div {...stylex.props(styles.supportTinderRow)}>
        <span {...stylex.props(styles.phoneOnly)}>
          <Button
            variant="ghost"
            size="md"
            onClick={onExit}
            title="Back (Esc)"
            aria-label="Back"
            icon={
              <svg width="20" height="20" viewBox="0 0 16 16" fill="none">
                <path
                  d="M10 3.5 5.5 8l4.5 4.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            }
          />
        </span>
        <div {...stylex.props(styles.supportTinderBox)}>
          {deck === null
            ? "Support Tinder"
            : done
              ? "Queue clear"
              : `${cards.length - index} Left`}
        </div>
        {/* Pushed right: with the chevron hidden this is the row's only in-flow
				    child, and justify-between alone would pack it against the left. */}
        <Button
          variant="ghost"
          size="md"
          xstyle={styles.pushRight}
          onClick={undoLast}
          disabled={historyLen === 0 || busy}
          title="Undo last action (z)"
          aria-label="Undo last action"
          icon={
            <svg width="20" height="20" viewBox="0 0 16 16" fill="none">
              <path
                d="M6.5 3.5 3 7l3.5 3.5M3 7h6.75A3.25 3.25 0 0 1 13 10.25v.25"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          }
        />
      </div>

      {error ? (
        <div {...stylex.props(styles.supportTinderStack2)}>
          <InlineAlert appearance="plain">Couldn't load the queue</InlineAlert>
          <div {...stylex.props(styles.supportTinderMuted)}>{error}</div>
        </div>
      ) : deck === null ? (
        <div {...stylex.props(styles.supportTinderRow2)}>
          Dealing support tickets…
        </div>
      ) : done ? (
        <DeckDone
          emoji="🎉"
          title="Queue clear"
          message={
            index > 0
              ? `You went through ${index} ticket${index === 1 ? "" : "s"}.`
              : "No Todo tickets right now."
          }
          onExit={onExit}
        />
      ) : (
        /* The deck area scrolls like a normal page: the card is auto-height
				   (the full conversation, no inner scroll pane) and long threads
				   just flow past the fold. */
        <div ref={deckScrollRef} {...stylex.props(styles.supportTinderBox2)}>
          <div {...stylex.props(styles.deck)}>
            {/* Peek of the next card behind the top one, for depth. */}
            {next && (
              <DeckPeek className={stylex.props(styles.peek).className} />
            )}
            <AnimatePresence initial={false} custom={dir}>
              <TicketCard
                key={card!.id}
                thread={card!}
                timeline={timelines[card!.id]}
                custom={dir}
                onSkip={skip}
                onSpam={spam}
              />
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* Action bar (works without gestures). */}
      {deck !== null && !done && !error && (
        <div {...stylex.props(styles.actionBar)}>
          <Button
            variant="danger"
            size="xl"
            onClick={spam}
            disabled={busy}
            title="Mark customer as spam, closes the thread (← or s). Undo available."
          >
            Spam
          </Button>
          <Button
            size="xl"
            xstyle={styles.grow}
            onClick={markDone}
            disabled={busy}
            title="Mark this thread Done (d). Undo available."
          >
            Done
          </Button>
          <Button
            size="xl"
            xstyle={styles.grow}
            onClick={openSession}
            disabled={opening}
            title="Open the ticket's opensession session, starting triage if none exists (e)"
          >
            {opening ? "Opening…" : "Session"}
          </Button>
          <Button
            size="xl"
            xstyle={styles.grow}
            onClick={() =>
              card && window.open(plainThreadUrl(card.id), "_blank", "noopener")
            }
            title="Open in Plain (o)"
          >
            Plain
          </Button>
          <Button
            variant="success-strong"
            size="xl"
            xstyle={styles.grow}
            onClick={skip}
            title="Skip, leaving the ticket as-is (→ or k)"
          >
            Skip
          </Button>
        </div>
      )}
    </div>
  );
}

function TicketCard({
  thread,
  timeline,
  custom,
  onSkip,
  onSpam,
}: {
  thread: SupportThread;
  timeline: PlainThread | "error" | undefined;
  custom: Action | null;
  onSkip: () => void;
  onSpam: () => void;
}) {
  const prio =
    thread.priority != null ? PRIORITY.get(thread.priority) : undefined;

  return (
    // Exit flings left for spam/done (dealt with and gone), right for skip;
    // the card lives in normal flow, hence popOnExit.
    <SwipeCard
      className={stylex.props(styles.card).className}
      custom={custom}
      exitFor={(a) => (a === "spam" || a === "done" ? "left" : "right")}
      exitDistance={640}
      popOnExit
      stampLeft="Spam"
      stampRight="Skip"
      onSwipeLeft={onSpam}
      onSwipeRight={onSkip}
    >
      {/* Card head: customer, ages, priority, title. */}
      <div {...stylex.props(styles.ticketCardBox)}>
        <div {...stylex.props(styles.ticketCardRow)}>
          <span {...stylex.props(styles.ticketCardMuted)}>
            {thread.customer.name ||
              thread.customer.email ||
              "Unknown customer"}
          </span>
          {thread.customer.name && thread.customer.email && (
            <span {...stylex.props(styles.ticketCardText)}>
              {thread.customer.email}
            </span>
          )}
          {thread.createdAt && (
            <>
              <span>·</span>
              <span
                {...stylex.props(ageStyles[ageTone(thread.createdAt, 1, 4)])}
              >
                {ageLabel(thread.createdAt)} old
              </span>
            </>
          )}
          {prio && (
            <span {...stylex.props(styles.priority, priorityStyles[prio.tone])}>
              {prio.label}
            </span>
          )}
        </div>
        <div {...stylex.props(styles.ticketCardTitle)}>
          {thread.title || "(no subject)"}
        </div>
      </div>

      {/* Full-height conversation: every message renders, no inner scroll —
			    overflow flows into the deck's normal page scroll. */}
      <div {...stylex.props(styles.ticketCardStack)}>
        {timeline === undefined ? (
          thread.previewText ? (
            <div {...stylex.props(styles.ticketCardMuted2)}>
              {thread.previewText}
            </div>
          ) : (
            <div {...stylex.props(styles.ticketCardMuted3)}>
              Loading conversation…
            </div>
          )
        ) : timeline === "error" ? (
          <InlineAlert appearance="plain">
            Couldn't load the conversation. Open it in Plain.
          </InlineAlert>
        ) : timeline.entries.length === 0 ? (
          <div {...stylex.props(styles.ticketCardMuted3)}>
            No messages in this thread yet.
          </div>
        ) : (
          timeline.entries.map((e) => <PlainEntryRow key={e.id} entry={e} />)
        )}
      </div>
    </SwipeCard>
  );
}

const ageStyles = stylex.create({
  faint: { color: color.faint },
  green: { color: color.green },
  yellow: { color: color.yellow },
  red: { color: color.red },
});

const priorityStyles = stylex.create({
  urgent: { backgroundColor: color.redSoft, color: color.red },
  high: { backgroundColor: color.yellowSoft, color: color.yellow },
  normal: { backgroundColor: color.active, color: color.dim },
  low: { backgroundColor: color.active, color: color.faint },
});

const styles = stylex.create({
  phoneOnly: { display: { default: "none", [media.phone]: "contents" } },
  pushRight: { marginInlineStart: "auto" },
  deck: {
    position: "relative",
    marginInline: "auto",
    width: "100%",
    maxWidth: catchUpScale.deckColumn,
  },
  peek: { insetInline: 0, bottom: `-${space.s6}`, top: space.s12 },
  actionBar: {
    display: "flex",
    width: "100%",
    maxWidth: catchUpScale.deckColumn,
    alignItems: "stretch",
    gap: space.s10,
    paddingInline: space.s16,
    paddingBottom: geometry.pagePadBottom,
  },
  grow: { flex: 1 },
  card: { position: "relative", zIndex: layer.sticky, width: "100%" },
  priority: {
    flexShrink: 0,
    borderRadius: radius.pill,
    paddingInline: space.s8,
    paddingBlock: space.s2,
    fontSize: text.meta,
    fontWeight: weight.bold,
    letterSpacing: tracking.tight,
  },
  supportTinderStack: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    backgroundColor: color.page,
  },
  supportTinderRow: {
    position: "relative",
    display: "flex",
    width: "100%",
    alignItems: "center",
    justifyContent: "space-between",
    paddingInline: space.s16,
    paddingBlock: space.s12,
  },
  supportTinderBox: {
    position: "absolute",
    left: "50%",
    translate: "calc(50% * -1) 0",
    fontSize: text.label,
    lineHeight: leading.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  supportTinderStack2: {
    display: "flex",
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
    paddingInline: space.s24,
    textAlign: "center",
  },
  supportTinderMuted: {
    maxWidth: geometry.dialogSm,
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.dim,
  },
  supportTinderRow2: {
    display: "flex",
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.faint,
  },
  supportTinderBox2: {
    minHeight: 0,
    width: "100%",
    flex: 1,
    overflowY: "auto",
    paddingInline: space.s16,
    paddingBottom: space.s16,
  },
  ticketCardBox: {
    flexShrink: 0,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.divider,
    paddingInline: space.s20,
    paddingBlock: space.s14,
  },
  ticketCardRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.faint,
  },
  ticketCardMuted: {
    fontWeight: weight.strong,
    color: color.dim,
  },
  ticketCardText: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  ticketCardTitle: {
    marginTop: space.s4,
    fontSize: text.itemTitle,
    lineHeight: leading.snug,
    fontWeight: weight.strong,
    color: color.fg,
  },
  ticketCardStack: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
    paddingInline: space.s20,
    paddingBlock: space.s16,
  },
  ticketCardMuted2: {
    fontSize: text.label,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  ticketCardMuted3: {
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.faint,
    fontStyle: "italic",
  },
});
