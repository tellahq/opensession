import type { ReactNode } from "react";
import type { RichInline, RichTextBlock } from "../../../shared/slack-richtext";
import { useNavigation } from "../../hooks/useNavigation";
import { copyToClipboard } from "../../lib/share-link";
import {
  listMarker,
  richDate,
  richStyles,
} from "../../lib/slack-richtext-view";
import { Button } from "../../ui/button";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { focusStyles } from "../../ui/focus-styles";
import {
  color,
  corner,
  font,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import {
  channelScale,
  codeBlockMarker,
  slackMutedMarker,
} from "../../lib/channels.stylex";
import { ListRow } from "../../ui/list-row";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import { IconCopy } from "../icons";
import { PersonPopover } from "./PersonCard";
import { parseSlackPermalink } from "../../lib/slack-permalink";
import { jumpKey, requestJump } from "../../lib/channel-jump";
import {
  slackBlocks,
  type SlackBlock,
  type SlackInline,
} from "../../lib/slack-markup";

/** A link; one to a Slack conversation or message opens it in Channels,
 *  at the message, unless a modifier asks for the browser. */
function SlackLink({
  href,
  look,
  children,
}: {
  href: string;
  /** The link's stylex.props. */
  look: ReturnType<typeof stylex.props>;
  children: ReactNode;
}) {
  const navigation = useNavigation();
  const target = parseSlackPermalink(href);
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        if (!target || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        if (target.ts)
          requestJump(jumpKey(target.channelId, target.thread), target.ts);
        navigation.openChannels(target.channelId, target.thread);
      }}
      {...look}
    >
      {children}
    </a>
  );
}

function Inline({ node }: { node: SlackInline }): ReactNode {
  switch (node.type) {
    case "text":
      return node.text;
    case "bold":
      return (
        <strong {...stylex.props(styles.bold)}>
          <Inlines nodes={node.children} />
        </strong>
      );
    case "italic":
      return (
        <em>
          <Inlines nodes={node.children} />
        </em>
      );
    case "strike":
      return (
        <s>
          <Inlines nodes={node.children} />
        </s>
      );
    case "code":
      return <code {...stylex.props(styles.code)}>{node.text}</code>;
    case "emoji":
      // Custom emoji image, sized to ride inline with the text.
      return (
        <img
          src={node.url}
          alt={node.name}
          title={node.name}
          {...stylex.props(styles.emoji)}
        />
      );
    case "tag":
      return <span {...stylex.props(styles.tag)}>{node.label}</span>;
    case "link":
      return (
        <SlackLink href={node.href} look={stylex.props(styles.link)}>
          {node.label}
        </SlackLink>
      );
  }
}

function Inlines({ nodes }: { nodes: SlackInline[] }) {
  return nodes.map((node, index) => <Inline key={index} node={node} />);
}

function Block({ block }: { block: SlackBlock }) {
  if (block.type === "code")
    return (
      <pre {...stylex.props(styles.pre, styles.preBlock)}>{block.text}</pre>
    );
  if (block.type === "quote")
    return (
      <blockquote {...stylex.props(styles.quote, styles.quoteDim)}>
        <Inlines nodes={block.inlines} />
      </blockquote>
    );
  return (
    <p {...stylex.props(styles.paragraph)}>
      <Inlines nodes={block.inlines} />
    </p>
  );
}

const COPY_GLYPH = <IconCopy size={20} />;

function RichRun({ node }: { node: RichInline }): ReactNode {
  const navigation = useNavigation();
  switch (node.type) {
    case "text":
      return node.style ? (
        <span {...stylex.props(richStyles(node.style))}>{node.text}</span>
      ) : (
        node.text
      );
    case "link":
      return (
        <SlackLink
          href={node.url}
          look={stylex.props(styles.link, richStyles(node.style))}
        >
          {node.text}
        </SlackLink>
      );
    case "user":
      return (
        <PersonPopover
          userId={node.id}
          name={node.name}
          trigger={
            <ListRow
              variant="bare"
              xstyle={[styles.tag, styles.tagButton, focusStyles.ringInset]}
            />
          }
        >
          @{node.name}
        </PersonPopover>
      );
    case "channel":
      return (
        <ListRow
          onClick={() => navigation.openChannels(node.id)}
          variant="bare"
          xstyle={[
            styles.tag,
            styles.tagButton,
            styles.channelTag,
            focusStyles.ringInset,
          ]}
        >
          #{node.name}
        </ListRow>
      );
    case "broadcast":
      return <span {...stylex.props(styles.tag)}>@{node.range}</span>;
    case "usergroup":
      return <span {...stylex.props(styles.tag)}>{node.name}</span>;
    case "emoji":
      return node.char ? (
        <span title={`:${node.name}:`}>{node.char}</span>
      ) : (
        <img
          src={node.url}
          alt={`:${node.name}:`}
          title={`:${node.name}:`}
          {...stylex.props(styles.emoji)}
        />
      );
    case "date":
      return (
        <time
          dateTime={new Date(node.ts * 1000).toISOString()}
          title={new Date(node.ts * 1000).toLocaleString()}
        >
          {richDate(node.ts)}
        </time>
      );
  }
}

function RichRuns({ nodes }: { nodes: RichInline[] }) {
  return nodes.map((node, index) => <RichRun key={index} node={node} />);
}

function CodeBlock({ text }: { text: string }) {
  return (
    <div {...stylex.props(styles.codeBlock, codeBlockMarker)}>
      <pre {...stylex.props(styles.pre)}>{text}</pre>
      <div {...stylex.props(styles.copy)}>
        <Tooltip label="Copy code">
          <Button
            variant="ghost"
            size="sm"
            icon={COPY_GLYPH}
            aria-label="Copy code"
            onClick={() => copyToClipboard(text, () => toast("Code copied"))}
          />
        </Tooltip>
      </div>
    </div>
  );
}

function RichBlockView({ block }: { block: RichTextBlock }) {
  switch (block.type) {
    case "section":
      return (
        <p {...stylex.props(styles.paragraph)}>
          <RichRuns nodes={block.inlines} />
        </p>
      );
    case "quote":
      return (
        <blockquote {...stylex.props(styles.quote, styles.quoteFlush)}>
          <RichRuns nodes={block.inlines} />
        </blockquote>
      );
    case "code":
      return <CodeBlock text={block.text} />;
    case "list": {
      const items = block.items.map((item, index) => (
        <li key={index} {...stylex.props(styles.item)}>
          <RichRuns nodes={item} />
        </li>
      ));
      const style = {
        listStyleType: listMarker(block.style, block.indent),
        marginLeft: `${block.indent * 1.5}rem`,
      };
      return block.style === "ordered" ? (
        <ol
          {...stylex.props(styles.list)}
          start={block.offset + 1}
          style={style}
        >
          {items}
        </ol>
      ) : (
        <ul {...stylex.props(styles.list)} style={style}>
          {items}
        </ul>
      );
    }
  }
}

/**
 * Slack message text, as Slack shows it: paragraphs, quotes and code blocks,
 * bold, italic, strikethrough and inline code, links, @ and # tags and
 * custom emoji (lib/slack-markup.ts parses it).
 */
export function SlackText({
  text,
  rich,
  xstyle,
  muted = false,
}: {
  text: string;
  /** The message's own rich text: drawn in place of `text` when present. */
  rich?: readonly RichTextBlock[];
  /** Type size and ink, for text smaller than a message's. */
  xstyle?: StyleXStyles;
  /** A quoted excerpt: links, tags and code all take the dim ink. */
  muted?: boolean;
}) {
  return (
    <div {...stylex.props(styles.text, xstyle, muted && slackMutedMarker)}>
      {rich?.length
        ? rich.map((block, index) => (
            <RichBlockView key={index} block={block} />
          ))
        : slackBlocks(text).map((block, index) => (
            <Block key={index} block={block} />
          ))}
    </div>
  );
}

const styles = stylex.create({
  // The weight a session's chat prose takes (.markdown, 450): the app's
  // medium reads as bold across a column of running text.
  text: {
    fontWeight: channelScale.proseWeight,
    userSelect: "text",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    fontSize: text.body,
    lineHeight: leading.body,
    color: color.fg,
  },
  bold: { fontWeight: weight.strong },
  /** Inline code: Slack's red monospace on a soft well. */
  code: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
    paddingInline: space.s4,
    paddingBlock: stroke.hairline,
    fontFamily: font.mono,
    fontSize: channelScale.inlineCode,
    color: {
      default: color.red,
      [stylex.when.ancestor(":is(*)", slackMutedMarker)]: color.dim,
    },
  },
  /** A custom emoji, riding inline with the text. */
  emoji: {
    display: "inline-block",
    width: channelScale.inlineEmoji,
    height: channelScale.inlineEmoji,
    verticalAlign: channelScale.inlineEmojiAlign,
  },
  tag: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.accentSoft,
    paddingInline: space.s4,
    fontWeight: weight.medium,
    color: {
      default: color.accentInk,
      [stylex.when.ancestor(":is(*)", slackMutedMarker)]: color.dim,
    },
  },
  /** A tag you can press (a person, a channel): still a run of the text. */
  tagButton: {
    display: "inline",
    width: "auto",
    paddingBlock: 0,
    verticalAlign: "baseline",
    font: "inherit",
    fontWeight: weight.medium,
    textAlign: "left",
    textDecoration: {
      default: null,
      ":hover": { default: null, [media.hover]: "underline" },
    },
  },
  /** A channel tag takes the list row's wash under the pointer. */
  channelTag: {
    backgroundColor: {
      default: color.accentSoft,
      ":hover": { default: color.accentSoft, [media.hover]: color.hover },
    },
  },
  link: {
    color: {
      default: color.link,
      [stylex.when.ancestor(":is(*)", slackMutedMarker)]: color.dim,
    },
    textDecoration: {
      default: "none",
      ":hover": { default: "none", [media.hover]: "underline" },
    },
  },
  pre: {
    margin: 0,
    overflowX: "auto",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    borderWidth: stroke.hairline,
    borderStyle: "solid",
    borderColor: color.line,
    backgroundColor: color.hover,
    paddingInline: space.s12,
    paddingBlock: space.s8,
    fontFamily: font.mono,
    fontSize: text.label,
    lineHeight: leading.relaxed,
    whiteSpace: "pre",
  },
  preBlock: { marginBlock: space.s4 },
  quote: {
    marginBlock: space.s2,
    borderLeftWidth: stroke.bar,
    borderLeftStyle: "solid",
    borderLeftColor: color.lineStrong,
    paddingLeft: space.s12,
  },
  quoteDim: { color: color.dim },
  /** A rich-text quote sits flush; a markup one keeps the default indent. */
  quoteFlush: { marginInline: 0 },
  paragraph: { margin: 0 },
  codeBlock: { position: "relative", marginBlock: space.s4 },
  /** Slack reveals a code block's copy on hover; touch screens always show
   *  it. */
  copy: {
    position: "absolute",
    top: space.s4,
    right: space.s4,
    // ui-audit-keep: Slack reveals a code block's copy on hover; touch always shows it.
    opacity: {
      default: 0,
      [media.touch]: 1,
      [stylex.when.ancestor(":focus-within", codeBlockMarker)]: 1,
      [stylex.when.ancestor(":hover", codeBlockMarker)]: {
        default: 0,
        [media.hover]: 1,
      },
    },
  },
  item: { paddingLeft: space.s4 },
  list: { marginBlock: 0, paddingLeft: space.s24 },
});
