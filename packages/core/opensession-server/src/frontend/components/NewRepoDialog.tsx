import * as stylex from "@stylexjs/stylex";
import React, { useEffect, useRef, useState } from "react";
import { registerNewRepoApi, type CreatedRepo } from "../lib/api";
import { errorMessage } from "../lib/error-message";
import { Modal } from "../ui/modal";
import { InlineAlert } from "../ui/state";
import { space } from "../ui/tokens.stylex";
import { NewRepoForm } from "./NewRepoForm";

/**
 * "New repository" from the New session palette's Project picker: the same
 * form Settings offers, in a dialog of its own so the palette can hand the
 * new repo straight back to the picker. A server-only create is a few git
 * commands; a GitHub one opens GitHub first, then connects the repository
 * when the person returns to this dialog.
 */
export function NewRepoDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (repo: CreatedRepo) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  async function create(name: string, owner: string | undefined) {
    if (busy) return;
    setBusy(true);
    setError(null);
    // A promise chain rather than try/finally: the React Compiler skips a
    // component whose function carries a `finally` clause.
    await registerNewRepoApi({ name, owner })
      .then((repo) => {
        onOpenChange(false);
        onCreated(repo);
      })
      .catch((cause: unknown) => {
        setError(
          errorMessage(
            cause,
            owner
              ? "Failed to connect the repository"
              : "Failed to create the repository",
          ),
        );
      });
    setBusy(false);
  }

  return (
    <Modal.Root
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
      disablePointerDismissal={busy}
    >
      <Modal.Content initialFocus={inputRef}>
        {/* The form's own sentence says what you get; a second line here
            only repeated it. */}
        <Modal.Header title="New repository" />
        <div>
          <NewRepoForm inputRef={inputRef} busy={busy} onSubmit={create} />
          {error && (
            <InlineAlert className={stylex.props(styles.alert).className}>
              {error}
            </InlineAlert>
          )}
        </div>
      </Modal.Content>
    </Modal.Root>
  );
}

const styles = stylex.create({
  alert: { marginTop: space.s10 },
});
