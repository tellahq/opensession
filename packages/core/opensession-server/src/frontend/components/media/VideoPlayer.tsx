import * as stylex from "@stylexjs/stylex";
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
import { startMarker, video } from "../../lib/onboarding.stylex";
import { ListRow } from "../../ui/list-row";
import { cn } from "../../ui/cn";
import { sx } from "../../ui/sx";
import {
  blur,
  color,
  controlHeight,
  corner,
  leading,
  media,
  motion,
  radius,
  shadow,
  space,
  text,
  tint,
  weight,
} from "../../ui/tokens.stylex";
import { Menu } from "../../ui/menu";
import { Spinner } from "../../ui/spinner";
import { Tooltip } from "../../ui/tooltip";
import {
  IconCollapse,
  IconExpand,
  IconPauseFill,
  IconPictureInPicture,
  IconPlayFill,
  IconRefresh,
  IconRestore,
  IconSpeaker,
  IconSpeakerOff,
} from "../icons";

/** How long the controls stay after the pointer last moved, while playing. */
const CONTROLS_LINGER_MS = 2500;
/** One player plays at a time: a starting one tells the others. */
const PLAYING_EVENT = "opensession-video-playing";

// Overlay chrome takes the 24 glyphs.
const PLAY_GLYPH = <IconPlayFill size={24} />;
const EXPAND_GLYPH = <IconExpand size={24} />;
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

/** The player's corner: `lg` in a message, `media` where it stands with
 *  the transcript's pictures, `xxl` in the media viewer. */
export type VideoPlayerCorners = "lg" | "media" | "xxl";

/**
 * A video played in place, whole: Tella's player patterns in Open Session's
 * own materials. Before it starts, its poster under a light wash with the
 * accent play disc the composer's send button is made of, and its length on
 * a floating chip. Playing, a floating capsule of the app's popup surface
 * fades in while the pointer moves: play and pause, the time, an accent
 * progress line that thickens under the pointer and shows the frame and time
 * there on a popup card, the length, speed, sound, picture in picture and
 * full screen. A touch screen also gets 10 second skips around the middle,
 * on frosted discs. The keys video players share work once it has focus.
 * With `onExpand`, a frosted expand control sits in the top corner (the media
 * viewer, which has the full screen).
 */
export function VideoPlayer({
  src,
  poster,
  name,
  durationMs,
  className,
  style,
  onAspect,
  autoPlay = false,
  startAt,
  corners = "lg",
  videoClassName,
  onExpand,
  expandLabel = "Expand",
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
  /** Start playing on mount: with sound where the browser allows it, else
   *  muted. */
  autoPlay?: boolean;
  /** Where to start, in seconds: a video opened from another player picks
   *  up where that one was. */
  startAt?: number;
  corners?: VideoPlayerCorners;
  /** A hook class on the <video> itself, for code that finds it in the DOM
   *  (the media viewer's gallery). */
  videoClassName?: string;
  /** Opens the video somewhere bigger, from a control in the top corner. */
  onExpand?: (video: HTMLVideoElement) => void;
  expandLabel?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLVideoElement>(null);
  // The time the preview frame should show once its current seek lands.
  const previewWantRef = useRef<number | null>(null);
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
  // Where the pointer last was on the bar, so the tip fades out in place.
  const [tipFraction, setTipFraction] = useState(0);
  // The frame preview's own copy of the video, loaded the first time a
  // mouse moves over the bar, and whether it has a frame to show yet.
  const [previewOn, setPreviewOn] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [aspect, setAspect] = useState(16 / 9);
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

  // Opened to be watched (the media viewer): play straight away, with sound
  // when the browser lets a page start it, else muted.
  const startOnMount = useEffectEvent(() => {
    const video = videoRef.current;
    if (!video) return;
    void video.play().catch((error) => {
      if (!(error instanceof DOMException) || error.name !== "NotAllowedError")
        return;
      video.muted = true;
      void video.play().catch(() => setPlaying(false));
    });
  });
  useEffect(() => {
    if (autoPlay) startOnMount();
  }, [autoPlay]);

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

  // The preview frame follows the pointer one seek at a time: a seek asked
  // for while one is running waits for it, and only the latest is kept.
  function seekPreview(to: number) {
    const preview = previewRef.current;
    if (!preview || preview.readyState < HTMLMediaElement.HAVE_METADATA) {
      previewWantRef.current = to;
      return;
    }
    if (preview.seeking) {
      previewWantRef.current = to;
      return;
    }
    previewWantRef.current = null;
    preview.currentTime = to;
  }

  function onPreviewSettled() {
    const want = previewWantRef.current;
    if (want !== null) seekPreview(want);
  }

  // The progress line: press, drag and let go anywhere along it.
  function scrubTo(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = fractionAt(event.clientX, rect.left, rect.width);
    setHover({ fraction });
    setTipFraction(fraction);
    if (event.pointerType === "mouse") {
      if (!previewOn) setPreviewOn(true);
      seekPreview(fraction * duration);
    }
    if (scrubbing || event.type === "pointerdown") seek(fraction * duration);
  }

  const progress = duration ? Math.min(1, time / duration) : 0;
  const shownDuration = duration || (durationMs ? durationMs / 1000 : 0);
  const tipShown = hover !== null && duration > 0;
  const framed = previewOn && previewReady;
  // The tip stays inside the bar's ends: half its own width from each.
  // Half of `video.previewWidth` (lib/onboarding.stylex.ts) when framed.
  const tipInset = framed ? "84px" : "20px";
  const expandShown =
    onExpand !== undefined && !fullscreen && (!started || controlsShown);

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
      {...sx(
        [
          styles.box,
          fullscreen ? styles.fullscreen : CORNERS[corners],
          fullscreen && !controlsShown && styles.hideCursor,
        ],
        className,
        style,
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
        className={cn(stylex.props(styles.video).className, videoClassName)}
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
          if (startAt && video.currentTime === 0) {
            video.currentTime = startAt;
            setTime(startAt);
          }
          if (video.videoWidth && video.videoHeight) {
            const ratio = video.videoWidth / video.videoHeight;
            setAspect(ratio);
            onAspect?.(ratio);
          }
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
        // Before play: the poster under a soft shade, the play plate in the
        // middle and the length in the corner, as a video in a feed has it.
        <ListRow
          aria-label={`Play ${name}${shownDuration ? `, ${formatVideoTime(shownDuration)}` : ""}`}
          onClick={play}
          xstyle={[styles.start, startMarker]}
        >
          <span aria-hidden {...stylex.props(styles.startWash)} />
          <span {...stylex.props(styles.startPlate)}>
            <IconPlayFill
              size={24}
              className={stylex.props(styles.startGlyph).className}
            />
          </span>
          {shownDuration > 0 && (
            <span {...stylex.props(styles.length)}>
              {formatVideoTime(shownDuration)}
            </span>
          )}
        </ListRow>
      )}

      {onExpand && (
        <span
          {...stylex.props(styles.top, !expandShown && styles.controlsHidden)}
        >
          <span aria-hidden {...stylex.props(styles.topScrim)} />
          <span {...stylex.props(styles.topButton)}>
            <Tooltip label={expandLabel}>
              <Button
                variant="media"
                size="md"
                icon={EXPAND_GLYPH}
                aria-label={expandLabel}
                onClick={() => {
                  const video = videoRef.current;
                  if (!video) return;
                  video.pause();
                  onExpand(video);
                }}
              />
            </Tooltip>
          </span>
        </span>
      )}

      {/* A touch screen dims the picture while its controls are up, so the
          discs read on any frame. */}
      {isTouchPrimary && started && controlsShown && (
        <span aria-hidden {...stylex.props(styles.touchDim)} />
      )}

      {started && waiting && !ended && (
        <span {...stylex.props(styles.overlay)}>
          <Spinner size="lg" />
        </span>
      )}

      {started && ended && !scrubbing && !isTouchPrimary && (
        <span {...stylex.props(styles.overlay)}>
          <ListRow
            aria-label="Play again"
            onClick={play}
            xstyle={[styles.disc, styles.discLarge]}
          >
            <IconRestore size={28} />
          </ListRow>
        </span>
      )}

      {/* A touch screen: skip back, play or pause, skip on, mid-picture. */}
      {isTouchPrimary && controlsShown && !waiting && (
        <span {...stylex.props(styles.skips)}>
          <ListRow
            aria-label="Back 10 seconds"
            onClick={() => {
              nudge();
              seek(time - 10);
            }}
            xstyle={[styles.disc, styles.discSmall]}
          >
            <IconRestore size={24} />
          </ListRow>
          <ListRow
            aria-label={ended ? "Play again" : playing ? "Pause" : "Play"}
            onClick={() => {
              nudge();
              toggle();
            }}
            xstyle={[styles.disc, styles.discLarge]}
          >
            {ended ? (
              <IconRestore size={28} />
            ) : playing ? (
              <IconPauseFill size={28} />
            ) : (
              <IconPlayFill size={28} />
            )}
          </ListRow>
          <ListRow
            aria-label="Forward 10 seconds"
            onClick={() => {
              nudge();
              seek(time + 10);
            }}
            xstyle={[styles.disc, styles.discSmall]}
          >
            <IconRefresh size={24} />
          </ListRow>
        </span>
      )}

      {started && (
        <div
          {...stylex.props(
            styles.controls,
            !controlsShown && styles.controlsHidden,
          )}
        >
          {/* The eased scrim of the app's fixed chrome, in black. */}
          <div aria-hidden {...stylex.props(styles.scrim)} />
          <div {...stylex.props(styles.bar)}>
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
              {...stylex.props(styles.seek)}
            >
              <div
                {...stylex.props(
                  styles.track,
                  (hover || scrubbing) && styles.trackThick,
                )}
              >
                <div
                  {...stylex.props(
                    styles.fill,
                    styles.buffered,
                    styles.width(
                      `${duration ? Math.min(100, (buffered / duration) * 100) : 0}%`,
                    ),
                  )}
                />
                {hover && (
                  // Lit up to the pointer.
                  <div
                    {...stylex.props(
                      styles.fill,
                      styles.hovered,
                      styles.width(`${hover.fraction * 100}%`),
                    )}
                  />
                )}
                <div
                  {...stylex.props(
                    styles.fill,
                    styles.played,
                    styles.width(`${progress * 100}%`),
                  )}
                />
              </div>
              <span
                aria-hidden
                {...stylex.props(
                  styles.knob,
                  !(hover || scrubbing) && styles.knobHidden,
                  styles.left(`${progress * 100}%`),
                )}
              />
              {(tipShown || previewOn) && (
                // The frame and time under the pointer. Kept mounted once the
                // preview has loaded, so its video is not fetched again.
                <span
                  aria-hidden
                  {...stylex.props(
                    styles.tip,
                    !tipShown && styles.tipHidden,
                    styles.left(
                      `clamp(${tipInset}, ${tipFraction * 100}%, calc(100% - ${tipInset}))`,
                    ),
                  )}
                >
                  {previewOn && (
                    <video
                      ref={previewRef}
                      src={src}
                      muted
                      playsInline
                      preload="auto"
                      tabIndex={-1}
                      onLoadedMetadata={onPreviewSettled}
                      onLoadedData={() => setPreviewReady(true)}
                      onSeeked={onPreviewSettled}
                      {...stylex.props(
                        styles.previewFrame,
                        !framed && styles.previewPending,
                        styles.aspect(aspect),
                      )}
                    />
                  )}
                  <span
                    {...stylex.props(
                      styles.tipTime,
                      !framed && styles.tipTimeAlone,
                    )}
                  >
                    {formatVideoTime(tipFraction * duration)}
                  </span>
                </span>
              )}
            </div>
            <div {...stylex.props(styles.buttons)}>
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
              <span {...stylex.props(styles.time)}>
                {formatVideoTime(time)}
                <span {...stylex.props(styles.timeTotal)}>
                  {" / "}
                  {formatVideoTime(duration)}
                </span>
              </span>
              <span {...stylex.props(styles.spacer)} />
              <span {...stylex.props(styles.speed)}>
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
                          <span {...stylex.props(styles.rate)}>
                            {option === 1 ? "Normal" : rateLabel(option)}
                          </span>
                          <Menu.RadioItemIndicator>✓</Menu.RadioItemIndicator>
                        </Menu.RadioItem>
                      ))}
                    </Menu.RadioGroup>
                  </Menu.Popup>
                </Menu.Root>
              </span>
              {pip && (
                <span {...stylex.props(styles.pip)}>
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
              {/* With an expand control up top, full screen is the media
                  viewer's (and the F key's): one expand glyph per player. */}
              {(!onExpand || fullscreen) && (
                <Tooltip
                  label={
                    fullscreen ? "Exit full screen (F)" : "Full screen (F)"
                  }
                >
                  <Button
                    variant="media"
                    size="md"
                    icon={fullscreen ? EXIT_FULL_GLYPH : FULL_GLYPH}
                    aria-label={fullscreen ? "Exit full screen" : "Full screen"}
                    onClick={toggleFullscreen}
                  />
                </Tooltip>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = stylex.create({
  box: {
    containerType: "inline-size",
    position: "relative",
    overflow: "hidden",
    backgroundColor: color.mask,
    outlineStyle: "none",
    boxShadow: { default: null, ":focus-visible": video.focusRing },
  },
  fullscreen: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  /** The box's corners, as a clip as well as a radius: Chrome lets a playing
   *  video's layer out past a squircle overflow clip, square at the corners.
   *  The clip is the radius the squircle draws (the radius before its `--rf`
   *  stretch), so the two agree where both apply. */
  cornersLg: {
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    clipPath: video.inlineClip,
  },
  cornersMedia: {
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    clipPath: video.mediaClip,
  },
  cornersXxl: {
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    clipPath: video.viewerClip,
  },
  hideCursor: { cursor: "none" },
  video: {
    display: "block",
    width: "100%",
    height: "100%",
    objectFit: "contain",
  },
  /** Before play: the poster under a soft shade, the play plate in the
   *  middle, the length in the corner. */
  start: {
    position: "absolute",
    inset: 0,
    minHeight: 0,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 0,
    backgroundColor: color.transparent,
    // Longhands, over the row's own padding longhands.
    paddingInline: 0,
    paddingBlock: 0,
    color: color.onScrim,
  },
  /** The shade lifts a little under the pointer. */
  startWash: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    backgroundImage: video.startWash,
    opacity: {
      default: 1,
      [stylex.when.ancestor(":hover", startMarker)]: {
        default: null,
        [media.hover]: video.washLifted,
      },
    },
    transitionProperty: { default: "opacity", [media.reducedMotion]: "none" },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.standard,
  },
  /** The play plate: a dark frosted squircle, wider than tall, that takes
   *  the accent under the pointer, as a video in a feed has it. */
  startPlate: {
    position: "relative",
    display: "grid",
    placeItems: "center",
    width: {
      default: video.plateWidth,
      [video.narrow]: video.plateWidthNarrow,
    },
    height: {
      default: video.plateHeight,
      [video.narrow]: video.plateHeightNarrow,
    },
    borderRadius: { default: radius.lg, [video.narrow]: radius.control },
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: tint.black55,
      [stylex.when.ancestor(":hover", startMarker)]: {
        default: null,
        [media.hover]: color.accent,
      },
    },
    WebkitBackdropFilter: blur.dropWash,
    backdropFilter: blur.dropWash,
    boxShadow: shadow.md,
    transitionProperty: {
      default: "background-color, scale",
      [media.reducedMotion]: "background-color",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.standard,
    scale: {
      default: null,
      [stylex.when.ancestor(":hover", startMarker)]: {
        default: null,
        [media.hover]: video.grow,
      },
    },
  },
  startGlyph: {
    width: { default: video.startGlyph, [video.narrow]: space.s24 },
    height: { default: video.startGlyph, [video.narrow]: space.s24 },
  },
  /** The length, on a dark chip in the corner. */
  length: {
    position: "absolute",
    right: space.s8,
    bottom: space.s8,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s6,
    paddingBlock: space.s2,
    backgroundColor: tint.black75,
    color: color.onScrim,
    fontSize: text.meta,
    fontWeight: weight.strong,
    fontVariantNumeric: "tabular-nums",
    lineHeight: leading.label,
  },
  /** The top edge: the expand control over a shade of its own, so its
   *  white glyph reads on a light frame. Only the control takes the
   *  pointer. */
  top: {
    pointerEvents: "none",
    position: "absolute",
    top: 0,
    insetInline: 0,
    display: "flex",
    justifyContent: "flex-end",
    padding: space.s6,
    transitionProperty: { default: "opacity", [media.reducedMotion]: "none" },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.standard,
  },
  topScrim: {
    position: "absolute",
    top: 0,
    insetInline: 0,
    height: video.topScrimHeight,
    backgroundImage: video.topScrim,
  },
  topButton: { position: "relative", pointerEvents: "auto" },
  touchDim: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    backgroundColor: tint.black30,
  },
  overlay: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
    color: color.onScrim,
  },
  /** A round dark disc in the middle of the picture (play, replay, skip). */
  disc: {
    pointerEvents: "auto",
    display: "grid",
    minHeight: 0,
    width: "auto",
    placeItems: "center",
    // Over the row's own align-items, a longhand that outranks the shorthand.
    alignItems: "center",
    borderRadius: radius.pill,
    // A true circle: the row it is made from draws squircle corners.
    ["cornerShape"]: "round",
    paddingInline: 0,
    paddingBlock: 0,
    backgroundColor: {
      default: tint.black45,
      ":hover": { default: tint.black45, [media.hover]: tint.black55 },
    },
    color: color.onScrim,
    WebkitBackdropFilter: blur.dropWash,
    backdropFilter: blur.dropWash,
    transitionProperty: {
      default: "transform, translate, scale, rotate, background-color",
      [media.reducedMotion]: "background-color",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    scale: { default: null, ":active": motion.popScale },
  },
  discLarge: { width: video.discLarge, height: video.discLarge },
  discSmall: { width: space.s48, height: space.s48 },
  skips: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: { default: space.s40, [video.narrow]: space.s16 },
    // Centred in the picture above the controls, not over them.
    paddingBottom: space.s32,
  },
  controls: {
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    transitionProperty: { default: "opacity", [media.reducedMotion]: "none" },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.standard,
  },
  controlsHidden: { pointerEvents: "none", opacity: 0 },
  scrim: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    height: video.scrimHeight,
    "--bg": video.scrimInk,
    backgroundImage: video.scrim,
  },
  /** The progress line across the full width, the buttons under it. */
  bar: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    paddingInline: space.s12,
    paddingBottom: space.s4,
  },
  seek: {
    position: "relative",
    display: "flex",
    height: { default: controlHeight.xs, [media.phone]: video.seekPhone },
    cursor: "pointer",
    touchAction: "none",
    alignItems: "center",
    outlineStyle: "none",
    borderRadius: radius.pill,
    boxShadow: { default: null, ":focus-visible": video.seekFocusRing },
  },
  track: {
    position: "relative",
    height: video.track,
    width: "100%",
    overflow: "hidden",
    borderRadius: radius.pill,
    backgroundColor: tint.white25,
    transitionProperty: { default: "height", [media.reducedMotion]: "none" },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  trackThick: { height: video.trackThick },
  fill: { position: "absolute", insetBlock: 0, left: 0 },
  buffered: { backgroundColor: tint.white35 },
  hovered: { backgroundColor: tint.white55 },
  played: { backgroundColor: color.accent },
  width: (width: string) => ({ width }),
  left: (left: string) => ({ left }),
  knob: {
    pointerEvents: "none",
    position: "absolute",
    top: "50%",
    width: space.s14,
    height: space.s14,
    translate: "-50% -50%",
    borderRadius: radius.pill,
    backgroundColor: color.accent,
    boxShadow: shadow.sm,
    transitionProperty: {
      default: "transform, translate, scale, rotate",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  knobHidden: { scale: "0" },
  /** Over the line at the pointer: the frame there, once the preview has
   *  loaded, in a white edge, and the time under it. */
  tip: {
    pointerEvents: "none",
    position: "absolute",
    bottom: "100%",
    marginBottom: space.s8,
    translate: "-50% 0",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s6,
    transitionProperty: { default: "opacity", [media.reducedMotion]: "none" },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  tipHidden: { opacity: 0 },
  previewFrame: {
    display: "block",
    width: video.previewWidth,
    objectFit: "cover",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.mask,
    boxShadow: video.previewEdge,
  },
  /** Loading in the background until it has a frame to show. */
  previewPending: {
    position: "absolute",
    width: space.s0,
    height: space.s0,
    opacity: 0,
  },
  aspect: (ratio: number) => ({ aspectRatio: ratio }),
  tipTime: {
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.onScrim,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    textShadow: video.inkShadow,
  },
  /** With no frame above it, the time stands on a dark chip. */
  tipTimeAlone: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s6,
    paddingBlock: space.s2,
    backgroundColor: tint.black75,
    fontSize: text.meta,
    textShadow: "none",
  },
  buttons: { display: "flex", alignItems: "center", gap: space.s2 },
  time: {
    marginInlineStart: space.s6,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.onScrim,
    fontVariantNumeric: "tabular-nums",
    textShadow: video.inkShadow,
    WebkitUserSelect: "none",
    userSelect: "none",
  },
  timeTotal: {
    color: tint.white70,
    display: { default: null, [video.tiny]: "none" },
  },
  spacer: { flex: 1 },
  speed: { display: { default: "contents", [video.slim]: "none" } },
  rate: { flexGrow: 1, fontVariantNumeric: "tabular-nums" },
  pip: {
    display: { default: "contents", [video.compact]: "none" },
  },
});

const CORNERS: Record<VideoPlayerCorners, stylex.StyleXStyles> = {
  lg: styles.cornersLg,
  media: styles.cornersMedia,
  xxl: styles.cornersXxl,
};
