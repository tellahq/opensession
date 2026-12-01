import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color, leading, media, space, text } from "../../ui/tokens.stylex";
import { linkPrStackApi } from "../../lib/api";
import { errorMessage } from "../../lib/error-message";
import type { PrDetails } from "../../lib/types";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { toast } from "../../ui/toast";

/**
 * The one stack state that cannot live in StackPopover yet: this session was
 * branched from another session, but GitHub has not linked the two PRs into a
 * stack. Once linked, PrPanel replaces this prompt with the compact stack chip
 * in its identity bar.
 */
export function StackLinkSection({
  pr,
  sessionId,
  onLinked,
}: {
  pr: PrDetails;
  sessionId?: string;
  onLinked: () => void;
}) {
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (pr.stack || !pr.stackBase || !sessionId) return null;

  const link = async () => {
    setLinking(true);
    setError(null);
    await (async () => {
      await linkPrStackApi(sessionId);
      toast("Linked into a stack");
      onLinked();
    })()
      .catch(async (error) => {
        setError(errorMessage(error, "Couldn't link the stack"));
      })
      .finally(async () => {
        setLinking(false);
      });
  };

  return (
    <section {...stylex.props(styles.bar)}>
      <div {...stylex.props(styles.copy)}>
        This branch was cut from <Badge variant="outline">{pr.stackBase}</Badge>
        , but the PRs are not linked on GitHub yet.
      </div>
      <Button size="sm" onClick={link} disabled={linking}>
        {linking ? "Linking…" : "Link stack"}
      </Button>
      {error && <span {...stylex.props(styles.error)}>{error}</span>}
    </section>
  );
}

const styles = stylex.create({
  bar: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s12,
    paddingInline: { default: space.s24, [media.phone]: space.s12 },
    paddingBlock: space.s12,
  },
  copy: {
    minWidth: 0,
    fontSize: text.label,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  error: { fontSize: text.label, lineHeight: leading.small, color: color.red },
});
