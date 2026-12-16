import { popup } from "../../ui/popup-styles";
import { sx } from "../../ui/sx";
import * as stylex from "@stylexjs/stylex";
import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { motion } from "motion/react";
import { composer } from "../../ui/composer-styles";
import { noAutofill } from "../../lib/composer-autofill";
import { media, space } from "../../ui/tokens.stylex";
import { Textarea } from "../../ui/input";
import { Button } from "../../ui/button";
import { MenuShortcut, MenuLabel } from "../../ui/menu";
import { ConfirmDialog } from "../../ui/confirm";
import { Modal } from "../../ui/modal";
import { composerMorph } from "../../ui/motion";
import { Tooltip } from "../../ui/tooltip";
import { ComposerPressButton } from "../../ui/composer-press-button";
import { PaletteIconButton } from "../../ui/palette-icon-button";
import {
  IconAtSign,
  IconBrowserTab,
  IconChecklist,
  IconCrosshair,
  IconNote,
  IconPaperclip,
  IconPlus,
  IconShare,
} from "../icons";

export type ComposerMenu = null | "add" | "goal";

const styles = stylex.create({
  /** Pushes the goal dialog's Save to the right edge. */
  footerSpacer: { flex: "1 1 0%" },
  /** `composer-pop-wrap` stays as a hook: the outside-click handler below
   *  dismisses the menu for any mousedown that isn't inside one. */
  addWrap: {
    position: "relative",
    display: "inline-flex",
    flexShrink: 0,
    // The "+" leads the toolbar, the model pill right after it; in the
    // resting phone pill it opens the row.
    order: { default: null, [media.phone]: -2 },
  },
  addWrapMinimized: { order: 1 },
  /** The "+" glyph on a phone: 20px in the resting pill, where every circle
   *  is smaller; expanded it keeps its 22px. */
  /** Positioned: the Move to… menu hangs off it, as Schedule message's does. */
  moveRoot: { position: "relative", display: "block", width: "100%" },
  glyphPhoneSm: {
    width: { default: null, [media.phone]: space.s20 },
    height: { default: null, [media.phone]: space.s20 },
  },
});

/** Re-exported from ui/: the composer's surfaces import it from here. */
export { ComposerPressButton };

/** Set / update / clear the session goal — a centered dialog on the shared
 *  Modal primitive (Base UI, squircle shell, focus-trapped, exit-animated). */
export function GoalModal({
  open,
  initial,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  initial: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (goal: string | null) => void;
}) {
  const [text, setText] = useState(initial);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Reseed the field to the current goal (and select it) each time we open.
  useEffect(() => {
    if (open) {
      setText(initial);
      queueMicrotask(() => inputRef.current?.select());
    }
  }, [open, initial]);

  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Content initialFocus={inputRef}>
        <Modal.Header
          title="Session goal"
          description="Pinned to the session. It rides along with every prompt you send."
        />

        <Textarea
          size="lg"
          ref={inputRef}
          aria-label="Goal"
          value={text}
          rows={5}
          {...noAutofill}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Plain / ⌘/Ctrl+Enter submits; Shift+Enter newlines.
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSubmit(text.trim() || null);
            }
          }}
          placeholder="e.g. Ship the onboarding redesign. Keep every reply focused on that."
        />

        <Modal.Footer>
          {initial && (
            <Button variant="danger" onClick={() => onSubmit(null)}>
              Clear goal
            </Button>
          )}
          <div {...stylex.props(styles.footerSpacer)} />
          <Modal.Close render={<Button variant="ghost">Cancel</Button>} />
          <Button
            variant="primary"
            onClick={() => onSubmit(text.trim() || null)}
            disabled={text.trim() === initial.trim()}
          >
            {initial ? "Update goal" : "Set goal"}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}

interface ComposerAddMenuProps {
  menu: ComposerMenu;
  setMenu: Dispatch<SetStateAction<ComposerMenu>>;
  minimized: boolean;
  /** Placement for the "+" (a PaletteIconButton). */
  addButtonClass?: string;
  disabled?: boolean;
  canAttach: boolean;
  canAttachFiles: boolean;
  isPhone: boolean;
  attachChord: string | null;
  mentionEnabled: boolean;
  goal?: string | null;
  noteMode?: boolean;
  onNoteModeChange?: (active: boolean) => void;
  onSetGoal?: (goal: string | null) => void;
  pstackMode?: boolean;
  onPstackModeChange?: (on: boolean) => void;
  menuExtra?: (context: { close: () => void }) => ReactNode;
  sendMenu?: (context: {
    text: string;
    disabled: boolean;
    onScheduled: () => void;
  }) => ReactNode;
  outgoingText: string;
  isSendDisabled: boolean;
  onAttachFiles: () => void;
  onMentionFile: () => void;
  /** Move the draft to a new tab in this workspace, or to a new workspace;
   *  each is omitted where the host has no such place. */
  onMoveToNewTab?: () => void;
  onMoveToNewWorkspace?: () => void;
  /** Whether there is a draft to move and nothing still uploading. */
  canMoveDraft?: boolean;
  onScheduled: () => void;
}

export function ComposerAddMenu({
  menu,
  setMenu,
  minimized,
  addButtonClass,
  disabled,
  canAttach,
  canAttachFiles,
  isPhone,
  attachChord,
  mentionEnabled,
  goal,
  noteMode,
  onNoteModeChange,
  onSetGoal,
  pstackMode,
  onPstackModeChange,
  menuExtra,
  sendMenu,
  outgoingText,
  isSendDisabled,
  onAttachFiles,
  onMentionFile,
  onMoveToNewTab,
  onMoveToNewWorkspace,
  canMoveDraft,
  onScheduled,
}: ComposerAddMenuProps) {
  return (
    <motion.div
      layout="position"
      transition={composerMorph}
      layoutDependency={minimized}
      className={`composer-pop-wrap ${
        stylex.props(styles.addWrap, minimized && styles.addWrapMinimized)
          .className ?? ""
      }`}
    >
      <Tooltip label="Attach files and session options">
        <PaletteIconButton
          render={
            <ComposerPressButton
              onPress={() => setMenu(menu === "add" ? null : "add")}
            />
          }
          // The "+" is a 40px target around a 22px glyph, so aligning
          // its BOX with the composer's padding parks the visible ink
          // 10px further in than the text above it. Pull the button (not
          // its wrapper, which the menu anchors to) back out so the glyph
          // sits about where the send circle does. The resting pill
          // insets everything by 4px already, so it stays put there.
          className={addButtonClass}
          disabled={disabled}
          aria-label="Attach files and session options"
          aria-expanded={menu === "add"}
        >
          <IconPlus
            size={22}
            className={
              minimized
                ? stylex.props(styles.glyphPhoneSm).className
                : undefined
            }
          />
        </PaletteIconButton>
      </Tooltip>
      {menu === "add" && (
        <div
          {...stylex.props(
            popup.surface,
            popup.scroll,
            composer.menu,
            composer.menuLeft,
          )}
        >
          {canAttach && (
            <ComposerPressButton
              type="button"
              {...stylex.props(popup.item, popup.plainItem)}
              onPress={onAttachFiles}
            >
              <span {...stylex.props(popup.itemGlyph)}>
                <IconPaperclip size={20} />
              </span>
              <MenuLabel>
                {canAttachFiles ? "Attach files" : "Attach an image"}
              </MenuLabel>
              {!isPhone && attachChord && (
                <MenuShortcut>{attachChord}</MenuShortcut>
              )}
            </ComposerPressButton>
          )}
          {canAttach && mentionEnabled && (
            <ComposerPressButton
              type="button"
              {...stylex.props(popup.item, popup.plainItem)}
              onPress={onMentionFile}
            >
              <span {...stylex.props(popup.itemGlyph)}>
                <IconAtSign size={20} />
              </span>
              <MenuLabel>Reference a file</MenuLabel>
              {/* Not a chord: typing @ in the field opens the same
                  picker, which is the faster way once you know it.
                  Hidden on phones, where there are no keys to press —
                  the same call the Enter hint under the field makes. */}
              {!isPhone && <MenuShortcut>@</MenuShortcut>}
            </ComposerPressButton>
          )}
          {onSetGoal && (
            <ComposerPressButton
              type="button"
              {...stylex.props(popup.item, popup.plainItem)}
              // Opens the goal editor: `menu` is single-valued, so this
              // closes the add menu and opens the modal in one step.
              onPress={() => setMenu("goal")}
              title={goal ? `Goal: ${goal}` : undefined}
            >
              <span {...stylex.props(popup.itemGlyph)}>
                <IconCrosshair size={20} />
              </span>
              <MenuLabel>{goal ? "Edit goal" : "Set a goal"}</MenuLabel>
            </ComposerPressButton>
          )}
          {onNoteModeChange && (
            <ComposerPressButton
              type="button"
              {...stylex.props(popup.item, popup.plainItem)}
              onPress={() => {
                setMenu(null);
                onNoteModeChange(!noteMode);
              }}
              title={
                noteMode ? "Prompt the agent again" : "Only your team sees it"
              }
            >
              <span {...stylex.props(popup.itemGlyph)}>
                <IconNote size={20} />
              </span>
              <MenuLabel>
                {noteMode ? "Back to prompting" : "Write a team note"}
              </MenuLabel>
            </ComposerPressButton>
          )}
          {onPstackModeChange && (
            <ComposerPressButton
              type="button"
              {...stylex.props(popup.item, popup.plainItem)}
              onPress={() => {
                setMenu(null);
                onPstackModeChange(!pstackMode);
              }}
              aria-pressed={!!pstackMode}
              title={
                pstackMode
                  ? "Stop loading the pstack playbooks and skills"
                  : "Load the pstack playbooks and skills for every turn"
              }
            >
              <span {...stylex.props(popup.itemGlyph)}>
                <IconChecklist size={20} />
              </span>
              <MenuLabel>
                {pstackMode ? "Turn off pstack mode" : "Turn on pstack mode"}
              </MenuLabel>
            </ComposerPressButton>
          )}
          {menuExtra?.({ close: () => setMenu(null) })}
          {(onMoveToNewTab || onMoveToNewWorkspace) && (
            <MoveDraftMenuItem
              disabled={!canMoveDraft}
              onMoveToNewTab={onMoveToNewTab}
              onMoveToNewWorkspace={onMoveToNewWorkspace}
            />
          )}
          {sendMenu?.({
            text: outgoingText,
            disabled: !!(disabled || isSendDisabled),
            onScheduled: () => {
              onScheduled();
              setMenu(null);
            },
          })}
        </div>
      )}
      {onSetGoal && (
        <GoalModal
          open={menu === "goal"}
          initial={goal || ""}
          onOpenChange={(open) => setMenu(open ? "goal" : null)}
          onSubmit={(nextGoal) => {
            onSetGoal(nextGoal);
            setMenu(null);
          }}
        />
      )}
    </motion.div>
  );
}

/**
 * One "Move to…" row in the "+" menu for a draft typed into the wrong
 * session. It opens a small menu of where to: a new tab in this workspace, or
 * a new workspace. Same shape as Schedule message's picks, and hand-built
 * from press buttons for the same reason: the phone keyboard stays up.
 */
function MoveDraftMenuItem({
  disabled,
  onMoveToNewTab,
  onMoveToNewWorkspace,
}: {
  disabled: boolean;
  onMoveToNewTab?: () => void;
  onMoveToNewWorkspace?: () => void;
}) {
  const [open, setOpen] = useState(false);
  // With one place to go there is nothing to choose: the row goes there.
  const only =
    onMoveToNewTab && onMoveToNewWorkspace
      ? null
      : (onMoveToNewTab ?? onMoveToNewWorkspace);
  return (
    <div {...stylex.props(styles.moveRoot)}>
      <ComposerPressButton
        type="button"
        {...stylex.props(popup.item, popup.plainItem)}
        onPress={only ?? (() => setOpen(!open))}
        disabled={disabled}
        aria-haspopup={only ? undefined : "menu"}
        aria-expanded={only ? undefined : open}
        title="Take this message and its attachments to a new session"
      >
        <span {...stylex.props(popup.itemGlyph)}>
          <IconShare size={20} />
        </span>
        <MenuLabel>Move to…</MenuLabel>
      </ComposerPressButton>
      {open && !disabled && (
        <div
          {...stylex.props(
            popup.surface,
            popup.scroll,
            composer.menu,
            composer.menuRight,
          )}
          role="menu"
        >
          {onMoveToNewTab && (
            <ComposerPressButton
              type="button"
              role="menuitem"
              {...stylex.props(popup.item, popup.plainItem)}
              onPress={onMoveToNewTab}
              title="A new tab in this workspace"
            >
              <span {...stylex.props(popup.itemGlyph)}>
                <IconBrowserTab size={20} />
              </span>
              <MenuLabel>New tab</MenuLabel>
            </ComposerPressButton>
          )}
          {onMoveToNewWorkspace && (
            <ComposerPressButton
              type="button"
              role="menuitem"
              {...stylex.props(popup.item, popup.plainItem)}
              onPress={onMoveToNewWorkspace}
              title="A new workspace on this project"
            >
              <span {...stylex.props(popup.itemGlyph)}>
                <IconPlus size={20} />
              </span>
              <MenuLabel>New workspace</MenuLabel>
            </ComposerPressButton>
          )}
        </div>
      )}
    </div>
  );
}

/** Confirms stopping from ⌘. (Escape stops on a second press instead). The
 *  stop button stays immediate because its press is already deliberate.
 *  Escape dismisses this dialog, while initial focus on Stop lets Enter
 *  confirm. */
export function StopConfirmModal({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      request={{
        title: "Stop this response?",
        description: "You can ask again or send a follow-up anytime.",
        cancelLabel: "Keep going",
        confirmLabel: "Stop",
        onConfirm,
      }}
    />
  );
}
