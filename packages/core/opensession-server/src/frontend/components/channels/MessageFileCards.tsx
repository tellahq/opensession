import { useRef, useState } from "react";
import { fileSrc, type MessageFile } from "../../lib/api/slack-channels";
import { formatBytes } from "../../lib/images";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { Tooltip } from "../../ui/tooltip";
import { IconDownload, IconFile, IconPause, IconPlay } from "../icons";

const PLAY_GLYPH = <IconPlay size={20} />;
const PAUSE_GLYPH = <IconPause size={20} />;
const DOWNLOAD_GLYPH = <IconDownload size={20} />;
const FILE_GLYPH = <IconFile size={22} className="shrink-0 text-dim" />;
/** Bars drawn when Slack sent no waveform: a gentle, even shape. */
const FLAT_BARS = Array.from(
  { length: 40 },
  (_, i) => 30 + Math.round(20 * Math.abs(Math.sin(i * 0.7))),
);

/** "0:04", "12:30". */
function clipTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Save a file through the proxy, under its own name. */
function save(file: MessageFile) {
  if (!file.download) return;
  const link = document.createElement("a");
  link.href = fileSrc(file.download);
  link.download = file.name;
  link.click();
}

function DownloadButton({ file }: { file: MessageFile }) {
  if (!file.download) return null;
  return (
    <Tooltip label="Download">
      <Button
        variant="ghost"
        size="md"
        icon={DOWNLOAD_GLYPH}
        aria-label={`Download ${file.name}`}
        onClick={() => save(file)}
      />
    </Tooltip>
  );
}

/**
 * Slack's audio clip and voice memo: play and pause, the clip's waveform
 * filling as it plays (drag or arrow keys to seek), and the time left.
 */
export function AudioClip({
  file,
  audio,
}: {
  file: MessageFile;
  audio: string;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState((file.durationMs ?? 0) / 1000);
  const bars = file.waveform ?? FLAT_BARS;
  const done = length > 0 ? at / length : 0;
  const seek = (to: number) => {
    const next = Math.max(0, Math.min(length, to));
    if (ref.current) ref.current.currentTime = next;
    setAt(next);
  };
  const scrubTo = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    seek(((event.clientX - rect.left) / rect.width) * length);
  };
  return (
    <div className="flex w-full max-w-90 items-center gap-2 rounded-lg border border-line py-1.5 pr-1.5 pl-1.5">
      <audio
        ref={ref}
        src={fileSrc(audio)}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setAt(0);
        }}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          const seconds = event.currentTarget.duration;
          if (Number.isFinite(seconds) && seconds > 0) setLength(seconds);
        }}
      />
      <Button
        variant="soft"
        size="md"
        icon={playing ? PAUSE_GLYPH : PLAY_GLYPH}
        aria-label={playing ? `Pause ${file.name}` : `Play ${file.name}`}
        onClick={() => {
          const el = ref.current;
          if (!el) return;
          if (el.paused) void el.play().catch(() => setPlaying(false));
          else el.pause();
        }}
      />
      <div
        role="slider"
        tabIndex={0}
        aria-label={`Seek ${file.name}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(length)}
        aria-valuenow={Math.round(at)}
        aria-valuetext={`${clipTime(at)} of ${clipTime(length)}`}
        className="flex h-8 min-w-0 flex-1 cursor-pointer touch-none items-center gap-px rounded-sm"
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          seek(at + (event.key === "ArrowLeft" ? -2 : 2));
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          scrubTo(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            scrubTo(event);
        }}
      >
        {bars.map((height, index) => (
          <span
            key={index}
            aria-hidden
            className={cn(
              "min-w-0.5 flex-1 rounded-full",
              index / bars.length < done ? "bg-accent" : "bg-line-strong",
            )}
            style={{ height: `${Math.max(12, height)}%` }}
          />
        ))}
      </div>
      <span className="w-10 shrink-0 text-right text-meta text-dim tabular-nums">
        {clipTime(playing || at ? length - at : length)}
      </span>
      <DownloadButton file={file} />
    </div>
  );
}

/**
 * Any other file: Slack's first page of a PDF or document when it has one,
 * then the name, kind and size, opening in Slack, with Download beside it.
 */
export function FileCard({ file }: { file: MessageFile }) {
  const meta = [file.kind, file.size ? formatBytes(file.size) : ""]
    .filter(Boolean)
    .join(", ");
  return (
    <div
      className={cn(
        "flex w-full max-w-90 flex-col overflow-hidden rounded-lg border border-line",
        !file.preview && "w-fit",
      )}
    >
      {file.preview && (
        <a
          href={file.permalink}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${file.name} in Slack`}
          className="block max-h-60 overflow-hidden border-b border-line bg-surface"
        >
          <img
            src={fileSrc(file.preview)}
            alt=""
            loading="lazy"
            width={file.width}
            height={file.height}
            className="block h-auto w-full object-cover object-top"
          />
        </a>
      )}
      <div className="flex min-w-0 items-center gap-2 py-1.5 pr-1.5 pl-3">
        {FILE_GLYPH}
        <a
          href={file.permalink}
          target="_blank"
          rel="noreferrer"
          className="flex min-w-0 flex-1 flex-col text-fg no-underline hover:underline"
        >
          <span className="truncate text-body font-medium">{file.name}</span>
          {meta && <span className="truncate text-meta text-dim">{meta}</span>}
        </a>
        <DownloadButton file={file} />
      </div>
    </div>
  );
}
