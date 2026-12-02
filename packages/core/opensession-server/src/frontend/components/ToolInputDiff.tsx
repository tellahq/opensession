import { parsePatchFiles } from "@pierre/diffs";
import { FileDiff } from "@pierre/diffs/react";
import * as stylex from "@stylexjs/stylex";
import { useResolvedTheme } from "./CodeHighlight";
import { ensureDiffLanguages } from "../lib/diff-languages";
import { reviewColor, reviewSize } from "../lib/review.stylex";
import { corner, radius, text } from "../ui/tokens.stylex";

/**
 * A compact, read-only version of the Files changed renderer for one tool
 * step. Line numbers stay hidden because Edit inputs carry replacement
 * snippets, not their real source positions.
 */
export function ToolInputDiff({ patch }: { patch: string }) {
  ensureDiffLanguages();
  const theme = useResolvedTheme();
  const file = (() => {
    try {
      return parsePatchFiles(patch)[0]?.files[0] ?? null;
    } catch {
      return null;
    }
  })();

  if (!file) return null;
  return (
    <div {...stylex.props(styles.well)}>
      <FileDiff
        key={theme}
        fileDiff={file}
        options={{
          diffStyle: "unified",
          disableFileHeader: true,
          disableLineNumbers: true,
          overflow: "wrap",
          theme: theme === "light" ? "pierre-light" : "pierre-dark",
          themeType: theme,
        }}
        disableWorkerPool
      />
    </div>
  );
}

const styles = stylex.create({
  well: {
    maxHeight: reviewSize.toolDiffMax,
    overflow: "auto",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: reviewColor.codeWell,
    fontSize: text.label,
  },
});
