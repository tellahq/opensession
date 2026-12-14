import * as stylex from "@stylexjs/stylex";
import * as React from "react";
import { useShortcutsVersion } from "../hooks/useShortcutBindings";
import {
  shortcutKeys,
  SHORTCUT_COMMANDS,
  SHORTCUT_GROUPS,
  SHORTCUT_REFERENCE,
  CHANNEL_SHORTCUTS,
} from "../lib/shortcuts";
import { Button } from "../ui/button";
import { Modal, useEnterOnMount } from "../ui/modal";
import { cheatSheet, onboardingText } from "../lib/onboarding.stylex";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import { section } from "../ui/section";
import { IconX } from "./icons";

/**
 * The whole keyboard surface on one card, summoned by its own chord.
 *
 * It reads the same registry the settings page does, so a rebind shows up here
 * without a second list to keep in step, and the reference rows ride along —
 * the picture is only whole if the keys that are part of the interface are in
 * it too. What this is NOT is a second place to edit bindings: an overlay you
 * opened mid-task is the wrong place to start recording chords, so it points
 * at the settings page and stays read-only.
 *
 * The dialog body is deliberately a separate component from the shell. The
 * shell is Base UI's portal, focus trap and Escape handling, none of which
 * render under `react-dom/server`; the body is plain markup, so the rows and
 * their keycaps can be asserted in a test without a DOM.
 */
export function ShortcutCheatSheet({
  open,
  onOpenChange,
  onCustomize,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Send the reader to Settings → Keyboard shortcuts. */
  onCustomize?: () => void;
}) {
  // Nothing mounts until it is asked for: this hangs off a window listener on
  // every route, and a closed overlay must cost nothing to have around.
  if (!open) return null;
  return <CheatSheet onOpenChange={onOpenChange} onCustomize={onCustomize} />;
}

function CheatSheet({
  onOpenChange,
  onCustomize,
}: {
  onOpenChange: (open: boolean) => void;
  onCustomize?: () => void;
}) {
  // The parent mounts us only while we are open, so Base UI needs one frame
  // at closed to play the enter transition (see ui/modal).
  const open = useEnterOnMount();
  // Land the keyboard on the list rather than on the first tabbable, which
  // is Customize: a reference you opened to read something should not arm a
  // navigation under Enter. The list takes focus so it can be scrolled with
  // the arrows, and Tab still reaches the actions.
  const listRef = React.useRef<HTMLDivElement>(null);
  return (
    <Modal.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onOpenChange(false);
      }}
    >
      <Modal.Content variant="palette" width="3xl" initialFocus={listRef}>
        <div {...stylex.props(styles.header)}>
          <Modal.Title {...stylex.props(styles.title)}>
            Keyboard shortcuts
          </Modal.Title>
          {onCustomize && (
            <Button size="sm" variant="soft" onClick={onCustomize}>
              Customize
            </Button>
          )}
          <Modal.Close
            aria-label="Close"
            render={
              <Button
                variant="quiet"
                size="md"
                xstyle={styles.close}
                icon={<IconX size={20} />}
              />
            }
          />
        </div>
        <div ref={listRef} tabIndex={-1} {...stylex.props(styles.list)}>
          <ShortcutCheatSheetBody />
        </div>
      </Modal.Content>
    </Modal.Root>
  );
}

/**
 * Every group, then the keys that are part of the interface. Multi-column
 * rather than a grid: the groups are different lengths, and a column flow
 * keeps each one whole instead of leaving ragged holes between them.
 */
export function ShortcutCheatSheetBody() {
  // Repaint on a rebind, so the caps here are what the reader's keyboard
  // actually answers to rather than the shipped defaults.
  useShortcutsVersion();
  return (
    <div {...stylex.props(styles.columns)}>
      {SHORTCUT_GROUPS.map((group) => {
        const rows = SHORTCUT_COMMANDS.filter((c) => c.group === group);
        if (rows.length === 0) return null;
        return (
          <Section key={group} title={group}>
            {rows.map((command) => (
              <Row
                key={command.id}
                title={command.title}
                keys={shortcutKeys(command.id)[0]}
              />
            ))}
          </Section>
        );
      })}
      <Section title="Always on">
        {SHORTCUT_REFERENCE.map((entry) => (
          <Row key={entry.title} title={entry.title} keys={entry.keys} />
        ))}
      </Section>
      <Section title="Channels">
        {CHANNEL_SHORTCUTS.map((entry) => (
          <Row key={entry.title} title={entry.title} keys={entry.keys} />
        ))}
      </Section>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    // `break-inside-avoid` on the section, not the rows: a group split down
    // the middle reads as two groups sharing a name.
    <section {...stylex.props(styles.section)}>
      <h3 {...stylex.props(section.label, styles.sectionTitle)}>{title}</h3>
      <ul {...stylex.props(styles.rows)}>{children}</ul>
    </section>
  );
}

/** One command and its primary chord. An unassigned command still shows: the
 *  page is a picture of the keyboard, and a blank row is what says a chord is
 *  there to be claimed. */
function Row({ title, keys }: { title: string; keys?: string[] }) {
  return (
    <li {...stylex.props(styles.row)}>
      <span {...stylex.props(styles.rowTitle)}>{title}</span>
      {keys && keys.length > 0 ? (
        <span {...stylex.props(styles.keys)}>
          {keys.map((key, i) => (
            <Keycap key={`${key}-${i}`}>{key}</Keycap>
          ))}
        </span>
      ) : (
        <span {...stylex.props(styles.unset)}>Not set</span>
      )}
    </li>
  );
}

/** The settings page's keycap treatment, so one chord reads the same in both
 *  places. Kept local rather than shared out of ShortcutsPanel: a settings
 *  panel is the wrong module for an overlay to import from, and the two are
 *  four declarations that have never diverged. */
function Keycap({ children }: { children: React.ReactNode }) {
  return <kbd {...stylex.props(styles.keycap)}>{children}</kbd>;
}

const styles = stylex.create({
  header: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    borderBottomWidth: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.divider,
    paddingInline: space.s20,
    paddingBlock: space.s16,
  },
  title: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    lineHeight: leading.tight,
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  close: { marginInlineEnd: cheatSheet.closeBleed },
  list: {
    maxHeight: cheatSheet.listMaxHeight,
    overflowY: "auto",
    overscrollBehavior: "contain",
    paddingInline: space.s20,
    paddingBlock: space.s16,
    outlineStyle: "none",
  },
  /** Multi-column rather than a grid: the groups are different lengths. */
  columns: {
    columnCount: { default: 1, [media.desktop]: 2 },
    gap: space.s32,
  },
  /** Whole on the section, not the rows: a group split down the middle reads
   *  as two groups sharing a name. */
  section: { marginBottom: space.s20, breakInside: "avoid" },
  // Placement only: the label itself is section.label (ui/section.ts).
  sectionTitle: { margin: 0, marginBottom: space.s6 },
  rows: {
    margin: 0,
    display: "flex",
    listStyleType: "none",
    flexDirection: "column",
    padding: 0,
  },
  row: {
    display: "flex",
    minHeight: controlHeight.md,
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s16,
    paddingBlock: space.s2,
  },
  rowTitle: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.fg,
  },
  keys: { display: "flex", flexShrink: 0, alignItems: "center", gap: space.s4 },
  unset: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  keycap: {
    display: "inline-flex",
    minWidth: space.s24,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.lineStrong,
    backgroundColor: color.hover,
    paddingInline: space.s6,
    paddingBlock: space.s2,
    fontFamily: onboardingText.sans,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
});
