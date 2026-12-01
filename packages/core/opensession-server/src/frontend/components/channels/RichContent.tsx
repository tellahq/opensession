import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import type { Embed } from "../../../shared/slack-embed";
import type {
  RichAttachment,
  RichBlock,
  RichButton,
  RichImage,
} from "../../../shared/slack-rich";
import { Button } from "../../ui/button";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { focusStyles } from "../../ui/focus-styles";
import { classString } from "../../ui/sx";
import {
  color,
  corner,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { channelScale, playMarker, richScale } from "../../lib/channels.stylex";
import { ListRow } from "../../ui/list-row";
import { Tooltip } from "../../ui/tooltip";
import { IconPlay } from "../icons";
import { SlackText } from "./SlackText";

const PLAY_GLYPH = <IconPlay size={28} />;

const PROVIDER_NAMES: Record<Embed["provider"], string> = {
  youtube: "YouTube",
  vimeo: "Vimeo",
  loom: "Loom",
  tella: "Tella",
  x: "X",
};

// What X's post frame says when its height changes.
const TweetResize = z.object({
  "twttr.embed": z.object({
    method: z.literal("twttr.private.resize"),
    params: z.array(z.object({ height: z.number().positive() })).min(1),
  }),
});

// X sends it as JSON text, or as an object in newer frames.
const TweetMessage = z.union([
  TweetResize,
  z
    .string()
    .transform((raw, ctx) => {
      try {
        return JSON.parse(raw);
      } catch {
        ctx.addIssue({ code: "custom", message: "Not JSON" });
        return z.NEVER;
      }
    })
    .pipe(TweetResize),
]);

/** A post on X in X's own frame, which reports its height as it loads. */
function PostFrame({ embed }: { embed: Embed }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(320);
  // The theme the page shows, read once: the frame is built for one.
  const [theme] = useState(() =>
    document.documentElement.dataset.theme === "light" ? "light" : "dark",
  );
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== "https://platform.twitter.com") return;
      if (event.source !== frame.current?.contentWindow) return;
      const parsed = TweetMessage.safeParse(event.data);
      if (parsed.success)
        setHeight(Math.ceil(parsed.data["twttr.embed"].params[0]!.height));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  return (
    <iframe
      ref={frame}
      title="Post on X"
      src={`${embed.src}&theme=${theme}`}
      style={{ height }}
      {...stylex.props(styles.post)}
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

/**
 * A video that plays where it was shared, as Slack's do: its still with a
 * play button until clicked, so nothing loads from the provider before
 * then, and the provider's own player after.
 */
function Player({
  embed,
  poster,
  title,
  onPlay,
}: {
  embed: Embed;
  poster?: RichImage;
  title: string;
  /** Playing a post replaces its whole preview with the post. */
  onPlay?: () => void;
}) {
  const [playing, setPlaying] = useState(false);
  // A post's preview keeps its picture's shape; a video plays in its own.
  const aspect =
    embed.kind === "post"
      ? poster?.width && poster.height
        ? poster.width / poster.height
        : 16 / 9
      : embed.aspect;
  const tall = aspect < 1;
  const box = tall ? styles.boxTall : styles.boxWide;
  if (playing && embed.kind === "video")
    return (
      <iframe
        title={title}
        src={embed.src}
        style={{ aspectRatio: String(embed.aspect) }}
        {...stylex.props(styles.frame, box)}
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation allow-forms"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );
  return (
    <ListRow
      aria-label={`Play ${title} from ${PROVIDER_NAMES[embed.provider]}`}
      onClick={() => (onPlay ? onPlay() : setPlaying(true))}
      style={{ aspectRatio: String(aspect) }}
      variant="bare"
      className={classString(
        styles.play,
        playMarker,
        box,
        focusStyles.ringInset,
      )}
    >
      {poster && (
        <Picture
          image={poster}
          xstyle={styles.poster}
        />
      )}
      <span {...stylex.props(styles.playCenter)}>
        <span {...stylex.props(styles.playDisc)}>
          {PLAY_GLYPH}
        </span>
      </span>
    </ListRow>
  );
}

/** An app's picture: loaded straight from its host, which never learns
 *  which page asked. */
function Picture({
  image,
  xstyle,
}: {
  image: RichImage;
  xstyle?: StyleXStyles;
}) {
  return (
    <img
      src={image.url}
      alt={image.alt}
      width={image.width}
      height={image.height}
      loading="lazy"
      referrerPolicy="no-referrer"
      {...stylex.props(xstyle)}
    />
  );
}


function ActionButton({ button }: { button: RichButton }) {
  const variant = button.primary ? "primary" : "default";
  if (button.url)
    return (
      <Button
        size="sm"
        variant={variant}
        render={<a href={button.url} target="_blank" rel="noreferrer" />}
      >
        {button.text}
      </Button>
    );
  return (
    <Tooltip label="Open in Slack to use this">
      <span>
        <Button size="sm" variant={variant} disabled>
          {button.text}
        </Button>
      </span>
    </Tooltip>
  );
}

function Fields({ fields }: { fields: string[] }) {
  return (
    <div {...stylex.props(styles.fields)}>
      {fields.map((field, index) => (
        <SlackText key={index} text={field} />
      ))}
    </div>
  );
}

function Block({ block }: { block: RichBlock }) {
  switch (block.type) {
    case "header":
      return (
        <div {...stylex.props(styles.header)}>{block.text}</div>
      );
    case "divider":
      return <hr {...stylex.props(styles.rule)} />;
    case "section":
      return (
        <div {...stylex.props(styles.section)}>
          <div {...stylex.props(styles.grow)}>
            {block.text && <SlackText text={block.text} />}
            {block.fields && <Fields fields={block.fields} />}
          </div>
          {block.image && (
            <Picture
              image={block.image}
              xstyle={styles.thumb}
            />
          )}
          {block.button && <ActionButton button={block.button} />}
        </div>
      );
    case "context":
      return (
        <div {...stylex.props(styles.context)}>
          {block.items.map((item, index) =>
            item.kind === "image" ? (
              <Picture
                key={index}
                image={item.image}
                xstyle={styles.contextImage}
              />
            ) : (
              <SlackText key={index} text={item.text} xstyle={styles.small} />
            ),
          )}
        </div>
      );
    case "image":
      return (
        <div {...stylex.props(styles.stack)}>
          {block.title && (
            <span {...stylex.props(styles.caption)}>{block.title}</span>
          )}
          <Picture image={block.image} xstyle={styles.bigPicture} />
        </div>
      );
    case "actions":
      return (
        <div {...stylex.props(styles.actions)}>
          {block.buttons.map((button, index) => (
            <ActionButton key={index} button={button} />
          ))}
        </div>
      );
    case "video":
      return (
        <div {...stylex.props(styles.video)}>
          {block.url ? (
            <a
              href={block.url}
              target="_blank"
              rel="noreferrer"
              {...stylex.props(styles.titleLink)}
            >
              {block.title}
            </a>
          ) : (
            <span {...stylex.props(styles.title)}>{block.title}</span>
          )}
          {block.embed ? (
            <Player
              embed={block.embed}
              poster={block.thumb}
              title={block.title}
            />
          ) : (
            block.thumb && (
              <a href={block.url} target="_blank" rel="noreferrer">
                <Picture image={block.thumb} xstyle={styles.bigPicture} />
              </a>
            )
          )}
          {block.provider && (
            <span {...stylex.props(styles.caption)}>{block.provider}</span>
          )}
        </div>
      );
  }
}

/** Block Kit, as an app laid its message out. */
export function RichBlocks({ blocks }: { blocks: RichBlock[] }) {
  return (
    <div {...stylex.props(styles.blocks)}>
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </div>
  );
}

function Attachment({ attachment: a }: { attachment: RichAttachment }) {
  const [showPost, setShowPost] = useState(false);
  const embed = a.embed;
  if (embed?.kind === "post" && showPost)
    return (
      <div {...stylex.props(styles.stack)}>
        {a.pretext && <SlackText text={a.pretext} />}
        <PostFrame embed={embed} />
      </div>
    );
  // A video's still becomes its player; the small thumbnail beside the
  // text goes with it.
  const poster = embed ? (a.image ?? a.thumb) : undefined;
  const thumb = embed ? undefined : a.thumb;
  return (
    <div {...stylex.props(styles.stack)}>
      {a.pretext && <SlackText text={a.pretext} />}
      <div {...stylex.props(styles.card)}>
        {/* The app's colour runs down the left edge, as in Slack. */}
        <span
          aria-hidden
          {...stylex.props(styles.edge)}
          style={a.color ? { backgroundColor: `#${a.color}` } : undefined}
        />
        <div {...stylex.props(styles.cardBody)}>
          <div {...stylex.props(styles.cardText)}>
            {a.service && (
              <span {...stylex.props(styles.byline, styles.service)}>
                {a.service.icon && (
                  <Picture
                    image={{ url: a.service.icon, alt: "" }}
                    xstyle={styles.icon}
                  />
                )}
                {a.service.name}
              </span>
            )}
            {a.author && (
              <span {...stylex.props(styles.byline)}>
                {a.author.icon && (
                  <Picture
                    image={{ url: a.author.icon, alt: "" }}
                    xstyle={styles.authorIcon}
                  />
                )}
                {a.author.link ? (
                  <a
                    href={a.author.link}
                    target="_blank"
                    rel="noreferrer"
                    {...stylex.props(styles.authorLink)}
                  >
                    {a.author.name}
                  </a>
                ) : (
                  a.author.name
                )}
              </span>
            )}
            {a.title &&
              (a.titleLink ? (
                <a
                  href={a.titleLink}
                  target="_blank"
                  rel="noreferrer"
                  {...stylex.props(styles.titleLink)}
                >
                  {a.title}
                </a>
              ) : (
                <span {...stylex.props(styles.title)}>{a.title}</span>
              ))}
            {a.blocks ? (
              <RichBlocks blocks={a.blocks} />
            ) : (
              a.text && <SlackText text={a.text} />
            )}
            {a.fields && (
              <div {...stylex.props(styles.cardFields)}>
                {a.fields.map((field, index) => (
                  <div
                    key={index}
                    {...stylex.props(!field.short && styles.fullRow)}
                  >
                    {field.title && (
                      <div {...stylex.props(styles.fieldTitle)}>
                        {field.title}
                      </div>
                    )}
                    <SlackText text={field.value} />
                  </div>
                ))}
              </div>
            )}
            {embed ? (
              <Player
                embed={embed}
                poster={poster}
                title={a.title || PROVIDER_NAMES[embed.provider]}
                onPlay={
                  embed.kind === "post" ? () => setShowPost(true) : undefined
                }
              />
            ) : (
              a.image && <Picture image={a.image} xstyle={styles.bigPicture} />
            )}
            {a.footer && (
              <span {...stylex.props(styles.footer)}>
                {a.footerIcon && (
                  <Picture
                    image={{ url: a.footerIcon, alt: "" }}
                    xstyle={styles.icon}
                  />
                )}
                <SlackText text={a.footer} xstyle={styles.small} />
              </span>
            )}
          </div>
          {thumb && (
            <Picture
              image={thumb}
              xstyle={styles.thumb}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** App cards, link previews and shared messages under a message's text. */
export function RichAttachments({
  attachments,
}: {
  attachments: RichAttachment[];
}) {
  return (
    <div {...stylex.props(styles.attachments)}>
      {attachments.map((attachment, index) => (
        <Attachment key={index} attachment={attachment} />
      ))}
    </div>
  );
}

const styles = stylex.create({
  /** A post on X, as its own frame sizes it. */
  post: {
    display: "block",
    width: "100%",
    maxWidth: richScale.postWidth,
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    borderWidth: 0,
  },
  /** A video's box: a tall one stands narrow, a wide one fills the card. */
  boxTall: { width: richScale.tallVideoWidth, maxWidth: "100%" },
  boxWide: { width: "100%", maxWidth: richScale.wideVideoWidth },
  frame: {
    display: "block",
    height: "auto",
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    borderWidth: 0,
    backgroundColor: richScale.codeWell,
  },
  /** The still, with a play button over it. */
  play: {
    position: "relative",
    display: "block",
    overflow: "hidden",
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.line,
    backgroundColor: {
      default: richScale.codeWell,
      ":hover": { default: richScale.codeWell, [media.hover]: color.hover },
    },
    padding: 0,
    textAlign: "left",
  },
  poster: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  playCenter: {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  playDisc: {
    display: "flex",
    width: richScale.playDisc,
    height: richScale.playDisc,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: color.tooltip,
    color: color.tooltipFg,
    opacity: channelScale.avatarHover,
    transitionProperty: {
      default: "transform, translate, scale, rotate",
      [media.reducedMotion]: "none",
    },
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    scale: {
      default: null,
      [stylex.when.ancestor(":hover", playMarker)]: {
        default: null,
        [media.hover]: richScale.playGrow,
      },
    },
  },
  small: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.dim,
  },
  bigPicture: {
    display: "block",
    height: "auto",
    maxHeight: channelScale.pictureMaxHeight,
    width: "auto",
    maxWidth: channelScale.pictureMaxWidth,
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.line,
    objectFit: "contain",
  },
  fields: {
    marginTop: space.s4,
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    columnGap: space.s16,
    rowGap: space.s4,
  },
  header: { fontSize: text.dialogTitle, fontWeight: weight.bold, color: color.fg },
  rule: {
    marginBlock: space.s4,
    borderWidth: 0,
    borderTopWidth: stroke.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.divider,
  },
  section: { display: "flex", alignItems: "flex-start", gap: space.s12 },
  grow: { minWidth: 0, flex: "1 1 0%" },
  thumb: {
    width: richScale.thumb,
    height: richScale.thumb,
    flexShrink: 0,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    objectFit: "cover",
  },
  context: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s6,
    rowGap: space.s2,
  },
  contextImage: {
    width: space.s16,
    height: space.s16,
    flexShrink: 0,
    borderRadius: radius.xs,
    ["cornerShape"]: corner.squircle,
    objectFit: "cover",
  },
  stack: { display: "flex", flexDirection: "column", gap: space.s4 },
  caption: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
    paddingBlock: space.s2,
  },
  video: {
    display: "flex",
    width: "fit-content",
    maxWidth: "100%",
    flexDirection: "column",
    gap: space.s4,
  },
  titleLink: {
    width: "fit-content",
    fontSize: text.body,
    fontWeight: weight.bold,
    color: color.link,
    textDecoration: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
  },
  title: { fontSize: text.body, fontWeight: weight.bold, color: color.fg },
  blocks: {
    display: "flex",
    maxWidth: richScale.cardWidth,
    flexDirection: "column",
    gap: space.s6,
  },
  card: { display: "flex", maxWidth: richScale.cardWidth, gap: space.s12 },
  /** The app's colour runs down the left edge, as in Slack. */
  edge: {
    width: stroke.bar,
    flexShrink: 0,
    borderRadius: radius.pill,
    backgroundColor: color.lineStrong,
  },
  cardBody: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    gap: space.s12,
    paddingBlock: space.s2,
  },
  cardText: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    gap: space.s4,
  },
  byline: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    fontWeight: weight.bold,
    color: color.fg,
  },
  service: { color: color.dim },
  icon: {
    width: space.s16,
    height: space.s16,
    borderRadius: radius.xs,
    ["cornerShape"]: corner.squircle,
  },
  authorIcon: {
    width: space.s20,
    height: space.s20,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
  },
  authorLink: {
    color: color.fg,
    textDecoration: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
  },
  cardFields: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    columnGap: space.s16,
    rowGap: space.s6,
  },
  fullRow: { gridColumn: "1 / -1" },
  fieldTitle: { fontSize: text.label, fontWeight: weight.bold, color: color.fg },
  footer: { display: "flex", alignItems: "center", gap: space.s6 },
  attachments: {
    marginTop: space.s6,
    display: "flex",
    flexDirection: "column",
    gap: space.s10,
  },
});
