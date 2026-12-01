import React, { useId } from "react";
import * as stylex from "@stylexjs/stylex";
import type { CodeFlowNode, CodeFlowResult } from "../lib/types";
import { Button } from "../ui/button";
import { InlineAlert, LoadingState } from "../ui/state";
import { cn } from "../ui/cn";
import { SELECTABLE } from "../ui/dialog-styles";
import { IconBranches } from "./icons";
import { Badge } from "../ui/badge";
import { reviewSize } from "../lib/review.stylex";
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
  tint,
  weight,
} from "../ui/tokens.stylex";

const tones = stylex.create({
  same: { color: color.dim },
  added: { color: color.green },
  removed: { color: color.red },
  modified: { color: color.yellow },
});

const MARK: Record<CodeFlowNode["status"], string> = {
  same: "·",
  added: "+",
  removed: "−",
  modified: "~",
};

function shortPath(path: string): string {
  const parts = path.split("/");
  return parts.length > 2 ? `${parts.at(-2)}/${parts.at(-1)}` : path;
}

function FlowNode({
  node,
  depth,
  sectionFile,
  onOpenLocation,
}: {
  node: CodeFlowNode;
  depth: number;
  sectionFile?: string;
  onOpenLocation?: (path: string) => void;
}) {
  const location = node.file &&
    node.file !== sectionFile &&
    node.status !== "same" &&
    onOpenLocation && (
      // A meta-sized text action: quiet sm, its path truncating inside.
      <Button
        variant="quiet"
        size="sm"
        xstyle={styles.location}
        onClick={() => onOpenLocation?.(node.file!)}
        title={`Open ${node.file} in the file diff`}
      >
        <span {...stylex.props(styles.truncate)}>{shortPath(node.file)}</span>
      </Button>
    );
  return (
    <li {...stylex.props(styles.node, depth > 0 && styles.nested)}>
      <div {...stylex.props(styles.line)}>
        <span
          {...stylex.props(styles.mark, tones[node.status])}
          aria-hidden="true"
        >
          {MARK[node.status]}
        </span>
        <code
          {...stylex.props(styles.truncate, styles.label, tones[node.status])}
          title={node.label}
        >
          <span {...stylex.props(styles.srOnly)}>{node.status}: </span>
          {node.label}
        </code>
        {location}
      </div>
      {node.children.length > 0 && (
        <ol {...stylex.props(styles.list)}>
          {node.children.map((child, index) => (
            <FlowNode
              key={`${child.key}:${child.status}:${index}`}
              node={child}
              depth={depth + 1}
              sectionFile={sectionFile}
              onOpenLocation={onOpenLocation}
            />
          ))}
        </ol>
      )}
    </li>
  );
}

function changedFile(node: CodeFlowNode): string | undefined {
  if (node.status !== "same" && node.file) return node.file;
  for (const child of node.children) {
    const file = changedFile(child);
    if (file) return file;
  }
  return node.file;
}

export function CodeFlow({
  data,
  loading,
  error,
  onRetry,
  onOpenLocation,
}: {
  data: CodeFlowResult | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenLocation?: (path: string) => void;
}) {
  const titleId = useId();
  const files = new Map<string, CodeFlowResult["trees"]>();
  for (const tree of data?.trees ?? []) {
    const file = changedFile(tree.tree) ?? "Project structure";
    const entries = files.get(file) ?? [];
    entries.push(tree);
    files.set(file, entries);
  }
  if (loading && !data)
    return (
      <LoadingState {...stylex.props(styles.tall)}>
        Mapping code flow…
      </LoadingState>
    );
  if (error && !data) {
    return (
      <InlineAlert {...stylex.props(styles.alertAlone)} onRetry={onRetry}>
        {error}
      </InlineAlert>
    );
  }
  if (!data?.trees.length) {
    const limited = Boolean(data?.truncated || data?.skippedFiles);
    return (
      <div {...stylex.props(styles.tall, styles.empty)}>
        <IconBranches size={24} {...stylex.props(styles.faint)} />
        <div {...stylex.props(styles.emptyTitle)}>
          {limited ? "Code flow was limited" : "No code-flow changes detected"}
        </div>
        <div {...stylex.props(styles.emptyNote)}>
          {limited
            ? `${data?.skippedFiles || "Some"} changed file${data?.skippedFiles === 1 ? "" : "s"} could not be analyzed, so no reliable structural result is available.`
            : "The changed TypeScript, TSX, Rust, and ReScript files keep the same call and component structure."}
        </div>
      </div>
    );
  }
  return (
    <section {...stylex.props(styles.flow)} aria-labelledby={titleId}>
      <header {...stylex.props(styles.head)}>
        <IconBranches size={20} {...stylex.props(styles.dim)} />
        <h2 id={titleId} {...stylex.props(styles.title)}>
          Code flow
        </h2>
        <span {...stylex.props(styles.languages)}>
          {data.languages.join(" · ")}
        </span>
        {loading && (
          <span {...stylex.props(styles.meta, styles.end)} role="status">
            Updating…
          </span>
        )}
        {data.truncated && !loading && (
          <Badge tone="warning" xstyle={styles.end}>
            bounded
          </Badge>
        )}
      </header>
      {error && (
        <InlineAlert {...stylex.props(styles.alert)} onRetry={onRetry}>
          {error}
        </InlineAlert>
      )}
      <div {...stylex.props(styles.files)}>
        {[...files].map(([file, trees]) => (
          <article key={file} {...stylex.props(styles.file)}>
            <header {...stylex.props(styles.fileHead)}>
              {file !== "Project structure" && onOpenLocation ? (
                // The file's name is its link: a ghost sm Button pulled back
                // by its padding, so the name sits where the plain one does.
                <Button
                  variant="ghost"
                  size="sm"
                  xstyle={styles.fileLink}
                  onClick={() => onOpenLocation(file)}
                  title={`Open ${file} in the file diff`}
                >
                  <span {...stylex.props(styles.truncate, styles.fileName)}>
                    {file}
                  </span>
                </Button>
              ) : (
                <span {...stylex.props(styles.fileName)}>{file}</span>
              )}
              <span {...stylex.props(styles.meta, styles.end, styles.count)}>
                {trees.length} changed {trees.length === 1 ? "flow" : "flows"}
              </span>
            </header>
            <div {...stylex.props(styles.trees)}>
              {trees.map(({ entry, tree }) => (
                <ol key={entry} {...stylex.props(styles.list, styles.tree)}>
                  <FlowNode
                    node={tree}
                    depth={0}
                    sectionFile={file}
                    onOpenLocation={onOpenLocation}
                  />
                </ol>
              ))}
            </div>
          </article>
        ))}
      </div>
      <footer className={cn(SELECTABLE, stylex.props(styles.footer).className)}>
        Approximate, syntax-based structure
        {data.skippedFiles
          ? ` · ${data.skippedFiles} file${data.skippedFiles === 1 ? "" : "s"} skipped`
          : ""}
      </footer>
    </section>
  );
}

const styles = stylex.create({
  location: {
    marginInlineStart: "auto",
    maxWidth: {
      default: reviewSize.flowLocationMax,
      [media.phone]: reviewSize.flowLocationMaxPhone,
    },
    flexShrink: 0,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  node: { position: "relative", listStyle: "none" },
  nested: {
    marginInlineStart: space.s16,
    borderLeftStyle: "solid",
    borderLeftWidth: stroke.hairline,
    borderLeftColor: tint.line70,
    paddingLeft: space.s12,
  },
  line: {
    display: "flex",
    minHeight: space.s32,
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    paddingBlock: space.s2,
  },
  mark: {
    width: space.s12,
    flexShrink: 0,
    textAlign: "center",
    fontFamily: font.mono,
    fontSize: text.label,
    lineHeight: leading.small,
    fontWeight: weight.bold,
  },
  label: {
    minWidth: 0,
    backgroundColor: color.transparent,
    padding: 0,
    fontSize: text.label,
    lineHeight: leading.box20,
  },
  srOnly: {
    position: "absolute",
    width: stroke.hairline,
    height: stroke.hairline,
    padding: 0,
    margin: `calc(-1 * ${stroke.hairline})`,
    overflow: "hidden",
    clip: "rect(0, 0, 0, 0)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  },
  list: { margin: 0, padding: 0 },
  tall: { minHeight: reviewSize.codeFlowEmptyMin },
  alertAlone: { margin: space.s16 },
  alert: { marginBottom: space.s12 },
  empty: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
    paddingInline: space.s16,
    textAlign: "center",
  },
  faint: { color: color.faint },
  dim: { color: color.dim },
  emptyTitle: {
    fontSize: text.label,
    lineHeight: leading.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  emptyNote: {
    maxWidth: reviewSize.codeFlowNoteMax,
    fontSize: text.label,
    lineHeight: leading.box20,
    color: color.faint,
  },
  flow: {
    marginInline: "auto",
    width: "100%",
    maxWidth: reviewSize.codeFlowMax,
    paddingInline: { default: space.s12, [media.phone]: space.s8 },
    paddingBlock: space.s16,
  },
  head: {
    marginBottom: space.s12,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s4,
  },
  title: {
    margin: 0,
    fontSize: text.label,
    lineHeight: leading.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  languages: {
    fontSize: text.label,
    lineHeight: leading.small,
    color: color.faint,
  },
  meta: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  end: { marginInlineStart: "auto" },
  count: { flexShrink: 0 },
  files: { display: "flex", flexDirection: "column", gap: space.s8 },
  file: {
    overflow: "hidden",
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
  },
  fileHead: {
    display: "flex",
    minHeight: space.s40,
    alignItems: "center",
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
    backgroundColor: color.raised,
    paddingInline: { default: space.s12, [media.phone]: space.s8 },
  },
  fileLink: {
    marginInlineStart: `calc(-1 * ${space.s12})`,
    minWidth: 0,
    maxWidth: "100%",
  },
  fileName: {
    fontFamily: font.mono,
    fontSize: text.label,
    lineHeight: leading.small,
    fontWeight: weight.strong,
    color: color.fg,
  },
  trees: {
    paddingInline: { default: space.s12, [media.phone]: space.s8 },
    paddingBlock: space.s4,
  },
  tree: {
    paddingBlock: space.s4,
    borderBottomStyle: { default: null, ":not(:last-child)": "solid" },
    borderBottomWidth: { default: null, ":not(:last-child)": stroke.hairline },
    borderBottomColor: { default: null, ":not(:last-child)": tint.line70 },
  },
  footer: {
    marginTop: space.s12,
    paddingInline: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
});
