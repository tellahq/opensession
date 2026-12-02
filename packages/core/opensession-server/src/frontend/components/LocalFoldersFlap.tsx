import * as stylex from "@stylexjs/stylex";
import { popup } from "../ui/popup-styles";
import { color, space } from "../ui/tokens.stylex";
import {
  type ReactNode,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { BASE_PATH } from "../lib/base";
import { errorMessage } from "../lib/error-message";
import { composerFlap } from "../ui/composer-flap";
import {
  connectLocalFolder,
  disconnectLocalFolder,
  localFolderProvider,
  localFolderDeviceId,
  localFolderState,
  reauthorizeLocalFolder,
  setLocalFolderReadOnly,
  subscribeLocalFolders,
} from "../lib/local-folders/bridge";
import type { WSServerMessage } from "../lib/types";
import { useSessionSocket } from "../hooks/useSessionSocket";
import type { FolderGrant } from "../lib/local-folders/provider";

import { Button } from "../ui/button";
import { Menu, MENU_ICON, MenuLabel } from "../ui/menu";
import { ComposerPressButton } from "./composer/ComposerControls";
import { toast } from "../ui/toast";
import { getCurrentUser } from "./UserPicker";
import { IconFolder, IconFolderPlus, IconX } from "./icons";

export type SessionLocalFolder = Extract<
  WSServerMessage,
  { type: "local_folders" }
>["folders"][number];

/** Folders connected to a session, live. */
export function useSessionLocalFolders(
  sessionId: string,
): SessionLocalFolder[] {
  const { addHandler } = useSessionSocket();
  const [folders, setFolders] = useState<SessionLocalFolder[]>([]);
  useEffect(() => {
    let live = true;
    setFolders([]);
    fetch(
      `${BASE_PATH}/api/local-folders?sessionId=${encodeURIComponent(sessionId)}`,
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (live && Array.isArray(body?.folders)) setFolders(body.folders);
      })
      .catch(() => {});
    const off = addHandler((message) => {
      if (message.type === "local_folders" && message.sessionId === sessionId)
        setFolders(message.folders);
    });
    return () => {
      live = false;
      off();
    };
  }, [sessionId, addHandler]);
  return folders;
}

export function useLocalFolderBridge() {
  return useSyncExternalStore(
    subscribeLocalFolders,
    localFolderState,
    localFolderState,
  );
}

function useDeviceId(): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    void localFolderDeviceId().then(setId, () => setId(null));
  }, []);
  return id;
}

async function disconnectRemote(sessionId: string, key: string) {
  const res = await fetch(`${BASE_PATH}/api/local-folders/disconnect`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId, key, user: getCurrentUser() }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || "Couldn't disconnect the folder");
  }
}

function report<Rejected>(error: Rejected) {
  toast(errorMessage(error, "Something went wrong with the folder"), {
    variant: "error",
  });
}

const styles = stylex.create({
  /** A long folder name truncates inside the flap rather than widening it. */
  chip: { maxWidth: "100%" },
  /** The chips' own padding is pulled out, so their words line up with the
   *  flap's other rows. */
  row: {
    marginInline: `calc(-1 * ${space.s6})`,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s4,
    rowGap: space.s2,
  },
  name: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  where: { flexShrink: 0, color: color.faint },
});

/**
 * The folders on people's own computers that this session can reach, as a
 * flap above the composer. Each chip opens a small menu: allow or stop edits
 * (on the device holding the folder) and disconnect (for the person who
 * connected it, from any device). A browser that lost its permission after a
 * restart shows a chip that asks again on click.
 */
/** The flap for a session, or null when nothing is connected, so the phone
 *  composer can still rest as a pill. */
export function useLocalFoldersFlap(sessionId: string): ReactNode {
  const folders = useSessionLocalFolders(sessionId);
  const bridge = useLocalFolderBridge();
  const waiting = bridge.grants.filter(
    (grant) => !grant.usable && grant.sessionIds.includes(sessionId),
  );
  if (!folders.length && !waiting.length) return null;
  return (
    <LocalFoldersFlap
      sessionId={sessionId}
      folders={folders}
      grants={bridge.grants}
      waiting={waiting}
    />
  );
}

interface FlapProps {
  sessionId: string;
  folders: SessionLocalFolder[];
  grants: FolderGrant[];
  waiting: FolderGrant[];
}

function LocalFoldersFlap({ sessionId, folders, grants, waiting }: FlapProps) {
  const deviceId = useDeviceId();
  return (
    <div {...stylex.props(composerFlap.flap)}>
      <div {...stylex.props(styles.row)}>
        {waiting.map((grant) => (
          <Button
            // ui-audit-keep: folder chips in the composer flap, the same
            // compact chip as the attachments beside the composer.
            key={grant.id}
            variant="ghost"
            size="sm"
            icon={<IconFolder size={20} aria-hidden />}
            onClick={() =>
              void reauthorizeLocalFolder(grant.id).then((ok) => {
                if (!ok)
                  toast("The browser did not allow access", {
                    variant: "error",
                  });
              }, report)
            }
          >
            {grant.name} · Allow access again
          </Button>
        ))}
        {folders.map((folder) => {
          const here = !!deviceId && folder.deviceId === deviceId;
          const grant = here
            ? grants.find((g) => g.id === folder.id)
            : undefined;
          return (
            <Menu.Root key={folder.key}>
              <Menu.Trigger
                aria-label={`${folder.name} on ${folder.deviceLabel}`}
                // The same ghost chip as the "Allow access again" ones
                // beside it.
                render={
                  <Button
                    variant="ghost"
                    size="sm"
                    xstyle={styles.chip}
                    icon={<IconFolder size={20} aria-hidden />}
                  />
                }
              >
                <span {...stylex.props(styles.name)}>{folder.name}</span>
                <span {...stylex.props(styles.where)}>
                  {folder.online
                    ? folder.readOnly
                      ? "Read only"
                      : here
                        ? null
                        : folder.deviceLabel
                    : `${folder.deviceLabel} is offline`}
                </span>
              </Menu.Trigger>
              <Menu.Popup side="top" align="start">
                <Menu.Group>
                  <Menu.GroupLabel>
                    {folder.displayPath || folder.name} on {folder.deviceLabel}
                  </Menu.GroupLabel>
                  {grant && (
                    <Menu.CheckboxItem
                      checked={!grant.readOnly}
                      onCheckedChange={(allow) =>
                        void setLocalFolderReadOnly(grant.id, !allow).catch(
                          report,
                        )
                      }
                    >
                      <MenuLabel>Allow edits</MenuLabel>
                      <Menu.Check on={!grant.readOnly} />
                    </Menu.CheckboxItem>
                  )}
                  <Menu.Item
                    onClick={() =>
                      void (
                        grant
                          ? disconnectLocalFolder(grant.id, sessionId)
                          : disconnectRemote(sessionId, folder.key)
                      ).catch(report)
                    }
                  >
                    <IconX size={20} className={MENU_ICON} aria-hidden />
                    Disconnect
                  </Menu.Item>
                </Menu.Group>
              </Menu.Popup>
            </Menu.Root>
          );
        })}
      </div>
    </div>
  );
}

/** The composer "+" row that picks a folder and connects it to the session.
 *  Absent where this client cannot hold a folder. */
export function ConnectFolderMenuItem({
  sessionId,
  close,
}: {
  sessionId: string;
  close: () => void;
}) {
  if (!localFolderProvider()) return null;
  return (
    <ComposerPressButton
      type="button"
      {...stylex.props(popup.item, popup.plainItem)}
      title="Let this session read and edit a folder on this computer while the app is open"
      onPress={() => {
        close();
        connectLocalFolder(sessionId).then((grant) => {
          if (grant) toast(`Connected ${grant.name}`);
        }, report);
      }}
    >
      <span {...stylex.props(popup.itemGlyph)}>
        <IconFolderPlus size={20} />
      </span>
      <MenuLabel>Connect a folder…</MenuLabel>
    </ComposerPressButton>
  );
}
