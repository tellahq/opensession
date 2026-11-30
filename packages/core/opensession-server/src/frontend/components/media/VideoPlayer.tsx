import { useEffect, useEffectEvent, useRef, useState } from "react";
import { isTouchPrimary } from "../../lib/platform";
import {
  formatVideoTime,
  fractionAt,
  PLAYBACK_RATES,
  playerKeyAction,
  rateLabel,
} from "../../lib/video-player";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";
import { Menu } from "../../ui/menu";
import { Spinner } from "../../ui/spinner";
import { Tooltip } from "../../ui/tooltip";
import {
  IconCollapse,
  IconExpand,
  IconPauseFill,
  IconPictureInPicture,
  IconPlay,
  IconRefresh,
  IconRestore,
  IconSpeaker,
  IconSpeakerOff,
} from "../icons";

/** How long the controls stay after the pointer last moved, while playing. */
const CONTROLS_LINGER_MS = 2500;
/** One player plays at a time: a starting one tells the others. */
const PLAYING_EVENT = "opensession-video-playing";

const PLAY_GLYPH = <IconPlay size={24} />;
const PAUSE_GLYPH = <IconPauseFill size={24} />;
const REPLAY_GLYPH = <IconRestore size={24} />;
const SOUND_GLYPH = <IconSpeaker size={24} />;
const MUTED_GLYPH = <IconSpeakerOff size={24} />;
const PIP_GLYPH = <IconPictureInPicture size={24} />;
const FULL_GLYPH = <IconExpand size={24} />;
const EXIT_FULL_GLYPH = <IconCollapse size={24} />;

/** iOS Safari plays full screen through the video itself. */
interface FullscreenVideo extends HTMLVideoElement {
  webkitEnterFullscreen?: () => void;
}

/**
 * The box's corners, as a clip as well as a radius: Chrome lets a playing
 * video's layer out past a squircle overflow clip, square at the corners. The
 * clip is the radius the squircle draws (`--radius-lg` before its `--rf`
 * stretch), so the two agree where both apply.
 */
const INLINE_CORNERS =
  "rounded-lg [clip-path:inset(0_round_calc(var(--radius-lg)/var(--rf)))]";

/** A round dark plate in the middle of the picture (play, replay, skip). */
const CENTER_DISC =
  "pointer-events-auto grid min-h-0 w-auto place-items-center rounded-full bg-black/35 text-white backdrop-blur-sm transition-transform duration-micro ease-standard active:scale-pop motion-reduce:transition-none";

/**
 * A video played in place, whole: Tella's player patterns on Open Session's
 * controls. Before it starts, its poster under a dark wash with a large play
 * button and its length. Playing, a bar fades in over an eased scrim while
 * the pointer moves: a progress line that thickens under the pointer and
 * reads out the time there, play and pause, the time, speed, sound, picture
 * in picture and full screen. A touch screen also gets 10 second skips
 * around the middle. The keys video players share work once it has focus.
 */
export function VideoPlayer({
  src,
  poster,
  name,
  durationMs,
  className,
  style,
  onAspect,
}: {
  src: string;
  poster?: string;
  /** Read out for the player and its controls. */
  name: string;
  /** Known ahead of the video, for the length shown before play. */
  durationMs?: number;
  className?: string;
  style?: React.CSSProperties;
  /** The video's own width over height, once its metadata is in. */
  onAspect?: (ratio: number) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lingerRef = useRef<number | undefined>(undefined);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [ended, setEnded] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(durationMs ? durationMs / 1000 : 0);
  const [buffered, setBuffered] = useState(0);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  // The player while it is full screen: the speed menu mounts in it.
  const [fullscreenBox, setFullscreenBox] = useState<HTMLElement | null>(null);
  const fullscreen = fullscreenBox !== null;
  const [active, setActive] = useState(true);
  const [hover, setHover] = useState<{ fraction: number } | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const pip =
    typeof document !== "undefined" && document.pictureInPictureEnabled;

  const controlsShown =
    started &&
    (!playing || active || scrubbing || menuOpen || hover !== null || ended);

  // Keep the controls up for a moment after the pointer last moved.
  function nudge() {
    setActive(true);
    window.clearTimeout(lingerRef.current);
    lingerRef.current = window.setTimeout(
      () => setActive(false),
      CONTROLS_LINGER_MS,
    );
  }

  // The progress line moves with the frame, not with timeupdate's ~4 Hz.
  const tick = useEffectEvent(() => {
    const video = videoRef.current;
    if (video) setTime(video.currentTime);
  });
  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function step() {
      tick();
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const pauseIfOther = useEffectEvent((event: Event) => {
    if (event instanceof CustomEvent && event.detail !== videoRef.current)
      videoRef.current?.pause();
  });
  useEffect(() => {
    const onFullscreen = () => {
      const box = boxRef.current;
      setFullscreenBox(box && document.fullscreenElement === box ? box : null);
    };
    window.addEventListener(PLAYING_EVENT, pauseIfOther);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      window.removeEventListener(PLAYING_EVENT, pauseIfOther);
      document.removeEventListener("fullscreenchange", onFullscreen);
      window.clearTimeout(lingerRef.current);
    };
  }, []);

  function play() {
    const video = videoRef.current;
    if (!video) return;
    if (video.ended) video.currentTime = 0;
    void video.play().catch(() => setPlaying(false));
  }

  function toggle() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) play();
    else video.pause();
  }

  function seek(to: number) {
    const video = videoRef.current;
    if (!video || !duration) return;
    video.currentTime = Math.min(duration, Math.max(0, to));
    setTime(video.currentTime);
    setEnded(false);
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }

  function changeRate(next: number) {
    const video = videoRef.current;
    if (video) video.playbackRate = next;
    setRate(next);
  }

  function toggleFullscreen() {
    const box = boxRef.current;
    const video: FullscreenVideo | null = videoRef.current;
    if (!box || !video) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (box.requestFullscreen) {
      void box.requestFullscreen().catch(() => {});
    } else {
      video.webkitEnterFullscreen?.();
    }
  }

  function togglePip() {
    const video = videoRef.current;
    if (!video) return;
    if (document.pictureInPictureElement)
      void document.exitPictureInPicture().catch(() => {});
    else void video.requestPictureInPicture().catch(() => {});
  }

  function onKeyDown(event: React.KeyboardEvent) {
    // Keys typed into the speed menu belong to it.
    if (event.target !== event.currentTarget && menuOpen) return;
    const action = playerKeyAction(event);
    if (!action || !started) {
      if (action?.kind === "toggle") {
        event.preventDefault();
        play();
      }
      return;
    }
    event.preventDefault();
    nudge();
    switch (action.kind) {
      case "toggle":
        toggle();
        break;
      case "seekBy":
        seek(time + action.seconds);
        break;
      case "seekTo":
        seek(duration * action.fraction);
        break;
      case "mute":
        toggleMute();
        break;
      case "fullscreen":
        toggleFullscreen();
        break;
    }
  }

  // The progress line: press, drag and let go anywhere along it.
  function scrubTo(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = fractionAt(event.clientX, rect.left, rect.width);
    setHover({ fraction });
    if (scrubbing || event.type === "pointerdown") seek(fraction * duration);
  }

  const progress = duration ? Math.min(1, time / duration) : 0;
  const shownDuration = duration || (durationMs ? durationMs / 1000 : 0);

  return (
    <div
      ref={boxRef}
      role="group"
      aria-label={name}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse") nudge();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse" && playing) setActive(false);
      }}
      style={style}
      className={cn(
        "@container relative overflow-hidden bg-black outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset",
        fullscreen ? "flex items-center justify-center" : INLINE_CORNERS,
        fullscreen && !controlsShown && "cursor-none",
        className,
      )}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        playsInline
        // Only the poster loads before play; without one, enough to show
        // the first frame.
        preload={poster ? "none" : "metadata"}
        className="block size-full object-contain"
        onClick={() => {
          if (!started) return;
          // A tap shows the controls; a click plays and pauses.
          if (isTouchPrimary) {
            if (controlsShown && playing) setActive(false);
            else nudge();
          } else toggle();
        }}
        onDoubleClick={() => {
          if (!isTouchPrimary) toggleFullscreen();
        }}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget;
          if (Number.isFinite(video.duration)) setDuration(video.duration);
          if (video.videoWidth && video.videoHeight)
            onAspect?.(video.videoWidth / video.videoHeight);
        }}
        onDurationChange={(event) => {
          const next = event.currentTarget.duration;
          if (Number.isFinite(next)) setDuration(next);
        }}
        onPlay={(event) => {
          setStarted(true);
          setPlaying(true);
          setEnded(false);
          nudge();
          window.dispatchEvent(
            new CustomEvent(PLAYING_EVENT, { detail: event.currentTarget }),
          );
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setEnded(true);
        }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onProgress={(event) => {
          const video = event.currentTarget;
          const ranges = video.buffered;
          if (ranges.length) setBuffered(ranges.end(ranges.length - 1));
        }}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
      />

      {!started && (
        // Before play: the poster under a dark wash, a large play button
        // and the video's length.
        <ListRow
          aria-label={`Play ${name}${shownDuration ? `, ${formatVideoTime(shownDuration)}` : ""}`}
          onClick={play}
          className="group/start absolute inset-0 min-h-0 flex-col items-center justify-center gap-2 rounded-none bg-[radial-gradient(120%_120%_at_50%_-10%,transparent_0%,rgb(0_0_0/0.62)_100%)] p-0 text-white"
        >
          <span className="grid size-18 place-items-center rounded-full bg-black/30 backdrop-blur-sm transition-transform duration-standard ease-standard group-hover/start:scale-grow motion-reduce:transition-none @max-[260px]:size-12">
            <IconPlay
              size={40}
              className="translate-x-0.5 @max-[260px]:size-8"
            />
          </span>
          {shownDuration > 0 && (
            <span className="text-body font-semibold tabular-nums">
              {formatVideoTime(shownDuration)}
            </span>
          )}
        </ListRow>
      )}

      {started && waiting && !ended && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center text-white">
          <Spinner size="lg" />
        </span>
      )}

      {started && ended && !scrubbing && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center">
          <ListRow
            aria-label="Play again"
            onClick={play}
            className={cn(CENTER_DISC, "size-16 p-0")}
          >
            <IconRestore size={40} />
          </ListRow>
        </span>
      )}

      {/* A touch screen: skip back, play or pause, skip on, mid-picture. */}
      {isTouchPrimary && controlsShown && !ended && !waiting && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center gap-6 @max-[260px]:gap-3">
          <ListRow
            aria-label="Back 10 seconds"
            onClick={() => {
              nudge();
              seek(time - 10);
            }}
            className={cn(CENTER_DISC, "size-12 p-0")}
          >
            <IconRestore size={28} />
          </ListRow>
          <ListRow
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => {
              nudge();
              toggle();
            }}
            className={cn(CENTER_DISC, "size-16 p-0")}
          >
            {playing ? <IconPauseFill size={40} /> : <IconPlay size={40} />}
          </ListRow>
          <ListRow
            aria-label="Forward 10 seconds"
            onClick={() => {
              nudge();
              seek(time + 10);
            }}
            className={cn(CENTER_DISC, "size-12 p-0")}
          >
            <IconRefresh size={28} />
          </ListRow>
        </span>
      )}

      {started && (
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 transition-opacity duration-standard ease-standard motion-reduce:transition-none",
            controlsShown ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          {/* The eased scrim of the app's fixed chrome, in black. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 scrim-to-b [--bg:rgb(0_0_0/0.72)]" />
          <div className="relative flex flex-col px-2 pb-1.5">
            <div
              role="slider"
              tabIndex={0}
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(time)}
              aria-valuetext={`${formatVideoTime(time)} of ${formatVideoTime(duration)}`}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                  event.preventDefault();
                  event.stopPropagation();
                  nudge();
                  seek(time + (event.key === "ArrowLeft" ? -5 : 5));
                }
              }}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                setScrubbing(true);
                scrubTo(event);
              }}
              onPointerMove={scrubTo}
              onPointerUp={(event) => {
                event.currentTarget.releasePointerCapture(event.pointerId);
                setScrubbing(false);
                if (event.pointerType !== "mouse") setHover(null);
              }}
              onPointerLeave={() => {
                if (!scrubbing) setHover(null);
              }}
              className="group/seek relative mx-1 flex h-5 cursor-pointer touch-none items-center outline-none focus-visible:ring-2 focus-visible:ring-white/70 phone:h-7"
            >
              <div
                className={cn(
                  "relative h-1 w-full overflow-hidden rounded-full bg-white/25 transition-[height] duration-micro motion-reduce:transition-none",
                  (hover || scrubbing) && "h-1.5",
                )}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-white/35"
                  style={{
                    width: `${duration ? Math.min(100, (buffered / duration) * 100) : 0}%`,
                  }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-white"
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
              <span
                aria-hidden
                className={cn(
                  "pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-ring-sm transition-transform duration-micro motion-reduce:transition-none",
                  hover || scrubbing ? "scale-100" : "scale-0",
                )}
                style={{ left: `${progress * 100}%` }}
              />
              {hover &&
                duration > 0 && (
                  // The time under the pointer, kept inside the bar's ends.
                  <span
                    aria-hidden
                    className="pointer-events-none absolute bottom-full mb-1.5 -translate-x-1/2 rounded-md bg-black/75 px-1.5 py-0.5 text-meta font-medium text-white tabular-nums"
                    style={{
                      left: `clamp(20px, ${hover.fraction * 100}%, calc(100% - 20px))`,
                    }}
                  >
                    {formatVideoTime(hover.fraction * duration)}
                  </span>
                )}
            </div>
            <div className="flex items-center gap-0.5">
              {/* A touch screen plays and pauses mid-picture instead. */}
              {!isTouchPrimary && (
                <Tooltip
                  label={
                    ended ? "Play again" : playing ? "Pause (K)" : "Play (K)"
                  }
                >
                  <Button
                    variant="media"
                    size="md"
                    icon={
                      ended ? REPLAY_GLYPH : playing ? PAUSE_GLYPH : PLAY_GLYPH
                    }
                    aria-label={
                      ended ? "Play again" : playing ? "Pause" : "Play"
                    }
                    onClick={toggle}
                  />
                </Tooltip>
              )}
              <span className="ml-1 truncate text-meta font-medium text-white tabular-nums select-none">
                {formatVideoTime(time)}
                <span className="text-white/60 @max-[200px]:hidden">
                  {" / "}
                  {formatVideoTime(duration)}
                </span>
              </span>
              <span className="flex-1" />
              <Menu.Root open={menuOpen} onOpenChange={setMenuOpen}>
                <Tooltip label="Speed">
                  <Menu.Trigger
                    render={
                      <Button
                        variant="media"
                        size="md"
                        aria-label={`Speed ${rateLabel(rate)}`}
                      >
                        {rateLabel(rate)}
                      </Button>
                    }
                  />
                </Tooltip>
                <Menu.Popup side="top" align="end" container={fullscreenBox}>
                  <Menu.RadioGroup
                    value={rate}
                    onValueChange={(value) => changeRate(Number(value))}
                  >
                    {PLAYBACK_RATES.map((option) => (
                      <Menu.RadioItem key={option} value={option}>
                        <span className="grow tabular-nums">
                          {option === 1 ? "Normal" : rateLabel(option)}
                        </span>
                        <Menu.RadioItemIndicator>✓</Menu.RadioItemIndicator>
                      </Menu.RadioItem>
                    ))}
                  </Menu.RadioGroup>
                </Menu.Popup>
              </Menu.Root>
              <Tooltip label={muted ? "Unmute (M)" : "Mute (M)"}>
                <Button
                  variant="media"
                  size="md"
                  icon={muted ? MUTED_GLYPH : SOUND_GLYPH}
                  aria-label={muted ? "Unmute" : "Mute"}
                  aria-pressed={muted}
                  onClick={toggleMute}
                />
              </Tooltip>
              {pip && (
                <span className="contents @max-[300px]:hidden">
                  <Tooltip label="Picture in picture">
                    <Button
                      variant="media"
                      size="md"
                      icon={PIP_GLYPH}
                      aria-label="Picture in picture"
                      onClick={togglePip}
                    />
                  </Tooltip>
                </span>
              )}
              <Tooltip
                label={fullscreen ? "Exit full screen (F)" : "Full screen (F)"}
              >
                <Button
                  variant="media"
                  size="md"
                  icon={fullscreen ? EXIT_FULL_GLYPH : FULL_GLYPH}
                  aria-label={fullscreen ? "Exit full screen" : "Full screen"}
                  onClick={toggleFullscreen}
                />
              </Tooltip>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
