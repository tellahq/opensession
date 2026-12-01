import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color, space, text, weight } from "../../ui/tokens.stylex";
import { prScale } from "../../lib/prs.stylex";
import { IconLink } from "../icons";
import { linkPrApi } from "../../lib/api";
import { errorMessage } from "../../lib/error-message";
import { Button } from "../../ui/button";
import { Field, Input } from "../../ui/input";
import { Popover } from "../../ui/popover";
import { toast } from "../../ui/toast";
import type { LinkedPrEntry } from "../PrPanel";

/**
 * Opens the link flow in an anchored modal instead of replacing the action row.
 * Linking accepts any PR in a registered repo.
 */
export function LinkPrControl({
  sessionId,
  onLinked,
}: {
  sessionId: string;
  onLinked: (all: LinkedPrEntry[], linked: LinkedPrEntry) => void;
}) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const url = val.trim();
    if (!url || busy) return;
    setBusy(true);
    await (async () => {
      const res = await linkPrApi(sessionId, url);
      onLinked(res.all, res.linked);
      toast(
        `Linked ${res.linked.repo}${res.linked.number ? ` #${res.linked.number}` : ""}`,
      );
      setVal("");
      setOpen(false);
    })()
      .catch(async (error) => {
        toast(errorMessage(error, "Couldn't link that PR"));
      })
      .finally(async () => {
        setBusy(false);
      });
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={setOpen}
      modal="trap-focus"
      exclusive={false}
    >
      <Popover.Trigger
        render={
          <Button
            variant="soft"
            icon={<IconLink size={20} />}
            title="Link another PR to this session"
          >
            Link PR…
          </Button>
        }
      />
      <Popover.Popup
        side="bottom"
        align="start"
        initialFocus
        xstyle={styles.popup}
      >
        <form
          {...stylex.props(styles.form)}
          aria-label="Link pull request"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div>
            <div {...stylex.props(styles.title)}>Link pull request</div>
            <div {...stylex.props(styles.hint)}>
              Paste a GitHub pull request URL.
            </div>
          </div>
          <Field label="Pull request URL">
            <Input
              autoFocus

              placeholder="https://github.com/org/repo/pull/123"
              value={val}
              onChange={(event) => setVal(event.target.value)}
            />
          </Field>
          <div {...stylex.props(styles.actions)}>
            <Popover.Close
              render={
                <Button variant="ghost" disabled={busy}>
                  Cancel
                </Button>
              }
            />
            <Button
              type="submit"
              variant="primary"
              disabled={busy || !val.trim()}
            >
              {busy ? "Linking…" : "Link PR"}
            </Button>
          </div>
        </form>
      </Popover.Popup>
    </Popover.Root>
  );
}

const styles = stylex.create({
  popup: { width: prScale.linkPopup, padding: space.s16 },
  form: { display: "flex", flexDirection: "column", gap: space.s16 },
  title: { fontSize: text.label, fontWeight: weight.strong, color: color.fg },
  hint: {
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  actions: { display: "flex", justifyContent: "flex-end", gap: space.s10 },
});
