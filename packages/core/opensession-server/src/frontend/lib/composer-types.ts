import type { SessionSpeed } from "@tellahq/opensession-protocol/session";
import type { RefObject } from "react";
import type { FileMention, ModelOption, ProviderAccountOption } from "./api";
import type { StagingCount } from "./attachments";
import type { ComposerDraft } from "./drafts";
import type { FileAttachment } from "./images";
import type { Quote } from "./quotes";
import type { SessionUsage } from "./types";

export interface ComposerConfig {
  /**
   * Uncontrolled mode only: persist the text draft under this key (lib/drafts)
   * so it survives the component unmounting — switching to another session,
   * workspace or view. Restored on mount; cleared when a send is consumed.
   * Controlled parents own their value and persist it themselves.
   */
  draftKey?: string;
  placeholder?: string;
  /**
   * Rest as the one-line pill while empty and unfocused at every width, as a
   * phone composer always does, and open into the full box on focus. For a
   * reply box repeated down a list (Needs you), where a full composer per card
   * is heavy. The pill shows `placeholder` instead of "Ask <model>".
   */
  restAsPill?: boolean;
  /**
   * Predicted next message (lib/composer-prediction.ts). Replaces the
   * placeholder while the draft is empty, and a bare Tab in the empty field
   * takes it as an editable draft. It never sends on its own.
   */
  prediction?: string | null;
  /**
   * Typing autocomplete (hooks/useComposerAutocomplete.ts): asked after a
   * pause for the rest of the draft, shown as faint text after the caret, and
   * taken with Tab or a double tap. Omit to turn it off.
   */
  complete?: (draft: string, signal: AbortSignal) => Promise<string | null>;
  disabled?: boolean;
  /** Boolean, or a predicate on the current draft (for uncontrolled mode,
   * where the parent cannot read the text). */
  sendDisabled?: boolean | ((text: string) => boolean);
  /** Shows on the send button tooltip when busy-queueing. */
  sendTitle?: string;
  busy?: boolean;
  /** A stop was asked for and the turn has not settled yet. The button stays
   * live (a second press re-sends the cancel, which is what people already do
   * when nothing seems to happen) but reads as acknowledged rather than
   * ignored. */
  stopping?: boolean;
  /**
   * Ask for the stop confirmation from outside the composer: the parent bumps
   * this counter, and each bump opens the stop confirmation dialog. A counter
   * rather than a callback ref because the question is "has one more been
   * asked for", which a boolean cannot say twice in a row.
   */
  stopRequest?: number;
  /** Bumped on bare Escape presses outside the composer to drive double-Esc stop confirmation. */
  escStopRequest?: number;
  models: ModelOption[];
  defaultModel: string;
  /** Current model id; an empty string selects the default. */
  model: string;
  /** The model is set elsewhere; effort stays switchable from the pill. */
  modelDisabled?: boolean;
  /** The whole pill is inert, with `modelTitle` as its tooltip, while the
   * rest of the composer keeps working: the Desk during a voice call, where
   * typed text goes into the call and neither model nor effort applies. */
  modelPillDisabled?: boolean;
  modelTitle?: string;
  /**
   * Reasoning-effort control (stowed as a compact pill, mirroring the
   * new-session palette). Forward-compatible: threaded through but not yet
   * consumed server-side. When omitted, the effort pill is hidden.
   */
  effort?: string;
  autoFallback?: boolean;
  speed?: SessionSpeed;
  /** Pinnable provider accounts plus the current pin for the model pill's
   * account submenu. Empty or omitted hides it. */
  accounts?: ProviderAccountOption[];
  accountId?: string;
  /** Session goal pinned via /goal and sent with every prompt. */
  goal?: string | null;
  /** Pstack mode: the pstack playbooks and skills load for every turn.
   * Off by default; the "+" menu toggles it when `onPstackModeChange` is
   * wired. */
  pstackMode?: boolean;
  /** Conversation usage shown in the model menu. */
  usage?: SessionUsage;
  /**
   * One-shot draft injection, such as editing a queued message. Applied when
   * `seq` changes: appended to a non-empty draft, otherwise it becomes the
   * draft; the caret lands at the end. `replace` prevents a separate draft
   * from being folded into the queued message being edited. Works in both
   * controlled and uncontrolled modes.
   */
  prefill?: ComposerPrefill | null;
  hint?: string;
  /** Lets the focused session pane claim the attachment shortcut even when
   * focus is in the transcript rather than the textarea. */
  attachmentShortcutActive?: boolean;
  autoFocus?: boolean;
  /** Exposes the textarea so parents can focus it. */
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  /** Attached images as data URLs. Supplying `onImagesChange` also enables
   * pasted and dropped screenshots plus thumbnails. */
  images?: string[];
  /** Non-image attachments staged to disk. Supplying `onFilesChange` lets the
   * composer accept any dropped or picked file. */
  files?: FileAttachment[];
  /** Uploads managed by the parent, used when a larger surface shares this
   * composer's attachment path. Omit this and `onAddAttachments` for
   * Composer-owned staging. */
  staging?: StagingCount;
  /** The transcript selection currently attached as ephemeral context. */
  quote?: Quote | null;
  /** Plain-style internal notes post to the team transcript, never the agent.
   * When `onNoteModeChange` is wired, the composer can toggle the mode and
   * tints yellow so the state is unmistakable. */
  noteMode?: boolean;
  /**
   * Ask mode lets the session read the checkout but not change it. It names
   * itself in a green chip above the field and leaves the writing surface its
   * ordinary colour: the mode lasts the session's whole life, and a box that
   * stays green reads as a different input rather than a state. Note mode,
   * one message long, keeps its wash as well as its chip.
   */
  askMode?: boolean;
  /** The exit is in flight: the chip says so and its close button stops taking
   * clicks. */
  askExitPending?: boolean;
  /** State of the host's live voice call, shown by the handset beside the
   * dictation mic (rendered only with `onToggleCall`). `status` is the
   * call's current phase for the tooltip, e.g. "Listening". */
  call?: { active: boolean; status?: string };
}

/** A one-shot draft handed to the composer (see `ComposerConfig.prefill`). */
export interface ComposerPrefill {
  seq: number;
  text: string;
  replace?: boolean;
  /** Large pastes restored as chips beside the text: a message taken back
   *  from the queue or the outbox, or one being edited to send again. */
  pastedTexts?: string[];
}

/** What a send carries beside its text. */
export interface ComposerSendOptions {
  /**
   * Fold the send into the running turn right away, and the turn keeps
   * running. Busy sends otherwise follow the user's follow-up preference
   * (queue by default, delivered after the run fully finishes). Command or
   * Control plus Enter, or Command or Control-click, flips the default action.
   */
  steer?: boolean;
  /** The pasted-text chips, in order. Never folded into `text`: a prompt
   *  sends them beside it and the server places them after the message. */
  pastedTexts?: string[];
}

export interface ComposerActions {
  onSend: (
    text: string,
    options?: ComposerSendOptions,
  ) => boolean | void | Promise<boolean | void>;
  onStop?: () => void;
  onModelChange: (model: string) => void;
  onEffortChange?: (effort: string) => void;
  onAutoFallbackChange?: (enabled: boolean) => void;
  onSpeedChange?: (speed: SessionSpeed) => void;
  onAccountChange?: (accountId: string) => void;
  /** Sets or clears the session goal from the inline target control. */
  onSetGoal?: (goal: string | null) => void;
  /** Turns pstack mode on or off for the session. */
  onPstackModeChange?: (on: boolean) => void;
  onImagesChange?: (images: string[]) => void;
  onFilesChange?: (files: FileAttachment[]) => void;
  onAddAttachments?: (picked: FileList | File[]) => void | Promise<void>;
  onRemovePendingImage?: (index: number) => void;
  onRemovePendingFile?: (index: number) => void;
  onQuoteClear?: () => void;
  /** Enables @-mention file autocomplete. */
  mentionFetch?: (query: string) => Promise<FileMention[]>;
  /** Supplies fast non-file rows for the inline @ palette. */
  paletteFetch?: (query: string) => Promise<FileMention[]>;
  /** Enables /-skill autocomplete at the start of a draft. */
  skillsFetch?: (query: string) => Promise<FileMention[]>;
  onNoteModeChange?: (active: boolean) => void;
  /**
   * Leaves ask mode from the chip's close button. Cutting a worktree is the
   * server's call and not every session may promote, so when this is omitted
   * the chip renders without an exit rather than offering one that fails.
   */
  onAskModeExit?: () => void;
  /** Starts the host's voice call, or ends it while `config.call.active`. */
  onToggleCall?: () => void;
  /**
   * Take the whole draft (text, images, files and pasted chips) to a new tab
   * in this workspace, or to a new workspace, for a message typed into the
   * wrong session. The composer empties itself before handing it over.
   */
  onMoveToNewTab?: (draft: ComposerDraft) => void;
  onMoveToNewWorkspace?: (draft: ComposerDraft) => void;
}
