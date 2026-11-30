import { useEffect, useState } from "react";
import { pickFiles } from "../lib/file-picker";
import { Badge } from "../ui/badge";
import { InlineAlert } from "../ui/state";
import { Button } from "../ui/button";
import { IconArrowUpToLine } from "./icons";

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
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-label font-medium text-dim">
          Private key (PEM)
        </span>
        {selected ? (
          <span className="shrink-0 text-meta text-green">Selected</span>
        ) : configured ? (
          <span className="shrink-0 text-meta text-green">Saved</span>
        ) : required ? (
          <Badge tone="warning">Required</Badge>
        ) : null}
      </div>
      <div className="mt-0.5 flex items-center gap-3 phone:flex-col phone:items-stretch">
        <Button
          type="button"
          icon={<IconArrowUpToLine size={20} />}
          disabled={saving}
          className="shrink-0"
          onClick={() => void selectFile()}
        >
          {selected
            ? "Choose another PEM"
            : configured
              ? "Replace PEM file"
              : "Choose PEM file"}
        </Button>
        {fileName && (
          <span
            className="min-w-0 truncate text-supporting text-dim"
            title={fileName}
          >
            {fileName}
          </span>
        )}
      </div>
      <span className="text-meta leading-snug text-faint">
        {description ??
          (configured
            ? "Choose a .pem file to replace the saved private key, or leave it unchanged."
            : "Choose the .pem private key downloaded from GitHub.")}
      </span>
      {error && <InlineAlert appearance="plain">{error}</InlineAlert>}
    </div>
  );
}
