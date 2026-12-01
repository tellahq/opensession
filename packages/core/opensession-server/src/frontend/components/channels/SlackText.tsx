import type { ReactNode } from "react";
import type { RichInline, RichTextBlock } from "../../../shared/slack-richtext";
import { useNavigation } from "../../hooks/useNavigation";
import { copyToClipboard } from "../../lib/share-link";
import {
  listMarker,
  richDate,
  richStyleClass,
} from "../../lib/slack-richtext-view";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";
import { toast } from "../../ui/toast";
import { Tooltip } from "../../ui/tooltip";
import { IconCopy } from "../icons";
import { PersonPopover } from "./PersonCard";
import {
  slackBlocks,
  type SlackBlock,
  type SlackInline,
} from "../../lib/slack-markup";

function Inline({ node }: { node: SlackInline }): ReactNode {
  switch (node.type) {
    case "text":
      return node.text;
    case "bold":
      return (
        <strong className="font-semibold">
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
      return (
        <code className="rounded-sm bg-hover px-1 py-px font-mono text-[0.88em] text-red">
          {node.text}
        </code>
      );
    case "emoji":
      // Custom emoji image, sized to ride inline with the text.
      return (
        <img
          src={node.url}
          alt={node.name}
          title={node.name}
          className="inline-block size-4.5 align-text-bottom"
        />
      );
    case "tag":
      return (
        <span className="rounded-sm bg-accent-soft px-1 font-medium text-accent-ink">
          {node.label}
        </span>
      );
    case "link":
      return (
        <a
          href={node.href}
          target="_blank"
          rel="noreferrer"
          className="text-link no-underline hover:underline"
        >
          {node.label}
        </a>
      );
  }
}

function Inlines({ nodes }: { nodes: SlackInline[] }) {
  return nodes.map((node, index) => <Inline key={index} node={node} />);
}

function Block({ block }: { block: SlackBlock }) {
  if (block.type === "code")
    return (
      <pre className="my-1 overflow-x-auto rounded-md border border-line bg-hover px-3 py-2 font-mono text-label leading-relaxed whitespace-pre">
        {block.text}
      </pre>
    );
  if (block.type === "quote")
    return (
      <blockquote className="my-0.5 border-l-4 border-line-strong pl-3 text-dim">
        <Inlines nodes={block.inlines} />
      </blockquote>
    );
  return (
    <p className="m-0">
      <Inlines nodes={block.inlines} />
    </p>
  );
}

const COPY_GLYPH = <IconCopy size={20} />;
const TAG_CLASS = "rounded-sm bg-accent-soft px-1 font-medium text-accent-ink";

function RichRun({ node }: { node: RichInline }): ReactNode {
  const navigation = useNavigation();
  switch (node.type) {
    case "text":
      return node.style ? (
        <span className={richStyleClass(node.style)}>{node.text}</span>
      ) : (
        node.text
      );
    case "link":
      return (
        <a
          href={node.url}
          target="_blank"
          rel="noreferrer"
          className={cn(
            "text-link no-underline hover:underline",
            richStyleClass(node.style),
          )}
        >
          {node.text}
        </a>
      );
    case "user":
      return (
        <PersonPopover
          userId={node.id}
          name={node.name}
          trigger={
            <ListRow
              className={cn(
                TAG_CLASS,
                "inline min-h-0 w-auto p-0 px-1 align-baseline [font:inherit] font-medium hover:bg-accent-soft hover:underline",
              )}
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
          className={cn(
            TAG_CLASS,
            "inline min-h-0 w-auto p-0 px-1 align-baseline [font:inherit] font-medium hover:underline",
          )}
        >
          #{node.name}
        </ListRow>
      );
    case "broadcast":
      return <span className={TAG_CLASS}>@{node.range}</span>;
    case "usergroup":
      return <span className={TAG_CLASS}>{node.name}</span>;
    case "emoji":
      return node.char ? (
        <span title={`:${node.name}:`}>{node.char}</span>
      ) : (
        <img
          src={node.url}
          alt={`:${node.name}:`}
          title={`:${node.name}:`}
          className="inline-block size-4.5 align-text-bottom"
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
    <div className="group/code relative my-1">
      <pre className="m-0 overflow-x-auto rounded-md border border-line bg-hover px-3 py-2 font-mono text-label leading-relaxed whitespace-pre">
        {text}
      </pre>
      {/* ui-audit-keep: Slack reveals a code block's copy on hover; touch
          screens always show it. */}
      <div className="absolute top-1 right-1 opacity-0 group-hover/code:opacity-100 group-focus-within/code:opacity-100 [@media(hover:none)]:opacity-100">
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
        <p className="m-0">
          <RichRuns nodes={block.inlines} />
        </p>
      );
    case "quote":
      return (
        <blockquote className="mx-0 my-0.5 border-l-4 border-line-strong pl-3">
          <RichRuns nodes={block.inlines} />
        </blockquote>
      );
    case "code":
      return <CodeBlock text={block.text} />;
    case "list": {
      const items = block.items.map((item, index) => (
        <li key={index} className="pl-1">
          <RichRuns nodes={item} />
        </li>
      ));
      const style = {
        listStyleType: listMarker(block.style, block.indent),
        marginLeft: `${block.indent * 1.5}rem`,
      };
      return block.style === "ordered" ? (
        <ol className="my-0 pl-6" start={block.offset + 1} style={style}>
          {items}
        </ol>
      ) : (
        <ul className="my-0 pl-6" style={style}>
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
  className,
}: {
  text: string;
  /** The message's own rich text: drawn in place of `text` when present. */
  rich?: readonly RichTextBlock[];
  /** Type size and ink, for text smaller than a message's. */
  className?: string;
}) {
  // The weight a session's chat prose takes (.markdown, 450): the app's
  // medium reads as bold across a column of running text.
  return (
    <div
      className={cn(
        "select-text whitespace-pre-wrap break-words text-body leading-body font-[450] text-fg",
        className,
      )}
    >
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
