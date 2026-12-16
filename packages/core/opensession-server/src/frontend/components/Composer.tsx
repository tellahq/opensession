import * as stylex from "@stylexjs/stylex";
import { popup } from "../ui/popup-styles";
import React, {
  startTransition,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  useShortcutKeys,
  useShortcutLabel,
} from "../hooks/useShortcutBindings";
import { splitAttachments, imageFilesFromPaste } from "../lib/images";
import { pickFiles } from "../lib/file-picker";
import {
  appendImageAttachmentComment,
  deleteImageAttachmentComment,
  parseImageAttachmentComments,
  rebaseImageAttachmentReferences,
  updateImageAttachmentComment,
} from "../lib/image-attachment-comment";
import {
  clearDraft,
  loadDraft,
  onDraftsChanged,
  saveDraft,
  type ComposerDraft,
} from "../lib/drafts";
import { appendDictation } from "../lib/dictation";
import { afterNextPaint } from "../lib/after-paint";
import { attachingLabel, isStaging } from "../lib/attachments";
import { useAttachmentUploads } from "../hooks/useAttachmentUploads";
import {
  composerHighlightHtml,
  composerMentionRanges,
  narrowMentionSpaces,
  widenMentionSpaces,
  needsComposerHighlight,
  paintPillHover,
  pillRectAt,
} from "../lib/composer-highlight";
import { insertPastedSessionId } from "../lib/session-url";
import {
  composerDisplayOffset,
  codeRanges,
  projectComposerSessions,
} from "../lib/composer-session-projection";
import { useSessionNameProjection } from "../hooks/useSessionNameProjection";
import { usePeople } from "../lib/people";
import { ImageThumbs } from "./ImageThumbs";
import type { ImageRegionAnnotation } from "../lib/media-lightbox";
import { FileChips } from "./FileChips";
import { QuoteContext } from "./QuoteContext";
import { PastedTextContext } from "./PastedTextContext";
import { ComposerContextChip } from "./ComposerContextChip";
import {
  composePastedText,
  createPastedTextAttachment,
  pastedTextFile,
  shouldAttachPastedTextAsFile,
  shouldCollapsePastedText,
} from "../lib/pasted-text";
import { useFileMentions } from "./useFileMentions";
import {
  IconArrowUp,
  IconReturn,
  IconPaperclip,
  IconChecklist,
  IconCrosshair,
  IconEye,
  IconNote,
  IconStopSquare,
  IconPencil,
  IconTrash,
  IconCall,
  IconVoice,
} from "./icons";
import { composerBoxStyles } from "../lib/composer-classes";
import { composerBox as boxGeometry } from "../lib/composer.stylex";
import { a11y } from "../ui/visually-hidden";
import { noAutofill } from "../lib/composer-autofill";
import {
  isBareTab,
  isDoubleTap,
  takesPrediction,
  type TapPoint,
} from "../lib/composer-prediction";
import { useComposerAutocomplete } from "../hooks/useComposerAutocomplete";
import { noteSurface } from "../lib/tinted-surface";
import {
  color,
  corner,
  font,
  geometry,
  layer,
  leading,
  media,
  motion as motionTokens,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { sendDisc } from "../ui/send-disc";
import { composer } from "../ui/composer-styles";
import { Tooltip } from "../ui/tooltip";
import { Button } from "../ui/button";
import { DraftTextarea } from "./composer/DraftTextarea";
import { Dot } from "../ui/status";
import { ContextMenu, Menu, MENU_ICON, MenuLabel } from "../ui/menu";
import {
  effectiveSendKey,
  insideOpenFence,
  isSendCombo,
  MOD_ENTER_GLYPH,
} from "../lib/send-key";
import { getSendKeyPref, onSendKeyChanged } from "../lib/send-key-pref";
import { useDefaultModelPreference } from "../hooks/useDefaultModelPreference";
import { fieldSizesItself, isApple } from "../lib/platform";
import { matchesShortcut } from "../lib/shortcuts";
import {
  getBusySendPrefs,
  onBusySendChanged,
  setBusySendPref,
  type BusySendPref,
} from "../lib/busy-send-pref";
import { useIsPhone } from "../hooks/useIsPhone";
import { useCalmLayout } from "../lib/calm-layout";
import { motion, AnimatePresence } from "motion/react";

import { ESC_STOP_WINDOW_MS } from "../lib/esc-stop-confirm";
import { composerMorph } from "../ui/motion";
import { shortModelLabel } from "./ModelEffortSelect";
import type {
  ComposerActions,
  ComposerConfig,
  ComposerSendOptions,
} from "../lib/composer-types";
import { composerRadius } from "../lib/composer-radius";
import {
  ComposerAddMenu,
  ComposerPressButton,
  StopConfirmModal,
  type ComposerMenu,
} from "./composer/ComposerControls";
import { ModelRow } from "./composer/ModelRow";
import { UsageBar } from "./composer/UsageBar";

const pulse = stylex.keyframes({ "50%": { opacity: 0.5 } });

/** The composer standing in a viewer's input band
 *  (`data-lightbox-composer-host`) while a media viewer is open. */
const LIGHTBOX_LIFT =
  ":is(html[data-lightbox-composer] [data-lightbox-composer-host] > *)";

const styles = stylex.create({
  calmBox: { paddingTop: space.s10, paddingBottom: space.s8 },
  /** The composer column: the session column plus the box's own inset. */
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.sessionColumnPadded,
    // An open media viewer keeps the session input (with its queue flaps)
    // above its scrim (lib/media-lightbox-gallery LIGHTBOX_COMPOSER_SELECTOR).
    position: { default: null, [LIGHTBOX_LIFT]: "relative" },
    zIndex: { default: null, [LIGHTBOX_LIFT]: layer.lightboxComposer },
  },
  /** A host's reply box (restAsPill) takes its host's width; the session
   *  column cap would centre it with a gap at each side. */
  columnFill: { maxWidth: "none" },
  /** Flaps folded out from behind the box, stacked as one panel (the seam
   *  between two of them is squared in ui/composer-flap). */
  flaps: { display: "flex", flexDirection: "column" },
  disabled: { opacity: boxGeometry.dimmed },
  /** The chips over the field: Ask, Team note, a quote, pasted text. */
  chips: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-start",
    columnGap: space.s4,
  },
  fieldWrap: { position: "relative" },
  /** In the resting pill the field sits between "+" and send. */
  fieldWrapMinimized: { order: 2, minWidth: 0, flex: "1 1 auto" },
  /** A host's pill (restAsPill) sits flush in its host's column, opening into
   *  the box in place, rather than floating in from the phone's edges. */
  pillFlush: { marginInline: space.s0 },
  /** ...and is a true capsule at every width, as the phone pill is: a
   *  squircle at a pill's radius flattens the ends into a slab. */
  pillRound: { ["cornerShape"]: "round" },
  /** A mirror behind the field: the code tint, the completion, the guess.
   *  It takes the field's own metrics (composer.field), so every glyph lands
   *  where the textarea puts it. */
  mirror: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    zIndex: 0,
    overflow: "hidden",
    overflowWrap: "break-word",
    whiteSpace: "pre-wrap",
    userSelect: "none",
  },
  /** A pill's wash reaches past its own box (base.css), so one at either end
   *  of a line would be cut off by the mirror. The padding pushes the clip
   *  edge out; the matching negative margin takes it back out of the content
   *  origin, and the width asks for the 12px back, since a negative margin
   *  does not grow an over-constrained absolute box. Without that the mirror
   *  wrapped a word early and painted text off the caret's line. */
  mirrorBleed: {
    marginInline: `calc(-1 * ${space.s6})`,
    width: `calc(100% + ${space.s12})`,
    paddingInline: space.s6,
  },
  mirrorInk: { color: color.fg },
  transparent: { color: color.transparent },
  faint: { color: color.faint },
  /** The guess: two lines on a phone, three on a desktop. */
  prediction: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    top: 0,
    zIndex: 0,
    overflowWrap: "break-word",
    color: color.faint,
    userSelect: "none",
    display: "-webkit-box",
    overflow: "hidden",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: { default: 3, [media.phone]: 2 },
  },
  /** The Tab key cap behind a guess. */
  tabKey: {
    marginLeft: space.s6,
    display: "inline-block",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    paddingInline: space.s6,
    verticalAlign: "middle",
    fontSize: text.meta,
    lineHeight: leading.box16,
    fontWeight: weight.medium,
    color: color.faint,
    fontFamily: "inherit",
  },
  /** The draft's own ink and placeholder. A neutral grey placeholder on a
   *  tinted surface reads cool and dirty against it, and it loses contrast
   *  on the note fill too. Warming the ink toward the surface fixes both;
   *  lightening it, the intuitive move, makes it dimmer as well as still
   *  cool. */
  textarea: {
    color: color.fg,
    "::placeholder": { color: color.faint },
    // Grows with the draft without a measure per key (see fitField).
    fieldSizing: "content",
  },
  textareaNote: { "::placeholder": { color: boxGeometry.placeholderNote } },
  /** With the mirror painting the styled draft, the field's own glyphs go
   *  transparent and only the caret stays visible. */
  textareaMirrored: {
    position: "relative",
    zIndex: 1,
    overflowWrap: "break-word",
    color: color.transparent,
    caretColor: color.fg,
  },
  /** The spare width before the mic: it holds the phone's "Double tap" hint
   *  and hides it where the row has too little left. */
  spacer: {
    containerType: "inline-size",
    display: "flex",
    minWidth: 0,
    flexShrink: 0,
    flexGrow: 1,
    flexBasis: space.s0,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  doubleTap: {
    pointerEvents: "none",
    fontSize: text.meta,
    fontWeight: weight.medium,
    whiteSpace: "nowrap",
    color: color.faint,
    display: { default: null, [boxGeometry.hintRoom]: "none" },
  },
  /** The "+" is a 40px target around a 22px glyph, so aligning its box with
   *  the composer's padding parks the ink 10px further in than the text
   *  above it. Pulled back out so the glyph sits about where the send circle
   *  does. The resting pill insets everything by 4px already. */
  addPull: { marginLeft: `calc(-1 * ${space.s6})` },
  callEnd: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
  disc: { position: "relative", display: "inline-flex", flexShrink: 0 },
  discStretch: { alignItems: "stretch" },
  /** The resting pill's order: "+", the field, the mic, stop, send. */
  order4: { order: 4 },
  order5: { order: 5 },
  /** Acknowledged: the press registered, the engine is winding down. Not
   *  `disabled`: pressing again re-sends the cancel. */
  stopping: { opacity: boxGeometry.dimmed },
  escArmed: { boxShadow: `0 0 0 ${stroke.double} ${tint.red40}` },
  /** The send button's right-click menu takes the wider menu floor. */
  menuWide: { minWidth: boxGeometry.menuWide },
  escHint: {
    marginTop: space.s6,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s6,
    textAlign: "center",
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.red,
  },
  pulse: {
    animationName: pulse,
    animationDuration: motionTokens.breath,
    animationTimingFunction: motionTokens.breathEase,
    animationIterationCount: "infinite",
  },
  escKey: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: tint.red34,
    backgroundColor: tint.red10,
    paddingInline: space.s4,
    paddingBlock: stroke.hairline,
    fontFamily: font.mono,
    fontSize: text.meta,
    lineHeight: leading.none,
    color: color.red,
  },
  hint: {
    marginTop: space.s6,
    textAlign: "center",
    fontSize: text.meta,
    color: color.faint,
    display: { default: null, [media.phone]: "none" },
  },
});
import { useUsageBarPref } from "../lib/usage-bar-pref";
import { VoiceAudioOptions } from "./composer/VoiceAudioSettings";
import type { VoiceInputControl } from "./VoiceInput";
import { VoiceControl } from "./composer/VoiceControl";

interface Props {
  /**
   * Controlled draft text. Omit it (with `onChange`) to let the Composer own
   * the draft internally: the parent then receives the text via `onSend` and
   * stops re-rendering on every keystroke (the CommentableDiff draft-text
   * lesson). In uncontrolled mode the draft clears when `onSend` returns true,
   * meaning the message was actually consumed.
   */
  value?: string;
  onChange?: (value: string) => void;
  /** Composer activity for the session's live typing indicator. `text` is
   * the current draft, which co-viewers may preview while it is active. */
  onTyping?: (active: boolean, text: string) => void;
  /** Reports when dictation owns the input so a host can coordinate nearby UI. */
  onDictationActive?: (active: boolean) => void;
  config: ComposerConfig;
  actions: ComposerActions;
  /** Content visually attached to the composer above the draft field. */
  attached?: React.ReactNode;
  /** Extra row for the "+" menu, below the built-in ones. Same shape as
   * `sendMenu`: render a menu row button (popup.item + popup.plainItem) and call `close()` when it
   * is picked. */
  menuExtra?: (context: { close: () => void }) => React.ReactNode;
  /** Optional action rendered inside the "+" menu, such as scheduling. */
  sendMenu?: (context: {
    text: string;
    disabled: boolean;
    onScheduled: () => void;
  }) => React.ReactNode;
}

/** Pins a field's parent at its current height until the returned release
 *  runs, so resetting the field to measure it cannot move anything around it. */
function holdParentHeight(el: HTMLElement) {
  const parent = el.parentElement;
  if (!parent) return null;
  parent.style.minHeight = `${parent.offsetHeight}px`;
  return () => {
    parent.style.minHeight = "";
  };
}

/**
 * Shared session composer (Claude/Codex-style): rounded container with an
 * auto-growing textarea and a bottom toolbar carrying compact model/effort pills,
 * a Goal target, a "+" add menu and the send button. Enter sends, Shift+Enter
 * newlines. With `mentionFetch`, typing "@" opens a file-path autocomplete.
 */
export function Composer({
  value,
  onChange,
  onTyping,
  onDictationActive,
  config: {
    draftKey,
    placeholder,
    restAsPill = false,
    prediction,
    complete,
    disabled,
    sendDisabled,
    sendTitle,
    busy,
    stopping,
    stopRequest,
    escStopRequest,
    models,
    defaultModel,
    model,
    modelDisabled,
    modelPillDisabled,
    modelTitle,
    effort,
    autoFallback,
    speed,
    accounts,
    accountId,
    goal,
    pstackMode,
    usage,
    prefill,
    hint,
    attachmentShortcutActive,
    autoFocus,
    textareaRef: externalRef,
    images,
    files,
    staging,
    quote,
    noteMode,
    askMode,
    askExitPending,
    call,
  },
  actions: {
    onSend,
    onStop,
    onModelChange,
    onEffortChange,
    onAutoFallbackChange,
    onSpeedChange,
    onAccountChange,
    onSetGoal,
    onPstackModeChange,
    onImagesChange,
    onFilesChange,
    onAddAttachments,
    onRemovePendingImage,
    onRemovePendingFile,
    onQuoteClear,
    mentionFetch,
    paletteFetch,
    skillsFetch,
    onNoteModeChange,
    onAskModeExit,
    onToggleCall,
    onMoveToNewTab,
    onMoveToNewWorkspace,
  },
  menuExtra,
  attached,
  sendMenu,
}: Props) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = externalRef ?? internalRef;
  const toolbarRef = useRef<HTMLDivElement>(null);
  const voiceControlRef = useRef<VoiceInputControl>(null);
  // Uncontrolled mode (no `value` prop): the draft lives here so keystrokes
  // re-render only the Composer, not the whole parent view. With a `draftKey`
  // it seeds from — and mirrors into — the draft store, so navigating away
  // and back doesn't lose typed work.
  const [innerValue, setInnerValue] = useState(() =>
    draftKey ? loadDraft(draftKey).text : "",
  );
  const [pastedTexts, setPastedTexts] = useState(() =>
    draftKey ? loadDraft(draftKey).pastedTexts : [],
  );
  const localUploads = useAttachmentUploads();
  const activeStaging = staging ?? localUploads.staging;
  const isPhone = useIsPhone();
  const calm = useCalmLayout();
  const attachChord = useShortcutLabel("composer-attach");
  const noteChord = useShortcutLabel("composer-note");
  const stopKeys = useShortcutKeys("run-stop");
  const effortUpLabel = useShortcutLabel("effort-up");
  const effortDownLabel = useShortcutLabel("effort-down");
  // "Send messages with" preference (Settings → Preferences): Enter or ⌘/Ctrl+Enter.
  // The stored answer is for real keyboards; a touch client resolves to
  // ⌘/Ctrl+Enter so its return key stays a newline (see effectiveSendKey).
  const [storedSendKey, setStoredSendKey] = useState(getSendKeyPref);
  useEffect(
    () => onSendKeyChanged(() => setStoredSendKey(getSendKeyPref())),
    [],
  );
  const sendKey = effectiveSendKey(storedSendKey);
  // The preference applies only to new sessions; this session's model remains
  // the value selected in the same menu.
  const {
    preferredDefaultModel,
    preferredDefaultEffort,
    setPreferredDefaultModel,
  } = useDefaultModelPreference();
  // Follow-up behavior preferences (Settings → Preferences): what each send
  // gesture — plain Enter/the send button vs ⌘/Ctrl+Enter — does while the
  // run is busy. Both configurable; defaults queue/steer.
  const [busySendPrefs, setBusySendPrefsState] = useState(getBusySendPrefs);
  useEffect(
    () => onBusySendChanged(() => setBusySendPrefsState(getBusySendPrefs())),
    [],
  );
  const [sendModifierHeld, setSendModifierHeld] = useState(false);
  useEffect(() => {
    const syncModifier = (e: KeyboardEvent) =>
      setSendModifierHeld(e.metaKey || e.ctrlKey);
    const clearModifier = () => setSendModifierHeld(false);
    window.addEventListener("keydown", syncModifier);
    window.addEventListener("keyup", syncModifier);
    window.addEventListener("blur", clearModifier);
    return () => {
      window.removeEventListener("keydown", syncModifier);
      window.removeEventListener("keyup", syncModifier);
      window.removeEventListener("blur", clearModifier);
    };
  }, []);
  const isControlled = value !== undefined;
  const text = isControlled ? value : innerValue;
  const setStateText = isControlled ? (onChange ?? (() => {})) : setInnerValue;
  // A keystroke reaches React state only after the browser has painted it
  // (see the field's onChange), so the key never waits on a render of this
  // whole composer. Until that render lands, `typedDraft` holds the draft the
  // field already shows; `deferTyping` marks the writes that come from typing.
  const typedDraft = useRef<string | null>(null);
  const deferTyping = useRef(false);
  const typedCommit = useRef<(() => void) | null>(null);
  const setText = (next: string) => {
    if (!deferTyping.current) {
      // Any other write replaces the draft outright, typed keys and all.
      typedCommit.current?.();
      typedCommit.current = null;
      typedDraft.current = null;
      setStateText(next);
      return;
    }
    typedDraft.current = next;
    // One commit per frame, however many keys it holds. It is a transition,
    // so a key that arrives while it renders is not held up by it either.
    if (typedCommit.current) return;
    typedCommit.current = afterNextPaint(() => {
      typedCommit.current = null;
      const pending = typedDraft.current;
      if (pending !== null) startTransition(() => setStateText(pending));
    });
  };
  // The lightbox is hosted above the composer and keeps the callback from the
  // moment it opened. Keep its draft source current across several Shift+Enter
  // comments without making the global viewer own composer state.
  const textRef = useRef(text);
  useLayoutEffect(() => {
    textRef.current = text;
    if (typedDraft.current === text) typedDraft.current = null;
  }, [text]);
  const commits = useRef(0);
  useLayoutEffect(() => {
    commits.current++;
  });
  /** Commit a typed draft that has not rendered yet. Every handler here reads
   *  the draft from its render, so anything that acts on it (the next key, a
   *  click in the field, a send) catches React up first. A no-op almost
   *  always: the commit lands a frame after the key. */
  function flushTyping() {
    const pending = typedDraft.current;
    if (pending === null) return;
    typedCommit.current?.();
    typedCommit.current = null;
    const before = commits.current;
    flushSync(() => setStateText(pending));
    // React refuses a flush from inside its own commit and only queues it.
    // Until that render lands the key is still owed, to the unmount save
    // below if nothing else.
    if (commits.current !== before) typedDraft.current = null;
  }
  // Native listeners on the field itself run before React's handlers for the
  // same event, which then read the caught-up draft. `beforeinput` comes
  // before the browser applies an edit, so no edit ever lands on a draft React
  // has not seen (a soft keyboard, IME and dictation send no keydown).
  const flushOnFieldEvent = useEffectEvent(() => flushTyping());
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const events = [
      "keydown",
      "beforeinput",
      "compositionstart",
      "mousedown",
      "touchstart",
      "copy",
      "cut",
      "paste",
    ];
    const flush = () => flushOnFieldEvent();
    for (const type of events)
      el.addEventListener(type, flush, { passive: true });
    return () => {
      for (const type of events) el.removeEventListener(type, flush);
    };
  }, [textareaRef]);
  // Leaving in the frame after a key (a shortcut, a route change) would drop
  // it: the draft store is written from state, which never got it.
  const keepTypedOnUnmount = useEffectEvent(() => {
    typedCommit.current?.();
    typedCommit.current = null;
    const pending = typedDraft.current;
    if (pending !== null && !isControlled && draftKey)
      saveDraft(draftKey, { text: pending, pastedTexts });
  });
  useEffect(() => () => keepTypedOnUnmount(), []);
  // A session reference in the draft is stored as its id and shown as that
  // session's name (hooks/useSessionNameProjection.ts): the field renders
  // `displayText`, while the draft, the send and the clipboard keep the id.
  const sessionNames = useSessionNameProjection({ text, setText, textareaRef });
  const displayText = sessionNames.displayText;
  const setDisplayText = sessionNames.setDisplayText;
  useEffect(() => {
    if (!isControlled && draftKey) {
      saveDraft(draftKey, { text: innerValue, pastedTexts });
    }
  }, [isControlled, draftKey, innerValue, pastedTexts]);
  // A draft can also arrive from elsewhere: typed on the phone, or sent there
  // and cleared. Take it while the field is unfocused, so text can appear (or
  // go) under someone who is not looking, but never under their cursor.
  const pendingRemoteText = useRef<string | null>(null);
  useEffect(() => {
    if (isControlled || !draftKey) return;
    return onDraftsChanged(() => {
      const stored = loadDraft(draftKey).text;
      if (document.activeElement === textareaRef.current) {
        pendingRemoteText.current = stored;
        return;
      }
      pendingRemoteText.current = null;
      setInnerValue((current) => (current === stored ? current : stored));
    });
  }, [isControlled, draftKey, textareaRef]);
  // One-shot prefill (see the prop doc): each new seq folds the given text
  // into the draft and focuses the field for immediate editing. The fold
  // itself reads the latest draft through an effect event, so the trigger
  // stays just the prefill sequence.
  const prefillSeqRef = useRef(0);
  const applyPrefill = useEffectEvent(() => {
    if (!prefill || prefill.seq === prefillSeqRef.current) return;
    prefillSeqRef.current = prefill.seq;
    const next =
      !prefill.replace && text.trim()
        ? `${text.replace(/\s+$/, "")}\n${prefill.text}`
        : prefill.text;
    // A message taken back with its pastes gets them back as chips.
    const nextPasted = prefill.pastedTexts?.length
      ? [
          ...(prefill.replace ? [] : pastedTexts),
          ...prefill.pastedTexts.map(createPastedTextAttachment),
        ]
      : pastedTexts;
    // Persist the handoff before React commits it. Restoring queued attachments
    // can emit a draft-store change in the same pass; if the store still holds
    // the old empty text, that event otherwise erases the restored message.
    if (!isControlled && draftKey) {
      saveDraft(draftKey, { text: next, pastedTexts: nextPasted });
    }
    if (nextPasted !== pastedTexts) setPastedTexts(nextPasted);
    setText(next);
    queueMicrotask(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const at = composerDisplayOffset(
          projectComposerSessions(next),
          next.length,
        );
        el.selectionStart = el.selectionEnd = at;
      }
    });
  });
  useEffect(() => {
    applyPrefill();
  }, [prefill]);
  // Fire a send handler with the current draft; in uncontrolled mode a `true`
  // return means "consumed" — clear the draft (falsy keeps it, e.g. offline).
  function fireSend(
    handler: (
      t: string,
      opts?: ComposerSendOptions,
    ) => boolean | void | Promise<boolean | void>,
    opts?: { steer?: boolean },
    /** A draft that has not reached state yet, which is what the dictation
     *  bar's ↑ sends: the transcript and the send land in one gesture, and
     *  the `setDisplayText` beside it has not committed. */
    overrideText?: string,
  ) {
    // A send can come from outside the field (the send button, the dictation
    // bar), so this render's `text` may be a key behind what the field shows.
    flushTyping();
    const sentPastedIds = new Set(
      pastedTexts.map((attachment) => attachment.id),
    );
    const consume = () => {
      onTyping?.(false, "");
      if (!isControlled) {
        // Clear the store before React commits the empty field. On iOS the send
        // button can blur the textarea first; a pending remote draft would then
        // see the old stored value and restore the message that just sent.
        if (draftKey) clearDraft(draftKey);
        setInnerValue("");
      }
      setPastedTexts((current) =>
        current.filter((attachment) => !sentPastedIds.has(attachment.id)),
      );
    };
    // The chips travel beside the text, never inside it: the handler decides
    // whether they ride the prompt as `pastedTexts` or fold into a note.
    const sendOptions: ComposerSendOptions = { ...opts };
    if (pastedTexts.length)
      sendOptions.pastedTexts = pastedTexts.map(
        (attachment) => attachment.text,
      );
    const draftAtSend = textRef.current;
    const sentText = overrideText ?? draftAtSend;
    const consumed = handler(sentText, sendOptions);
    if (consumed instanceof Promise) {
      // The handler answers later; the draft may have moved on by then.
      // Clear only what was sent: a field the user has since retyped keeps
      // its new text. (The dictation override commits to state after this
      // call, so the field may legitimately hold either snapshot.)
      void consumed.then((result) => {
        if (result !== true) return;
        flushTyping();
        const now = textRef.current;
        if (isControlled || now === draftAtSend || now === sentText) consume();
        else
          setPastedTexts((current) =>
            current.filter((attachment) => !sentPastedIds.has(attachment.id)),
          );
      });
    } else if (consumed === true) {
      consume();
    }
  }
  const pastedBlocks = pastedTexts.map((attachment) => attachment.text);
  // One string for the surfaces that take no attachments (the scheduled
  // message preview) and for the parent's emptiness check.
  const outgoingText = composePastedText(text, pastedBlocks);
  /** Whether a given draft may be sent right now. The dictation bar asks about
   *  a draft it is about to write, so the question takes the text. */
  const sendBlockedFor = (draft: string) =>
    !!(
      (sendDisabled instanceof Function
        ? sendDisabled(composePastedText(draft, pastedBlocks))
        : sendDisabled) || isStaging(activeStaging)
    );
  const isSendDisabled = sendBlockedFor(text);
  const imgs = images || [];
  const fls = files || [];
  // The draft is the source of truth for annotation dots. Editing or deleting
  // their plain-text references directly therefore updates the next preview.
  const imageComments = parseImageAttachmentComments(text);
  // Notes accept images but not arbitrary files: images remain team-visible,
  // while files are agent-readable workspace context and belong to prompts.
  const canAttachImages = !!onImagesChange;
  const canAttachFiles = !noteMode && !!onFilesChange;
  const canAttach = canAttachImages || canAttachFiles;

  async function addFiles(picked: FileList | File[]) {
    if (!canAttach) return;
    if (onAddAttachments) {
      await onAddAttachments(picked);
      return;
    }
    const selected = Array.from(picked);
    const noteImageTypes = new Set([
      "image/png",
      "image/jpeg",
      "image/gif",
      "image/webp",
    ]);
    const allowed = (file: File) =>
      file.type.startsWith("image/") &&
      (!noteMode || noteImageTypes.has(file.type));
    const disallowed = canAttachFiles
      ? []
      : selected.filter((file) => !allowed(file));
    const accepted = canAttachFiles ? selected : selected.filter(allowed);
    const results = await localUploads.upload(
      accepted,
      (file, signal, onProgress) =>
        splitAttachments([file], signal, onProgress),
    );
    const newImgs = results.flatMap((result) => result.images);
    const newFls = results.flatMap((result) => result.files);
    // Images ride the vision channel; other files need a dedicated file channel
    // (if the parent only wired images, non-image files are simply ignored).
    if (newImgs.length) onImagesChange?.([...imgs, ...newImgs]);
    if (newFls.length && canAttachFiles) onFilesChange?.([...fls, ...newFls]);
    // Fail loudly rather than dropping oversized/failed uploads silently.
    const failures = [
      ...results.flatMap((result) => result.rejected),
      ...disallowed.map((file) =>
        noteMode
          ? `${file.name} (notes accept PNG, JPEG, GIF, or WebP images)`
          : `${file.name} (only images are supported)`,
      ),
    ];
    if (failures.length) alert(`Couldn't attach:\n${failures.join("\n")}`);
  }

  // A note takes only the image types the team feed renders; a composer
  // without a file channel takes images only.
  function pickAttachments() {
    void pickFiles(
      canAttachFiles
        ? {}
        : {
            accept: noteMode
              ? "image/png,image/jpeg,image/gif,image/webp"
              : "image/*",
          },
    ).then((files) => {
      if (files.length) void addFiles(files);
    });
  }

  // The window-level chord reads the latest accept rules without
  // re-subscribing.
  const pickFromChord = useEffectEvent(() => pickAttachments());
  useEffect(() => {
    if (!attachmentShortcutActive || !canAttach) return;
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
        !matchesShortcut(e, "composer-attach")
      )
        return;
      e.preventDefault();
      pickFromChord();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [attachmentShortcutActive, canAttach]);
  // Whether the "+" has anything to show. Images keep the attachment row
  // available in note mode, while the mode row remains the way back out.
  const hasAddMenu =
    canAttach ||
    !!onSetGoal ||
    !!onNoteModeChange ||
    !!onPstackModeChange ||
    !!menuExtra ||
    !!sendMenu ||
    !!onMoveToNewTab ||
    !!onMoveToNewWorkspace;

  // Phones get a ChatGPT-style resting state: while the field is empty and
  // unfocused, the composer collapses to a single-row pill ("+ · placeholder ·
  // mic · send"), hiding the model/effort/goal chips. Note mode keeps this
  // compact yellow state too; focusing the field reveals its context chip.
  // Focusing the field or adding content expands it to the full toolbar.
  // The open model menu also holds it expanded: the portaled popup takes focus
  // (blurring the textarea), and collapsing would unmount the pill trigger and
  // slam the menu shut mid-interaction.
  const [focused, setFocused] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [dictating, setDictating] = useState(false);
  const hasAttached = !!attached;
  // What a send would carry. The attached rows above the field (a live call's
  // status, queued messages) hold the composer open but are not a draft.
  const hasDraft =
    !!text.trim() ||
    imgs.length > 0 ||
    fls.length > 0 ||
    isStaging(activeStaging) ||
    pastedTexts.length > 0 ||
    !!quote;
  const hasContent = hasDraft || hasAttached;
  // Dictation keeps the field in view: the transcript lands in it.
  // A host can ask for the pill at every width (restAsPill).
  const rests = isPhone || restAsPill;
  const minimized =
    rests && !focused && !hasContent && !modelMenuOpen && !dictating;
  // The usage bar rides the top of the flap stack while it is switched on and
  // the conversation has reported usage. It is not content: it never holds the
  // phone composer open, and the resting pill has no room for it.
  const usageBarOn = useUsageBarPref();
  const usageBar =
    usageBarOn && usage && usage.turns > 0 && !minimized ? (
      <UsageBar
        usage={usage}
        models={models}
        model={model}
        defaultModel={defaultModel}
        accounts={accounts}
        accountId={accountId}
      />
    ) : null;
  const flaps = usageBar || attached;
  // A predicted next message stands in for the placeholder only where the
  // placeholder is the generic prompt: a team note or a quote has its own.
  const shownPrediction =
    prediction && !text && !noteMode && !quote && !disabled && !minimized
      ? prediction
      : null;
  // Typing autocomplete: faint text after the caret, taken like a prediction.
  const autocomplete = useComposerAutocomplete({
    complete,
    text,
    enabled: focused && !noteMode && !disabled && !minimized,
    textareaRef,
  });
  const ghost = autocomplete.ghost;
  const ghostRef = useRef<HTMLDivElement>(null);
  const predictionRef = useRef<HTMLDivElement>(null);
  const ghostTextRef = useRef<HTMLSpanElement>(null);
  const lastTap = useRef<TapPoint | null>(null);
  // Types a prediction or a completion in at the end of the draft. It never
  // sends: the person reads it, changes it or not, and sends. It goes through
  // the field's own editing (as a pasted session link does, lib/session-url)
  // so the normal input path sees it and one undo takes it back out.
  const takeSuggestion = (insert: string) => {
    autocomplete.taken();
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.selectionStart = el.selectionEnd = el.value.length;
    if (document.execCommand("insertText", false, insert)) return;
    el.setRangeText(insert, el.value.length, el.value.length, "end");
    el.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        data: insert,
        inputType: "insertText",
      }),
    );
  };
  // Touch has no Tab key: a double tap on the field takes the prediction, and
  // one on the faint completion takes that.
  const handleTouchEnd = (e: React.TouchEvent<HTMLTextAreaElement>) => {
    const touch = e.changedTouches[0];
    if (!touch) return;
    const tap = { t: e.timeStamp, x: touch.clientX, y: touch.clientY };
    if (!isDoubleTap(lastTap.current, tap)) {
      lastTap.current = tap;
      return;
    }
    lastTap.current = null;
    if (shownPrediction && !text.trim()) {
      e.preventDefault();
      takeSuggestion(shownPrediction);
      return;
    }
    const rects = ghost ? ghostTextRef.current?.getClientRects() : undefined;
    const onGhost = [...(rects ?? [])].some(
      (r) =>
        tap.x >= r.left - 16 &&
        tap.x <= r.right + 16 &&
        tap.y >= r.top - 12 &&
        tap.y <= r.bottom + 12,
    );
    if (ghost && onGhost) {
      e.preventDefault();
      takeSuggestion(ghost);
    }
  };
  // Placement for the "+" (a PaletteIconButton): pulled out to the box's
  // padding, except in the resting pill.
  const addButtonClass = minimized
    ? undefined
    : stylex.props(styles.addPull).className;
  const showSend = !busy || hasContent;
  const callActive = !!call?.active;
  // The empty send circle doubles as the voice chat control: it starts a
  // call, and while one is live it hangs up. Dictation needs the send circle.
  const voiceChat =
    !!onToggleCall && !hasDraft && !dictating && !busy && !callActive;
  const callEnd = !!onToggleCall && callActive && !hasDraft && !dictating;
  // A phone row has no room for the live pill beside + and the model pill,
  // so while dictating it is only the pill and send.
  const phoneDictating = isPhone && dictating;
  const sendVisible = dictating || (showSend && !voiceChat && !callEnd);
  function handleDictationActive(active: boolean) {
    setDictating(active);
    onDictationActive?.(active);
  }
  // Whether the send button/plain send steers right now: each gesture has its
  // own configured busy action — Enter/button uses the "enter" pref, holding
  // ⌘/Ctrl switches to the "mod" pref. (With ⌘/Ctrl+Enter as the send key the
  // modifier is held on every send, so it's one gesture — the "enter"
  // follow-up pref rules and the mod pref is moot.)
  const entSteer = busySendPrefs.enter === "steer";
  const modSteer = busySendPrefs.mod === "steer";
  const modifierPicks = sendKey === "enter";
  // Notes bypass the busy queue/steer machinery entirely — they post straight
  // to the team whether or not a turn is running.
  const steerSend =
    !noteMode &&
    !!busy &&
    (modifierPicks && sendModifierHeld ? modSteer : entSteer);
  // Picking a busy action from the send button's menu hands the OTHER one to
  // ⌘/Ctrl+Enter, so both actions always keep a key and each row shows exactly
  // one — with both prefs on the same action there is no way to reach the other
  // from the keyboard at all. Settings → Preferences still sets the two
  // gestures independently for anyone who wants them to agree.
  const pickBusySend = (pref: BusySendPref) => {
    setBusySendPref("enter", pref);
    if (modifierPicks)
      setBusySendPref("mod", pref === "queue" ? "steer" : "queue");
  };
  // Which keys land on each busy action right now, for that menu: the send key
  // runs the "enter" pref, and — when the modifier is free to pick (i.e. the
  // send key is plain Enter) — ⌘/Ctrl+Enter runs the "mod" pref. Both land on
  // one row when the two prefs agree.
  const busySendKeys = (pref: BusySendPref) =>
    [
      busySendPrefs.enter === pref &&
        (sendKey === "enter" ? "↩" : MOD_ENTER_GLYPH),
      modifierPicks && busySendPrefs.mod === pref && MOD_ENTER_GLYPH,
    ]
      .filter(Boolean)
      .join("  ");
  // The send key as keycaps for the button's tooltip. It is a preference
  // rather than a registry chord — Settings → Preferences owns which key
  // sends — so the caps come from lib/send-key, not from shortcutKeys.
  const sendKeyCaps =
    sendKey === "mod-enter" ? [MOD_ENTER_GLYPH] : [isApple ? "↵" : "Enter"];

  // ⌘. asked to stop the run and is waiting on an answer. A turn that
  // finishes on its own while the question is up leaves nothing to stop, so
  // the dialog goes away with it rather than stopping the NEXT turn.
  const [stopConfirm, setStopConfirm] = useState(false);
  const busyRef = useRef(busy);
  useLayoutEffect(() => {
    busyRef.current = busy;
  });
  // The first Escape during a run only arms the stop; a second Escape within
  // ESC_STOP_WINDOW_MS stops the turn. The pending timer is the armed state. A
  // turn that ends on its own disarms it, so a late Escape never stops the
  // NEXT turn.
  const [escArmed, setEscArmed] = useState(false);
  const escArmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function disarmEsc() {
    if (escArmTimer.current) clearTimeout(escArmTimer.current);
    escArmTimer.current = null;
    setEscArmed(false);
  }
  function handleEscStopPress() {
    if (!busy || !onStop || disabled) return;
    if (escArmTimer.current) {
      disarmEsc();
      onStop();
      return;
    }
    setEscArmed(true);
    escArmTimer.current = setTimeout(disarmEsc, ESC_STOP_WINDOW_MS);
  }
  useEffect(() => () => disarmEsc(), []);
  useEffect(() => {
    if (!busy) {
      setStopConfirm(false);
      disarmEsc();
    }
  }, [busy]);
  /** Raise the question. Deferred a microtask so the dialog mounts AFTER the
   *  keystroke that asked for it has finished dispatching: Base UI's dismissal
   *  listener would otherwise consume its own opener. */
  function requestStop() {
    queueMicrotask(() => {
      if (busyRef.current) setStopConfirm(true);
    });
  }
  // The same question, asked from outside (SessionViewer's ⌘. listener, which
  // reaches the reader who is in the transcript rather than the composer).
  // Seeded from the incoming value so a remount — the tab-bar + gives the
  // composer a fresh key — never reads as a fresh request.
  const lastStopRequest = useRef(stopRequest ?? 0);
  useEffect(() => {
    const asked = stopRequest ?? 0;
    if (asked === lastStopRequest.current) return;
    lastStopRequest.current = asked;
    if (busy && onStop && !disabled) requestStop();
  }, [stopRequest, busy, onStop, disabled]);
  const lastEscStopRequest = useRef(escStopRequest ?? 0);
  useEffect(() => {
    const asked = escStopRequest ?? 0;
    if (asked === lastEscStopRequest.current) return;
    lastEscStopRequest.current = asked;
    if (!busy || !onStop || disabled) return;
    if (escArmTimer.current) {
      clearTimeout(escArmTimer.current);
      escArmTimer.current = null;
      setEscArmed(false);
      onStop();
      return;
    }
    setEscArmed(true);
    escArmTimer.current = setTimeout(() => {
      escArmTimer.current = null;
      setEscArmed(false);
    }, ESC_STOP_WINDOW_MS);
  }, [escStopRequest, busy, onStop, disabled]);

  // Which toolbar popover is open ("add" menu or "goal" editor). Closed on an
  // outside click or after an action.
  const [menu, setMenu] = useState<ComposerMenu>(null);
  useEffect(() => {
    // The goal editor is a portaled Base UI dialog — it dismisses itself
    // (backdrop / Escape) and lives outside .composer-pop-wrap, so this
    // handler would wrongly close it on any click inside it. Only the anchored
    // "add" menu needs outside-click dismissal here.
    if (menu !== "add") return;
    // Dismiss on a tap/click outside the popover. iOS doesn't reliably fire
    // `mousedown` on non-interactive elements, so listen for `touchstart` too —
    // otherwise the menu gets stuck open on mobile.
    function onDown(e: Event) {
      if (
        !(e.target instanceof Element) ||
        !e.target.closest(".composer-pop-wrap")
      )
        setMenu(null);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [menu]);

  // iOS focus-preserving taps: a tap's default continuation (touchend →
  // synthesized mousedown → textarea blur → keyboard dismiss → click) makes
  // toolbar taps close the keyboard and, on an empty draft, collapse the
  // composer mid-tap. Cancelling pointerdown does NOT stop that on iOS — the
  // only reliable point is touchend itself. ComposerPressButton fires the
  // action there and cancels mouse synthesis; mouse and pen still use click.
  function attachFilesFromMenu() {
    setMenu(null);
    pickAttachments();
  }
  function mentionFileFromMenu() {
    setMenu(null);
    startMention();
  }
  // Empties the field the way a send does, then hands the whole draft to the
  // host, so the message lives in one place only. Clearing comes first: the
  // host may navigate away synchronously and unmount this composer.
  function moveDraftFromMenu(handoff: (draft: ComposerDraft) => void) {
    setMenu(null);
    flushTyping();
    const draft: ComposerDraft = {
      text: textRef.current,
      images: imgs,
      files: fls,
      pastedTexts,
    };
    onTyping?.(false, "");
    if (!isControlled) {
      if (draftKey) clearDraft(draftKey);
      setInnerValue("");
    }
    setPastedTexts([]);
    onImagesChange?.([]);
    onFilesChange?.([]);
    handoff(draft);
  }

  // "@"-mention file autocomplete (shared with the New-session prompt field).
  const {
    inputWrapRef: mentionInputWrapRef,
    popup: mentionPopup,
    inputProps: mentionInputProps,
    sync: syncMentions,
    handleKeyDown: handleMentionKeyDown,
    close: closeMentions,
  } = useFileMentions({
    value: displayText,
    onChange: setDisplayText,
    textareaRef,
    mentionFetch,
    paletteFetch,
    skillsFetch,
    actions: [
      ...(canAttach
        ? [
            {
              id: "add-files",
              label: "Add files and folders",
              description: "Attach context to this message",
              keywords: ["upload", "attach"],
              icon: <IconPaperclip size={20} />,
              run: () => pickAttachments(),
            },
          ]
        : []),
      ...(onSetGoal
        ? [
            {
              id: "session-goal",
              label: goal ? "Edit session goal" : "Set session goal",
              description: "Guide every prompt in this session",
              keywords: ["target", "objective"],
              icon: <IconCrosshair size={20} />,
              run: () => setMenu("goal"),
            },
          ]
        : []),
      ...(onPstackModeChange
        ? [
            {
              id: "pstack-mode",
              label: pstackMode
                ? "Turn off pstack mode"
                : "Turn on pstack mode",
              description: pstackMode
                ? "Stop loading the pstack playbooks and skills"
                : "Load the pstack playbooks and skills for every turn",
              keywords: ["pstack", "poteto", "playbook", "rigorous"],
              icon: <IconChecklist size={20} />,
              run: () => onPstackModeChange(!pstackMode),
            },
          ]
        : []),
      ...(onNoteModeChange
        ? [
            {
              id: "team-note",
              label: noteMode ? "Back to prompting" : "Write a team note",
              description: noteMode
                ? "Send the next message to the agent"
                : "Only your team will see it",
              keywords: ["internal", "note"],
              icon: <IconNote size={20} />,
              run: () => onNoteModeChange(!noteMode),
            },
          ]
        : []),
    ],
  });

  function handlePaste(e: React.ClipboardEvent) {
    // A session link goes in as the id it carries, which is the same reference
    // in a third of the room and chips the same way (lib/session-url.ts).
    if (insertPastedSessionId(e)) return;
    const pastedText = e.clipboardData?.getData("text/plain") ?? "";
    // A paste too long to ride the prompt goes as a file the agent reads with
    // its tools. A note has no agent and no file channel, so it keeps the chip.
    if (canAttachFiles && shouldAttachPastedTextAsFile(pastedText)) {
      e.preventDefault();
      void addFiles([pastedTextFile(pastedText)]);
      return;
    }
    if (shouldCollapsePastedText(pastedText)) {
      e.preventDefault();
      setPastedTexts((current) => [
        ...current,
        createPastedTextAttachment(pastedText),
      ]);
      return;
    }
    if (!canAttach) return;
    const pasted = imageFilesFromPaste(e);
    if (pasted.length) {
      e.preventDefault();
      void addFiles(pasted);
    }
  }

  function removeImage(i: number) {
    onImagesChange?.(imgs.filter((_, idx) => idx !== i));
    const next = rebaseImageAttachmentReferences(textRef.current, i);
    textRef.current = next;
    setText(next);
  }

  function writeAnnotationDraft(next: string) {
    textRef.current = next;
    if (!isControlled && draftKey) saveDraft(draftKey, { text: next });
    setText(next);
  }

  function commentOnImage(
    i: number,
    region: { x: number; y: number; width: number; height: number },
    comment: string,
    keepOpen: boolean,
    existing?: ImageRegionAnnotation,
  ) {
    const next = existing
      ? updateImageAttachmentComment(
          textRef.current,
          { ...existing, imageIndex: i },
          region,
          comment,
        )
      : appendImageAttachmentComment(textRef.current, i, region, comment);
    writeAnnotationDraft(next);
    if (!keepOpen) {
      // The lightbox restores focus to its thumbnail first. Run after that
      // cleanup so the newly added reference is ready to edit or send.
      setTimeout(() => {
        const field = textareaRef.current;
        field?.focus({ preventScroll: true });
        if (field)
          field.selectionStart = field.selectionEnd = field.value.length;
      }, 0);
    }
  }

  function deleteCommentOnImage(i: number, annotation: ImageRegionAnnotation) {
    writeAnnotationDraft(
      deleteImageAttachmentComment(textRef.current, {
        ...annotation,
        imageIndex: i,
      }),
    );
  }

  function removeFile(i: number) {
    onFilesChange?.(fls.filter((_, idx) => idx !== i));
  }

  // Insert an "@" at the caret and focus the textarea, opening the mention popup.
  function startMention() {
    const el = textareaRef.current;
    const at = el ? el.selectionStart : displayText.length;
    const next = displayText.slice(0, at) + "@" + displayText.slice(at);
    setDisplayText(next);
    queueMicrotask(() => {
      const t = textareaRef.current;
      if (t) {
        t.focus();
        t.selectionStart = t.selectionEnd = at + 1;
      }
      syncMentions();
    });
  }

  // Once the draft grows past the composer's max-height the textarea scrolls
  // internally, and without help the clipped text ends in a hard cut at both
  // ends of the field. Each end gets the treatment its own edge asks for.
  //
  // The TOP has no chrome to hold a line — the text simply meets the box's
  // padding — so it dissolves: a scroll-aware mask over the input region,
  // applied only once you have actually scrolled down, so a resting first line
  // never fades.
  //
  // The BOTTOM does have chrome: the toolbar row sits right under the fold. A
  // fade there would dim the last line of a draft you are still writing, so it
  // takes a hairline instead (composer.toolbarDivider), which says the
  // text continues under the controls without touching the text itself. It is
  // drawn while content sits below the fold and stands down at the end of the
  // draft, so a field that fits keeps an undivided box.
  //
  // Both are driven imperatively (mask straight onto the wrapper, attribute
  // straight onto the toolbar) rather than through React state: a state
  // round-trip lags the scroll by a render, so the edge is a frame stale during
  // momentum scroll and reads as a flicker (or, if a scroll event coalesces,
  // never updates at all). They must track scrollTop exactly, so we set them in
  // the same handler that observes the scroll.
  //
  // Both are written from what was last applied: this runs on every scroll
  // frame and every keystroke, and re-writing the same mask re-invalidates
  // style for nothing. Every measurement is taken BEFORE the first write for
  // the same reason: reading scrollTop after touching the mask forces the
  // layout back out again mid-scroll.
  const FADE_PX = 26;
  const appliedEdges = useRef<{
    wrap: HTMLElement;
    mask: string;
    under: boolean;
  } | null>(null);
  /** Returns the scrollTop it measured, so a caller that has to write it
   *  somewhere else (the mirror) doesn't read the field a second time. */
  function updateScrollEdges(el: HTMLTextAreaElement): number {
    const wrap = el.parentElement; // .composer-input-wrap (masks textarea + hl mirror as one)
    if (!wrap) return el.scrollTop;
    // Not `> 0`: scrollTop is fractional at fractional zoom, and an overscroll
    // bounce drives it past both ends.
    const scrollTop = el.scrollTop;
    const top = scrollTop > 1;
    const under = scrollTop + el.clientHeight < el.scrollHeight - 1;
    const mask = top
      ? `linear-gradient(to bottom, transparent 0, #000 ${FADE_PX}px, #000 100%)`
      : "";
    const applied =
      appliedEdges.current?.wrap === wrap ? appliedEdges.current : null;
    if (!applied || applied.mask !== mask) {
      wrap.style.setProperty("-webkit-mask-image", mask);
      wrap.style.setProperty("mask-image", mask);
    }
    if (!applied || applied.under !== under)
      toolbarRef.current?.toggleAttribute("data-scroll-under", under);
    appliedEdges.current = { wrap, mask, under };
    return scrollTop;
  }

  // Auto-grow to fit the draft. Only a NON-EMPTY draft is measured; an empty
  // one drops the inline height and takes its size straight from CSS — the
  // resting floor of the expanded field (min-height per breakpoint), or a
  // single line in the minimized phone pill (min-height: 0 + rows=1). So the
  // floor and the cap have exactly one home, the stylesheet, instead of magic
  // numbers here that had to be kept in sync with it.
  //
  // Not measuring an empty draft also takes out the only path by which the
  // resting pill can come back several lines tall after sending a long message
  // (seen on the iOS PWA, never reproduced in Chrome): a `scrollHeight` read
  // that doesn't reflect the just-cleared value gets written straight back onto
  // the element. With nothing measured there's nothing stale to write.
  //
  // The reset before the measure is what lets the field shrink, so it can't be
  // skipped while a height is applied. Everything around it is written from
  // what was last applied, so a draft that isn't changing the field's height
  // stops re-writing it.
  //
  // The reset is a forced layout with the field one row tall. Left alone, that
  // collapse reached the transcript: its scroller grew for the measure and the
  // browser clamped its scroll position, so with a multi-line draft every
  // keystroke dropped a transcript that was pinned to the latest message by
  // the extra rows, and it jumped back up the next time the composer grew.
  // Holding the field's wrapper at its current height keeps the measure inside
  // the composer.
  //
  // Where the browser sizes the field itself (`field-sizing: content` on
  // styles.textarea), none of this runs for the draft: the field grows in the
  // same layout that paints the key, with no forced layouts in the keystroke.
  // A guess or a completion is painted in an overlay the field cannot see, so
  // those are still measured and written as an explicit height.
  const appliedHeight = useRef("");
  function fitField(el: HTMLTextAreaElement) {
    if (fieldSizesItself && !ghost && !shownPrediction) {
      if (appliedHeight.current) el.style.height = "";
      appliedHeight.current = "";
      return;
    }
    const release = appliedHeight.current ? holdParentHeight(el) : null;
    if (appliedHeight.current) el.style.height = "";
    // min-/max-height clamp this, so tall drafts scroll internally at the cap.
    // A predicted message is measured from its own overlay, which stops at
    // a few lines: a guess is a glance, not a paragraph, and the full text
    // arrives when it is taken. A completion is measured too: the field grows
    // to show it rather than clip it.
    const measured = Math.max(
      el.scrollHeight,
      ghost ? (ghostRef.current?.scrollHeight ?? 0) : 0,
      shownPrediction ? (predictionRef.current?.offsetHeight ?? 0) : 0,
    );
    const height = el.value || shownPrediction ? `${measured}px` : "";
    if (height) el.style.height = height;
    release?.();
    appliedHeight.current = height;
  }
  // Re-fits on what changes the content; reads the overlays it fits to fresh.
  const fitOnCommit = useEffectEvent((el: HTMLTextAreaElement) => fitField(el));
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    fitOnCommit(el);
    // Height (and thus clip state) just changed — re-evaluate both edges.
    updateScrollEdges(el);
  }, [displayText, shownPrediction, ghost, isPhone, minimized, textareaRef]);

  // The draft can also start or stop clipping without a keystroke: the pane is
  // resized, a split opens, the phone keyboard takes the field's cap down. The
  // observer answers those the same way the effect answers typing.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => updateScrollEdges(el));
    observer.observe(el);
    return () => observer.disconnect();
  }, [textareaRef]);

  // Live code styling: when the draft contains a backtick, a metrics-identical
  // mirror div paints `inline` / ```fence``` tints behind a transparent-text
  // textarea (native caret/selection/undo stay). Plain drafts skip the mirror
  // entirely — the stock opaque textarea has zero desync risk.
  // The same mirror carries the @-mention pills, so it also mounts for a draft
  // that only mentions somebody. The roster is reactive: it arrives from the
  // server after first paint, and without the re-render an already-typed
  // mention would only chip on the next keystroke.
  const people = usePeople();
  const hlRef = useRef<HTMLDivElement>(null);
  const sessionRanges = sessionNames.sessions;
  const hlActive = needsComposerHighlight(displayText, people, sessionRanges);
  const mentionRanges = composerMentionRanges(displayText, people);
  // While pills are painted, the space on each side of a mention is shown as an
  // en space so the pill's wash has room (MENTION_SPACE). Same length as the
  // draft, so offsets are shared; the field writes it back as a plain space.
  const fieldText =
    hlActive && mentionRanges.length
      ? widenMentionSpaces(displayText, mentionRanges, codeRanges(displayText))
      : displayText;
  const hlHtml = hlActive
    ? composerHighlightHtml(fieldText, people, sessionRanges)
    : "";
  useEffect(() => {
    // The textarea scrolls internally at max-height; keep the mirror locked to it.
    const el = textareaRef.current;
    const hl = hlRef.current;
    if (el && hl) hl.scrollTop = el.scrollTop;
  }, [hlHtml, textareaRef]);

  // The menu a press on a pill opens, anchored to the box that was pressed.
  // Held in display offsets, like every other range in this component; any
  // edit closes it, so they cannot go stale under it.
  const [pillMenu, setPillMenu] = useState<{
    kind: "session" | "mention";
    start: number;
    end: number;
    rect: { left: number; top: number; width: number; height: number };
  } | null>(null);

  // How a press finds the pill under it: the textarea covers the mirror, so
  // the press lands on the FIELD, and the browser has already placed the caret
  // by the time click fires. A caret strictly inside a pill came from pressing
  // it. The edges still place an ordinary caret, which is the margin that
  // keeps a click beside a reference from claiming one.
  function pillAtCaret(el: HTMLTextAreaElement) {
    if (el.selectionStart !== el.selectionEnd) return null;
    const caret = el.selectionStart;
    const session = sessionNames.sessions.find(
      (s) => caret > s.start && caret < s.end,
    );
    if (session)
      return {
        kind: "session" as const,
        start: session.start,
        end: session.end,
      };
    const mention = mentionRanges.find((r) => caret > r.start && caret < r.end);
    if (mention)
      return {
        kind: "mention" as const,
        start: mention.start,
        end: mention.end,
      };
    return null;
  }

  // A press used to erase the reference outright, with nothing offered and
  // nothing asked. A pill is one object built out of one gesture, so the same
  // gesture should not be able to destroy it by accident. There was also no
  // way at all to point a reference somewhere else short of deleting it and
  // starting over. Pressing one now selects it and offers what you can do to
  // it; Remove is a row in that menu rather than the whole interaction.
  function openPillMenu(
    el: HTMLTextAreaElement,
    x: number,
    y: number,
  ): boolean {
    const hit = pillAtCaret(el);
    if (!hit) return false;
    // Selected, because the menu is ABOUT that reference and a menu that
    // names no subject is a menu you have to guess at. It is also already the
    // state Change wants to leave behind.
    el.setSelectionRange(hit.start, hit.end);
    // The pressed point is the fallback anchor: a press that reached here
    // found a pill in the TEXT, but the mirror it is painted in only mounts
    // for a draft that needs highlighting, so there is not always a box.
    const rect = pillRectAt(hlRef.current, x, y);
    setPillMenu({
      ...hit,
      rect: rect
        ? {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          }
        : { left: x, top: y, width: 0, height: 0 },
    });
    return true;
  }

  // Base UI positions against an element; a pill is a box of text with no
  // element of its own, so it is handed the box instead. Rebuilt with the
  // menu's own state, which is the only thing that moves it.
  const pillAnchor = pillMenu
    ? {
        getBoundingClientRect: () =>
          new DOMRect(
            pillMenu.rect.left,
            pillMenu.rect.top,
            pillMenu.rect.width,
            pillMenu.rect.height,
          ),
      }
    : null;

  /** Point the reference somewhere else, rather than at nothing. */
  function changePill() {
    const el = textareaRef.current;
    if (!el || !pillMenu) return;
    const { kind, start, end } = pillMenu;
    setPillMenu(null);
    el.focus();
    if (kind === "mention") {
      // Everything after the `@` is selected and the picker re-opens on it, so
      // typing searches for the person to put there instead. Selecting the
      // `@` too would end the mention the moment the first letter replaced it.
      el.setSelectionRange(start + 1, end);
      syncMentions();
    } else {
      // A session has no picker to re-open: the whole token stays selected,
      // and typing or pasting another link over it replaces the reference
      // (the projection consumes a token that any edit touches).
      el.setSelectionRange(start, end);
    }
  }

  /** What the press itself used to do, now that it is asked for. */
  function removePill() {
    const el = textareaRef.current;
    if (!el || !pillMenu) return;
    const { start } = pillMenu;
    setPillMenu(null);
    el.focus();
    // Put the caret back strictly inside the reference and go through the
    // erase path below, which already owns the undo entry each kind needs.
    el.setSelectionRange(start + 1, start + 1);
    removePillAtCaret(el);
  }

  // Erase one whole pill. Mentions keep native undo through execCommand;
  // session tokens use the projection's canonical history.
  function removePillAtCaret(el: HTMLTextAreaElement): boolean {
    // A session reference erases through the projection, which owns its
    // canonical id and its own undo entry.
    if (sessionNames.removeTokenAtCaret(el)) return true;
    if (el.selectionStart !== el.selectionEnd) return false;
    const caret = el.selectionStart;
    const hit = mentionRanges.find((r) => caret > r.start && caret < r.end);
    if (!hit) return false;
    // The trailing space goes with it, so removing a pill mid-sentence
    // doesn't leave a double space behind.
    const end = displayText[hit.end] === " " ? hit.end + 1 : hit.end;
    el.setSelectionRange(hit.start, end);
    if (!document.execCommand("delete")) {
      setDisplayText(
        displayText.slice(0, hit.start) + displayText.slice(end),
        hit.start,
        hit.start,
        { editHint: { start: hit.start, end } },
      );
    }
    return true;
  }

  // Backspace at a pill's end takes the whole reference in one press, and Delete
  // at its start does the same forwards. The pill reads as one object, so it
  // has to erase like one — picking it apart a letter at a time would also
  // spend two keystrokes rendering a half-name that chips back into prose.
  //
  // Backspace one step further out, from just past the space a mention is
  // followed by, takes the space AND the name together. That is the common
  // case, because the picker leaves the caret exactly there — and taking only
  // the space would be worse than useless: the name loses the terminator that
  // makes it a mention, so the pill would vanish into plain text and the next
  // press would start eating letters.
  function deleteWholePill(key: string, el: HTMLTextAreaElement): boolean {
    if (sessionNames.deleteTokenAtEdge(key, el)) return true;
    if (el.selectionStart !== el.selectionEnd) return false;
    const caret = el.selectionStart;
    const back = key === "Backspace";
    const hit = mentionRanges.find((r) =>
      back
        ? caret === r.end || (caret === r.end + 1 && displayText[r.end] === " ")
        : caret === r.start,
    );
    if (!hit) return false;
    const end = back ? Math.max(caret, hit.end) : hit.end;
    el.setSelectionRange(hit.start, end);
    if (!document.execCommand("delete")) {
      setDisplayText(
        displayText.slice(0, hit.start) + displayText.slice(end),
        hit.start,
        hit.start,
        { editHint: { start: hit.start, end } },
      );
    }
    return true;
  }

  const hoveredPill = useRef<HTMLElement | null>(null);
  function updatePillHover(x: number, y: number) {
    paintPillHover(hlRef.current, textareaRef.current, x, y, hoveredPill);
  }
  // Every keystroke rewrites the mirror's innerHTML, so the hovered span is a
  // dangling node from the render before it.
  useEffect(() => {
    hoveredPill.current = null;
    if (textareaRef.current) textareaRef.current.style.cursor = "";
  }, [hlHtml, textareaRef]);
  // The menu holds offsets into the draft and hangs off a box that the next
  // line-break moves, so any edit takes it down, including the one its own
  // Remove row makes. Base UI already closes it on Escape, an outside press
  // and a scroll; typing is the case it cannot see, because the field it
  // would be watching is not the one focus is in.
  useEffect(() => {
    setPillMenu(null);
  }, [displayText]);

  // Dictated text lands at the end of the draft (with a joining space) and
  // focus returns to the textarea so you can touch it up and send. Appending
  // rather than replacing is what lets someone keep ✓, read the transcript,
  // and press the mic again to add to it.
  function insertDictation(t: string) {
    const next = appendDictation(displayText, t);
    setDisplayText(next);
    queueMicrotask(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.selectionStart = el.selectionEnd = next.length;
      }
    });
  }

  /** The dictation bar's ↑: the same append, sent as it stands. What leaves is
   *  the CANONICAL draft (a session reference is an id there and a title in
   *  the field), handed to `fireSend` directly because the state write beside
   *  it has not committed yet. A draft that cannot be sent (offline, a host
   *  that vetoes it) still keeps the text, so nothing dictated is lost. */
  function sendDictation(t: string) {
    insertDictation(t);
    const nextCanonical = appendDictation(text, t);
    if (disabled || sendBlockedFor(nextCanonical)) return;
    fireSend(onSend, steerSend ? { steer: true } : undefined, nextCanonical);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (canAttach && matchesShortcut(e, "composer-attach")) {
      e.preventDefault();
      pickAttachments();
      return;
    }
    // An undo that has to cross a session token replays canonical state; every
    // other ⌘Z is left to the field's own history.
    if (sessionNames.handleUndoRedoKey(e)) return;
    if (handleMentionKeyDown(e)) return;
    if (e.nativeEvent.isComposing) return;
    // Tab in the empty field takes the predicted message as a draft to edit.
    // It never sends: the person reads it, changes it or not, and sends.
    if (shownPrediction && takesPrediction(e, text, shownPrediction)) {
      e.preventDefault();
      takeSuggestion(shownPrediction);
      return;
    }
    // Tab takes the faint completion after the caret; Escape dismisses it
    // before Escape means anything else here.
    if (ghost && isBareTab(e)) {
      e.preventDefault();
      takeSuggestion(ghost);
      return;
    }
    if (ghost && e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      autocomplete.dismiss();
      return;
    }
    if (
      (e.key === "Backspace" || e.key === "Delete") &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      textareaRef.current &&
      deleteWholePill(e.key, textareaRef.current)
    ) {
      e.preventDefault();
      return;
    }
    // Esc twice while a run is busy interrupts the turn: the first press arms
    // it, the second within the window stops.
    if (e.key === "Escape" && busy && onStop && !disabled) {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      handleEscStopPress();
      return;
    }
    // Inside an unclosed ``` fence, plain Enter inserts a newline instead of
    // sending — you can't type a multi-line code block otherwise. Closing the
    // fence (or ⌘/Ctrl+Enter, or the send button) sends as usual.
    if (
      sendKey === "enter" &&
      e.key === "Enter" &&
      !e.shiftKey &&
      !e.metaKey &&
      !e.ctrlKey
    ) {
      const displayCaret =
        textareaRef.current?.selectionStart ?? displayText.length;
      const canonicalCaret = sessionNames.canonicalOffset(displayCaret);
      if (insideOpenFence(text, canonicalCaret)) return; // let the newline land
    }
    // While a run is busy, ⌘/Ctrl+Enter does its own configured follow-up
    // action (Settings → Preferences, default steer: fold into the running turn
    // now, WITHOUT stopping it). Only when plain Enter is the send key —
    // otherwise ⌘/Ctrl+Enter already means "send".
    if (
      busy &&
      sendKey === "enter" &&
      e.key === "Enter" &&
      (e.metaKey || e.ctrlKey)
    ) {
      e.preventDefault();
      if (!disabled && !isSendDisabled)
        fireSend(onSend, modSteer ? { steer: true } : undefined);
      return;
    }
    if (isSendCombo(e, sendKey)) {
      e.preventDefault();
      if (!disabled && !isSendDisabled)
        fireSend(onSend, busy && entSteer ? { steer: true } : undefined);
    }
  }

  const effectiveModel = model || defaultModel;
  const boxRadius = minimized ? 999 : composerRadius();
  // Note mode paints the `before:` layer, one message at a time. Ask mode
  // leaves the box its ordinary colour: it lasts the session's whole life
  // (a read-only thread an agent started is in it from the first message),
  // so the green Ask chip above the field names it instead.
  const surfaceStyle: React.CSSProperties & { "--composer-wash": string } = {
    "--composer-wash": noteSurface("var(--composer-surface)"),
  };
  return (
    <div {...stylex.props(styles.column, restAsPill && styles.columnFill)}>
      {/* Queued/steered messages fold out from behind the composer box —
          a sibling flap tucked under its top edge, not a box-in-box. */}
      {/* Stacked flaps read as one panel: only the top one keeps its rounded-xs
          corners, and each later one meets it with a straight seam. */}
      {flaps && (
        // data-composer-flaps: each flap under the first squares its top
        // (ui/composer-flap).
        <div {...stylex.props(styles.flaps)} data-composer-flaps="">
          {usageBar}
          {attached}
        </div>
      )}
      <motion.div
        layout
        // `layout` here is for ONE move: the phone pill morphing to and from the
        // full composer. `layoutDependency` is what keeps it to that move.
        //
        // Without it Motion re-measures on every render, and this component
        // re-renders on every keystroke, so a draft growing by a line was
        // animated like a state change: the box took a 300ms spring, which
        // Motion runs as a scaleY on the box (measured 0.84 on the first frame),
        // and the text slid ~20px up under the caret after the character had
        // already landed while the toolbar dipped 8px and floated back. Anything
        // in the box that isn't itself a projection node was squashed for those
        // 300ms: the attachment rows and the note tint.
        //
        // Keyed to `minimized`, the measure is skipped entirely while you type
        // (the field just grows, as a textarea does) and taken fresh at the
        // moment the pill flips, which is the only time this box changes shape
        // rather than size. On desktop `minimized` never changes, so the box
        // never measures at all. Content that should still glide animates its
        // OWN height instead. See ComposerContextChip.
        layoutDependency={minimized}
        // Pill when collapsed, --composer-radius when expanded (see
        // composerRadius above) — the same corner the queue flap and the
        // mention popup use, so the surfaces that tuck under and hang off this
        // box share its edge. It used to be a hardcoded 32, which made the
        // composer the only surface on a session page rounder than 18.9px, and
        // the toolbar buttons it was cut to follow are no longer circles.
        // initial={false}: adopt the target radius instantly on mount —
        // otherwise Motion animates from the stylesheet value on load, a
        // visible radius morph.
        //
        // Full-width flaps share a squared seam with the composer. A compact
        // action instead tucks behind its rounded-xs top edge with a small inset.
        initial={false}
        animate={{
          borderTopLeftRadius: !minimized && flaps ? 0 : boxRadius,
          borderTopRightRadius: !minimized && flaps ? 0 : boxRadius,
          borderBottomLeftRadius: boxRadius,
          borderBottomRightRadius: boxRadius,
        }}
        transition={composerMorph}
        // `composer` stays on the markup as a hook, not as styling: toasts,
        // the huddle dock and the media viewer find the box by it.
        className={`composer ${
          stylex.props(
            composerBoxStyles.box,
            minimized
              ? composerBoxStyles.minimized
              : composerBoxStyles.expanded,
            minimized && restAsPill && styles.pillFlush,
            composerBoxStyles.wash,
            noteMode && composerBoxStyles.washOn,
            disabled && styles.disabled,
            composerBoxStyles.material,
            calm && !minimized && styles.calmBox,
            minimized && restAsPill && styles.pillRound,
          ).className ?? ""
        }`}
        style={surfaceStyle}
      >
        <div {...stylex.props(styles.chips)}>
          <AnimatePresence initial={false}>
            {/* Ask mode first: it encloses everything else in the row, being
                the session's own state rather than something attached to the
                next send, so the row reads outside-in. Hidden in the phone's
                resting pill, which is one line tall and has no room for a
                chip above the field. */}
            {!minimized && askMode && (
              <ComposerContextChip
                key="ask-mode"
                icon={<IconEye size={20} />}
                label="Ask"
                title={
                  onAskModeExit
                    ? "This session can read the code but not change it. The ✕ switches to code mode."
                    : "This session can read the code but not change it."
                }
                meta={askExitPending ? "Switching…" : undefined}
                tone="ask"
                // Leaving cuts a worktree, which the server may refuse or take
                // a moment over, so the ✕ only appears where it is real.
                onRemove={onAskModeExit}
                removeLabel="Switch to code mode"
                disabled={disabled || askExitPending}
              />
            )}
            {/* Note mode is context attached to the next send, exactly like a
                quoted selection, so it says so in the same place and the same
                shape rather than as a marker down in the toolbar. The resting
                phone pill communicates it through its yellow surface and
                placeholder; the named chip appears once the field expands. */}
            {noteMode && !minimized && (
              <ComposerContextChip
                key="note-mode"
                icon={<IconNote size={20} />}
                label="Team note"
                title={
                  noteChord
                    ? `The agent won't read this. ${noteChord} to go back.`
                    : "The agent won't read this."
                }
                tone="note"
                onRemove={() => onNoteModeChange?.(false)}
                removeLabel="Leave note mode"
                disabled={disabled}
              />
            )}
            {quote && (
              <QuoteContext
                key={quote.id}
                quote={quote}
                // Detaching the passage leaves you in the message you were
                // writing — the ✕ shouldn't cost you the caret as well.
                onRemove={() => {
                  onQuoteClear?.();
                  textareaRef.current?.focus({ preventScroll: true });
                }}
                disabled={disabled}
              />
            )}
            {pastedTexts.map((attachment) => (
              <PastedTextContext
                key={attachment.id}
                attachment={attachment}
                onRemove={() => {
                  setPastedTexts((current) =>
                    current.filter((item) => item.id !== attachment.id),
                  );
                  textareaRef.current?.focus({ preventScroll: true });
                }}
                disabled={disabled}
              />
            ))}
          </AnimatePresence>
        </div>
        <ImageThumbs
          images={imgs}
          pending={activeStaging.images}
          onRemove={removeImage}
          comments={imageComments}
          onComment={canAttachImages ? commentOnImage : undefined}
          onDeleteComment={canAttachImages ? deleteCommentOnImage : undefined}
          onRemovePending={
            staging ? onRemovePendingImage : localUploads.cancelPendingImage
          }
          disabled={disabled}
        />
        <FileChips
          files={fls}
          pending={activeStaging.files}
          progress={activeStaging.fileProgress}
          onRemove={removeFile}
          onRemovePending={
            staging ? onRemovePendingFile : localUploads.cancelPendingFile
          }
          disabled={disabled}
        />
        {attachingLabel(activeStaging) && (
          <span {...stylex.props(a11y.visuallyHidden)} role="status">
            {attachingLabel(activeStaging)}
          </span>
        )}
        <motion.div
          layout="position"
          transition={composerMorph}
          // Same dependency as the box above: these wrappers exist so the
          // controls glide when the pill re-orders them, and they have to skip
          // the same renders it does. A wrapper still measuring per keystroke
          // would spring the field's position against a box that isn't moving.
          layoutDependency={minimized}
          // Positioned for the code mirror below (and the scroll-fade mask the
          // auto-grow effect writes onto it).
          {...stylex.props(
            styles.fieldWrap,
            minimized && styles.fieldWrapMinimized,
          )}
          ref={mentionInputWrapRef}
        >
          {mentionPopup}
          {hlActive && (
            // `composer-hl` stays as a hook: the tint spans inside this mirror
            // are written as innerHTML by lib/composer-highlight.ts, so their
            // `.cmp-code` / `.cmp-fence` rules can only be reached through it.
            <div
              ref={hlRef}
              // `composer-hl` is the hook those rules reach through.
              className={`composer-hl ${
                stylex.props(
                  composer.field,
                  styles.mirror,
                  styles.mirrorInk,
                  styles.mirrorBleed,
                ).className ?? ""
              }`}
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: hlHtml }}
            />
          )}
          {ghost && (
            // The completion is painted after an invisible copy of the draft
            // in a mirror with the code mirror's exact metrics, so it starts
            // exactly where the caret is and wraps where the field would.
            <div
              ref={ghostRef}
              {...stylex.props(
                composer.field,
                styles.mirror,
                styles.mirrorBleed,
              )}
              aria-hidden="true"
            >
              <span {...stylex.props(styles.transparent)}>{fieldText}</span>
              <span
                ref={ghostTextRef}
                {...stylex.props(styles.faint)}
                data-composer-ghost=""
              >
                {ghost}
              </span>
            </div>
          )}
          {shownPrediction && (
            // The predicted message, drawn here rather than as the field's
            // placeholder: a placeholder cannot be cut short, so a long guess
            // grew the field to its full height (up to nine rows on a phone)
            // before you had typed anything. Two lines on a phone and three
            // on desktop say what the guess is; taking it types it all in.
            <div
              ref={predictionRef}
              {...stylex.props(composer.field, styles.prediction)}
              aria-hidden="true"
            >
              {shownPrediction}
              {/* The key that takes it sits right behind the guess, where
                  the eye already is. A phone has no Tab key: its double tap
                  hint stays in the toolbar. */}
              {!isPhone && <kbd {...stylex.props(styles.tabKey)}>Tab</kbd>}
            </div>
          )}
          <DraftTextarea
            appearance="bare"
            ref={textareaRef}
            {...mentionInputProps}
            // `composer-textarea` stays as a class NAME hook: the sidebar swipe
            // guard (lib/sidebar-swipe.ts) and SessionViewer's global keys both
            // ask whether the caret is in a composer by looking for it.
            xstyle={[
              composer.field,
              minimized && composer.fieldMinimized,
              styles.textarea,
              noteMode && styles.textareaNote,
              hlActive && styles.textareaMirrored,
            ]}
            className="composer-textarea"
            // In the resting pill the full prompt would clip, so show a short
            // "Ask <model>" (ChatGPT-style) that fits the single row; the
            // descriptive placeholder returns once it expands. The pill has
            // no room for the Ask chip, so read-only takes the model's place.
            placeholder={
              noteMode
                ? minimized
                  ? "Team note"
                  : "Only your team will see this"
                : minimized
                  ? askMode
                    ? "Ask, read-only"
                    : restAsPill && placeholder
                      ? placeholder
                      : `Ask ${shortModelLabel(effectiveModel, models)}`
                  : quote
                    ? "Chat with selected text"
                    : shownPrediction
                      ? ""
                      : placeholder
            }
            // The prediction paints in its own overlay, so name it here for
            // a screen reader, which would otherwise hear an empty field.
            aria-placeholder={shownPrediction ?? undefined}
            value={fieldText}
            onBeforeInput={sessionNames.handleBeforeInput}
            onChange={(e) => {
              const el = e.currentTarget;
              // The key is already in the field (DraftTextarea), and the
              // browser paints it as soon as this handler returns. The only
              // layout owed before that paint is the field's own height, and
              // only where CSS cannot grow it.
              if (!fieldSizesItself || ghost) fitField(el);
              // A token undo/redo is replayed against canonical state and the
              // caret is already placed, so nothing else is owed here.
              // The mention picker re-syncs from the committed value in its own
              // effect, which is both later and more reliable than a microtask
              // queued from here (see useFileMentions).
              //
              // The draft itself reaches state after the paint (setText), so
              // the key never waits on a render of this whole composer. A
              // draft painted by the mirror (code, mentions, session names)
              // shows its text only through that render, so it stays sync.
              deferTyping.current = !hlActive;
              sessionNames.handleChange(e);
              deferTyping.current = false;
              const typed = narrowMentionSpaces(el.value);
              onTyping?.(typed.length > 0, typed);
            }}
            onKeyDown={handleKeyDown}
            onKeyUp={syncMentions}
            onSelect={autocomplete.onSelect}
            onTouchEnd={handleTouchEnd}
            onClick={(e) => {
              if (openPillMenu(e.currentTarget, e.clientX, e.clientY)) return;
              syncMentions();
            }}
            onMouseMove={(e) => updatePillHover(e.clientX, e.clientY)}
            onMouseLeave={() => updatePillHover(-1, -1)}
            onScroll={(e) => {
              // Measure first, then write: the mirror used to be scrolled
              // before the edges were read, which forced the layout back out
              // on every scroll frame.
              const scrollTop = updateScrollEdges(e.currentTarget);
              if (hlRef.current) hlRef.current.scrollTop = scrollTop;
              if (ghostRef.current) ghostRef.current.scrollTop = scrollTop;
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              onTyping?.(false, "");
              // The store check below must see the keys the field holds.
              if (pendingRemoteText.current !== null) flushTyping();
              const remote = pendingRemoteText.current;
              pendingRemoteText.current = null;
              if (
                remote !== null &&
                (!draftKey || loadDraft(draftKey).text === remote)
              ) {
                setInnerValue((current) =>
                  current === remote ? current : remote,
                );
              }
              // Let a click on a suggestion (mousedown) win the race first.
              setTimeout(closeMentions, 120);
            }}
            onCopy={sessionNames.handleCopy}
            onCut={sessionNames.handleCut}
            onPaste={handlePaste}
            disabled={disabled}
            rows={1}
            {...noAutofill}
            autoFocus={autoFocus}
          />
          {/* What a press on a pill gets instead of the reference vanishing.
              Two rows, because removing it is only one of the two things a
              press can reasonably mean and it was the only one on offer.
              Anchored to the pressed box rather than to a trigger: the subject
              is text inside the field, and it has no element of its own.
              `modal={false}`, so the draft behind it stays scrollable: this
              menu is a detail of the field rather than a layer over the page. */}
          <Menu.Root
            open={!!pillMenu}
            onOpenChange={(open) => {
              if (!open) setPillMenu(null);
            }}
            modal={false}
          >
            <Menu.Popup
              anchor={pillAnchor}
              side="top"
              align="start"
              finalFocus={textareaRef}
            >
              <Menu.Item onClick={changePill}>
                <IconPencil size={20} aria-hidden className={MENU_ICON} />
                Change
              </Menu.Item>
              <Menu.Item onClick={removePill}>
                <IconTrash size={20} aria-hidden className={MENU_ICON} />
                Remove
              </Menu.Item>
            </Menu.Popup>
          </Menu.Root>
        </motion.div>
        <div
          {...stylex.props(
            composer.toolbar,
            composer.toolbarDivider,
            minimized && composer.toolbarMinimized,
          )}
          ref={toolbarRef}
          // Phones: a toolbar tap must not blur the textarea — the blur would
          // collapse the empty composer mid-tap (unmounting the model pill and
          // reflowing + / mic / send under the finger) and dismiss the
          // keyboard. Cancelling pointerdown covers pointer-event browsers,
          // but NOT iOS Safari — there the blur rides the touchend→mousedown
          // synthesis, which only touchend's own preventDefault stops. That's
          // what ComposerPressButton does for each button; this handler is
          // the non-iOS half.
          onPointerDown={(e) => {
            if (rests) e.preventDefault();
          }}
        >
          {/* One "+" carries everything you can add to or change about this
              session: attachments, the goal, and whatever the surface
              contributes (mode switch, scheduled send). As a row of icon chips
              these crowded the field, truncated on phones, and gave each action
              a glyph instead of a name; in a menu they each get a real label
              and stay one tap away. State stays visible where it already was —
              a set goal shows above the composer. */}
          {hasAddMenu && !phoneDictating && (
            <ComposerAddMenu
              menu={menu}
              setMenu={setMenu}
              minimized={minimized}
              addButtonClass={addButtonClass}
              disabled={disabled}
              canAttach={canAttach}
              canAttachFiles={canAttachFiles}
              isPhone={isPhone}
              attachChord={attachChord}
              mentionEnabled={!!mentionFetch}
              goal={goal}
              noteMode={noteMode}
              onNoteModeChange={onNoteModeChange}
              onSetGoal={onSetGoal}
              pstackMode={pstackMode}
              onPstackModeChange={onPstackModeChange}
              menuExtra={menuExtra}
              sendMenu={sendMenu}
              outgoingText={outgoingText}
              isSendDisabled={isSendDisabled}
              onAttachFiles={attachFilesFromMenu}
              onMentionFile={mentionFileFromMenu}
              onMoveToNewTab={
                onMoveToNewTab
                  ? () => moveDraftFromMenu(onMoveToNewTab)
                  : undefined
              }
              onMoveToNewWorkspace={
                onMoveToNewWorkspace
                  ? () => moveDraftFromMenu(onMoveToNewWorkspace)
                  : undefined
              }
              canMoveDraft={
                (!!outgoingText.trim() || imgs.length > 0 || fls.length > 0) &&
                !isStaging(activeStaging)
              }
              onScheduled={() => {
                if (!isControlled) setInnerValue("");
                setPastedTexts([]);
              }}
            />
          )}

          {/* Model + effort live together in one pill at the left edge, right
              after the "+", where the new-session palette keeps it too. It
              stays out of the resting phone pill because that state is
              minimized, but returns when the installed PWA composer expands. */}
          {!phoneDictating && (
            <ModelRow
              minimized={minimized}
              models={models}
              defaultModel={defaultModel}
              model={model}
              onModelChange={onModelChange}
              preferredDefaultModel={preferredDefaultModel}
              preferredDefaultEffort={preferredDefaultEffort}
              onSetAsDefault={setPreferredDefaultModel}
              modelDisabled={modelDisabled}
              modelTitle={modelTitle}
              effort={effort}
              onEffortChange={onEffortChange}
              autoFallback={autoFallback}
              onAutoFallbackChange={onAutoFallbackChange}
              speed={speed}
              onSpeedChange={onSpeedChange}
              accounts={accounts}
              accountId={accountId}
              onAccountChange={onAccountChange}
              usage={usage}
              disabled={disabled || modelPillDisabled}
              effortDownLabel={effortDownLabel}
              effortUpLabel={effortUpLabel}
              onOpenChange={setModelMenuOpen}
            />
          )}

          {/* Ask mode used to keep a marker here, next to the "+". It says
              itself in a chip above the field now, with the ✕ that leaves it
              (see ComposerContextChip), which is where note mode already
              said itself: two states that both wash the box now name
              themselves in the same place and the same shape. */}
          {/* `grow basis-0 shrink-0` rather than `flex-1`: every direct child of
              the toolbar is pinned at flex-shrink 0 so the model pill is the
              only thing that gives way, and a shorthand would take that back.
              This spacer pushes the mic and send to the right edge. */}
          {/* On a phone the prediction is taken with a gesture, so its hint
              waits in the spare width here. It takes only width nobody else
              wants: where the row has too little left, it hides rather than
              squeezing the model pill. On desktop the Tab key cap sits
              inline behind the guess instead. */}
          {!minimized && !phoneDictating && (
            <div {...stylex.props(styles.spacer)}>
              {shownPrediction && isPhone && (
                <span {...stylex.props(styles.doubleTap)} aria-hidden="true">
                  Double tap
                </span>
              )}
            </div>
          )}

          {/* Wrapper around the dictation mic — gives Motion a layout box so it
              glides between rows during the morph without disturbing either. */}
          <VoiceControl
            minimized={minimized}
            shortcutActive={!!attachmentShortcutActive}
            focused={focused}
            onText={insertDictation}
            onTextSend={sendDictation}
            textareaRef={textareaRef}
            controlRef={voiceControlRef}
            onActiveChange={handleDictationActive}
            disabled={disabled || call?.active}
            wide={phoneDictating}
          />

          {/* A live call: its audio options and the red hang-up take the
              send circle's place while the draft is empty. */}
          {callEnd && (
            <motion.div
              layout="position"
              transition={composerMorph}
              layoutDependency={minimized}
              {...stylex.props(styles.callEnd, minimized && styles.order5)}
            >
              <VoiceAudioOptions mode="conversation" />
              <Tooltip
                label={`End call${call?.status ? ` (${call.status})` : ""}`}
              >
                <ComposerPressButton
                  type="button"
                  {...stylex.props(
                    sendDisc.disc,
                    sendDisc.stop,
                    minimized && sendDisc.inset,
                  )}
                  onPress={() => onToggleCall?.()}
                  aria-label="End call"
                >
                  <IconCall size={20} />
                </ComposerPressButton>
              </Tooltip>
            </motion.div>
          )}

          {busy && onStop && (
            <Tooltip
              label={
                stopping
                  ? "Stopping. The turn ends as soon as the work in flight returns."
                  : "Stop. Interrupts the current turn; the session stays ready."
              }
              // The chord that reaches this from anywhere in the session.
              // Escape twice does the same from inside the composer, but two chords
              // side by side in one badge row would read as a single one.
              shortcut={stopKeys ?? undefined}
            >
              <ComposerPressButton
                type="button"
                {...stylex.props(
                  sendDisc.disc,
                  sendDisc.stop,
                  minimized && sendDisc.inset,
                  // Without an order the stop button defaults to 0 and jumps
                  // to the far left of the resting row; seat it before send.
                  minimized && styles.order4,
                  stopping && styles.stopping,
                  escArmed && styles.escArmed,
                )}
                onPress={onStop}
                disabled={disabled}
                aria-label={
                  stopping ? "Stopping current turn" : "Stop current turn"
                }
              >
                <IconStopSquare size={24} />
              </ComposerPressButton>
            </Tooltip>
          )}
          {/* One busy-send button: the Enter follow-up preference (Settings →
              Preferences, default queue) picks its busy action; holding
              Command/Ctrl switches to the ⌘/Ctrl+Enter preference (default
              steer). Niche actions such as scheduling live under the + menu. */}
          {/* An empty draft has nothing to send, so the send circle starts a
              voice chat instead (ChatGPT-style), with no extra button. */}
          {voiceChat && (
            <motion.div
              layout="position"
              transition={composerMorph}
              layoutDependency={minimized}
              {...stylex.props(styles.disc, minimized && styles.order5)}
            >
              <Tooltip label="Start voice chat">
                <ComposerPressButton
                  type="button"
                  {...stylex.props(
                    sendDisc.disc,
                    sendDisc.send,
                    minimized && sendDisc.inset,
                  )}
                  onPress={() => onToggleCall?.()}
                  disabled={disabled}
                  aria-label="Start voice chat"
                >
                  <IconVoice size={minimized ? 20 : 24} />
                </ComposerPressButton>
              </Tooltip>
            </motion.div>
          )}
          {sendVisible && (
            <motion.div
              layout="position"
              transition={composerMorph}
              layoutDependency={minimized}
              {...stylex.props(
                styles.disc,
                styles.discStretch,
                minimized && styles.order5,
              )}
            >
              <ContextMenu.Root>
                <Tooltip
                  label={
                    noteMode
                      ? "Add note"
                      : steerSend
                        ? "Steer message"
                        : sendTitle || (busy ? "Queue message" : "Send")
                  }
                  // Keycaps rather than the key's name in the label: the row
                  // of chips is the same thing every other control shows, and
                  // a name in parentheses read as part of the sentence.
                  // Holding the modifier switches the action to steer, and
                  // the chord with it. A caller-supplied `sendTitle` explains
                  // something other than sending, so it keeps no caps.
                  shortcut={
                    steerSend
                      ? [MOD_ENTER_GLYPH]
                      : !noteMode && sendTitle
                        ? undefined
                        : sendKeyCaps
                  }
                >
                  <ContextMenu.Trigger
                    longPressDelay={800}
                    render={
                      <ComposerPressButton
                        {...stylex.props(
                          sendDisc.disc,
                          sendDisc.send,
                          minimized && sendDisc.inset,
                        )}
                        onPress={() => {
                          // While dictating, send stops the clip and sends
                          // the draft with its transcript.
                          if (dictating) {
                            voiceControlRef.current?.send();
                            return;
                          }
                          fireSend(
                            onSend,
                            steerSend ? { steer: true } : undefined,
                          );
                        }}
                        disabled={disabled || (!dictating && isSendDisabled)}
                        aria-label={
                          noteMode
                            ? "Add note"
                            : steerSend
                              ? "Steer into the running turn"
                              : busy
                                ? "Queue until the current turn finishes"
                                : "Send message"
                        }
                      />
                    }
                  >
                    {/* The arrow comes down with the disc in the resting pill — a
                        24px glyph all but touches the smaller plate's edge. */}
                    {busy && !steerSend && !noteMode ? (
                      <IconReturn size={minimized ? 20 : 24} />
                    ) : (
                      <IconArrowUp size={minimized ? 20 : 24} />
                    )}
                  </ContextMenu.Trigger>
                </Tooltip>
                <ContextMenu.Popup xstyle={styles.menuWide}>
                  <ContextMenu.Item onClick={() => pickBusySend("queue")}>
                    <IconReturn size={20} />
                    <MenuLabel>Queue after run finishes</MenuLabel>
                    {busySendKeys("queue") && (
                      <ContextMenu.Shortcut>
                        {busySendKeys("queue")}
                      </ContextMenu.Shortcut>
                    )}
                    <ContextMenu.Check
                      on={busySendPrefs.enter === "queue"}
                      size={20}
                    />
                  </ContextMenu.Item>
                  <ContextMenu.Item onClick={() => pickBusySend("steer")}>
                    <IconArrowUp size={20} />
                    <MenuLabel>Steer into running turn</MenuLabel>
                    {busySendKeys("steer") && (
                      <ContextMenu.Shortcut>
                        {busySendKeys("steer")}
                      </ContextMenu.Shortcut>
                    )}
                    <ContextMenu.Check
                      on={busySendPrefs.enter === "steer"}
                      size={20}
                    />
                  </ContextMenu.Item>
                </ContextMenu.Popup>
              </ContextMenu.Root>
            </motion.div>
          )}
        </div>
      </motion.div>
      {/* The keyboard-shortcut hint is irrelevant on touch and eats vertical
          space right where the keyboard appears. */}
      {escArmed && busy && !stopping ? (
        <div role="status" aria-live="polite" {...stylex.props(styles.escHint)}>
          <Dot tone="red" size="sm" xstyle={styles.pulse} />
          <span>Press</span>
          <kbd {...stylex.props(styles.escKey)}>Esc</kbd>
          <span>again to stop</span>
        </div>
      ) : (
        hint && <div {...stylex.props(styles.hint)}>{hint}</div>
      )}
      {/* Outside the toolbar: the stop button lives in a row that the phone
          composer unmounts when it minimizes, and the question has to survive
          the composer losing focus to the dialog. */}
      <StopConfirmModal
        open={stopConfirm}
        onOpenChange={setStopConfirm}
        onConfirm={() => {
          setStopConfirm(false);
          onStop?.();
        }}
      />
    </div>
  );
}
