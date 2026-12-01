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
import { clockOptions } from "../../lib/time";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { ListRow } from "../../ui/list-row";
import { EmptyState, InlineAlert, LoadingState } from "../../ui/state";
import { Tooltip } from "../../ui/tooltip";
import { IconArrowRight, IconHeadphones, IconX } from "../icons";
import { MarkdownBody } from "../MarkdownBody";
import { UserAvatar } from "../UserAvatar";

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
      <InlineAlert appearance="plain" className="m-auto">
        {error}
      </InlineAlert>
    );
  if (!notes) return <LoadingState className="m-auto" />;
  if (!notes.length)
    return (
      <EmptyState
        className="m-auto max-w-sm"
        icon={<IconHeadphones size={22} />}
        title="No meeting notes yet"
      >
        Start a call in {label || "this conversation"} and turn on Take notes.
        The summary lands here when the call ends.
      </EmptyState>
    );
  return (
    <ul className="m-0 flex min-h-0 flex-1 list-none flex-col gap-0.5 overflow-y-auto px-3 py-3 phone:px-2">
      {notes.map((note) => (
        <li key={note.id}>
          <ListRow
            onClick={() => onOpen(note.id)}
            aria-label={`${note.title}, ${shortWhen(new Date(note.startedAt))}`}
            aria-current={note.id === selected ? "true" : undefined}
            className={cn(
              "flex-col gap-1 rounded-control px-3 py-2.5 phone:min-h-11",
              note.id === selected && "bg-selected",
            )}
          >
            <span className="flex w-full min-w-0 items-baseline gap-3">
              <span className="min-w-0 flex-1 truncate text-item-title font-semibold text-fg">
                {note.title}
              </span>
              <span className="shrink-0 text-meta text-faint tabular-nums">
                {shortWhen(new Date(note.startedAt))}
              </span>
            </span>
            {note.gist && (
              <span className="line-clamp-2 text-label text-dim">
                {note.gist}
              </span>
            )}
            <span className="text-meta text-faint">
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

function when(at: number): string {
  const date = new Date(at);
  return `${dayLabel(date)} at ${date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  })}`;
}

/** One meeting's notes, in the column a thread opens in. */
export function MeetingNotePanel({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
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
      className={cn(
        "flex min-h-0 flex-col",
        phone
          ? "absolute inset-0 z-float bg-surface"
          : "w-[min(480px,48%)] shrink-0 border-l border-divider",
      )}
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-divider-soft px-5">
        <span className="min-w-0 flex-1 truncate text-item-title font-bold text-fg">
          Meeting notes
        </span>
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
        <InlineAlert appearance="plain" className="m-auto">
          {error}
        </InlineAlert>
      ) : !note ? (
        <LoadingState className="m-auto" />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-[max(24px,env(safe-area-inset-bottom))]">
          <h2 className="m-0 text-dialog-title font-semibold text-fg">
            {note.title}
          </h2>
          <div className="mt-1 text-label text-dim">
            {when(note.startedAt)} · {duration(note)}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            {note.attendees.map((name) => (
              <span
                key={name}
                className="flex items-center gap-1.5 text-label text-fg"
              >
                <UserAvatar name={name} size={20} />
                {name}
              </span>
            ))}
          </div>
          <div className="mt-4">
            <Button
              variant="primary"
              onClick={() => start()}
              trailing={<IconArrowRight size={20} />}
            >
              Start session from notes
            </Button>
          </div>
          <MarkdownBody
            html={renderMarkdown(withoutActionItems(note.summary))}
            className="markdown mt-5 text-body leading-relaxed text-fg"
          />
          {items.length > 0 && (
            <section aria-label="Action items" className="mt-5">
              <h3 className="m-0 mb-1 text-item-title font-semibold text-fg">
                Action items
              </h3>
              <ul className="-mx-2 m-0 flex list-none flex-col p-0">
                {items.map((item) => (
                  <li
                    key={item}
                    className="flex items-center gap-2 rounded-control px-2 py-1.5 hover:bg-hover phone:min-h-11"
                  >
                    <span className="min-w-0 flex-1 text-body text-fg">
                      {item}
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
            <section aria-label="Transcript" className="mt-6">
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
                <ol className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
                  {note.transcript.map((line, index) => (
                    <li key={index} className="text-label leading-relaxed">
                      <span className="font-semibold text-fg">{line.user}</span>
                      <span className="ml-2 text-meta text-faint tabular-nums">
                        {new Date(line.at).toLocaleTimeString([], {
                          hour: "numeric",
                          minute: "2-digit",
                          ...clockOptions(),
                        })}
                      </span>
                      <div className="text-dim">{line.text}</div>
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
