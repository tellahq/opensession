import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import type { MeetingNoteSummary } from "../../shared/meeting-notes";
import { useIsPhone } from "../hooks/useIsPhone";
import { fetchAllMeetingNotes } from "../lib/api/meeting-notes";
import type { Route } from "../lib/app-route";
import { docTitle } from "../lib/brand";
import { errorMessage } from "../lib/error-message";
import {
  parseMinibarItems,
  setMinibarItemShown,
  useMinibarItems,
} from "../lib/minibar-pref";
import {
  onSidebarToolsChanged,
  readHiddenSidebarTools,
  setSidebarToolVisible,
} from "../lib/sidebar-tools";
import { Button } from "../ui/button";
import { EmptyState, InlineAlert, LoadingState } from "../ui/state";
import { toast } from "../ui/toast";
import { color, space } from "../ui/tokens.stylex";
import { Tooltip } from "../ui/tooltip";
import { Page } from "../ui/page";
import { MeetingNotePanel, MeetingRows } from "./channels/MeetingsTab";
import { IconCheck, IconNote, IconPin } from "./icons";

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

/** Whether Meetings has a place of its own in your navigation: the minibar
 *  on a desktop, the tools list on a phone, which has no minibar. */
function usePinned(): [boolean, (pinned: boolean) => void] {
  const minibarShown = !useIsPhone();
  const minibar = parseMinibarItems(useMinibarItems());
  const [toolShown, setToolShown] = useState(
    () => !readHiddenSidebarTools().has("meetings"),
  );
  useEffect(
    () =>
      onSidebarToolsChanged(() =>
        setToolShown(!readHiddenSidebarTools().has("meetings")),
      ),
    [],
  );
  const pinned = minibarShown ? minibar.has("meetings") : toolShown;
  const setPinned = (next: boolean) => {
    if (minibarShown) setMinibarItemShown("meetings", next);
    else setSidebarToolVisible("meetings", next);
  };
  return [pinned, setPinned];
}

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
  const isPhone = useIsPhone();
  const [pinned, setPinned] = usePinned();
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

  const pin = (
    <Tooltip
      label={
        pinned
          ? "In your sidebar. Click to remove it."
          : "Keep Meetings one click away"
      }
    >
      <Button
        variant="ghost"
        size="md"
        icon={pinned ? <IconCheck size={20} /> : <IconPin size={20} />}
        aria-pressed={pinned}
        aria-label={isPhone ? "Add to sidebar" : undefined}
        onClick={() => {
          setPinned(!pinned);
          toast(pinned ? "Removed from your sidebar" : "Added to your sidebar");
        }}
      >
        {isPhone ? null : pinned ? "In sidebar" : "Add to sidebar"}
      </Button>
    </Tooltip>
  );

  return (
    <div {...stylex.props(styles.page)}>
      <Page title="Meetings" action={pin}>
        {error ? (
          <InlineAlert appearance="plain" xstyle={styles.state}>
            {error}
          </InlineAlert>
        ) : !notes ? (
          <LoadingState xstyle={styles.state} />
        ) : !notes.length ? (
          <EmptyState
            placement="page"
            xstyle={styles.empty}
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
