import * as stylex from "@stylexjs/stylex";
import { Button } from "../ui/button";
import { Modal } from "../ui/modal";
import { media } from "../ui/tokens.stylex";

const styles = stylex.create({
  /** Phone footers split the row between the actions. */
  action: { flex: { default: null, [media.phone]: 1 } },
});

interface Props {
  open: boolean;
  hasWorktree: boolean;
  deleting: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: (deleteWorktree: boolean) => void;
}

/** The shared destructive choice opened from a session's overflow menu. */
export function DeleteSessionDialog({
  open,
  hasWorktree,
  deleting,
  onOpenChange,
  onDelete,
}: Props) {
  return (
    <Modal.Root
      open={open}
      onOpenChange={(next) => {
        if (!deleting) onOpenChange(next);
      }}
      disablePointerDismissal={deleting}
    >
      <Modal.Content role="alertdialog" width="sm">
        <Modal.Header
          title="Delete session"
          description={
            hasWorktree
              ? "Delete the session only, or delete it together with its worktree. This can’t be undone."
              : "Delete this session permanently. This can’t be undone."
          }
        />
        <Modal.Footer>
          <Modal.Close
            render={
              <Button size="lg" variant="ghost" disabled={deleting}>
                Cancel
              </Button>
            }
          />
          <Button
            type="button"
            size="lg"
            variant={hasWorktree ? "warning" : "danger-strong"}
            xstyle={styles.action}
            disabled={deleting}
            onClick={() => onDelete(false)}
          >
            {deleting ? "Deleting…" : "Delete session"}
          </Button>
          {hasWorktree && (
            <Button
              type="button"
              size="lg"
              variant="danger-strong"
              xstyle={styles.action}
              disabled={deleting}
              onClick={() => onDelete(true)}
            >
              {deleting ? "Deleting…" : "Delete worktree"}
            </Button>
          )}
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}
