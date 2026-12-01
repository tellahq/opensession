import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { askCardStyles } from "../lib/ask-card-classes";
import { BASE_PATH } from "../lib/base";
import { AGENT_NAME } from "../lib/brand";
import { MAX_FILE_UPLOAD_BYTES, formatBytes, uploadFile } from "../lib/images";
import type { WSServerMessage } from "../lib/types";
import { useSessionSocket } from "../hooks/useSessionSocket";
import { Button } from "../ui/button";
import { pickFiles } from "../lib/file-picker";
import { Dot } from "../ui/status";
import { SELECTABLE } from "../ui/dialog-styles";
import {
  color,
  leading,
  media,
  motion,
  radius,
  shadow,
  space,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";

type FileRequest = NonNullable<
  Extract<WSServerMessage, { type: "local_files_request" }>["fileRequest"]
>;

type Picked = { name: string; size: number; fraction: number };

/** Upload the picked files, then answer the request with their staged paths.
 *  Outside the component so its throws stay out of React Compiler's way. */
async function uploadAndAnswer(
  picked: File[],
  options: {
    sessionId: string;
    requestId: string;
    signal: AbortSignal;
    onProgress: (index: number) => (fraction: number) => void;
    onSending: () => void;
  },
): Promise<void> {
  // One file at a time: each large file already sends several chunks in
  // parallel, which is what fills the connection.
  const uploaded: { name: string; path: string }[] = [];
  for (const [index, file] of picked.entries()) {
    uploaded.push(
      await uploadFile(file, options.signal, options.onProgress(index)),
    );
    options.onProgress(index)(1);
  }
  options.onSending();
  const res = await fetch(`${BASE_PATH}/api/local-files/${options.requestId}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId: options.sessionId, files: uploaded }),
    signal: options.signal,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || "Couldn't send the files");
  }
}

/**
 * The agent asked for files from this person's computer
 * (opensession-local-files). The card stays up until someone answers, the
 * request expires, or the agent's call ends; any viewer of the session can
 * answer. Files go up through the same chunked, resumable upload the composer
 * uses, so a multi-gigabyte video is fine.
 */
export function LocalFilesRequestCard({ sessionId }: { sessionId: string }) {
  const { addHandler } = useSessionSocket();
  const [request, setRequest] = useState<FileRequest | null>(null);

  useEffect(() => {
    let live = true;
    // The broadcast only reaches viewers who were here when it went out; a
    // viewer arriving later asks.
    fetch(
      `${BASE_PATH}/api/local-files?sessionId=${encodeURIComponent(sessionId)}`,
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (live && body) setRequest(body.request ?? null);
      })
      .catch(() => {});
    const off = addHandler((message) => {
      if (message.type === "local_files_request") {
        if (message.sessionId === sessionId) setRequest(message.fileRequest);
      } else if (
        message.type === "local_files_request_resolved" &&
        message.sessionId === sessionId
      ) {
        setRequest((current) =>
          current?.id === message.requestId ? null : current,
        );
      }
    });
    return () => {
      live = false;
      off();
    };
  }, [sessionId, addHandler]);

  if (!request) return null;
  return (
    <RequestCard key={request.id} sessionId={sessionId} request={request} />
  );
}

function RequestCard({
  sessionId,
  request,
}: {
  sessionId: string;
  request: FileRequest;
}) {
  const [phase, setPhase] = useState<"idle" | "uploading" | "sending">("idle");
  const [files, setFiles] = useState<Picked[]>([]);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  // The request closing (answered elsewhere, expired) unmounts the card, and
  // an upload for it has nowhere to go.
  useEffect(() => () => controllerRef.current?.abort(), []);

  async function send(picked: File[]) {
    if (!picked.length) return;
    const tooBig = picked.find((file) => file.size > MAX_FILE_UPLOAD_BYTES);
    if (tooBig) {
      setError(
        `${tooBig.name} is too large (max ${formatBytes(MAX_FILE_UPLOAD_BYTES)}).`,
      );
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setError(null);
    setPhase("uploading");
    setFiles(
      picked.map((file) => ({ name: file.name, size: file.size, fraction: 0 })),
    );
    const progress = (index: number) => (fraction: number) =>
      setFiles((current) =>
        current.map((file, i) =>
          i === index ? { ...file, fraction: Math.min(1, fraction) } : file,
        ),
      );
    try {
      await uploadAndAnswer(picked, {
        sessionId,
        requestId: request.id,
        signal: controller.signal,
        onProgress: progress,
        onSending: () => setPhase("sending"),
      });
      // The resolved broadcast closes the card for every viewer.
    } catch (caught) {
      if (controller.signal.aborted) return;
      setPhase("idle");
      setFiles([]);
      setError(
        caught instanceof Error ? caught.message : "Couldn't send the files",
      );
    }
  }

  function cancel() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setPhase("idle");
    setFiles([]);
  }

  async function decline() {
    const res = await fetch(
      `${BASE_PATH}/api/local-files/${request.id}/decline`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId }),
      },
    ).catch(() => null);
    if (!res?.ok) setError("Couldn't decline. Try again.");
  }

  const total = files.reduce((sum, file) => sum + file.size, 0);
  const done = files.reduce((sum, file) => sum + file.size * file.fraction, 0);
  const percent = total ? Math.floor((done / total) * 100) : 0;

  return (
    <section {...stylex.props(askCardStyles.shell)} aria-label="File request">
      <div {...stylex.props(styles.status)}>
        {/* Dot sets no shadow, so the halo class collides with nothing. */}
        <Dot
          tone="green"
          size="sm"
          className={stylex.props(styles.halo).className}
        />
        <span {...stylex.props(styles.statusLabel)}>
          {AGENT_NAME} is asking for {request.multiple ? "files" : "a file"}
        </span>
      </div>
      <div {...stylex.props(styles.copy)}>
        <p {...stylex.props(styles.purpose)}>{request.purpose}</p>
        {request.hint && (
          // `selectable`: supporting copy stays selectable (base.css).
          <p className={`${SELECTABLE} ${stylex.props(styles.hint).className}`}>
            {request.hint}
          </p>
        )}
      </div>

      {files.length > 0 && (
        <div {...stylex.props(styles.upload)}>
          <ul {...stylex.props(styles.files)}>
            {files.map((file, index) => (
              <li key={index} {...stylex.props(styles.file)}>
                <span {...stylex.props(styles.fileName)}>{file.name}</span>
                <span {...stylex.props(styles.fileSize)}>
                  {formatBytes(file.size)}
                </span>
              </li>
            ))}
          </ul>
          <div
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            {...stylex.props(styles.track)}
          >
            <div
              {...stylex.props(styles.fill)}
              style={{ width: `${percent}%` }}
            />
          </div>
          <span {...stylex.props(styles.progressText)}>
            {phase === "sending"
              ? "Sending to the session…"
              : `${formatBytes(done)} of ${formatBytes(total)} · ${percent}%`}
          </span>
        </div>
      )}

      {error && (
        <p {...stylex.props(styles.error)} role="alert">
          {error}
        </p>
      )}

      <div {...stylex.props(styles.actions)}>
        {phase === "idle" ? (
          <>
            <Button variant="soft" size="lg" onClick={() => void decline()}>
              Decline
            </Button>
            <Button
              variant="primary"
              size="lg"
              onClick={() =>
                void pickFiles({ multiple: request.multiple }).then(send)
              }
            >
              {request.multiple ? "Choose files…" : "Choose a file…"}
            </Button>
          </>
        ) : (
          <Button
            variant="soft"
            size="lg"
            onClick={cancel}
            disabled={phase === "sending"}
          >
            Cancel upload
          </Button>
        )}
      </div>
    </section>
  );
}

const styles = stylex.create({
  status: { display: "flex", alignItems: "center", gap: space.s8 },
  halo: { boxShadow: shadow.haloGreen },
  statusLabel: {
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
  copy: { display: "flex", flexDirection: "column", gap: space.s4 },
  purpose: {
    margin: 0,
    fontSize: text.body,
    lineHeight: leading.box24,
    overflowWrap: "anywhere",
    color: color.fg,
  },
  hint: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    overflowWrap: "anywhere",
    color: color.dim,
  },
  upload: { display: "flex", flexDirection: "column", gap: space.s8 },
  files: {
    margin: 0,
    display: "flex",
    listStyleType: "none",
    flexDirection: "column",
    gap: space.s4,
    padding: 0,
  },
  file: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  fileName: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.fg,
  },
  fileSize: { flexShrink: 0, fontVariantNumeric: "tabular-nums" },
  track: {
    height: space.s6,
    overflow: "hidden",
    borderRadius: radius.pill,
    backgroundColor: tint.fg8,
  },
  fill: {
    height: "100%",
    borderRadius: radius.pill,
    backgroundColor: color.fg,
    transitionProperty: { default: "width", [media.reducedMotion]: "none" },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.long,
  },
  progressText: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  error: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.red,
  },
  actions: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s8,
  },
});
