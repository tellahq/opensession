import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import type { MeetingNoteSummary } from "../../shared/meeting-notes";
import { useIsPhone } from "../hooks/useIsPhone";
import { useScrollEdge } from "../hooks/useScrollEdge";
import { fetchAllMeetingNotes } from "../lib/api/meeting-notes";
import type { Route } from "../lib/app-route";
import {
  DETAIL_TOPBAR_TITLE_TEXT,
  SCROLL_EDGE_DIVIDER,
} from "../lib/app-shell-classes";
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
import { cn } from "../ui/cn";
import { EmptyState, InlineAlert, LoadingState } from "../ui/state";
import type { Styles } from "../ui/sx";
import { toast } from "../ui/toast";
import {
  color,
  geometry,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { Tooltip } from "../ui/tooltip";
import { TopBar, TopBarActions, TopBarTitle } from "../ui/top-bar";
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
  main: {
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
  },
  bar: {
    display: "flex",
    height: {
      default: geometry.desktopHeaderHeight,
      [media.phone]: "auto",
    },
    flexShrink: 0,
    alignItems: "center",
    paddingInline: { default: space.s20, [media.phone]: space.s16 },
    paddingBlock: { default: null, [media.phone]: space.s10 },
  },
  title: {
    minWidth: 0,
    flex: 1,
    fontSize: { default: text.itemTitle, [media.phone]: text.sectionTitle },
    fontWeight: weight.strong,
    color: color.fg,
  },
  actions: { gap: space.s6 },
  scroll: { minHeight: 0, flex: 1, overflowY: "auto" },
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageNarrow,
    paddingInline: { default: space.s12, [media.phone]: space.s8 },
    paddingTop: space.s4,
    paddingBottom: space.s24,
  },
  state: { marginInline: "auto", marginTop: space.s48 },
  empty: { marginInline: "auto" },
});

/** A StyleX class string for a primitive that still takes `className`. */
const cls = (...list: Styles[]) => stylex.props(list).className;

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
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useScrollEdge(barEl, ".meetings-scroll");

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
      <div {...stylex.props(styles.main)}>
        <TopBar
          as="header"
          ref={setBarEl}
          // `wco-chrome` marks the window-controls strip for the Mac shell.
          className={cn("wco-chrome", SCROLL_EDGE_DIVIDER, cls(styles.bar))}
        >
          <TopBarTitle
            className={cn(DETAIL_TOPBAR_TITLE_TEXT, cls(styles.title))}
            data-shown=""
          >
            Meetings
          </TopBarTitle>
          <TopBarActions className={cls(styles.actions)}>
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
                  toast(
                    pinned
                      ? "Removed from your sidebar"
                      : "Added to your sidebar",
                  );
                }}
              >
                {isPhone ? null : pinned ? "In sidebar" : "Add to sidebar"}
              </Button>
            </Tooltip>
          </TopBarActions>
        </TopBar>
        {/* `meetings-scroll` is what useScrollEdge watches. */}
        <div className={cn("meetings-scroll", cls(styles.scroll))}>
          {error ? (
            <InlineAlert appearance="plain" className={cls(styles.state)}>
              {error}
            </InlineAlert>
          ) : !notes ? (
            <LoadingState className={cls(styles.state)} />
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
            <div {...stylex.props(styles.column)}>
              <MeetingRows
                notes={notes}
                selected={noteId}
                onOpen={open}
                showPlace
              />
            </div>
          )}
        </div>
      </div>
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
