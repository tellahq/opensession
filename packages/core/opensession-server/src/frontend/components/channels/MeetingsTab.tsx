import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import {
  actionItems,
  meetingSessionPrompt,
  readableNotes,
  withoutActionItems,
  type MeetingNote,
  type MeetingNoteSummary,
} from "../../../shared/meeting-notes";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useNavigation } from "../../hooks/useNavigation";
import {
  fetchMeetingNote,
  fetchMeetingNotes,
} from "../../lib/api/meeting-notes";
import { dayLabel, peopleLine, shortWhen } from "../../lib/channel-messages";
import { errorMessage } from "../../lib/error-message";
import { renderMarkdown } from "../../lib/markdown";
import { meetingsGeometry } from "../../lib/meetings.stylex";
import { facepileAvatarStyle } from "../../lib/presence";
import { clockOptions } from "../../lib/time";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";
import { EmptyState, InlineAlert, ListSkeleton } from "../../ui/state";
import type { Styles } from "../../ui/sx";
import {
  color,
  controlHeight,
  corner,
  geometry,
  layer,
  leading,
  media,
  radius,
  space,
  stroke,
  text,
  tracking,
  weight,
} from "../../ui/tokens.stylex";
import { Tooltip } from "../../ui/tooltip";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconHeadphones,
  IconNote,
  IconX,
} from "../icons";
import { MarkdownBody } from "../MarkdownBody";
import { UserAvatar } from "../UserAvatar";

const styles = stylex.create({
  centered: { margin: "auto" },
  emptyWidth: { maxWidth: meetingsGeometry.emptyWidth },
  tabList: {
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    padding: { default: space.s12, [media.phone]: space.s8 },
  },
  // A list page's column, so a time is not a window's width from its title.
  tabColumn: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageNarrow,
  },
  // The rows' hover padding hangs outside the column, so the tiles and day
  // labels start on the page title's edge.
  days: {
    display: "flex",
    flexDirection: "column",
    gap: space.s20,
    marginInline: `calc(-1 * ${space.s8})`,
  },
  dayLabel: {
    margin: 0,
    marginBottom: space.s4,
    paddingInline: space.s8,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  rows: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
  },
  row: {
    gap: space.s12,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s8,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
  },
  rowSelected: { backgroundColor: color.selected },
  tile: {
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    width: space.s32,
    height: space.s32,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.hover,
    color: color.dim,
  },
  rowText: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s2,
  },
  rowTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    color: color.fg,
  },
  rowSub: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    color: color.faint,
  },
  faces: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
  },
  faceTucked: { marginInlineStart: meetingsGeometry.faceTuck },
  facesMore: {
    marginInlineStart: space.s6,
    fontSize: text.meta,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  rowTime: {
    flexShrink: 0,
    fontSize: text.meta,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  panel: { display: "flex", minHeight: 0, flexDirection: "column" },
  panelBeside: {
    width: meetingsGeometry.noteWidth,
    flexShrink: 0,
    borderLeftStyle: "solid",
    borderLeftWidth: stroke.hairline,
    borderLeftColor: color.divider,
  },
  panelOver: {
    position: "absolute",
    inset: 0,
    zIndex: layer.float,
    backgroundColor: color.page,
  },
  panelBody: {
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    paddingInline: space.s20,
    paddingBottom: meetingsGeometry.noteEndPad,
  },
  noteHead: {
    display: "flex",
    minHeight: space.s48,
    alignItems: "center",
    gap: space.s8,
    paddingBlock: space.s8,
  },
  // On the Meetings page the title sits on the page title's line.
  noteHeadPage: { minHeight: geometry.pageHeaderRow },
  noteTitle: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    fontSize: text.dialogTitle,
    fontWeight: weight.heading,
    letterSpacing: tracking.tight,
    lineHeight: leading.tight,
    color: color.fg,
  },
  noteWhen: { marginTop: space.s4, fontSize: text.label, color: color.dim },
  people: {
    marginTop: space.s12,
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  peopleNames: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.dim,
  },
  start: {
    marginTop: space.s16,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
  },
  summary: {
    marginTop: space.s20,
    fontSize: text.body,
    lineHeight: leading.relaxed,
    color: color.fg,
  },
  section: { marginTop: space.s20 },
  sectionTitle: {
    margin: 0,
    marginBottom: space.s4,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  items: {
    margin: 0,
    marginInline: `calc(-1 * ${space.s8})`,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
  },
  item: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    paddingBlock: space.s6,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
  itemText: { minWidth: 0, flex: 1, fontSize: text.body, color: color.fg },
  transcript: { marginTop: space.s24 },
  lines: {
    margin: 0,
    marginTop: space.s8,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
  },
  line: { fontSize: text.label, lineHeight: leading.relaxed },
  speaker: { fontWeight: weight.strong, color: color.fg },
  lineTime: {
    marginLeft: space.s8,
    fontSize: text.meta,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  lineText: { color: color.dim },
});

/** A StyleX class string for a primitive that still takes `className`. */
const cls = (...list: Styles[]) => stylex.props(list).className;

/**
 * A conversation's Meetings tab: the notes its calls left behind, newest
 * first. Picking one opens it beside the list (over it on a phone), where
 * a session can start from the whole note or from one action item.
 */
export function MeetingList({
  channelId,
  label,
  selected,
  onOpen,
}: {
  channelId: string;
  label: string;
  selected?: string;
  onOpen: (id: string) => void;
}) {
  const [notes, setNotes] = useState<MeetingNoteSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchMeetingNotes(`channel:${channelId}`)
      .then((res) => alive && setNotes(res.notes))
      .catch(
        (e) =>
          alive && setError(errorMessage(e, "Couldn't load meeting notes")),
      );
    return () => {
      alive = false;
    };
  }, [channelId]);

  if (error)
    return (
      <InlineAlert appearance="plain" xstyle={styles.centered}>
        {error}
      </InlineAlert>
    );
  if (!notes)
    return (
      <div {...stylex.props(styles.tabList)}>
        <div {...stylex.props(styles.tabColumn)}>
          <ListSkeleton variant="bare" rows={4} lines={2} />
        </div>
      </div>
    );
  if (!notes.length)
    return (
      <EmptyState
        xstyle={[styles.centered, styles.emptyWidth]}
        icon={<IconHeadphones size={22} />}
        title="No meeting notes yet"
      >
        Start a call in {label || "this conversation"} and turn on Take notes,
        or take AI notes in a Slack huddle here. The summary lands here when the
        call ends.
      </EmptyState>
    );
  return (
    <div {...stylex.props(styles.tabList)}>
      <div {...stylex.props(styles.tabColumn)}>
        <MeetingRows notes={notes} selected={selected} onOpen={onOpen} />
      </div>
    </div>
  );
}

/** Notes by day, newest first: each a row with a note tile, the title,
 *  who was there (and, with `showPlace`, where), and the time it started. */
export function MeetingRows({
  notes,
  selected,
  onOpen,
  showPlace = false,
}: {
  notes: MeetingNoteSummary[];
  selected?: string;
  onOpen: (id: string) => void;
  showPlace?: boolean;
}) {
  return (
    <div {...stylex.props(styles.days)}>
      {byDay(notes).map(({ day, notes }) => (
        <section key={day} aria-label={day}>
          <h3 {...stylex.props(styles.dayLabel)}>{day}</h3>
          <ul {...stylex.props(styles.rows)}>
            {notes.map((note) => (
              <li key={note.id}>
                <ListRow
                  align="center"
                  onClick={() => onOpen(note.id)}
                  aria-label={`${note.title}, ${shortWhen(new Date(note.startedAt))}`}
                  aria-current={note.id === selected ? "true" : undefined}
                  xstyle={[
                    styles.row,
                    note.id === selected && styles.rowSelected,
                  ]}
                >
                  <span {...stylex.props(styles.tile)}>
                    <IconNote size={20} />
                  </span>
                  <span {...stylex.props(styles.rowText)}>
                    <span {...stylex.props(styles.rowTitle)}>{note.title}</span>
                    <span {...stylex.props(styles.rowSub)}>
                      {[showPlace ? note.place : "", duration(note)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <Faces note={note} />
                  <span {...stylex.props(styles.rowTime)}>
                    {clock(note.startedAt)}
                  </span>
                </ListRow>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Who was there, as an overlapping row of pictures: the first three, then
 *  how many more. */
function Faces({ note, max = 3 }: { note: MeetingNoteSummary; max?: number }) {
  const people = [...new Set(note.attendees.filter(Boolean))];
  if (!people.length) return null;
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  return (
    <span
      {...stylex.props(styles.faces)}
      aria-label={peopleLine(people)}
      title={peopleLine(people)}
    >
      {shown.map((name, index) => (
        <UserAvatar
          key={name}
          name={name}
          image={note.avatars?.[name]}
          size={22}
          xstyle={index > 0 && styles.faceTucked}
          style={facepileAvatarStyle(index, shown.length, "var(--bg)")}
        />
      ))}
      {more > 0 && <span {...stylex.props(styles.facesMore)}>+{more}</span>}
    </span>
  );
}

/** "Today", "Yesterday", then "Mon, Nov 30" (with the year once it is not
 *  this one). */
function shortDay(at: number, now = new Date()): string {
  const date = new Date(at);
  const label = dayLabel(date, now);
  if (label === "Today" || label === "Yesterday") return label;
  const format: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
  };
  if (date.getFullYear() !== now.getFullYear()) format.year = "numeric";
  return date.toLocaleDateString([], format);
}

/** Notes grouped under their day, keeping the list's order. */
function byDay(
  notes: MeetingNoteSummary[],
): { day: string; notes: MeetingNoteSummary[] }[] {
  const days: { day: string; notes: MeetingNoteSummary[] }[] = [];
  for (const note of notes) {
    const day = shortDay(note.startedAt);
    const last = days[days.length - 1];
    if (last?.day === day) last.notes.push(note);
    else days.push({ day, notes: [note] });
  }
  return days;
}

function duration(note: Pick<MeetingNote, "startedAt" | "endedAt">): string {
  const minutes = Math.max(
    1,
    Math.round((note.endedAt - note.startedAt) / 60_000),
  );
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
}

function when(at: number): string {
  return `${dayLabel(new Date(at))} at ${clock(at)}`;
}

/** One meeting's notes, in the column a thread opens in. */
export function MeetingNotePanel({
  id,
  onClose,
  showPlace = false,
}: {
  id: string;
  onClose: () => void;
  /** On the Meetings page rather than in its channel: say where the call
   *  ran, and line the header up with the page's bar. */
  showPlace?: boolean;
}) {
  const phone = useIsPhone();
  const navigation = useNavigation();
  const [note, setNote] = useState<MeetingNote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState(false);
  useEffect(() => {
    let alive = true;
    void fetchMeetingNote(id)
      .then((res) => alive && setNote(res.note))
      .catch(
        (e) =>
          alive && setError(errorMessage(e, "Couldn't load meeting notes")),
      );
    return () => {
      alive = false;
    };
  }, [id]);

  const start = (item?: string) =>
    note &&
    navigation.openPrefilledSession({
      mode: "code",
      prompt: meetingSessionPrompt(note, item),
    });
  const items = note ? actionItems(note.summary) : [];

  return (
    <aside
      aria-label="Meeting notes"
      {...stylex.props(
        styles.panel,
        phone ? styles.panelOver : styles.panelBeside,
      )}
    >
      <div {...stylex.props(styles.panelBody)}>
        {/* The note names itself: its title heads the pane, on the page
            title's line, with Close at the end of it. */}
        <div
          {...stylex.props(
            styles.noteHead,
            showPlace && !phone && styles.noteHeadPage,
          )}
        >
          <h2 {...stylex.props(styles.noteTitle)}>{note?.title}</h2>
          {!phone && (
            <Tooltip label="Close">
              <Button
                variant="ghost"
                size="sm"
                icon={<IconX size={20} />}
                aria-label="Close meeting notes"
                onClick={onClose}
              />
            </Tooltip>
          )}
        </div>
        {error ? (
          <InlineAlert appearance="plain" xstyle={styles.centered}>
            {error}
          </InlineAlert>
        ) : !note ? (
          <ListSkeleton variant="bare" rows={5} lines={2} />
        ) : (
          <>
            <div {...stylex.props(styles.noteWhen)}>
              {showPlace && note.place ? `${note.place} · ` : ""}
              {when(note.startedAt)} · {duration(note)}
            </div>
            {note.attendees.length > 0 && (
              <div {...stylex.props(styles.people)}>
                <Faces note={note} max={5} />
                <span {...stylex.props(styles.peopleNames)}>
                  {peopleLine(note.attendees)}
                </span>
              </div>
            )}
            <div {...stylex.props(styles.start)}>
              <Button variant="soft" onClick={() => start()}>
                Start session
              </Button>
              {note.source?.kind === "slack" &&
                note.source.url && (
                  // Slack keeps the transcript; the notes here are its summary.
                  <Button
                    variant="ghost"
                    trailing={<IconArrowUpRight size={20} />}
                    render={
                      <a
                        href={note.source.url}
                        target="_blank"
                        rel="noreferrer"
                      />
                    }
                  >
                    Open in Slack
                  </Button>
                )}
            </div>
            <MarkdownBody
              html={renderMarkdown(
                readableNotes(withoutActionItems(note.summary)),
              )}
              // `markdown` is the prose stylesheet's hook (styles/base.css).
              className={cn("markdown", cls(styles.summary))}
            />
            {items.length > 0 && (
              <section
                aria-label="Action items"
                {...stylex.props(styles.section)}
              >
                <h3 {...stylex.props(styles.sectionTitle)}>Action items</h3>
                <ul {...stylex.props(styles.items)}>
                  {items.map((item) => (
                    <li key={item} {...stylex.props(styles.item)}>
                      <span {...stylex.props(styles.itemText)}>
                        {readableNotes(item)}
                      </span>
                      <Tooltip label="Start a session on this">
                        <Button
                          variant="soft"
                          size="sm"
                          onClick={() => start(item)}
                          aria-label={`Start a session: ${item}`}
                        >
                          Start
                        </Button>
                      </Tooltip>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {note.transcript.length > 0 && (
              <section
                aria-label="Transcript"
                {...stylex.props(styles.transcript)}
              >
                <Button
                  variant="ghost"
                  size="sm"
                  caret
                  aria-expanded={transcript}
                  onClick={() => setTranscript((open) => !open)}
                >
                  {transcript ? "Hide transcript" : "Show transcript"}
                </Button>
                {transcript && (
                  <ol {...stylex.props(styles.lines)}>
                    {note.transcript.map((line, index) => (
                      <li key={index} {...stylex.props(styles.line)}>
                        <span {...stylex.props(styles.speaker)}>
                          {line.user}
                        </span>
                        <span {...stylex.props(styles.lineTime)}>
                          {clock(line.at)}
                        </span>
                        <div {...stylex.props(styles.lineText)}>
                          {line.text}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
