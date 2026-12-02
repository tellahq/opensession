import { use, useEffect, useEffectEvent, useState } from "react";
import { NavigationContext } from "../../hooks/useNavigation";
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
  CHANNEL_SHORTCUTS,
  type Chord,
  type ShortcutReference,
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
  SettingsAsPage,
  SettingsInSheet,
  SettingsPanel,
  RowMenuButton,
} from "../../ui/settings";
import { Menu, MENU_ICON } from "../../ui/menu";
import {
  IconChevronLeft,
  IconPencil,
  IconPlus,
  IconRestore,
  IconSearch,
  IconTrash,
} from "../icons";
import * as stylex from "@stylexjs/stylex";
import {
  color,
  corner,
  geometry,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { settingsMedia, settingsSize } from "../../lib/settings.stylex";

/** How many chords one command may answer to. Two covers every default; the
 *  third is headroom for someone whose browser eats one of them. */
const MAX_BINDINGS = 3;

/** A keycap. Matches the palette's kbd treatment so a chord reads the same
 *  wherever it is shown. Unlike the palette's, this one stays on phones: the
 *  page is a reference and hiding the chords would empty it. */
function Keycap({ children }: { children: React.ReactNode }) {
  return <kbd {...stylex.props(styles.key)}>{children}</kbd>;
}

function ChordKeys({ keys }: { keys: string[] }) {
  return (
    <span {...stylex.props(styles.chord)}>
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
  const navigation = use(NavigationContext);
  const asPage = use(SettingsAsPage);
  const inSheet = use(SettingsInSheet);
  const backToPreferences = () => navigation?.openSettings("preferences");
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

  const matchesQuery = (r: ShortcutReference) =>
    `${r.title} ${r.description} ${r.keys.join(" ")}`.toLowerCase().includes(q);
  const referenceMatches = q
    ? SHORTCUT_REFERENCE.filter(matchesQuery)
    : SHORTCUT_REFERENCE;
  const channelMatches = q
    ? CHANNEL_SHORTCUTS.filter(matchesQuery)
    : CHANNEL_SHORTCUTS;

  function renderRow(id: ShortcutId) {
    const command = shortcutCommand(id);
    if (!command) return null;
    const bindings = shortcutBindings(id);
    const keys = shortcutKeys(id);
    const customized = isShortcutCustomized(id);
    const conflicted = conflict?.id === id ? conflict : null;

    return (
      <SettingRow key={id} xstyle={styles.row}>
        <SettingRowText>
          <SettingRowTitle>{command.title}</SettingRowTitle>
          <SettingRowDescription>{command.description}</SettingRowDescription>
          {conflicted && (
            <div {...stylex.props(styles.meta)} role="alert">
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
            <InlineAlert appearance="plain" xstyle={styles.conflict}>
              {problem.message}
            </InlineAlert>
          )}
        </SettingRowText>
        <SettingRowControl xstyle={styles.control}>
          {keys.length === 0 && recording?.id !== id && (
            <div {...stylex.props(styles.chordRow)}>
              <span {...stylex.props(styles.unassigned)}>Unassigned</span>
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
                {...stylex.props(styles.chordRow)}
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
            <div {...stylex.props(styles.chordRow)}>
              <RecordingPill held={recording.held} />
              {/* The chord being added has no menu yet. Hold its place so
							    the pill lines up with the ones on the chords above. */}
              <span {...stylex.props(styles.menuPlaceholder)} aria-hidden />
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
    <div {...stylex.props(styles.search)}>
      <IconSearch size={20} {...stylex.props(styles.searchGlyph)} />
      <Input
        xstyle={styles.searchInput}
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
      {/* A sub-page of Preferences (lib/settings-sections.tsx): the window
          draws its way back as a row, a page as the header's chevron, and
          the phone sheet has its own back. */}
      {!asPage && !inSheet && (
        <div {...stylex.props(styles.back)}>
          <Button
            variant="ghost"
            icon={<IconChevronLeft size={20} />}
            onClick={backToPreferences}
          >
            Preferences
          </Button>
        </div>
      )}
      <SettingsHeader
        pageBack={{ label: "Preferences", onClick: backToPreferences }}
        title="Keyboard shortcuts"
        actions={
          <>
            {customizedCount > 0 && (
              <Button size="sm" variant="soft" onClick={resetAllShortcuts}>
                Reset all
              </Button>
            )}
            <div {...stylex.props(styles.searchDesktop)}>{search}</div>
          </>
        }
      />
      <div {...stylex.props(styles.searchPhone)}>{search}</div>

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

      {channelMatches.length > 0 && (
        <>
          <SettingsGroupLabel>Channels</SettingsGroupLabel>
          <SettingCard>
            {channelMatches.map((entry) => (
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
        </>
      )}

      {matches.length === 0 &&
        referenceMatches.length === 0 &&
        channelMatches.length === 0 && (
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
    <span {...stylex.props(styles.recording)} role="status" aria-live="polite">
      {held.length > 0 ? (
        <span {...stylex.props(styles.chord)}>
          {held.map((key) => (
            <Keycap key={key}>{key}</Keycap>
          ))}
        </span>
      ) : null}
      <span>Press a shortcut</span>
    </span>
  );
}

const styles = stylex.create({
  back: {
    marginBottom: space.s8,
    paddingInline: space.s8,
  },
  key: {
    display: "inline-flex",
    minWidth: space.s24,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.lineStrong,
    backgroundColor: color.hover,
    paddingInline: space.s6,
    paddingBlock: space.s2,
    fontFamily: "var(--sans)",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
  chord: {
    display: "flex",
    alignItems: "center",
    gap: space.s4,
  },
  row: {
    alignItems: "flex-start",
  },
  meta: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    marginTop: space.s8,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s8,
    rowGap: space.s6,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  conflict: {
    marginTop: space.s6,
  },
  control: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: space.s6,
  },
  chordRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
  },
  unassigned: {
    // Supporting copy: selectable, as base.css makes .text-supporting.
    WebkitUserSelect: "text",
    userSelect: "text",
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  menuPlaceholder: {
    width: geometry.rowMenuTrigger,
    height: geometry.rowMenuTrigger,
  },
  search: {
    position: "relative",
    width: {
      default: settingsSize.shortcutSearch,
      [media.phone]: "100%",
    },
  },
  searchGlyph: {
    pointerEvents: "none",
    position: "absolute",
    top: "50%",
    left: space.s10,
    translate: "0 calc(50% * -1)",
    color: color.faint,
  },
  searchInput: {
    borderRadius: radius.pill,
    ["cornerShape"]: "round",
    // The plate at rest; hover and focus still deepen it as Input's own do.
    backgroundColor: {
      default: color.settingsPlate,
      ":hover": { default: null, [media.hover]: color.pressed },
      ":focus": color.pressed,
      ":disabled": color.hover,
    },
    paddingLeft: space.s40,
    "::-webkit-search-cancel-button": { display: "none" },
  },
  searchDesktop: {
    display: {
      default: null,
      [media.phone]: "none",
    },
  },
  searchPhone: {
    display: {
      default: "none",
      [media.phone]: "block",
    },
    paddingInline: space.s20,
  },
  recording: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.control,
    backgroundColor: color.accentSoft,
    paddingInline: space.s10,
    paddingBlock: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.accentInk,
    ["cornerShape"]: corner.squircle,
  },
});
