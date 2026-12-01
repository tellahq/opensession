import * as stylex from "@stylexjs/stylex";
import { useState, type ReactNode } from "react";
import { sx } from "../../ui/sx";
import {
  color,
  corner,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../../ui/tokens.stylex";
import { IconPaperclip } from "../icons";

function hasFiles(event: React.DragEvent): boolean {
  return Array.from(event.dataTransfer.types).includes("Files");
}

/**
 * A conversation that takes files dropped anywhere on it, as Slack's does:
 * while files are dragged over, a quiet sheet says where they will go.
 */
export function FileDropZone({
  label,
  onFiles,
  disabled = false,
  className,
  children,
}: {
  /** "Upload to #design". */
  label: string;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      {...sx(styles.zone, className)}
      onDragOver={(event) => {
        if (disabled || !hasFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        if (!over) setOver(true);
      }}
      onDragLeave={(event) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node) || !event.currentTarget.contains(next))
          setOver(false);
      }}
      onDrop={(event) => {
        if (disabled || !hasFiles(event)) return;
        event.preventDefault();
        setOver(false);
        onFiles(Array.from(event.dataTransfer.files));
      }}
    >
      {children}
      {over && (
        <div
          aria-hidden
          {...stylex.props(styles.sheet)}
        >
          <IconPaperclip size={28} {...stylex.props(styles.glyph)} />
          {label}
        </div>
      )}
    </div>
  );
}

const styles = stylex.create({
  zone: { position: "relative" },
  /** Over everything in the conversation while files are dragged in. */
  sheet: {
    pointerEvents: "none",
    position: "absolute",
    inset: space.s8,
    zIndex: 9,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s8,
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    borderWidth: stroke.double,
    borderStyle: "dashed",
    borderColor: color.accent,
    backgroundColor: tint.page90,
    fontSize: text.dialogTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  glyph: { color: color.accent },
});
