import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  fetchShippedChangeChannels,
  fetchSlackUsers,
  updateSlackComposer,
} from "../lib/api/shipped-changes";
import {
  decodeSlackMentions,
  encodeSlackMentions,
  type SlackMentionUser,
} from "../../shared/slack-mentions";
import { useSlackMentions } from "./useSlackMentions";
import { imageFilesFromPaste, uploadFile } from "../lib/images";
import { noAutofill } from "../lib/composer-autofill";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { composerBox, composerBoxExpanded } from "../lib/composer-classes";
import { FilePicker } from "../ui/file-input";
import { Textarea } from "../ui/input";
import { SearchSelect } from "../ui/combobox";
import { toast } from "../ui/toast";
import { Tooltip } from "../ui/tooltip";
import { BrandMark } from "./BrandMark";
import { ImageThumbs } from "./ImageThumbs";
import { IconPlus, IconUndo, IconX } from "./icons";
import { Spinner } from "../ui/spinner";

const MAX_SLACK_IMAGE_BYTES = 20 * 1024 * 1024;

export interface SlackSent {
  channelName: string;
  permalink?: string;
  receiptKey?: string;
  /** Where the message landed, so the sender can take it back out again. */
  channelId?: string;
  ts?: string;
}

export function SlackSentNotice({
  channelName,
  permalink,
  onSendAnother,
  onUndo,
}: SlackSent & {
  onSendAnother: () => void;
  onUndo?: () => void | Promise<void>;
}) {
  const [undoing, setUndoing] = useState(false);
  return (
    <div className="mx-auto mt-2 mb-6 flex w-full max-w-[var(--session-col)] items-center gap-1.5 px-1 text-label leading-5 text-dim">
      <BrandMark name="slack" size={12} />
      <span>
        Sent to <span className="font-semibold text-fg">#{channelName}</span>
      </span>
      {permalink && (
        <>
          <span aria-hidden className="text-faint">
            ·
          </span>
          <a
            className="focus-ring rounded-sm text-dim underline decoration-line underline-offset-2 transition-colors hover:text-fg hover:decoration-current"
            href={permalink}
            target="_blank"
            rel="noreferrer"
          >
            Open in Slack
          </a>
        </>
      )}
      <div className="ml-auto flex items-center gap-0.5">
        {onUndo && (
          <Tooltip label="Undo" side="bottom">
            <Button
              variant="ghost"
              size="sm"
              icon={undoing ? <Spinner size="sm" /> : <IconUndo size={20} />}
              aria-label="Undo"
              disabled={undoing}
              onClick={async () => {
                setUndoing(true);
                await (async () => {
                  await onUndo();
                })().finally(async () => {
                  setUndoing(false);
                });
              }}
            />
          </Tooltip>
        )}
        <Button variant="ghost" size="sm" onClick={onSendAnother}>
          Send another
        </Button>
      </div>
    </div>
  );
}

export interface ShippedChangeComposerProps {
  sessionId: string;
  defaultMessage: string;
  screenshot?: string;
  initialScreenshots?: string[];
  reconnectRequired?: boolean;
  status: "idle" | "sharing";
  onShare: (message: string, channel: string, screenshots: string[]) => void;
  onReconnectSlack?: () => void;
  onCancel?: () => void;
  loadChannels?: () => Promise<{
    channels: Array<{ id: string; name: string }>;
    defaultChannel?: string;
    canUploadImages?: boolean;
  }>;
  defaultChannel?: string;
  /** The pending composer to update while the human edits it. */
  draftId?: string;
  /** A better first draft is still being written; `defaultMessage` will
   *  change once it lands, unless the person has started editing. */
  drafting?: boolean;
  nextMessage?: string;
  sent?: SlackSent;
  /** Offered on the receipt while the message is still deletable in Slack. */
  onUndo?: () => void | Promise<void>;
}

export function ShippedChangeComposer({
  sessionId,
  defaultMessage,
  screenshot,
  initialScreenshots,
  reconnectRequired = false,
  status,
  onShare,
  onReconnectSlack,
  onCancel,
  loadChannels,
  defaultChannel,
  draftId,
  drafting = false,
  nextMessage,
  sent,
  onUndo,
}: ShippedChangeComposerProps) {
  const [message, setMessage] = useState(defaultMessage);
  const [channels, setChannels] = useState<Array<{ id: string; name: string }>>(
    [],
  );
  const [channel, setChannel] = useState("");
  const [screenshots, setScreenshots] = useState<string[]>(() =>
    [...(screenshot ? [screenshot] : []), ...(initialScreenshots || [])]
      .filter((path, index, all) => all.indexOf(path) === index)
      .slice(0, 10),
  );
  const [uploading, setUploading] = useState(false);
  const [awaitingSlack, setAwaitingSlack] = useState(false);
  const [canUploadImages, setCanUploadImages] = useState(true);
  const [composingAfterSent, setComposingAfterSent] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [slackUsers, setSlackUsers] = useState<SlackMentionUser[]>([]);
  // Name -> Slack id for every person mentioned, so the sent text notifies
  // them while the textarea keeps showing "@Name".
  const mentionsRef = useRef(new Map<string, string>());
  const readable = (text: string) => {
    const decoded = decodeSlackMentions(text, slackUsers);
    for (const [name, id] of decoded.mentions)
      mentionsRef.current.set(name, id);
    return decoded.text;
  };
  const slackMessage = (text: string) =>
    encodeSlackMentions(text, mentionsRef.current);
  // A pick counts as an edit. It has its own ref because the compiler
  // freezes whatever the picker's callback captures.
  const mentionPickedRef = useRef(false);
  const mentions = useSlackMentions({
    value: message,
    onPick: (next, user) => {
      mentionsRef.current.set(user.name, user.id);
      mentionPickedRef.current = true;
      setMessage(next);
    },
    textareaRef,
    users: slackUsers,
  });
  const sessionRef = useRef(sessionId);
  const draftDirtyRef = useRef(false);
  // A channel the person picked stays picked when a suggested one arrives.
  const channelPickedRef = useRef(false);
  const sentKey = sent
    ? `${sent.channelName}\0${sent.permalink || ""}\0${sent.receiptKey || ""}`
    : "";

  useEffect(() => {
    const sessionChanged = sessionRef.current !== sessionId;
    if (sessionChanged) {
      draftDirtyRef.current = false;
      mentionPickedRef.current = false;
      channelPickedRef.current = false;
      mentionsRef.current = new Map();
    }
    // A new default (the written draft arriving after the title fallback, a
    // walkthrough landing) replaces the text only while it is still ours;
    // once the person has typed, their words stay.
    const dirty = draftDirtyRef.current || mentionPickedRef.current;
    if (!dirty) {
      const decoded = decodeSlackMentions(defaultMessage, slackUsers);
      for (const [name, id] of decoded.mentions)
        mentionsRef.current.set(name, id);
      setMessage(decoded.text);
    }
    if (sessionChanged || (draftId && !dirty)) {
      sessionRef.current = sessionId;
      setScreenshots(
        [...(screenshot ? [screenshot] : []), ...(initialScreenshots || [])]
          .filter((path, index, all) => all.indexOf(path) === index)
          .slice(0, 10),
      );
    }
    // slackUsers: a draft's mention tokens read as names once the roster lands.
  }, [
    defaultMessage,
    screenshot,
    initialScreenshots,
    sessionId,
    draftId,
    slackUsers,
  ]);
  useEffect(() => {
    let current = true;
    void fetchSlackUsers().then((users) => {
      if (current) setSlackUsers(users);
    });
    return () => {
      current = false;
    };
  }, []);
  useEffect(() => {
    setScreenshots((current) =>
      screenshot && !current.includes(screenshot)
        ? [screenshot, ...current]
        : current,
    );
  }, [screenshot]);
  useEffect(() => {
    setComposingAfterSent(false);
  }, [sentKey]);
  useEffect(() => {
    if (sent && !composingAfterSent) return;
    let current = true;
    (loadChannels ? loadChannels() : fetchShippedChangeChannels(sessionId))
      .then((result) => {
        if (!current) return;
        setChannels(result.channels);
        setCanUploadImages(result.canUploadImages !== false);
        const preferred = defaultChannel || result.defaultChannel;
        const preferredChannel = result.channels.some(
          (candidate) =>
            candidate.id === preferred ||
            candidate.name === preferred?.replace(/^#/, ""),
        )
          ? result.channels.find(
              (candidate) =>
                candidate.id === preferred ||
                candidate.name === preferred?.replace(/^#/, ""),
            )!.id
          : result.channels[0]?.id || "";
        setChannel((current) =>
          ((draftId && (draftDirtyRef.current || mentionPickedRef.current)) ||
            channelPickedRef.current) &&
          result.channels.some((candidate) => candidate.id === current)
            ? current
            : preferredChannel,
        );
      })
      .catch(() => {
        if (current) setChannels([]);
      });
    return () => {
      current = false;
    };
  }, [
    sessionId,
    loadChannels,
    defaultChannel,
    sent,
    composingAfterSent,
    draftId,
  ]);
  const persistSlackDraft = useEffectEvent((keepalive = false) => {
    if (!draftId) return;
    void updateSlackComposer(
      sessionId,
      {
        requestId: draftId,
        message: slackMessage(message),
        channel,
        screenshots,
      },
      keepalive,
    ).catch(() => {});
  });
  const draftMountedRef = useRef(false);
  useEffect(() => {
    if (!draftId) return;
    if (!draftMountedRef.current) {
      draftMountedRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => persistSlackDraft(), 400);
    return () => window.clearTimeout(timer);
  }, [draftId, message, channel, screenshots]);
  useEffect(() => {
    if (!draftId) return;
    const flush = () => persistSlackDraft(true);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      persistSlackDraft();
    };
  }, [draftId]);
  const addImages = async (files: File[]) => {
    const candidates = files.filter((file) => file.type.startsWith("image/"));
    const oversized = candidates.find(
      (file) => file.size > MAX_SLACK_IMAGE_BYTES,
    );
    if (oversized) {
      toast(`${oversized.name} is larger than Slack's 20 MB image limit`, {
        variant: "error",
      });
    }
    const images = candidates
      .filter((file) => file.size <= MAX_SLACK_IMAGE_BYTES)
      .slice(0, 10 - screenshots.length);
    if (!images.length) return;
    setUploading(true);
    await (async () => {
      const uploaded = await Promise.all(
        images.map((file) => uploadFile(file)),
      );
      draftDirtyRef.current = true;
      setScreenshots((current) =>
        [...new Set([...current, ...uploaded.map((file) => file.path)])].slice(
          0,
          10,
        ),
      );
    })()
      .catch(async (error) => {
        toast(
          error instanceof Error ? error.message : "Couldn't add that image",
          {
            variant: "error",
          },
        );
      })
      .finally(async () => {
        setUploading(false);
      });
  };
  const mediaUrl = (path: string) =>
    path.startsWith("/media?")
      ? path
      : `/media?path=${encodeURIComponent(path)}`;
  const reconnect = async () => {
    if (!onReconnectSlack) return;
    setAwaitingSlack(true);
    await (async () => {
      await onReconnectSlack();
      for (let attempt = 0; attempt < 24; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5_000));
        const result = await (loadChannels
          ? loadChannels()
          : fetchShippedChangeChannels(sessionId));
        setChannels(result.channels);
        setCanUploadImages(result.canUploadImages !== false);
        if (result.canUploadImages !== false) return;
      }
      toast("Slack access is still waiting for approval", { variant: "error" });
    })()
      .catch(async (error) => {
        toast(
          error instanceof Error ? error.message : "Couldn't reconnect Slack",
          { variant: "error" },
        );
      })
      .finally(async () => {
        setAwaitingSlack(false);
      });
  };

  const needsReconnect =
    reconnectRequired || (!canUploadImages && screenshots.length > 0);
  const canSend =
    status === "idle" &&
    !awaitingSlack &&
    !needsReconnect &&
    (message.trim() !== "" || screenshots.length > 0) &&
    channel !== "" &&
    !uploading;

  if (sent && !composingAfterSent) {
    return (
      <SlackSentNotice
        {...sent}
        onUndo={onUndo}
        onSendAnother={() => {
          setMessage(readable(nextMessage?.trim().slice(0, 500) || ""));
          setScreenshots([]);
          setComposingAfterSent(true);
        }}
      />
    );
  }

  return (
    <div className="mx-auto mt-2 mb-6 w-full max-w-[var(--session-col)]">
      <div className="mb-2 flex items-center gap-1.5 px-1 text-label leading-5 text-dim">
        <BrandMark name="slack" size={12} />
        <span className="font-semibold">Send to Slack</span>
        {drafting && (
          <>
            <span aria-hidden className="text-faint">
              ·
            </span>
            <span className="text-faint" role="status">
              Drafting…
            </span>
          </>
        )}
        {onCancel && (
          <Tooltip label="Close" side="bottom">
            <Button
              variant="quiet"
              className="ml-auto"
              icon={<IconX size={20} />}
              aria-label="Close"
              disabled={status !== "idle"}
              onClick={onCancel}
            />
          </Tooltip>
        )}
      </div>
      {/* `pwa-composer-edge` keeps this card aligned with the shared composer. */}
      <div
        className={cn("pwa-composer-edge", composerBox, composerBoxExpanded)}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (status === "idle")
            void addImages(Array.from(event.dataTransfer.files));
        }}
      >
        <Textarea
          appearance="bare"
          ref={textareaRef}
          {...mentions.inputProps}
          className="min-h-14 max-h-32 [field-sizing:content]"
          aria-label="Slack message"
          placeholder="Type @ to mention someone"
          {...noAutofill}
          value={message}
          maxLength={500}
          disabled={status !== "idle"}
          onChange={(event) => {
            draftDirtyRef.current = true;
            setMessage(event.target.value);
          }}
          onKeyUp={mentions.sync}
          onClick={mentions.sync}
          onBlur={mentions.close}
          onKeyDown={(event) => {
            if (mentions.handleKeyDown(event)) return;
            // Cmd+Enter (Ctrl+Enter off Mac) sends; plain Enter stays a newline.
            if (
              event.key !== "Enter" ||
              !(event.metaKey || event.ctrlKey) ||
              event.nativeEvent.isComposing
            )
              return;
            event.preventDefault();
            if (canSend)
              onShare(slackMessage(message.trim()), channel, screenshots);
          }}
          onPaste={(event) => {
            const files = imageFilesFromPaste(event);
            if (files.length) {
              event.preventDefault();
              void addImages(files);
            }
          }}
        />
        {mentions.popup}
        {screenshots.length > 0 && (
          // The composer's own attachment row: open in the lightbox, remove
          // with the corner ✕.
          <div className="mt-2">
            <ImageThumbs
              images={screenshots.map(mediaUrl)}
              disabled={status !== "idle"}
              onRemove={(index) => {
                draftDirtyRef.current = true;
                setScreenshots((current) =>
                  current.filter((_, i) => i !== index),
                );
              }}
            />
          </div>
        )}
        <div className="mt-2.5 flex items-center gap-1.5 phone:mt-2">
          <FilePicker
            ref={fileInputRef}
            accept="image/*"
            multiple
            onChange={(event) => {
              void addImages(Array.from(event.target.files || []));
              event.currentTarget.value = "";
            }}
          />
          <Button
            variant="ghost"
            aria-label="Add images"
            title="Add images"
            icon={uploading ? <Spinner size="md" /> : <IconPlus size={20} />}
            disabled={
              status !== "idle" || uploading || screenshots.length >= 10
            }
            onClick={() => fileInputRef.current?.click()}
          />
          <div className="flex-1" />
          {/* Searchable: the list is every public channel plus the person's
					    private ones, configured ones first, so it runs to hundreds of rows. */}
          <SearchSelect
            label="Slack channel"
            className="w-32 phone:w-36"
            value={channel}
            options={channels.map((candidate) => ({
              value: candidate.id,
              label: `#${candidate.name}`,
            }))}
            placeholder={
              channels.length === 0 ? "No channels" : "Choose a channel"
            }
            searchPlaceholder="Search channels"
            emptyText="No channels match"
            onChange={(nextChannel) => {
              draftDirtyRef.current = true;
              channelPickedRef.current = true;
              setChannel(nextChannel);
            }}
            disabled={status !== "idle" || channels.length === 0}
          />
          <Button
            variant="primary"
            size="md"
            icon={<BrandMark name="slack" size={12} />}
            disabled={
              status !== "idle" ||
              awaitingSlack ||
              (!needsReconnect && !canSend)
            }
            onClick={() =>
              needsReconnect
                ? void reconnect()
                : onShare(slackMessage(message.trim()), channel, screenshots)
            }
          >
            {awaitingSlack
              ? "Waiting…"
              : needsReconnect
                ? "Reconnect"
                : status === "sharing"
                  ? "Sending…"
                  : "Send"}
          </Button>
        </div>
      </div>
    </div>
  );
}
