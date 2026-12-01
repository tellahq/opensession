import * as stylex from "@stylexjs/stylex";
import { Button } from "../ui/button";
import { Modal } from "../ui/modal";
import {
  color,
  opacity,
  space,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  content: { gap: space.s20 },
  title: {
    margin: 0,
    fontSize: text.dialogTitle,
    fontWeight: weight.strong,
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  shortcut: {
    marginLeft: space.s20,
    fontSize: text.label,
    fontWeight: weight.medium,
    opacity: opacity.quiet,
  },
});

export function RunningCloseDialog({
  runningCount,
  onCancel,
  onConfirm,
}: {
  runningCount: number | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal.Root
      open={runningCount !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      disablePointerDismissal
    >
      <Modal.Content width="xl" {...stylex.props(styles.content)}>
        <Modal.Title {...stylex.props(styles.title)}>
          Close running session
          {runningCount === 1 ? "" : "s"}?
        </Modal.Title>
        <Modal.Description>
          {runningCount === 1
            ? "This session is currently running. Closing it will cancel its current run."
            : `These ${runningCount ?? 0} sessions are currently running. Closing them will cancel their current runs.`}
        </Modal.Description>
        {/* The footer's own spacing (8px above, 10px between): the 12px this
            dialog used to force on both is a step off the shared footer. */}
        <Modal.Footer>
          <Modal.Close render={<Button size="lg">Cancel</Button>} />
          <Button variant="danger-strong" size="lg" onClick={onConfirm}>
            <span>Close anyway</span>
            <span {...stylex.props(styles.shortcut)}>⌘↵</span>
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}
