import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import { displayName } from "../brand-logos";
import {
  fetchSessionsSnapshot,
  fetchToolAccounts,
  knownToolAccounts,
  type OpenPr,
} from "../lib/api";
import { ARCHIVED_QUERY } from "../lib/session-list-state";
import type { UnifiedSession } from "../lib/types";
import type { Conversation } from "../lib/api/slack-channels";
import { switcherEntries } from "../lib/channel-switcher";
import {
  peekConversations,
  refreshConversations,
} from "../lib/slack-conversations";
import { IconTile } from "./BrandTile";
import { IconHash, IconMessage } from "./icons";
import {
  SessionSearch,
  type ArchivedStatus,
  type CommandPaletteAction,
} from "./SessionSearch";

const HASH_GLYPH = <IconHash size={20} />;
const MESSAGE_GLYPH = <IconMessage size={20} />;

export interface CommandMenuHandle {
  open: () => void;
  close: () => void;
  toggle: () => void;
  isOpen: () => boolean;
}

interface Props {
  sessions: UnifiedSession[];
  actions: CommandPaletteAction[];
  onSelectSession: (id: string) => void;
  onSelectPr: (pr: OpenPr) => void;
  onOpenWithMcp: (server: string) => void;
  /** A Slack conversation from the quick switcher. */
  onOpenConversation: (id: string) => void;
}

/**
 * The app's own rows first, since the live poll keeps them freshest, then
 * every other live session the unscoped list knows about.
 */
export function mergeSessionPools(
  own: UnifiedSession[],
  everyone: UnifiedSession[],
): UnifiedSession[] {
  if (everyone.length === 0) return own;
  const seen = new Set(own.map((session) => session.id));
  return [...own, ...everyone.filter((session) => !seen.has(session.id))];
}

export const CommandMenuHost = React.forwardRef<CommandMenuHandle, Props>(
  function CommandMenuHost(
    {
      sessions,
      actions,
      onSelectSession,
      onSelectPr,
      onOpenWithMcp,
      onOpenConversation,
    },
    ref,
  ) {
    const [open, setOpen] = useState(false);
    const [mcpServers, setMcpServers] = useState<string[]>(() =>
      (knownToolAccounts() || []).map((server) => server.name),
    );

    // The app's list is the sidebar's scope (by default, only your own
    // sessions), but the palette searches every live workspace and session.
    // The unscoped live list is a server-cached snapshot; revalidate it by
    // ETag each time the palette opens.
    const [everyone, setEveryone] = useState<UnifiedSession[]>([]);
    const everyoneEtag = useRef<string | null>(null);
    // The archived index, so a query also finds what was archived. Same
    // slim, ETagged snapshot the Archived page reads.
    const [archived, setArchived] = useState<UnifiedSession[]>([]);
    const [archivedStatus, setArchivedStatus] =
      useState<ArchivedStatus>("loading");
    const archivedEtag = useRef<string | null>(null);
    const archivedInFlight = useRef(false);

    // Slack conversations, as the Channels sidebar last loaded them; asked
    // for once if nothing has loaded them yet.
    const [conversations, setConversations] = useState<
      readonly Conversation[] | null
    >(null);
    useEffect(() => {
      if (!open) return;
      let live = true;
      const known = peekConversations();
      setConversations(known);
      if (!known)
        void refreshConversations().then(() => {
          if (live) setConversations(peekConversations());
        });
      return () => {
        live = false;
      };
    }, [open]);

    useImperativeHandle(ref, () => ({
      open: () => setOpen(true),
      close: () => setOpen(false),
      toggle: () => setOpen((current) => !current),
      isOpen: () => open,
    }));

    useEffect(() => {
      if (!open) return;
      let live = true;
      fetchToolAccounts()
        .then(({ servers }) => {
          if (!live) return;
          const next = servers.map((server) => server.name);
          setMcpServers((current) =>
            current.length === next.length &&
            current.every((server, index) => server === next[index])
              ? current
              : next,
          );
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [open]);

    useEffect(() => {
      if (!open) return;
      const ctrl = new AbortController();
      fetchSessionsSnapshot({
        etag: everyoneEtag.current,
        signal: ctrl.signal,
        query: "?archived=exclude",
      })
        .then((snapshot) => {
          if (snapshot.notModified || snapshot.text === null) return;
          everyoneEtag.current = snapshot.etag;
          setEveryone(JSON.parse(snapshot.text));
        })
        .catch(() => {});
      // Several MB, so it can take seconds on a slow link. Closing the
      // palette does not cancel it: the next open reuses what arrived
      // instead of starting over and never finishing.
      if (!archivedInFlight.current) {
        archivedInFlight.current = true;
        fetchSessionsSnapshot({
          etag: archivedEtag.current,
          query: ARCHIVED_QUERY,
        })
          .then((snapshot) => {
            if (!snapshot.notModified && snapshot.text !== null) {
              archivedEtag.current = snapshot.etag;
              setArchived(JSON.parse(snapshot.text));
            }
            setArchivedStatus("ready");
          })
          .catch(() =>
            setArchivedStatus((current) =>
              current === "ready" ? current : "failed",
            ),
          )
          .finally(() => {
            archivedInFlight.current = false;
          });
      }
      return () => ctrl.abort();
    }, [open]);

    if (!open) return null;
    const mcpActions: CommandPaletteAction[] = mcpServers
      .slice()
      .sort((a, b) => displayName(a).localeCompare(displayName(b)))
      .map((server) => {
        const name = displayName(server);
        return {
          id: `new-session-with-${server}`,
          label: `New session with ${name}`,
          description: `Start a session with only ${name} connected`,
          category: "Tools",
          keywords: [server, name, "tool", "service", "connected"],
          icon: <IconTile name={server} size={18} />,
          run: () => onOpenWithMcp(server),
        };
      });

    const slackActions: CommandPaletteAction[] = switcherEntries(
      conversations ?? [],
    ).map((entry) => ({
      id: `slack-${entry.id}`,
      label: entry.label,
      description: entry.description,
      category: "Navigate",
      keywords: entry.keywords,
      icon: entry.label.startsWith("#") ? HASH_GLYPH : MESSAGE_GLYPH,
      tone: "pink",
      hint: "Slack",
      run: () => onOpenConversation(entry.id),
    }));

    return (
      <SessionSearch
        sessions={mergeSessionPools(
          mergeSessionPools(sessions, everyone),
          archived,
        )}
        actions={[...actions, ...mcpActions, ...slackActions]}
        archivedStatus={archivedStatus}
        onSelectSession={onSelectSession}
        onSelectPr={onSelectPr}
        onClose={() => setOpen(false)}
      />
    );
  },
);
