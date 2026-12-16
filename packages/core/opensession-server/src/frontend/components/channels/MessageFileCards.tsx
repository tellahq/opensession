import { useRef, useState } from "react";
import { fileSrc, type MessageFile } from "../../lib/api/slack-channels";
import { formatBytes } from "../../lib/images";
import { Button } from "../../ui/button";
import * as stylex from "@stylexjs/stylex";
import { classString } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale } from "../../lib/channels.stylex";
import { Tooltip } from "../../ui/tooltip";
import { IconDownload, IconFile, IconPause, IconPlay } from "../icons";

const PLAY_GLYPH = <IconPlay size={20} />;
const PAUSE_GLYPH = <IconPause size={20} />;
const DOWNLOAD_GLYPH = <IconDownload size={20} />;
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
    <div {...stylex.props(styles.card, styles.clip)}>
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
        {...stylex.props(styles.wave)}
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
            {...stylex.props(
              styles.bar,
              index / bars.length < done ? styles.barPlayed : styles.barAhead,
            )}
            style={{ height: `${Math.max(12, height)}%` }}
          />
        ))}
      </div>
      <span {...stylex.props(styles.left)}>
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
export function FileCard({
  file,
  onOpen,
}: {
  file: MessageFile;
  /** Opening the file here instead of in Slack (a picture in a file
   *  list opens the image viewer). */
  onOpen?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const meta = [file.kind, file.size ? formatBytes(file.size) : ""]
    .filter(Boolean)
    .join(", ");
  return (
    <div
      {...stylex.props(styles.card, styles.doc, !file.preview && styles.docFit)}
    >
      {file.preview && (
        <a
          href={file.permalink}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${file.name} in Slack`}
          {...stylex.props(styles.preview)}
        >
          <img
            src={fileSrc(file.preview)}
            alt=""
            loading="lazy"
            width={file.width}
            height={file.height}
            {...stylex.props(styles.previewImage)}
          />
        </a>
      )}
      <div {...stylex.props(styles.docRow)}>
        {/* A picture listed as a file (search, a channel's Files) shows a
            small copy of itself where the file glyph goes. */}
        {file.thumb && !file.preview ? (
          <img
            src={fileSrc(file.thumb)}
            alt=""
            loading="lazy"
            {...stylex.props(styles.thumb)}
          />
        ) : (
          FILE_GLYPH
        )}
        <a
          href={file.permalink}
          target="_blank"
          rel="noreferrer"
          onClick={onOpen}
          {...stylex.props(styles.docLink)}
        >
          <span {...stylex.props(styles.truncate, styles.docName)}>
            {file.name}
          </span>
          {meta && (
            <span {...stylex.props(styles.truncate, styles.docMeta)}>
              {meta}
            </span>
          )}
        </a>
        <DownloadButton file={file} />
      </div>
    </div>
  );
}

const styles = stylex.create({
  /** A file in a message: a hairline card a little narrower than a
   *  picture. */
  card: {
    display: "flex",
    width: "100%",
    maxWidth: channelScale.fileCardMaxWidth,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.line,
  },
  clip: {
    alignItems: "center",
    gap: space.s8,
    padding: space.s6,
  },
  /** The waveform: drag or arrow keys to seek. */
  wave: {
    display: "flex",
    height: controlHeight.md,
    minWidth: 0,
    flex: "1 1 0%",
    cursor: "pointer",
    touchAction: "none",
    alignItems: "center",
    gap: stroke.hairline,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
  },
  bar: {
    minWidth: space.s2,
    flex: "1 1 0%",
    borderRadius: radius.pill,
  },
  barPlayed: { backgroundColor: color.accent },
  barAhead: { backgroundColor: color.lineStrong },
  /** The time left, in a column that does not jitter. */
  left: {
    width: space.s40,
    flexShrink: 0,
    textAlign: "right",
    fontSize: text.meta,
    fontWeight: weight.regular,
    fontVariantNumeric: "tabular-nums",
    color: color.dim,
  },
  doc: { flexDirection: "column", overflow: "hidden" },
  docFit: { width: "fit-content" },
  preview: {
    display: "block",
    maxHeight: channelScale.filePreviewMaxHeight,
    overflow: "hidden",
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.line,
    backgroundColor: color.page,
  },
  previewImage: {
    display: "block",
    height: "auto",
    width: "100%",
    objectFit: "cover",
    objectPosition: "top",
  },
  docRow: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    paddingTop: space.s6,
    paddingBottom: space.s6,
    paddingRight: space.s6,
    paddingLeft: space.s12,
  },
  fileGlyph: { flexShrink: 0, color: color.dim },
  thumb: {
    width: space.s32,
    height: space.s32,
    flexShrink: 0,
    objectFit: "cover",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.page,
  },
  docLink: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    color: color.fg,
    textDecoration: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  docName: { fontSize: text.body, fontWeight: weight.medium },
  docMeta: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
});

const FILE_GLYPH = (
  <IconFile size={22} className={classString(styles.fileGlyph)} />
);
