import { useEffect, useState } from "react";
import { pickFiles } from "../lib/file-picker";
import { Badge } from "../ui/badge";
import { InlineAlert } from "../ui/state";
import { Button } from "../ui/button";
import { IconArrowUpToLine } from "./icons";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import {
  color,
  leading,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  field: { display: "flex", flexDirection: "column", gap: space.s4 },
  head: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s8,
  },
  label: { fontSize: text.label, fontWeight: weight.medium, color: color.dim },
  state: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.green,
  },
  picker: {
    marginTop: space.s2,
    display: "flex",
    flexDirection: { default: "row", [media.phone]: "column" },
    alignItems: { default: "center", [media.phone]: "stretch" },
    gap: space.s12,
  },
  keep: { flexShrink: 0 },
  fileName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  hint: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.faint,
  },
});

export function GithubPrivateKeyField({
  configured,
  required = true,
  saving,
  value,
  onChange,
  description,
}: {
  configured: boolean;
  required?: boolean;
  saving: boolean;
  value: string;
  onChange: (value: string) => void;
  description?: React.ReactNode;
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!value) setFileName(null);
  }, [value]);

  async function selectFile() {
    const [file] = await pickFiles({
      multiple: false,
      accept: ".pem,application/x-pem-file,text/plain",
    });
    if (!file) return;

    setError(null);
    try {
      onChange(await file.text());
      setFileName(file.name);
    } catch {
      setError(
        "Could not read that file. Choose the downloaded PEM file again.",
      );
    }
  }

  const selected = Boolean(value && fileName);

  return (
    <div {...stylex.props(styles.field)}>
      <div {...stylex.props(styles.head)}>
        <span {...stylex.props(styles.label)}>Private key (PEM)</span>
        {selected ? (
          <span {...stylex.props(styles.state)}>Selected</span>
        ) : configured ? (
          <span {...stylex.props(styles.state)}>Saved</span>
        ) : required ? (
          <Badge tone="warning">Required</Badge>
        ) : null}
      </div>
      <div {...stylex.props(styles.picker)}>
        <Button
          type="button"
          icon={<IconArrowUpToLine size={20} />}
          disabled={saving}
          xstyle={styles.keep}
          onClick={() => void selectFile()}
        >
          {selected
            ? "Choose another PEM"
            : configured
              ? "Replace PEM file"
              : "Choose PEM file"}
        </Button>
        {fileName && (
          <span {...sx(styles.fileName, SELECTABLE)} title={fileName}>
            {fileName}
          </span>
        )}
      </div>
      <span {...stylex.props(styles.hint)}>
        {description ??
          (configured
            ? "Choose a .pem file to replace the saved private key, or leave it unchanged."
            : "Choose the .pem private key downloaded from GitHub.")}
      </span>
      {error && <InlineAlert appearance="plain">{error}</InlineAlert>}
    </div>
  );
}
