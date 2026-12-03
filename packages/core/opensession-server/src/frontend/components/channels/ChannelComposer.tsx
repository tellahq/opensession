import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { type SlackMentionUser } from "../../../shared/slack-mentions";
import { fetchSlackUsers } from "../../lib/api/shipped-changes";
import { SLACK_UPLOAD_MAX_BYTES } from "../../lib/api/slack-channels";
import {
  addAttachments,
  type ComposerAttachment,
} from "../../lib/channel-attachments";
import {
  applyFormat,
  mentionContextAt,
  type FormatKind,
} from "../../lib/channel-format";
import { noAutofill } from "../../lib/composer-autofill";
import {
  readDraft,
  saveDraft,
  useChannelDrafts,
} from "../../lib/channel-drafts";
import {
  broadcastMatches,
  channelContextAt,
  channelMatches,
  encodeComposerText,
  type Broadcast,
} from "../../lib/channel-compose-tokens";
import { peekConversations } from "../../lib/slack-conversations";
import type { Conversation } from "../../lib/api/slack-channels";
import { emojiContextAt, emojiMatches, type EmojiEntry } from "../../lib/emoji";
import { noteEmojiUse, useSkinTone } from "../../lib/emoji-frequent-pref";
import { tonedChar } from "../../lib/emoji-skin";
import { pickFiles } from "../../lib/file-picker";
import { isApple, isTouchPrimary } from "../../lib/platform";
import { effectiveSendKey, isSendCombo } from "../../lib/send-key";
import { Button } from "../../ui/button";
import { SendButton } from "../../ui/send-button";
import { Checkbox } from "../../ui/checkbox";
import * as stylex from "@stylexjs/stylex";
import { composerBox as composerGlass } from "../../lib/composer.stylex";
import { focusStyles } from "../../ui/focus-styles";
import { classString } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  geometry,
  layer,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { useCustomEmoji } from "../../lib/custom-emoji";
import { loadEmojiCatalog, useEmojiCatalog } from "../../lib/emoji-catalog";
import { composerEmojiMatches } from "../../lib/emoji-catalog-model";
import {
  commandContextAt,
  commandMatches,
  type CommandInfo,
} from "../../lib/channel-commands";
import { highlightRuns } from "../../lib/channel-draft-style";
import { Textarea } from "../../ui/input";
import { pasteMarkup, richPaste } from "../../lib/channel-paste";
import { ListRow } from "../../ui/list-row";
import { Menu } from "../../ui/menu";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import { FileChips } from "../FileChips";
import { ImageThumbs } from "../ImageThumbs";
import {
  IconAtSign,
  IconBold,
  IconClock,
  IconCode,
  IconCodeBlock,
  IconItalic,
  IconLink,
  IconListBullet,
  IconListOrdered,
  IconPaperclip,
  IconQuote,
  IconSmile,
  IconStrikethrough,
} from "../icons";
import { UserAvatar } from "../UserAvatar";
import { schedulePresets } from "../../../shared/slack-scheduled";

import { EmojiPicker } from "./EmojiPicker";
import { ConversationGlyph } from "./ConversationList";
import { LinkDialog } from "./LinkDialog";
import { clockOptions } from "../../lib/time";

const CLOCK_GLYPH = <IconClock size={22} />;

const MOD = isApple ? "⌘" : "Ctrl";

const FORMATS: (
  | { kind: FormatKind; label: string; icon: ReactNode; keys?: string[] }
  | "|"
)[] = [
  {
    kind: "bold",
    label: "Bold",
    icon: <IconBold size={20} />,
    keys: [MOD, "B"],
  },
  {
    kind: "italic",
    label: "Italic",
    icon: <IconItalic size={20} />,
    keys: [MOD, "I"],
  },
  {
    kind: "strike",
    label: "Strikethrough",
    icon: <IconStrikethrough size={20} />,
    keys: [MOD, "⇧", "X"],
  },
  "|",
  {
    kind: "link",
    label: "Link",
    icon: <IconLink size={20} />,
    keys: [MOD, "⇧", "U"],
  },
  "|",
  {
    kind: "ordered",
    label: "Ordered list",
    icon: <IconListOrdered size={20} />,
    keys: [MOD, "⇧", "7"],
  },
  {
    kind: "bullet",
    label: "Bulleted list",
    icon: <IconListBullet size={20} />,
    keys: [MOD, "⇧", "8"],
  },
  "|",
  {
    kind: "quote",
    label: "Quote",
    icon: <IconQuote size={20} />,
    keys: [MOD, "⇧", "9"],
  },
  {
    kind: "code",
    label: "Code",
    icon: <IconCode size={20} />,
    keys: [MOD, "⇧", "C"],
  },
  {
    kind: "codeblock",
    label: "Code block",
    icon: <IconCodeBlock size={20} />,
    keys: [MOD, "⌥", "⇧", "C"],
  },
];

type Suggestion =
  | { kind: "person"; user: SlackMentionUser }
  | { kind: "broadcast"; broadcast: Broadcast }
  | { kind: "channel"; conversation: Conversation }
  | { kind: "emoji"; entry: EmojiEntry }
  | { kind: "command"; command: CommandInfo };

/** Slack's formatting keys with Shift held, by the key's place on the
 *  keyboard (Shift+7 types "&" on many layouts). */
const SHIFT_FORMATS = new Map<string, FormatKind>([
  ["KeyX", "strike"],
  ["KeyC", "code"],
  ["Digit7", "ordered"],
  ["Digit8", "bullet"],
  ["Digit9", "quote"],
]);

function suggestionKey(suggestion: Suggestion): string {
  switch (suggestion.kind) {
    case "person":
      return suggestion.user.id;
    case "broadcast":
      return `@${suggestion.broadcast.name}`;
    case "channel":
      return suggestion.conversation.id;
    case "emoji":
      return suggestion.entry.name;
    case "command":
      return `/${suggestion.command.name}`;
  }
}

const ATTACH_GLYPH = <IconPaperclip size={22} />;

// Slack's "Aa": the formatting row's show and hide toggle.
/** What a conversation hands its composer: files dropped anywhere on it. */
export interface ComposerHandle {
  addFiles: (files: File[]) => void;
}

function Divider() {
  return <span {...stylex.props(styles.divider)} aria-hidden />;
}

/**
 * The box under a channel or a thread, laid out like Slack's: the formatting
 * row on top (Aa hides it), the text, then emoji and mention buttons and the
 * paper plane. Formatting is written as Slack's own markup, "@name" picks a
 * teammate and ":name" an emoji. Enter sends on a keyboard; a touch keyboard
 * has no Shift+Enter, so there it is the send button.
 */
export function ChannelComposer({
  placeholder,
  disabled,
  disabledHint,
  broadcastLabel,
  onSend,
  onSchedule,
  autoFocus,
  draftOf,
  compact = false,
  commands,
  initial,
  onCancel,
  onEditLast,
  acceptFiles = false,
  ref,
}: {
  placeholder: string;
  disabled: boolean;
  /** Shown instead of the placeholder while disabled. */
  disabledHint?: string;
  /** In a thread: the label of "also send to the channel". */
  broadcastLabel?: string;
  onSend: (text: string, broadcast: boolean, files: File[]) => Promise<boolean>;
  /** Offer "Schedule for later" beside send (text only, as Slack). */
  onSchedule?: (text: string, postAt: number) => Promise<boolean>;
  autoFocus?: boolean;
  /** Keep what is typed as this conversation's (or thread's) draft. */
  draftOf?: { channelId: string; thread?: string };
  /** Start with the formatting row hidden, for a box among other content. */
  compact?: boolean;
  /** The slash commands to offer as "/" is typed at the start. */
  commands?: readonly CommandInfo[];
  /** Text to start from instead of a saved draft: the message being edited. */
  initial?: { text: string; mentions: Map<string, string> };
  /** Editing a message: Cancel and Save replace the send button, Esc
   *  cancels. */
  onCancel?: () => void;
  /** Up in the empty box: edit the person's last message, as Slack does. */
  onEditLast?: () => void;
  /** Files can be attached (the paperclip, paste, and drop). */
  acceptFiles?: boolean;
  ref?: Ref<ComposerHandle>;
}) {
  const [stored] = useState(
    () =>
      initial ??
      (draftOf ? readDraft(draftOf.channelId, draftOf.thread) : undefined),
  );
  const [draft, setDraftText] = useState(stored?.text ?? "");
  const customEmoji = useCustomEmoji();
  const [sending, setSending] = useState(false);
  const [broadcast, setBroadcast] = useState(false);
  const [formatting, setFormatting] = useState(!compact);
  const [users, setUsers] = useState<SlackMentionUser[]>([]);
  // The people picked from the "@" list, by the name the text shows.
  const [mentions, setMentions] = useState<Map<string, string>>(
    () => new Map(stored?.mentions),
  );
  const [caret, setCaret] = useState(0);
  const [highlight, setHighlight] = useState(0);
  const [dismissedAt, setDismissedAt] = useState(-1);
  const skinTone = useSkinTone();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const sendKey = effectiveSendKey("enter");
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const canSend =
    !disabled && !sending && (!!draft.trim() || attachments.length > 0);

  function addFiles(files: File[]) {
    if (!acceptFiles || disabled || !files.length) return;
    const next = addAttachments(attachments, files, SLACK_UPLOAD_MAX_BYTES);
    if (next.rejected) toast(next.rejected, { variant: "error" });
    setAttachments(next.attachments);
    textRef.current?.focus();
  }
  useImperativeHandle(ref, () => ({ addFiles }));

  function removeAttachment(index: number) {
    const gone = attachments[index];
    if (gone?.url) URL.revokeObjectURL(gone.url);
    setAttachments(attachments.filter((_, i) => i !== index));
  }

  const images = attachments
    .map((attachment, index) => ({ attachment, index }))
    .filter(({ attachment }) => attachment.url);
  const others = attachments
    .map((attachment, index) => ({ attachment, index }))
    .filter(({ attachment }) => !attachment.url);
  const editingMessage = !!onCancel;

  // An edit opens with the caret after the text, ready to change its end.
  const focusAtEnd = useEffectEvent(() => {
    const el = textRef.current;
    if (!initial || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    setCaret(el.value.length);
  });
  useEffect(() => focusAtEnd(), []);

  const command = commands ? commandContextAt(draft, caret) : null;
  const mention = command ? null : mentionContextAt(draft, caret);
  const channel = command || mention ? null : channelContextAt(draft, caret);
  const emoji =
    command || mention || channel ? null : emojiContextAt(draft, caret);
  // The full standard set joins the suggestions once loaded.
  const emojiCatalog = useEmojiCatalog();
  const typingEmoji = !!emoji;
  useEffect(() => {
    if (typingEmoji) loadEmojiCatalog();
  }, [typingEmoji]);
  const context = command ?? mention ?? channel ?? emoji;
  const suggestions: Suggestion[] =
    !context || context.start === dismissedAt
      ? []
      : command
        ? commandMatches(command.query, commands).map((info) => ({
            kind: "command" as const,
            command: info,
          }))
        : mention
          ? [
              ...broadcastMatches(mention.query).map((broadcast) => ({
                kind: "broadcast" as const,
                broadcast,
              })),
              ...users
                .filter((user) => {
                  const q = mention.query.toLowerCase();
                  return (
                    user.name.toLowerCase().includes(q) ||
                    !!user.realName?.toLowerCase().includes(q)
                  );
                })
                .map((user) => ({ kind: "person" as const, user })),
            ].slice(0, 6)
          : channel
            ? channelMatches(peekConversations() ?? [], channel.query).map(
                (conversation) => ({ kind: "channel" as const, conversation }),
              )
            : composerEmojiMatches(
                emojiCatalog,
                emojiMatches(emoji!.query, customEmoji),
                emoji!.query,
                6,
              ).map((entry) => ({ kind: "emoji" as const, entry }));
  const active = suggestions[Math.min(highlight, suggestions.length - 1)];

  function setDraft(value: string, picked: Map<string, string> = mentions) {
    setDraftText(value);
    if (draftOf) saveDraft(draftOf.channelId, draftOf.thread, value, picked);
  }

  // A draft synced from another device shows in a box you aren't typing
  // in, as Slack's does; the box you're in keeps what you typed.
  const drafts = useChannelDrafts();
  const adoptSynced = useEffectEvent(() => {
    const el = textRef.current;
    if (!draftOf || initial || sending || !el) return;
    if (document.activeElement === el) return;
    const saved = readDraft(draftOf.channelId, draftOf.thread);
    const text = saved?.text ?? "";
    if (text === draft) return;
    setDraftText(text);
    setMentions(new Map(saved?.mentions));
  });
  useEffect(() => adoptSynced(), [drafts]);

  function loadPeople() {
    if (users.length) return;
    void fetchSlackUsers().then(setUsers);
  }

  function setText(
    value: string,
    start: number,
    end = start,
    picked: Map<string, string> = mentions,
  ) {
    setDraft(value, picked);
    setCaret(end);
    requestAnimationFrame(() => {
      const el = textRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
    });
  }

  function insert(text: string) {
    const el = textRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const value = draft.slice(0, start) + text + draft.slice(end);
    setText(value, start + text.length);
  }

  function format(kind: FormatKind) {
    const el = textRef.current;
    const next = applyFormat(
      {
        value: draft,
        start: el?.selectionStart ?? draft.length,
        end: el?.selectionEnd ?? draft.length,
      },
      kind,
    );
    setText(next.value, next.start, next.end);
  }

  // The selection a link is being added over, while its dialog is open.
  const [linking, setLinking] = useState<{
    start: number;
    end: number;
    text: string;
    url: string;
  } | null>(null);
  function openLink() {
    const el = textRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const selected = draft.slice(start, end);
    const isUrl = /^https?:\/\/\S+$/.test(selected);
    setLinking({
      start,
      end,
      text: isUrl ? "" : selected,
      url: isUrl ? selected : "",
    });
  }
  function saveLink(text: string, url: string) {
    if (!linking) return;
    const link = text ? `<${url}|${text}>` : `<${url}>`;
    const value =
      draft.slice(0, linking.start) + link + draft.slice(linking.end);
    setLinking(null);
    setText(value, linking.start + link.length);
  }

  function pick(suggestion: Suggestion) {
    if (!context) return;
    if (suggestion.kind === "emoji") noteEmojiUse(suggestion.entry);
    const replacement =
      suggestion.kind === "person"
        ? `@${suggestion.user.name} `
        : suggestion.kind === "broadcast"
          ? `@${suggestion.broadcast.name} `
          : suggestion.kind === "channel"
            ? `#${suggestion.conversation.name} `
            : suggestion.kind === "command"
              ? `/${suggestion.command.name} `
              : tonedChar(suggestion.entry.char, skinTone);
    const picked =
      suggestion.kind === "person"
        ? new Map(mentions).set(suggestion.user.name, suggestion.user.id)
        : mentions;
    if (picked !== mentions) setMentions(picked);
    const value =
      draft.slice(0, context.start) + replacement + draft.slice(caret);
    setHighlight(0);
    setText(value, context.start + replacement.length, undefined, picked);
  }

  async function scheduleAt(postAt: number) {
    const text = draft.trim();
    if (!canSend || !onSchedule || attachments.length) return;
    setSending(true);
    const done = await onSchedule(
      encodeComposerText(text, mentions, peekConversations() ?? []),
      postAt,
    );
    setSending(false);
    if (done) {
      setDraft("", new Map());
      setCaret(0);
      setMentions(new Map());
    }
  }

  async function send() {
    const text = draft.trim();
    if (!canSend) return;
    // Clear at once, as Slack does: the message shows in the conversation
    // while it sends. A failed send puts it all back.
    const kept = { draft, attachments, broadcast, mentions };
    setAttachments([]);
    setDraft("", new Map());
    setCaret(0);
    setBroadcast(false);
    setMentions(new Map());
    const sent = await onSend(
      encodeComposerText(text, mentions, peekConversations() ?? []),
      broadcast,
      attachments.map((attachment) => attachment.file),
    );
    if (sent) {
      for (const attachment of kept.attachments)
        if (attachment.url) URL.revokeObjectURL(attachment.url);
      return;
    }
    setAttachments(kept.attachments);
    setDraft(kept.draft, kept.mentions);
    setCaret(kept.draft.length);
    setBroadcast(kept.broadcast);
    setMentions(kept.mentions);
  }

  return (
    <div {...stylex.props(styles.root)}>
      <LinkDialog
        initial={linking}
        onSave={saveLink}
        onClose={() => {
          setLinking(null);
          textRef.current?.focus();
        }}
      />
      {suggestions.length > 0 && (
        <div
          role="listbox"
          aria-label={mention ? "People" : channel ? "Channels" : "Emoji"}
          {...stylex.props(styles.suggestions)}
        >
          {suggestions.map((suggestion, index) => (
            <ListRow
              key={suggestionKey(suggestion)}
              role="option"
              aria-selected={suggestion === active}
              variant="bare"
              xstyle={[
                styles.suggestion,
                suggestion === active && styles.suggestionActive,
                focusStyles.ringInset,
              ]}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(suggestion)}
            >
              {suggestion.kind === "person" ? (
                <>
                  <UserAvatar
                    name={suggestion.user.name}
                    image={suggestion.user.image}
                    size={20}
                    style={{ borderRadius: radius.sm }}
                  />
                  <span {...stylex.props(styles.suggestionName)}>
                    {suggestion.user.name}
                  </span>
                  {suggestion.user.realName &&
                    suggestion.user.realName !== suggestion.user.name && (
                      <span {...stylex.props(styles.suggestionHint)}>
                        {suggestion.user.realName}
                      </span>
                    )}
                </>
              ) : suggestion.kind === "broadcast" ? (
                <>
                  <span {...stylex.props(styles.suggestionName)}>
                    @{suggestion.broadcast.name}
                  </span>
                  <span {...stylex.props(styles.suggestionHint)}>
                    {suggestion.broadcast.hint}
                  </span>
                </>
              ) : suggestion.kind === "command" ? (
                <>
                  <span {...stylex.props(styles.suggestionName)}>
                    /{suggestion.command.name}
                  </span>
                  {suggestion.command.args && (
                    <span {...stylex.props(styles.suggestionHint)}>
                      {suggestion.command.args}
                    </span>
                  )}
                  <span {...stylex.props(styles.suggestionHint)}>
                    {suggestion.command.hint}
                  </span>
                </>
              ) : suggestion.kind === "channel" ? (
                <>
                  <ConversationGlyph
                    conversation={suggestion.conversation}
                    size={20}
                  />
                  <span {...stylex.props(styles.suggestionName)}>
                    {suggestion.conversation.name}
                  </span>
                </>
              ) : (
                <>
                  <span {...stylex.props(styles.emojiChar)}>
                    {suggestion.entry.url ? (
                      <img
                        src={suggestion.entry.url}
                        alt=""
                        {...stylex.props(styles.customEmoji)}
                      />
                    ) : (
                      tonedChar(suggestion.entry.char, skinTone)
                    )}
                  </span>
                  <span {...stylex.props(styles.emojiName)}>
                    :{suggestion.entry.name}:
                  </span>
                </>
              )}
            </ListRow>
          ))}
        </div>
      )}
      {/* `composer` stays as a hook: base.css keys phone keyboard behaviour
          off the class name. */}
      <div
        className={`composer ${classString(
          styles.box,
          disabled && styles.boxDisabled,
        )}`}
      >
        {formatting && (
          <div
            role="toolbar"
            aria-label="Formatting"
            {...stylex.props(styles.formatBar)}
          >
            {FORMATS.map((item, index) =>
              item === "|" ? (
                <Divider key={index} />
              ) : (
                <Tooltip
                  key={item.kind}
                  label={item.label}
                  shortcut={item.keys}
                >
                  <Button
                    variant="ghost"
                    size="md"
                    icon={item.icon}
                    aria-label={item.label}
                    disabled={disabled}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() =>
                      item.kind === "link" ? openLink() : format(item.kind)
                    }
                  />
                </Tooltip>
              ),
            )}
          </div>
        )}
        {/* The draft styled as it will read, under a textarea whose own
            text is transparent: typing stays plain Slack markup. */}
        <div {...stylex.props(styles.fieldStack)}>
          <div
            ref={mirrorRef}
            aria-hidden
            {...stylex.props(styles.field, styles.mirror)}
          >
            {highlightRuns(draft).map((run, index) => (
              <span key={index} {...stylex.props(draftLook[run.kind])}>
                {run.text}
              </span>
            ))}
            {/* A trailing newline still takes its line, as in the textarea. */}
            {"\u200b"}
          </div>
          <Textarea
            appearance="bare"
            ref={textRef}
            onScroll={(event) => {
              if (mirrorRef.current)
                mirrorRef.current.scrollTop = event.currentTarget.scrollTop;
            }}
            // `composer-textarea` stays as a class name hook (the sidebar swipe
            // guard and SessionViewer's global keys look for it).
            className="composer-textarea"
            xstyle={[styles.field, styles.overMirror]}
            placeholder={disabled && disabledHint ? disabledHint : placeholder}
            value={draft}
            disabled={disabled}
            autoFocus={autoFocus}
            rows={1}
            // A phone keyboard's return key adds a line; the plane sends.
            enterKeyHint={isTouchPrimary ? "enter" : "send"}
            autoCapitalize="sentences"
            autoCorrect="on"
            spellCheck
            aria-label={placeholder}
            onFocus={loadPeople}
            onChange={(event) => {
              setDraft(event.target.value);
              setCaret(event.target.selectionStart);
              setHighlight(0);
            }}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData.files);
              if (acceptFiles && files.length) {
                event.preventDefault();
                addFiles(files);
                return;
              }
              // Formatted text keeps its bold, links and lists, as in Slack.
              const html = event.clipboardData.getData("text/html");
              if (!html) return;
              const body = new DOMParser().parseFromString(
                html,
                "text/html",
              ).body;
              const rich = richPaste(
                pasteMarkup(body),
                event.clipboardData.getData("text/plain"),
              );
              if (!rich) return;
              event.preventDefault();
              insert(rich);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (suggestions.length) {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  const step = event.key === "ArrowDown" ? 1 : -1;
                  setHighlight(
                    (highlight + step + suggestions.length) %
                      suggestions.length,
                  );
                  return;
                }
                if ((event.key === "Enter" || event.key === "Tab") && active) {
                  event.preventDefault();
                  pick(active);
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  setDismissedAt(context!.start);
                  return;
                }
              }
              if (event.key === "Escape" && onCancel) {
                event.preventDefault();
                onCancel();
                return;
              }
              if (
                event.key === "ArrowUp" &&
                onEditLast &&
                !draft &&
                !event.shiftKey &&
                !event.altKey
              ) {
                event.preventDefault();
                onEditLast();
                return;
              }
              const mod = event.metaKey || event.ctrlKey;
              if (mod && !event.shiftKey && event.key.toLowerCase() === "b") {
                event.preventDefault();
                format("bold");
                return;
              }
              if (mod && !event.shiftKey && event.key.toLowerCase() === "i") {
                event.preventDefault();
                format("italic");
                return;
              }
              if (
                mod &&
                event.shiftKey &&
                event.altKey &&
                event.code === "KeyC"
              ) {
                event.preventDefault();
                format("codeblock");
                return;
              }
              const shifted = SHIFT_FORMATS.get(event.code);
              if (mod && event.shiftKey && !event.altKey && shifted) {
                event.preventDefault();
                format(shifted);
                return;
              }
              if (mod && event.shiftKey && event.code === "KeyU") {
                event.preventDefault();
                openLink();
                return;
              }
              if (isSendCombo(event, sendKey)) {
                event.preventDefault();
                void send();
              }
            }}
            {...noAutofill}
          />
        </div>
        {attachments.length > 0 && (
          <div {...stylex.props(styles.attachments)}>
            <ImageThumbs
              images={images.map(({ attachment }) => attachment.url!)}
              onRemove={(i) => removeAttachment(images[i]!.index)}
              disabled={sending}
            />
            <FileChips
              files={others.map(({ attachment }) => ({
                name: attachment.file.name,
                type: attachment.file.type,
              }))}
              onRemove={(i) => removeAttachment(others[i]!.index)}
              disabled={sending}
            />
          </div>
        )}
        <div {...stylex.props(styles.toolbar)}>
          {acceptFiles && (
            <Tooltip label="Attach files">
              <Button
                variant="ghost"
                size="md"
                icon={ATTACH_GLYPH}
                aria-label="Attach files"
                disabled={disabled || sending}
                onClick={() => void pickFiles().then(addFiles)}
              />
            </Tooltip>
          )}
          <Tooltip label={formatting ? "Hide formatting" : "Show formatting"}>
            <Button
              variant="ghost"
              size="md"
              aria-label={formatting ? "Hide formatting" : "Show formatting"}
              aria-pressed={formatting}
              icon={FORMATTING_GLYPH}
              onClick={() => setFormatting(!formatting)}
            />
          </Tooltip>
          <EmojiPicker
            align="start"
            tooltip="Emoji"
            onPick={(entry) => insert(entry.char)}
            trigger={
              <Button
                variant="ghost"
                size="md"
                icon={<IconSmile size={22} />}
                aria-label="Emoji"
                disabled={disabled}
              />
            }
          />
          <Tooltip label="Mention someone">
            <Button
              variant="ghost"
              size="md"
              icon={<IconAtSign size={22} />}
              aria-label="Mention someone"
              disabled={disabled}
              onClick={() => {
                loadPeople();
                setDismissedAt(-1);
                const before = draft.slice(0, caret);
                insert(before && !/\s$/.test(before) ? " @" : "@");
              }}
            />
          </Tooltip>
          <div {...stylex.props(styles.spacer)} />
          {editingMessage ? (
            <div {...stylex.props(styles.editActions)}>
              <Button variant="default" size="sm" onClick={onCancel}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!canSend}
                onClick={() => void send()}
              >
                Save
              </Button>
            </div>
          ) : (
            <div {...stylex.props(styles.sendActions)}>
              {onSchedule && (
                <Menu.Root>
                  <Tooltip label="Schedule for later">
                    <Menu.Trigger
                      render={
                        <Button
                          variant="ghost"
                          size="md"
                          icon={CLOCK_GLYPH}
                          aria-label="Schedule for later"
                          disabled={!canSend || attachments.length > 0}
                        />
                      }
                    />
                  </Tooltip>
                  <Menu.Popup align="end" side="top">
                    <Menu.Group>
                      <Menu.GroupLabel>Schedule message</Menu.GroupLabel>
                      {schedulePresets().map((preset) => (
                        <Menu.Item
                          key={preset.label}
                          onClick={() => void scheduleAt(preset.at)}
                        >
                          <Menu.Label>{preset.label}</Menu.Label>
                          <span {...stylex.props(styles.presetTime)}>
                            {new Date(preset.at * 1000).toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                              ...clockOptions(),
                            })}
                          </span>
                        </Menu.Item>
                      ))}
                    </Menu.Group>
                  </Menu.Popup>
                </Menu.Root>
              )}
              <Tooltip label="Send now" shortcut={["↵"]}>
                <SendButton
                  touch
                  aria-label="Send message"
                  disabled={!canSend}
                  onClick={() => void send()}
                />
              </Tooltip>
            </div>
          )}
        </div>
      </div>
      {broadcastLabel && (
        <label {...stylex.props(styles.broadcast)}>
          <Checkbox
            checked={broadcast}
            onCheckedChange={(checked) => setBroadcast(checked === true)}
            disabled={disabled}
          />
          {broadcastLabel}
        </label>
      )}
    </div>
  );
}

const COLORS =
  "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke";

const styles = stylex.create({
  /** Slack's "Aa": the formatting row's show and hide toggle. */
  // Centred on its ink, cap top to underline bottom, like the icons beside
  // it: the untrimmed line box carried the font's descender space and the
  // underline hung below it, so "Aa" sat about 2px low in its button.
  formattingGlyph: {
    fontSize: text.body,
    fontWeight: weight.medium,
    textDecorationLine: "underline",
    textUnderlineOffset: geometry.underlineOffset,
    textBox: "trim-both cap alphabetic",
    paddingBottom: `calc(${geometry.underlineOffset} + ${stroke.hairline})`,
  },
  divider: {
    marginInline: space.s4,
    height: space.s20,
    width: stroke.hairline,
    flexShrink: 0,
    backgroundColor: color.divider,
  },
  root: { position: "relative" },
  /** People, channels or emoji to finish the word with, over the box. */
  suggestions: {
    position: "absolute",
    right: 0,
    bottom: "100%",
    left: 0,
    zIndex: layer.float,
    marginBottom: space.s4,
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    borderRadius: radius.popup,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s4,
  },
  suggestion: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    textAlign: "left",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    fontSize: text.body,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty: COLORS,
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  suggestionActive: { backgroundColor: color.hover },
  suggestionName: { fontWeight: weight.medium, color: color.fg },
  suggestionHint: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  emojiChar: { fontSize: text.dialogTitle },
  customEmoji: {
    display: "block",
    width: channelScale.emojiPickerImage,
    height: channelScale.emojiPickerImage,
    objectFit: "contain",
  },
  emojiName: { color: color.dim },
  /** `composer` stays on the box as a hook: other surfaces find the input by
   *  it. Like every composer box, Glass repaints it, a phone rounds its ends
   *  and the installed phone app thins its resting edge. */
  box: {
    display: "flex",
    flexDirection: "column",
    borderRadius: radius.lg,
    ["cornerShape"]: {
      default: corner.squircle,
      [media.phone]: { default: corner.squircle, ":is(.app *)": "round" },
    },
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: {
      default: color.line,
      [media.standalonePhone]: {
        default: color.line,
        ":is(.app *):not(:focus-within):not(:is(html[data-material=glass] *))":
          color.composerLine,
      },
      ":focus-within": color.lineStrong,
      ":is(html[data-material=glass] *)": color.transparent,
    },
    backgroundColor: {
      default: color.page,
      ":is(html[data-material=glass] *)": composerGlass.glassFill,
    },
    backgroundImage: {
      default: null,
      ":is(html[data-material=glass] *)": composerGlass.glassSheen,
    },
    boxShadow: {
      default: null,
      ":is(html[data-material=glass] *)": composerGlass.glassShadow,
    },
    transitionProperty: COLORS,
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  boxDisabled: { opacity: channelScale.pendingOpacity },
  formatBar: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    overflowX: "auto",
    paddingInline: space.s6,
    paddingTop: space.s6,
    scrollbarWidth: "none",
  },
  /** The draft grows with its lines up to 40% of the window. */
  /** The styled layer and the textarea share one grid cell. */
  fieldStack: { display: "grid" },
  mirror: {
    gridArea: "1 / 1",
    overflow: "hidden",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    pointerEvents: "none",
    fontSize: { default: text.body, [media.phone]: text.inputPhone },
    color: color.fg,
  },
  overMirror: {
    gridArea: "1 / 1",
    position: "relative",
    color: { default: "transparent", "::placeholder": color.faint },
    caretColor: color.fg,
  },
  field: {
    scrollbarGutter: "stable",
    maxHeight: channelScale.draftMaxHeight,
    minHeight: controlHeight.touch,
    paddingInline: space.s14,
    paddingBlock: space.s10,
    lineHeight: leading.relaxed,
    fieldSizing: "content",
  },
  attachments: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-start",
    columnGap: space.s8,
    paddingInline: space.s14,
    paddingBottom: space.s4,
  },
  toolbar: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    paddingInline: space.s6,
    paddingBottom: space.s6,
  },
  spacer: { minWidth: 0, flex: "1 1 0%" },
  editActions: { display: "flex", alignItems: "center", gap: space.s6 },
  sendActions: { display: "flex", alignItems: "center", gap: space.s2 },
  presetTime: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  broadcast: {
    marginTop: space.s8,
    display: "flex",
    minHeight: {
      default: controlHeight.md,
      [media.phone]: controlHeight.touch,
    },
    cursor: "pointer",
    alignItems: "center",
    gap: space.s8,
    paddingLeft: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
    userSelect: "none",
  },
});

const FORMATTING_GLYPH = (
  <span {...stylex.props(styles.formattingGlyph)}>Aa</span>
);

/** The composer's styled layer, one look per kind of run. */
const draftLook = stylex.create({
  plain: {},
  marker: { color: color.faint },
  bold: { textShadow: channelScale.draftBold },
  // An italic face is narrower than the upright one, which would pull the
  // layer out of line with the caret: italic shows by its faded markers.
  italic: {},
  strike: { textDecorationLine: "line-through" },
  code: {
    borderRadius: radius.sm,
    backgroundColor: color.hover,
  },
  mention: {
    borderRadius: radius.sm,
    backgroundColor: color.accentSoft,
    color: color.link,
  },
  quote: { color: color.dim },
});
