import * as stylex from "@stylexjs/stylex";
import { color, space, text, weight } from "../ui/tokens.stylex";
/**
 * The databases one session created or wrote to, on the session's info page
 * beside its reports. A session that filled a database should show it there
 * without the reader hunting through the Databases view; the row opens the
 * database in that view, which is where the rows themselves are.
 */
import { ListRow } from "../ui/list-row";
import React, { useEffect, useEffectEvent, useState } from "react";
import { fetchSessionDatabases } from "../lib/api";
import type { DatabaseMeta, WSServerMessage } from "../lib/types";
import { errorMessage } from "../lib/error-message";
import { shortTime } from "../lib/time";
import { IconChevronRight, IconDatabase } from "./icons";
import { Card } from "../ui/card";

export function useSessionDatabases(
  sessionId: string,
  addHandler: (handler: (message: WSServerMessage) => void) => () => void,
) {
  const [databases, setDatabases] = useState<DatabaseMeta[]>([]);
  const refresh = useEffectEvent(async () => {
    try {
      setDatabases(await fetchSessionDatabases(sessionId));
    } catch (error) {
      // An optional secondary panel, like reports: a failed refresh keeps
      // the current list rather than replacing it with an error.
      console.warn(errorMessage(error, "Failed to refresh session databases"));
    }
  });
  useEffect(() => {
    setDatabases([]);
    refresh();
  }, [sessionId]);
  useEffect(
    () =>
      addHandler((message) => {
        if (
          message.type === "databases_changed" &&
          message.sessionId === sessionId
        )
          refresh();
      }),
    [addHandler, sessionId],
  );
  return databases;
}

export function formatDatabaseSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function databaseDetail(meta: DatabaseMeta): string {
  const tables = `${meta.tableCount} table${meta.tableCount === 1 ? "" : "s"}`;
  return `${tables} · ${formatDatabaseSize(meta.sizeBytes)}`;
}

export function SessionDatabasesPanel({
  databases,
  onOpen,
}: {
  databases: DatabaseMeta[];
  onOpen: (databaseId: string) => void;
}) {
  if (!databases.length) return null;
  // The same card the overview's other sections sit in (Review, Changes),
  // so a database reads as one more fact about the session, not a stray list.
  return (
    <Card {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.heading)}>
        <IconDatabase size={16} dense />
        Databases
      </div>
      {databases.map((meta) => (
        // Outdented by the row's own padding, so the name sits on the
        // heading's left edge.
        <div key={meta.id} {...stylex.props(styles.rowBleed)}>
          <ListRow align="center" onClick={() => onOpen(meta.id)}>
            <span {...stylex.props(styles.text)}>
              <span {...stylex.props(styles.name)}>{meta.name}</span>
              <span {...stylex.props(styles.detail)}>
                {databaseDetail(meta)} · updated {shortTime(meta.updatedAt)}
              </span>
            </span>
            <IconChevronRight size={20} {...stylex.props(styles.chevron)} />
          </ListRow>
        </div>
      ))}
    </Card>
  );
}

const styles = stylex.create({
  card: {
    paddingInline: space.s12,
    paddingBlock: space.s10,
  },
  rowBleed: {
    marginInline: `-${space.s8}`,
  },
  heading: {
    marginBottom: space.s4,
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    color: color.dim,
  },
  text: {
    minWidth: 0,
    flex: 1,
  },
  name: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  detail: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  chevron: {
    flexShrink: 0,
    color: color.faint,
  },
});
