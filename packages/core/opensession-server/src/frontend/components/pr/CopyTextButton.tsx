import { Button } from "../../ui/button";
import { useState } from "react";
import { copyToClipboard } from "../../lib/share-link";
import { CopyCheck } from "../../ui/copy";
import { Tooltip } from "../../ui/tooltip";
import { IconCopy } from "../icons";

/** A small inline copy glyph that turns into a check for a beat. */
export function CopyTextButton({
  text,
  label,
}: {
  text: string;
  /** What gets copied, as the tooltip and accessible name ("Copy title"). */
  label: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Tooltip label={copied ? "Copied" : label}>
      <Button
        variant="quiet"
        size="sm"
        aria-label={label}
        icon={<CopyCheck copied={copied} idle={<IconCopy size={20} />} />}
        onClick={() =>
          copyToClipboard(text, () => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1200);
          })
        }
      />
    </Tooltip>
  );
}
