import * as stylex from "@stylexjs/stylex";
import { geometry, space } from "../ui/tokens.stylex";
import { AGENT_NAME } from "../lib/brand";
import React, { useEffect, useRef, useState } from "react";
import type { WSClientMessage, WSServerMessage } from "../lib/types";
import {
  fetchModels,
  fetchPlainThreadById,
  type ModelOption,
} from "../lib/api";
import { Composer } from "./Composer";
import { useCurrentUser } from "./UserPicker";
import { ConversationPane } from "./ConversationPane";
import { loadDraft, saveDraft, clearDraft } from "../lib/drafts";
import {
  resolveNewSessionEffort,
  resolveNewSessionModel,
} from "../lib/default-model-pref";
import { InlineAlert } from "../ui/state";

interface Props {
  /** The Plain thread id — the preview's key. */
  threadId: string;
  connected: boolean;
  send: (msg: WSClientMessage) => void;
  addHandler: (handler: (msg: WSServerMessage) => void) => () => void;
  /** Navigate into a session (the triage button resolves to one over HTTP). */
  onOpenSession: (id: string) => void;
}

/**
 * Session-less support-ticket view: what a sidebar Support row opens when no
 * session is linked to the Plain thread yet. The conversation itself is the
 * shared ConversationPane (also the workspace Conversation tab); this wrapper
 * adds the composer at the bottom that creates a fresh linked session on the
 * first message (`create_session` with `plainThreadId` — the server files it
 * under the ticket's one workspace) — App navigates into it on
 * `session_created` exactly like the PR preview.
 */
export function SupportPreview({
  threadId,
  connected,
  send,
  addHandler,
  onOpenSession,
}: Props) {
  const draftKey = `support-preview:${threadId}`;
  const [prompt, setPrompt] = useState(() => loadDraft(draftKey).text);
  useEffect(() => {
    saveDraft(draftKey, { text: prompt });
  }, [draftKey, prompt]);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  // Try again resends what the failed start sent, pasted text included.
  const lastStartOpts = useRef<{ pastedTexts?: string[] } | undefined>(
    undefined,
  );
  const startingRef = useRef(false);
  const startTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [ticketName, setTicketName] = useState<string | null>(null);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [defaultModel, setDefaultModel] = useState("");
  const [model, setModel] = useState(""); // "" = default
  const currentUser = useCurrentUser();

  // The workspace-name hint for the create (the pane loads the full thread
  // itself; this fetch only feeds the title fallback and is best-effort).
  useEffect(() => {
    let alive = true;
    fetchPlainThreadById(threadId)
      .then((t) => {
        if (alive)
          setTicketName(
            t?.title || t?.customer?.name || t?.customer?.email || null,
          );
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [threadId]);

  useEffect(() => {
    fetchModels()
      .then(async (m) => {
        setModels(m.models);
        setDefaultModel(m.default);
        // Preselect this person's own default model (Settings →
        // Preferences); "" keeps the instance default.
        const preselect = await resolveNewSessionModel(m);
        if (preselect) setModel((current) => current || preselect);
      })
      .catch(() => {});
  }, []);

  // Success navigates away on session_created (App handles it); on failure the
  // `starting` lock would stick forever — reset on server error or timeout
  // (same pattern as the PR preview).
  useEffect(() => {
    return addHandler((msg) => {
      if (msg.type === "error" && startingRef.current) {
        clearTimeout(startTimer.current);
        startingRef.current = false;
        setStarting(false);
        setStartError(msg.message || "Failed to start the session.");
      } else if (msg.type === "session_created" && startingRef.current) {
        clearDraft(draftKey);
      }
    });
  }, [addHandler, draftKey]);
  useEffect(() => () => clearTimeout(startTimer.current), []);

  // The Composer hands over the draft it sends: its field can be a frame
  // ahead of `prompt`, which catches up after the key is painted.
  function handleStart(text: string, opts?: { pastedTexts?: string[] }) {
    const q = text.trim();
    const pastedTexts = opts?.pastedTexts ?? [];
    lastStartOpts.current = opts;
    if ((!q && pastedTexts.length === 0) || starting || !connected) return;
    setStarting(true);
    startingRef.current = true;
    setStartError(null);
    clearTimeout(startTimer.current);
    startTimer.current = setTimeout(() => {
      if (!startingRef.current) return;
      startingRef.current = false;
      setStarting(false);
      setStartError(`${AGENT_NAME} didn't respond.`);
    }, 15_000);
    const message: Extract<WSClientMessage, { type: "create_session" }> = {
      type: "create_session",
      mode: "ask",
      branch: "",
      prompt: q,
      user: currentUser,
      plainThreadId: threadId,
      // Title hint for a first-time workspace resolve (the server files the
      // session under the ticket's ONE workspace — see workspace-resolve.ts).
      createWorkspace: {
        name: (ticketName ? `Support: ${ticketName}` : "Support ticket").slice(
          0,
          80,
        ),
      },
    };
    if (model) message.model = model;
    // This person's default effort (Settings → Preferences), when the model
    // the session starts on offers it.
    const preferredEffort = resolveNewSessionEffort(
      { models, default: defaultModel },
      model,
    );
    if (preferredEffort) message.effort = preferredEffort;
    if (pastedTexts.length) message.pastedTexts = pastedTexts;
    send(message);
    // App navigates into the session on session_created
  }

  return (
    <div {...stylex.props(styles.page)}>
      <ConversationPane threadId={threadId} onOpenSession={onOpenSession} />

      <div {...stylex.props(styles.composer)}>
        <Composer
          value={prompt}
          onChange={setPrompt}
          config={{
            placeholder: starting
              ? "Starting…"
              : "Start a session on this ticket…",
            disabled: starting,
            sendDisabled: starting || !connected || !prompt.trim(),
            sendTitle: "Start session on this ticket (Enter)",
            models,
            defaultModel,
            model,
            modelTitle: "Model for this session",
          }}
          actions={{
            onSend: handleStart,
            onModelChange: setModel,
          }}
        />
        {startError && (
          <InlineAlert
            appearance="plain"
            xstyle={styles.alert}
            onRetry={() => handleStart(prompt, lastStartOpts.current)}
            onDismiss={() => setStartError(null)}
          >
            {startError}
          </InlineAlert>
        )}
      </div>
    </div>
  );
}

const styles = stylex.create({
  page: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    minHeight: 0,
  },
  composer: {
    width: "100%",
    maxWidth: geometry.pageNarrow,
    marginInline: "auto",
    paddingInline: space.s20,
    paddingBottom: space.s20,
    flexShrink: 0,
  },
  alert: { marginTop: space.s8, paddingInline: space.s16 },
});
