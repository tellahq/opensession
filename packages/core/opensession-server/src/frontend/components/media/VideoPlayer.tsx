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
import { focusStyles } from "../../ui/focus-styles";
import { ListRow } from "../../ui/list-row";
import { sx } from "../../ui/sx";
import {
  blur,
  color,
  controlHeight,
  corner,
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
      {...sx(
        [
          styles.box,
          fullscreen ? styles.fullscreen : styles.inlineCorners,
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
        {...stylex.props(styles.video)}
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
          variant="bare"
          aria-label={`Play ${name}${shownDuration ? `, ${formatVideoTime(shownDuration)}` : ""}`}
          onClick={play}
          {...stylex.props(
            styles.row,
            styles.start,
            focusStyles.ringInset,
            startMarker,
          )}
        >
          <span {...stylex.props(styles.startDisc)}>
            <IconPlay
              size={40}
              className={stylex.props(styles.startGlyph).className}
            />
          </span>
          {shownDuration > 0 && (
            <span {...stylex.props(styles.startLength)}>
              {formatVideoTime(shownDuration)}
            </span>
          )}
        </ListRow>
      )}

      {started && waiting && !ended && (
        <span {...stylex.props(styles.overlay, styles.overlayInk)}>
          <Spinner size="lg" />
        </span>
      )}

      {started && ended && !scrubbing && (
        <span {...stylex.props(styles.overlay)}>
          <ListRow
            variant="bare"
            aria-label="Play again"
            onClick={play}
            {...disc(styles.discLarge)}
          >
            <IconRestore size={40} />
          </ListRow>
        </span>
      )}

      {/* A touch screen: skip back, play or pause, skip on, mid-picture. */}
      {isTouchPrimary && controlsShown && !ended && !waiting && (
        <span {...stylex.props(styles.skips)}>
          <ListRow
            variant="bare"
            aria-label="Back 10 seconds"
            onClick={() => {
              nudge();
              seek(time - 10);
            }}
            {...disc(styles.discSmall)}
          >
            <IconRestore size={28} />
          </ListRow>
          <ListRow
            variant="bare"
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => {
              nudge();
              toggle();
            }}
            {...disc(styles.discLarge)}
          >
            {playing ? <IconPauseFill size={40} /> : <IconPlay size={40} />}
          </ListRow>
          <ListRow
            variant="bare"
            aria-label="Forward 10 seconds"
            onClick={() => {
              nudge();
              seek(time + 10);
            }}
            {...disc(styles.discSmall)}
          >
            <IconRefresh size={28} />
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
          <div {...stylex.props(styles.scrim)} />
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
              {hover &&
                duration > 0 && (
                  // The time under the pointer, kept inside the bar's ends.
                  <span
                    aria-hidden
                    {...stylex.props(
                      styles.hoverTime,
                      styles.left(
                        `clamp(20px, ${hover.fraction * 100}%, calc(100% - 20px))`,
                      ),
                    )}
                  >
                    {formatVideoTime(hover.fraction * duration)}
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
              <span {...stylex.props(styles.time)}>
                {formatVideoTime(time)}
                <span {...stylex.props(styles.timeTotal)}>
                  {" / "}
                  {formatVideoTime(duration)}
                </span>
              </span>
              <span {...stylex.props(styles.spacer)} />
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
   *  The clip is the radius the squircle draws (`--radius-lg` before its
   *  `--rf` stretch), so the two agree where both apply. */
  inlineCorners: {
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    clipPath: video.inlineClip,
  },
  hideCursor: { cursor: "none" },
  video: {
    display: "block",
    width: "100%",
    height: "100%",
    objectFit: "contain",
  },
  /** ListRow's row, which these buttons wore before they were bare. */
  row: {
    display: "flex",
    minWidth: 0,
    gap: space.s10,
    textAlign: "left",
    borderWidth: 0,
    borderStyle: "none",
    ["cornerShape"]: corner.squircle,
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  /** Before play: the poster under a dark wash. */
  start: {
    position: "absolute",
    inset: 0,
    minHeight: 0,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
    borderRadius: 0,
    backgroundImage: video.startWash,
    padding: 0,
    color: color.onScrim,
  },
  startDisc: {
    display: "grid",
    width: { default: video.startDisc, [video.narrow]: space.s48 },
    height: { default: video.startDisc, [video.narrow]: space.s48 },
    placeItems: "center",
    borderRadius: radius.pill,
    backgroundColor: tint.black30,
    WebkitBackdropFilter: blur.dropWash,
    backdropFilter: blur.dropWash,
    transitionProperty: {
      default: "transform, translate, scale, rotate",
      [media.reducedMotion]: "none",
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
  /** The play triangle sits a touch right of centre, where it reads centred. */
  startGlyph: {
    translate: video.glyphNudge,
    width: { default: null, [video.narrow]: controlHeight.md },
    height: { default: null, [video.narrow]: controlHeight.md },
  },
  startLength: {
    fontSize: text.body,
    fontWeight: weight.strong,
    fontVariantNumeric: "tabular-nums",
  },
  overlay: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
  },
  overlayInk: { color: color.onScrim },
  /** A round dark plate in the middle of the picture (play, replay, skip). */
  disc: {
    pointerEvents: "auto",
    display: "grid",
    minHeight: 0,
    width: "auto",
    placeItems: "center",
    borderRadius: radius.pill,
    padding: 0,
    backgroundColor: {
      default: tint.black35,
      ":hover": { default: tint.black35, [media.hover]: color.hover },
    },
    color: color.onScrim,
    WebkitBackdropFilter: blur.dropWash,
    backdropFilter: blur.dropWash,
    transitionProperty: {
      default: "transform, translate, scale, rotate",
      [media.reducedMotion]: "none",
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
    gap: { default: space.s24, [video.narrow]: space.s12 },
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
  bar: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    paddingInline: space.s8,
    paddingBottom: space.s6,
  },
  seek: {
    position: "relative",
    marginInline: space.s4,
    display: "flex",
    height: { default: controlHeight.xs, [media.phone]: video.seekPhone },
    cursor: "pointer",
    touchAction: "none",
    alignItems: "center",
    outlineStyle: "none",
    boxShadow: { default: null, ":focus-visible": video.seekFocusRing },
  },
  track: {
    position: "relative",
    height: space.s4,
    width: "100%",
    overflow: "hidden",
    borderRadius: radius.pill,
    backgroundColor: tint.white25,
    transitionProperty: { default: "height", [media.reducedMotion]: "none" },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  trackThick: { height: space.s6 },
  fill: { position: "absolute", insetBlock: 0, left: 0 },
  buffered: { backgroundColor: tint.white35 },
  played: { backgroundColor: color.onScrim },
  width: (width: string) => ({ width }),
  left: (left: string) => ({ left }),
  knob: {
    pointerEvents: "none",
    position: "absolute",
    top: "50%",
    width: space.s12,
    height: space.s12,
    translate: "-50% -50%",
    borderRadius: radius.pill,
    backgroundColor: color.onScrim,
    boxShadow: shadow.ringSm,
    transitionProperty: {
      default: "transform, translate, scale, rotate",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  knobHidden: { scale: "0" },
  hoverTime: {
    pointerEvents: "none",
    position: "absolute",
    bottom: "100%",
    marginBottom: space.s6,
    translate: "-50% 0",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: tint.black75,
    paddingInline: space.s6,
    paddingBlock: space.s2,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.onScrim,
    fontVariantNumeric: "tabular-nums",
  },
  buttons: { display: "flex", alignItems: "center", gap: space.s2 },
  time: {
    marginLeft: space.s4,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.onScrim,
    fontVariantNumeric: "tabular-nums",
    WebkitUserSelect: "none",
    userSelect: "none",
  },
  timeTotal: {
    color: tint.white60,
    display: { default: null, [video.tiny]: "none" },
  },
  spacer: { flex: 1 },
  rate: { flexGrow: 1, fontVariantNumeric: "tabular-nums" },
  pip: {
    display: { default: "contents", [video.compact]: "none" },
  },
});

/** A centre disc's props: the row it was, the disc, its size, its focus. */
function disc(size: (typeof styles)["discLarge"]) {
  return stylex.props(styles.row, styles.disc, size, focusStyles.ringInset);
}
