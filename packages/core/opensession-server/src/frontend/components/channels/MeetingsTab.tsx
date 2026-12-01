import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import {
  actionItems,
  meetingSessionPrompt,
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
import { clockOptions } from "../../lib/time";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";
import { EmptyState, InlineAlert, LoadingState } from "../../ui/state";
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
  weight,
} from "../../ui/tokens.stylex";
import { Tooltip } from "../../ui/tooltip";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconHeadphones,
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
  rows: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
  },
  row: {
    flexDirection: "column",
    gap: space.s4,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s12,
    paddingBlock: space.s10,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
  },
  rowSelected: { backgroundColor: color.selected },
  rowHead: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s12,
  },
  rowTitle: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  rowTime: {
    flexShrink: 0,
    fontSize: text.meta,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  rowGist: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    fontSize: text.label,
    color: color.dim,
  },
  meta: { fontSize: text.meta, color: color.faint },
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
  panelHeader: {
    display: "flex",
    height: space.s48,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.dividerSoft,
    paddingInline: space.s20,
  },
  // On the Meetings page the header lines up with the page's own bar.
  panelHeaderPage: { height: geometry.desktopHeaderHeight },
  panelTitle: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.bold,
    color: color.fg,
  },
  panelBody: {
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    paddingInline: space.s20,
    paddingTop: space.s16,
    paddingBottom: meetingsGeometry.noteEndPad,
  },
  noteTitle: {
    margin: 0,
    fontSize: text.dialogTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  noteWhen: { marginTop: space.s4, fontSize: text.label, color: color.dim },
  people: {
    marginTop: space.s12,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s12,
    rowGap: space.s8,
  },
  person: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    color: color.fg,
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
      <InlineAlert appearance="plain" className={cls(styles.centered)}>
        {error}
      </InlineAlert>
    );
  if (!notes) return <LoadingState className={cls(styles.centered)} />;
  if (!notes.length)
    return (
      <EmptyState
        className={cls(styles.centered, styles.emptyWidth)}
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
      <MeetingRows notes={notes} selected={selected} onOpen={onOpen} />
    </div>
  );
}

/** Notes as rows: title and time, the gist, then length and people. With
 *  `showPlace`, each row also says where its call ran. */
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
    <ul {...stylex.props(styles.rows)}>
      {notes.map((note) => (
        <li key={note.id}>
          <ListRow
            onClick={() => onOpen(note.id)}
            aria-label={`${note.title}, ${shortWhen(new Date(note.startedAt))}`}
            aria-current={note.id === selected ? "true" : undefined}
            className={cls(
              styles.row,
              note.id === selected && styles.rowSelected,
            )}
          >
            <span {...stylex.props(styles.rowHead)}>
              <span {...stylex.props(styles.rowTitle)}>{note.title}</span>
              <span {...stylex.props(styles.rowTime)}>
                {shortWhen(new Date(note.startedAt))}
              </span>
            </span>
            {note.gist && (
              <span {...stylex.props(styles.rowGist)}>{note.gist}</span>
            )}
            <span {...stylex.props(styles.meta)}>
              {showPlace && note.place ? `${note.place} · ` : ""}
              {note.source?.kind === "slack" ? "Slack notes · " : ""}
              {duration(note)} · {peopleLine(note.attendees)}
            </span>
          </ListRow>
        </li>
      ))}
    </ul>
  );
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
      <header
        {...stylex.props(
          styles.panelHeader,
          showPlace && !phone && styles.panelHeaderPage,
        )}
      >
        <span {...stylex.props(styles.panelTitle)}>Meeting notes</span>
        {!phone && (
          <Tooltip label="Close meeting notes">
            <Button
              variant="ghost"
              size="sm"
              icon={<IconX size={20} />}
              aria-label="Close meeting notes"
              onClick={onClose}
            />
          </Tooltip>
        )}
      </header>
      {error ? (
        <InlineAlert appearance="plain" className={cls(styles.centered)}>
          {error}
        </InlineAlert>
      ) : !note ? (
        <LoadingState className={cls(styles.centered)} />
      ) : (
        <div {...stylex.props(styles.panelBody)}>
          <h2 {...stylex.props(styles.noteTitle)}>{note.title}</h2>
          <div {...stylex.props(styles.noteWhen)}>
            {showPlace && note.place ? `${note.place} · ` : ""}
            {when(note.startedAt)} · {duration(note)}
          </div>
          <div {...stylex.props(styles.people)}>
            {note.attendees.map((name) => (
              <span key={name} {...stylex.props(styles.person)}>
                <UserAvatar name={name} size={20} />
                {name}
              </span>
            ))}
          </div>
          <div {...stylex.props(styles.start)}>
            <Button
              variant="primary"
              onClick={() => start()}
              trailing={<IconArrowRight size={20} />}
            >
              Start session from notes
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
            html={renderMarkdown(withoutActionItems(note.summary))}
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
                    <span {...stylex.props(styles.itemText)}>{item}</span>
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
                      <span {...stylex.props(styles.speaker)}>{line.user}</span>
                      <span {...stylex.props(styles.lineTime)}>
                        {clock(line.at)}
                      </span>
                      <div {...stylex.props(styles.lineText)}>{line.text}</div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </div>
      )}
    </aside>
  );
}
