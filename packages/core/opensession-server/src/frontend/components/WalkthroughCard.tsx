import React from "react";
import { markdownStyles } from "../lib/markdown-classes";
import * as stylex from "@stylexjs/stylex";
import type { SessionWalkthrough } from "../lib/types";
import { renderMarkdown } from "../lib/markdown";
import { walkthroughScale } from "../lib/transcript.stylex";
import {
  WALKTHROUGH_LABEL_TEXT,
  walkthroughLabelStyles,
} from "../lib/walkthrough-label";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { MediaButton } from "../ui/media-button";
import { Dot } from "../ui/status";
import { IconPlayRectangle } from "./icons";
import { VideoPlayer } from "./media/VideoPlayer";
import { MarkdownBody, useMarkdownRepo } from "./MarkdownBody";
import { openLightbox, type LightboxItem } from "../lib/media-lightbox";

/** Stream server-side media (staged under the uploads dir) through the
 *  existing scoped media route — same URL shape MessageBubble uses. */
const mediaUrl = (path: string) => `/media?path=${encodeURIComponent(path)}`;

/**
 * The Before/After label: the app's own status pill, resting in the tile's top
 * left. Panel surface, a --red-soft/--green-soft tint, --red/--green ink and a
 * hairline — the same parts every other pill in the product is made of, so it
 * reads as a caption the app put on the picture rather than as a sticker.
 *
 * Because it is opaque it reads on a white screenshot and on a dark one alike,
 * so it can simply follow the app theme instead of sampling the image under
 * it. A tight shadow under the hairline is what lifts it off the picture.
 *
 * `rounded-capsule`, not `rounded-full`: base.css grants squircle corners to
 * every `rounded-*` except that one spelling, and a pill is where the squircle
 * belongs.
 *
 * The tint is a gradient because it has to sit ON the panel fill: --red-soft
 * is translucent ink, and painted straight onto the picture it is the wash
 * that let a white screenshot through in the first place.
 */
const styles = stylex.create({
  card: {
    marginBottom: space.s16,
    borderRadius: radius.card,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: tint.line60,
    backgroundColor: color.page,
    padding: space.s16,
    boxShadow: shadow.sm,
    ["cornerShape"]: corner.squircle,
  },
  head: {
    marginBottom: space.s8,
    display: "flex",
    alignItems: "center",
    gap: space.s6,
  },
  headIcon: { color: color.faint },
  headLabel: {
    fontSize: text.label,
    lineHeight: leading.small,
    fontWeight: weight.strong,
    color: color.dim,
  },
  body: {
    marginTop: space.s12,
    display: "flex",
    flexDirection: "column",
    gap: space.s20,
  },
  summary: { paddingInline: space.s2 },
  summaryTitle: {
    margin: 0,
    marginBottom: space.s6,
    fontSize: text.meta,
    fontWeight: weight.strong,
    lineHeight: leading.box16,
    color: color.faint,
  },
  summaryText: {
    maxWidth: walkthroughScale.summaryMax,
    fontSize: text.label,
    lineHeight: leading.box20,
    textWrap: "pretty",
    overflowWrap: "anywhere",
    color: color.dim,
  },
  figure: { margin: 0 },
  demoCaption: {
    marginBottom: space.s8,
    display: "flex",
    minHeight: controlHeight.xs,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s2,
    fontSize: text.label,
    lineHeight: leading.small,
    fontWeight: weight.medium,
    color: color.fg,
  },
  demoLabel: { flexShrink: 0 },
  demoTitle: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: weight.regular,
    color: color.faint,
  },
  video: { width: "100%" },
  shotCaption: {
    margin: 0,
    paddingInline: space.s2,
    paddingBottom: space.s8,
    fontSize: text.label,
    lineHeight: leading.box20,
    fontWeight: weight.medium,
    color: color.fg,
  },
  shots: { display: "grid", gap: space.s10 },
  shotsPaired: {
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [media.phone]: "repeat(1, minmax(0, 1fr))",
    },
  },
  shotsSingle: { gridTemplateColumns: "repeat(1, minmax(0, 1fr))" },
  shot: { margin: 0, minWidth: 0 },
  /** MediaButton sets neither, so this class collides with nothing. */
  shotButton: { position: "relative", width: "100%" },
  /** The picture's frame. It sits inside MediaButton rather than on it, since
   *  the button's own border, corner and fill are not a caller's to change. */
  shotFrame: {
    position: "relative",
    display: "flex",
    width: "100%",
    alignItems: "flex-start",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.sm,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.page,
    transitionProperty: "filter",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    filter: {
      default: null,
      ":hover": { default: null, [media.hover]: "brightness(0.98)" },
    },
    ["cornerShape"]: corner.squircle,
  },
  shotImage: {
    display: "block",
    width: "100%",
    objectFit: "contain",
    objectPosition: "top",
  },
  shotLabel: {
    pointerEvents: "none",
    position: "absolute",
    top: space.s8,
    left: space.s8,
  },
});

/**
 * The agent-published walkthrough (opensession-walkthrough): demo video +
 * before/after screenshot pairs + writeup, at the top of the PR info column in
 * the Review tab. It is the inline counterpart of the link-only section
 * mirrored into the GitHub PR description. The session transcript does not
 * repeat it: there the agent's own before/after comparison already shows the
 * same stills.
 */
export function WalkthroughCard({
  walkthrough,
}: {
  walkthrough: SessionWalkthrough;
}) {
  const repo = useMarkdownRepo();
  const summaryHtml = renderMarkdown(walkthrough.summary, { repo });

  return (
    <div {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.head)}>
        <IconPlayRectangle
          size={20}
          className={stylex.props(styles.headIcon).className}
        />
        <span {...stylex.props(styles.headLabel)}>Walkthrough</span>
      </div>

      {/* No rule under the header: the card is already one surface, and
          the gap does the separating. */}
      <div {...stylex.props(styles.body)}>
        <section {...stylex.props(styles.summary)}>
          <h3 {...stylex.props(styles.summaryTitle)}>Summary</h3>
          <MarkdownBody
            html={summaryHtml}
            markdown={{ repo }}
            // `markdown` is the hook base-markdown.css styles it by.
            className={`markdown ${stylex.props(markdownStyles.root, styles.summaryText).className}`}
          />
        </section>
        <WalkthroughMedia walkthrough={walkthrough} />
      </div>
    </div>
  );
}

/**
 * A walkthrough's demo video and before/after pairs, in render order, sharing
 * one lightbox. The Review tab's card and an automation run's brief
 * (AutomationBrief) both show them.
 */
export function WalkthroughMedia({
  walkthrough,
}: {
  walkthrough: SessionWalkthrough;
}) {
  // The demo's own width over height, once its metadata is in.
  const [demoRatio, setDemoRatio] = React.useState(16 / 9);
  // Every piece of media in the card, in render order, so clicking one opens
  // the shared lightbox (Escape/arrows/pinch-zoom/download) browsing
  // demo→before→after across all the pairs.
  const gallery = (() => {
    const items: LightboxItem[] = [];
    const at = new Map<string, number>();
    if (walkthrough.video) {
      at.set("video", items.length);
      items.push({
        kind: "video",
        src: mediaUrl(walkthrough.video),
        walkthroughLabel: "demo",
        sessionTitle: walkthrough.videoTitle,
      });
    }
    (walkthrough.shots || []).forEach((shot, i) => {
      for (const side of ["before", "after"] as const) {
        const path = shot[side];
        if (!path) continue;
        at.set(`${i}:${side}`, items.length);
        items.push({
          kind: "image",
          src: mediaUrl(path),
          walkthroughLabel: side,
          description: shot.caption,
        });
      }
    });
    return { items, at };
  })();

  const open = (key: string, target: HTMLElement) =>
    openLightbox(gallery.items, gallery.at.get(key) ?? 0, target);

  return (
    <>
      {walkthrough.video && (
        <figure {...stylex.props(styles.figure)}>
          <figcaption {...stylex.props(styles.demoCaption)}>
            <Dot tone="blue" size="sm" />
            <span {...stylex.props(styles.demoLabel)}>Demo</span>
            {walkthrough.videoTitle && (
              <span {...stylex.props(styles.demoTitle)}>
                {walkthrough.videoTitle}
              </span>
            )}
          </figcaption>
          <VideoPlayer
            src={mediaUrl(walkthrough.video)}
            name={walkthrough.videoTitle || "Demo video"}
            onAspect={setDemoRatio}
            onExpand={(video) => open("video", video)}
            className={stylex.props(styles.video).className}
            style={{ aspectRatio: String(demoRatio) }}
          />
        </figure>
      )}

      {(walkthrough.shots || []).map((shot, i) => {
        const paired = Boolean(shot.before && shot.after);
        return (
          <section key={i}>
            {shot.caption && (
              <h3 {...stylex.props(styles.shotCaption)}>{shot.caption}</h3>
            )}
            <div
              {...stylex.props(
                styles.shots,
                paired ? styles.shotsPaired : styles.shotsSingle,
              )}
            >
              {(["before", "after"] as const).map(
                (side) =>
                  shot[side] && (
                    <figure {...stylex.props(styles.shot)} key={side}>
                      <MediaButton
                        className={stylex.props(styles.shotButton).className}
                        onClick={(event) =>
                          open(`${i}:${side}`, event.currentTarget)
                        }
                      >
                        {/* The hairline is the edge of the picture, not a
                              frame around a section: a screenshot of a white
                              UI ends nowhere on a white card. The demo video
                              above carries the same one. */}
                        <span {...stylex.props(styles.shotFrame)}>
                          <img
                            {...stylex.props(styles.shotImage)}
                            src={mediaUrl(shot[side]!)}
                            alt={`${shot.caption || "change"} · ${side}`}
                            loading="lazy"
                          />
                          <span
                            {...stylex.props(
                              walkthroughLabelStyles.label,
                              walkthroughLabelStyles[side],
                              styles.shotLabel,
                            )}
                          >
                            {WALKTHROUGH_LABEL_TEXT[side]}
                          </span>
                        </span>
                      </MediaButton>
                    </figure>
                  ),
              )}
            </div>
          </section>
        );
      })}
    </>
  );
}
