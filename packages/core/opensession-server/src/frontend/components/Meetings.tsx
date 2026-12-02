import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import type { MeetingNoteSummary } from "../../shared/meeting-notes";
import { fetchAllMeetingNotes } from "../lib/api/meeting-notes";
import type { Route } from "../lib/app-route";
import { docTitle } from "../lib/brand";
import { errorMessage } from "../lib/error-message";
import { Page } from "../ui/page";
import { EmptyState, InlineAlert, ListSkeleton } from "../ui/state";
import type { Styles } from "../ui/sx";
import { color, space } from "../ui/tokens.stylex";
import { MeetingNotePanel, MeetingRows } from "./channels/MeetingsTab";
import { IconNote } from "./icons";
import { PinToSidebarButton } from "./PinToSidebarButton";

type Navigate = (route: Route, opts?: { replace?: boolean }) => void;

const styles = stylex.create({
  page: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    flex: 1,
    backgroundColor: color.page,
  },
  state: { marginInline: "auto", marginTop: space.s48 },
  empty: { marginInline: "auto" },
});

/** A StyleX class string for a primitive that still takes `className`. */
const cls = (...list: Styles[]) => stylex.props(list).className;

/**
 * Meetings: the notes of every call you can see, from channels and sessions
 * alike, newest first. A note opens beside the list (over it on a phone),
 * the same view a channel's Meetings tab opens.
 */
export function Meetings({
  noteId,
  navigate,
}: {
  noteId?: string;
  navigate: Navigate;
}) {
  const [notes, setNotes] = useState<MeetingNoteSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = docTitle("Meetings");
  }, []);

  useEffect(() => {
    let alive = true;
    void fetchAllMeetingNotes()
      .then((res) => alive && setNotes(res.notes))
      .catch(
        (e) =>
          alive && setError(errorMessage(e, "Couldn't load meeting notes")),
      );
    return () => {
      alive = false;
    };
  }, []);

  const open = (id?: string) =>
    navigate(id ? { view: "meetings", id } : { view: "meetings" }, {
      replace: !!noteId && !!id,
    });

  return (
    <div {...stylex.props(styles.page)}>
      <Page
        title="Meetings"
        width="narrow"
        count={notes?.length || null}
        action={<PinToSidebarButton page="meetings" name="Meetings" />}
      >
        {error ? (
          <InlineAlert appearance="plain" className={cls(styles.state)}>
            {error}
          </InlineAlert>
        ) : !notes ? (
          <ListSkeleton variant="bare" rows={4} lines={2} />
        ) : !notes.length ? (
          <EmptyState
            placement="page"
            className={cls(styles.empty)}
            icon={<IconNote size={22} />}
            title="No meeting notes yet"
          >
            Start a call in a channel or a session and turn on Take notes, or
            take AI notes in a Slack huddle. The summary lands here when the
            call ends.
          </EmptyState>
        ) : (
          <MeetingRows
            notes={notes}
            selected={noteId}
            onOpen={open}
            showPlace
          />
        )}
      </Page>
      {noteId && (
        <MeetingNotePanel
          key={noteId}
          id={noteId}
          showPlace
          onClose={() => open()}
        />
      )}
    </div>
  );
}
