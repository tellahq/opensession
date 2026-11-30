import { useEffect, useEffectEvent, useState } from "react";
import { useShortcutsVersion } from "../../hooks/useShortcutBindings";
import { isApple } from "../../lib/platform";
import {
  chordFromEvent,
  commandsUsingChord,
  glyphsFor,
  isBindable,
  isShortcutCustomized,
  labelFor,
  resetAllShortcuts,
  resetShortcutBindings,
  setShortcutBindings,
  setShortcutRecording,
  shortcutBindings,
  shortcutCommand,
  shortcutKeys,
  SHORTCUT_COMMANDS,
  SHORTCUT_GROUPS,
  SHORTCUT_REFERENCE,
  type Chord,
  type ShortcutId,
} from "../../lib/shortcuts";
import { Input } from "../../ui/input";
import { Button } from "../../ui/button";
import { InlineAlert } from "../../ui/state";
import {
  SettingCard,
  SettingRow,
  SettingRowControl,
  SettingRowDescription,
  SettingRowText,
  SettingRowTitle,
  SettingsGroupLabel,
  SettingsHeader,
  SettingsHint,
  SettingsPanel,
  RowMenuButton,
} from "../../ui/settings";
import { Menu, MENU_ICON } from "../../ui/menu";
import {
  IconPencil,
  IconPlus,
  IconRestore,
  IconSearch,
  IconTrash,
} from "../icons";

/** How many chords one command may answer to. Two covers every default; the
 *  third is headroom for someone whose browser eats one of them. */
const MAX_BINDINGS = 3;

/** A keycap. Matches the palette's kbd treatment so a chord reads the same
 *  wherever it is shown. Unlike the palette's, this one stays on phones: the
 *  page is a reference and hiding the chords would empty it. */
function Keycap({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex min-w-6 items-center justify-center rounded-md border border-line-strong bg-hover px-1.5 py-0.5 font-sans text-meta text-dim">
      {children}
    </kbd>
  );
}

function ChordKeys({ keys }: { keys: string[] }) {
  return (
    <span className="flex items-center gap-1">
      {keys.map((key, i) => (
        <Keycap key={`${key}-${i}`}>{key}</Keycap>
      ))}
    </span>
  );
}

/**
 * The live state while a chord is being captured.
 *
 * `index` is which binding is being replaced, or the length of the list when a
 * new one is being added. `held` mirrors the modifiers currently down so the
 * pill shows something as soon as ⌘ goes down, rather than staying blank until
 * the whole chord lands.
 */
interface Recording {
  id: ShortcutId;
  index: number;
  held: string[];
}

/** A captured chord that collides with another command, awaiting a decision. */
interface Conflict {
  id: ShortcutId;
  index: number;
  chord: Chord;
  takenBy: ShortcutId;
}

export function ShortcutsPanel() {
  const version = useShortcutsVersion();
  const [query, setQuery] = useState("");
  const [recording, setRecording] = useState<Recording | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [problem, setProblem] = useState<{
    id: ShortcutId;
    message: string;
  } | null>(null);
  function stopRecording() {
    setRecording(null);
  }

  // Recording always starts from a menu item, and the menu hands focus back to
  // its own trigger as it closes — which is still mounted, because a capture
  // only replaces the chord beside it. So there is nothing to restore here:
  // the keyboard is already on the row it was working in.
  function beginRecording(id: ShortcutId, index: number) {
    setConflict(null);
    setProblem(null);
    setRecording({ id, index, held: [] });
  }

  function commit(id: ShortcutId, index: number, chord: Chord) {
    const next = [...shortcutBindings(id)];
    next[index] = chord;
    setShortcutBindings(id, next);
  }

  // Capture the next chord. The listener runs in the capture phase at window,
  // so it sees the event before it descends to anything — including handlers
  // inside a Base UI popup, which stops propagation on the way back up. The
  // registry's recording flag is the backstop for any listener that reads the
  // event another way; between them, a keystroke aimed at the recorder can
  // never also run the command it is about to be bound to.
  const recordKeys = useEffectEvent(() => {
    if (!recording) return;
    setShortcutRecording(true);
    const { id, index } = recording;

    function heldModifiers(e: KeyboardEvent): string[] {
      const out: string[] = [];
      if (isApple ? e.metaKey : e.ctrlKey) out.push(isApple ? "⌘" : "Ctrl");
      if (isApple && e.ctrlKey) out.push("⌃");
      if (e.altKey) out.push(isApple ? "⌥" : "Alt");
      if (e.shiftKey) out.push(isApple ? "⇧" : "Shift");
      return out;
    }

    function onKeyDown(e: KeyboardEvent) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") {
        stopRecording();
        return;
      }
      const chord = chordFromEvent(e);
      if (!chord) {
        // A modifier on its own: show it building up.
        const held = heldModifiers(e);
        setRecording((r) => (r ? { ...r, held } : r));
        return;
      }
      if (!isBindable(chord)) {
        setProblem({
          id,
          message: isApple
            ? "Hold ⌘, ⌃, or ⌥ as part of the shortcut"
            : "Hold Ctrl or Alt as part of the shortcut",
        });
        setRecording((r) => (r ? { ...r, held: [] } : r));
        return;
      }
      const taken = commandsUsingChord(chord).filter((other) => other !== id);
      const first = taken[0];
      if (first) {
        setProblem(null);
        setConflict({ id, index, chord, takenBy: first });
        stopRecording();
        return;
      }
      setProblem(null);
      commit(id, index, chord);
      stopRecording();
    }

    function onKeyUp(e: KeyboardEvent) {
      e.preventDefault();
      e.stopImmediatePropagation();
      setRecording((r) => (r ? { ...r, held: heldModifiers(e) } : r));
    }

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      setShortcutRecording(false);
    };
  });
  const recordingKey = recording ? `${recording.id}:${recording.index}` : "";
  useEffect(() => {
    if (!recordingKey) return;
    const cleanup = recordKeys();
    return cleanup;
  }, [recordingKey]);

  function replaceConflicted() {
    if (!conflict) return;
    const { id, index, chord, takenBy } = conflict;
    // Take the chord off the other command first, so the two writes land as
    // one change rather than leaving both bound for a beat.
    setShortcutBindings(
      takenBy,
      shortcutBindings(takenBy).filter((c) => c !== chord),
    );
    commit(id, index, chord);
    setConflict(null);
  }

  const customizedCount = SHORTCUT_COMMANDS.filter((c) =>
    isShortcutCustomized(c.id),
  ).length;

  const q = query.trim().toLowerCase();
  const matches = (() => {
    if (!q) return SHORTCUT_COMMANDS;
    return SHORTCUT_COMMANDS.filter((command) => {
      const chords = shortcutBindings(command.id)
        .map((chord) => `${labelFor(chord)} ${chord}`)
        .join(" ");
      return `${command.title} ${command.description} ${command.group} ${chords}`
        .toLowerCase()
        .includes(q);
    });
    // Bindings feed the haystack, so a rebind re-filters an open search.
  })();

  const referenceMatches = q
    ? SHORTCUT_REFERENCE.filter((r) =>
        `${r.title} ${r.description} ${r.keys.join(" ")}`
          .toLowerCase()
          .includes(q),
      )
    : SHORTCUT_REFERENCE;

  function renderRow(id: ShortcutId) {
    const command = shortcutCommand(id);
    if (!command) return null;
    const bindings = shortcutBindings(id);
    const keys = shortcutKeys(id);
    const customized = isShortcutCustomized(id);
    const conflicted = conflict?.id === id ? conflict : null;

    return (
      <SettingRow key={id} className="items-start">
        <SettingRowText>
          <SettingRowTitle>{command.title}</SettingRowTitle>
          <SettingRowDescription>{command.description}</SettingRowDescription>
          {conflicted && (
            <div
              className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-supporting text-dim"
              role="alert"
            >
              <ChordKeys keys={glyphsFor(conflicted.chord)} />
              <span>
                is already {shortcutCommand(conflicted.takenBy)?.title}
              </span>
              <Button size="sm" variant="primary" onClick={replaceConflicted}>
                Replace
              </Button>
              <Button
                size="sm"
                variant="soft"
                onClick={() => setConflict(null)}
              >
                Cancel
              </Button>
            </div>
          )}
          {problem?.id === id && (
            <InlineAlert appearance="plain" className="mt-1.5">
              {problem.message}
            </InlineAlert>
          )}
        </SettingRowText>
        <SettingRowControl className="flex flex-col items-end gap-1.5">
          {keys.length === 0 && recording?.id !== id && (
            <div className="flex items-center gap-1.5">
              <span className="text-supporting text-faint">Unassigned</span>
              <RowMenu label={`Manage the shortcut for ${command.title}`}>
                <Menu.Item onClick={() => beginRecording(id, 0)}>
                  <IconPencil size={20} className={MENU_ICON} />
                  Set a shortcut…
                </Menu.Item>
                {customized && (
                  <Menu.Item onClick={() => resetShortcutBindings(id)}>
                    <IconRestore size={20} className={MENU_ICON} />
                    Reset to default
                  </Menu.Item>
                )}
              </RowMenu>
            </div>
          )}
          {keys.map((chordKeys, i) => {
            // One menu per chord, so its actions belong to the chord beside
            // them rather than to whichever of a row's chords you meant. The
            // row-wide ones (add another, reset) ride on the LAST chord's
            // menu, which is where a reader who has finished the list is.
            //
            // The trigger stays mounted while this line records, so the chord
            // is the only thing the pill replaces and Base UI still has its
            // trigger to hand focus back to when the menu closes.
            const last = i === keys.length - 1;
            const capturing = recording?.id === id && recording.index === i;
            return (
              <div
                key={`${chordKeys.join("+")}-${i}`}
                className="flex items-center gap-1.5"
              >
                {capturing ? (
                  <RecordingPill held={recording.held} />
                ) : (
                  <ChordKeys keys={chordKeys} />
                )}
                <RowMenu
                  label={`Manage the ${chordKeys.join(" ")} shortcut for ${command.title}`}
                >
                  <Menu.Item onClick={() => beginRecording(id, i)}>
                    <IconPencil size={20} className={MENU_ICON} />
                    Change shortcut…
                  </Menu.Item>
                  {last && keys.length < MAX_BINDINGS && (
                    <Menu.Item
                      onClick={() => beginRecording(id, bindings.length)}
                    >
                      <IconPlus size={20} className={MENU_ICON} />
                      Add another shortcut…
                    </Menu.Item>
                  )}
                  <Menu.Separator />
                  {last && customized && (
                    <Menu.Item onClick={() => resetShortcutBindings(id)}>
                      <IconRestore size={20} className={MENU_ICON} />
                      Reset to default
                    </Menu.Item>
                  )}
                  <Menu.Item
                    tone="danger"
                    onClick={() =>
                      setShortcutBindings(
                        id,
                        bindings.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <IconTrash size={20} />
                    Remove shortcut
                  </Menu.Item>
                </RowMenu>
              </div>
            );
          })}
          {recording?.id === id && recording.index >= keys.length && (
            <div className="flex items-center gap-1.5">
              <RecordingPill held={recording.held} />
              {/* The chord being added has no menu yet. Hold its place so
							    the pill lines up with the ones on the chords above. */}
              <span className="size-7" aria-hidden />
            </div>
          )}
        </SettingRowControl>
      </SettingRow>
    );
  }

  // A capsule on the page's own card fill: beside the title on desktop, on
  // its own row under the header on a phone. The list is the page; the
  // search only narrows it.
  const search = (
    <div className="relative w-56 phone:w-full">
      <IconSearch
        size={20}
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint"
      />
      <Input
        className="rounded-full border-transparent bg-settings-plate pl-10 [&::-webkit-search-cancel-button]:hidden"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search"
        aria-label="Search shortcuts"
      />
    </div>
  );

  return (
    <SettingsPanel>
      <SettingsHeader
        title="Keyboard shortcuts"
        description="Change any shortcut from its row menu."
        actions={
          <>
            {customizedCount > 0 && (
              <Button size="sm" variant="soft" onClick={resetAllShortcuts}>
                Reset all
              </Button>
            )}
            <div className="phone:hidden">{search}</div>
          </>
        }
      />
      <div className="hidden px-5 phone:block">{search}</div>

      {SHORTCUT_GROUPS.map((group) => {
        const rows = matches.filter((c) => c.group === group);
        if (rows.length === 0) return null;
        return (
          <div key={group}>
            <SettingsGroupLabel>{group}</SettingsGroupLabel>
            <SettingCard>{rows.map((c) => renderRow(c.id))}</SettingCard>
          </div>
        );
      })}

      {referenceMatches.length > 0 && (
        <>
          <SettingsGroupLabel>Always on</SettingsGroupLabel>
          <SettingCard>
            {referenceMatches.map((entry) => (
              <SettingRow key={entry.title}>
                <SettingRowText>
                  <SettingRowTitle>{entry.title}</SettingRowTitle>
                  <SettingRowDescription>
                    {entry.description}
                  </SettingRowDescription>
                </SettingRowText>
                <SettingRowControl>
                  <ChordKeys keys={entry.keys} />
                </SettingRowControl>
              </SettingRow>
            ))}
          </SettingCard>
          <SettingsHint>
            These are part of the interface rather than commands, so they stay
            as they are.
          </SettingsHint>
        </>
      )}

      {matches.length === 0 && referenceMatches.length === 0 && (
        <SettingsHint>No shortcuts match “{query.trim()}”.</SettingsHint>
      )}
    </SettingsPanel>
  );
}

/**
 * A chord's overflow menu, in the shape every other settings row uses. The
 * actions live here rather than as a row of glyphs because a page of 22 rows
 * each wearing three or four icon buttons reads as a form, and because a named
 * row says what it does: nothing explains a bare + to the person meeting it.
 */
function RowMenu({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={label} render={<RowMenuButton />} />
      <Menu.Popup align="end" sideOffset={4}>
        {children}
      </Menu.Popup>
    </Menu.Root>
  );
}

/** The pill a row wears while it waits for a chord. */
function RecordingPill({ held }: { held: string[] }) {
  return (
    <span
      className="flex items-center gap-1.5 rounded-control bg-accent-soft px-2.5 py-1 text-meta text-accent-ink"
      role="status"
      aria-live="polite"
    >
      {held.length > 0 ? (
        <span className="flex items-center gap-1">
          {held.map((key) => (
            <Keycap key={key}>{key}</Keycap>
          ))}
        </span>
      ) : null}
      <span>Press a shortcut</span>
    </span>
  );
}
