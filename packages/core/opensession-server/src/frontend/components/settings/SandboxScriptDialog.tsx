import { useEffect, useState } from "react";
import { useIsPhone } from "../../hooks/useIsPhone";
import { errorMessage } from "../../lib/error-message";
import { Button } from "../../ui/button";
import { Textarea } from "../../ui/input";
import { Modal } from "../../ui/modal";
import { ResponsiveDialog, SheetBody, SheetIconButton } from "../../ui/sheet";
import { toast } from "../../ui/toast";
import { IconX } from "../icons";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  font,
  geometry,
  leading,
  space,
  text,
  tracking,
  weight,
} from "../../ui/tokens.stylex";
import { settingsMedia, settingsSize } from "../../lib/settings.stylex";

/**
 * Edit a lifecycle script kept in Workspace settings (a project's setup
 * script, the workspace resume script). Saving an empty script removes it.
 * A centered modal on desktop, a bottom sheet on phone.
 */
export function SandboxScriptDialog({
  open,
  onOpenChange,
  title,
  description,
  value,
  placeholder,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  value: string | null;
  placeholder: string;
  onSave: (script: string | null) => Promise<void>;
}) {
  const phone = useIsPhone();
  const [draft, setDraft] = useState(value ?? "");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setDraft(value ?? "");
  }, [open, value]);

  async function save(next: string | null) {
    setSaving(true);
    await onSave(next && next.trim() ? next : null)
      .then(() => onOpenChange(false))
      .catch((error) =>
        toast(errorMessage(error, "Failed to save the script"), {
          variant: "error",
        }),
      )
      .finally(() => setSaving(false));
  }

  const editor = (
    <Textarea
      aria-label={title}
      xstyle={styles.editor}
      spellCheck={false}
      value={draft}
      placeholder={placeholder}
      onChange={(event) => setDraft(event.target.value)}
    />
  );
  const actions = (
    <>
      {value ? (
        <Button
          variant="danger"
          xstyle={styles.remove}
          disabled={saving}
          onClick={() => void save(null)}
        >
          Remove
        </Button>
      ) : null}
      <Button
        variant="ghost"
        disabled={saving}
        onClick={() => onOpenChange(false)}
      >
        Cancel
      </Button>
      <Button
        variant="primary"
        disabled={saving || draft === (value ?? "")}
        onClick={() => void save(draft)}
      >
        {saving ? "Saving…" : "Save"}
      </Button>
    </>
  );

  if (phone)
    return (
      <ResponsiveDialog
        open={open}
        onClose={() => onOpenChange(false)}
        phone
        label={title}
        sheetClassName={stylex.props(styles.sheet).className}
      >
        <div {...stylex.props(styles.sheetHead)}>
          <h2 {...stylex.props(styles.sheetTitle)}>{title}</h2>
          <SheetIconButton
            aria-label="Close"
            onClick={() => onOpenChange(false)}
          >
            <IconX />
          </SheetIconButton>
        </div>
        <SheetBody {...stylex.props(styles.sheetBody)}>
          <p {...stylex.props(styles.description)}>{description}</p>
          {editor}
          <div {...stylex.props(styles.actions)}>{actions}</div>
        </SheetBody>
      </ResponsiveDialog>
    );

  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Content width="2xl">
        <Modal.Header title={title} description={description} />
        {editor}
        <Modal.Footer>{actions}</Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

const styles = stylex.create({
  // Over the sheet's own height cap (settingsMedia.over).
  sheet: {
    maxHeight: {
      default: null,
      [settingsMedia.over]: settingsSize.scriptSheetMax,
    },
  },
  editor: {
    minHeight: settingsSize.scriptEditor,
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
  },
  remove: {
    marginInlineEnd: "auto",
  },
  sheetHead: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s24,
    paddingTop: space.s2,
    paddingBottom: space.s8,
  },
  sheetTitle: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    fontSize: text.dialogTitle,
    lineHeight: leading.tight,
    fontWeight: weight.strong,
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  sheetBody: {
    display: "flex",
    flex: 1,
    flexDirection: "column",
    gap: space.s12,
    // Over SheetBody's own padding (settingsMedia.over).
    paddingInline: { default: null, [settingsMedia.over]: space.s24 },
    paddingBottom: {
      default: null,
      [settingsMedia.over]: geometry.sheetPadBottom,
    },
  },
  description: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space.s8,
  },
});
