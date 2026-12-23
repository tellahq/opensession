import * as stylex from "@stylexjs/stylex";
import React, { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { BASE_PATH } from "../lib/base";
import { DEFAULT_DOC_TITLE, docTitle } from "../lib/brand";
import type { TodoItem, WSServerMessage } from "../lib/types";
import { Button } from "../ui/button";
import { Page } from "../ui/page";
import { pageRowStyles } from "../ui/page-row-styles";
import { EmptyState, InlineAlert, ListSkeleton } from "../ui/state";
import { getCurrentUser } from "./UserPicker";
import { IconListCircles, IconPlus, IconX } from "./icons";
import { Checkbox } from "../ui/checkbox";
import { Disclosure } from "../ui/disclosure";
import { sessionPath } from "../lib/share-link";
import { Input } from "../ui/input";
import { clockOptions } from "../lib/time";
import {
  color,
  geometry,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  list: { margin: 0, padding: 0, listStyleType: "none" },
  /** The label is the checkbox's hit area: 44px around a 16px box, pulled
   *  back by its own padding so the row lays out around the box. */
  check: {
    margin: `calc(-1 * ${space.s14})`,
    display: "flex",
    flexShrink: 0,
    cursor: "pointer",
    padding: space.s14,
  },
  body: { minWidth: 0, flex: 1 },
  title: {
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  titleDone: { color: color.dim, textDecorationLine: "line-through" },
  note: { marginTop: space.s2, fontSize: text.label, color: color.faint },
  meta: {
    marginTop: space.s4,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s10,
    rowGap: space.s4,
    fontSize: text.label,
    color: color.faint,
  },
  struck: { textDecorationLine: "line-through" },
  source: {
    color: {
      default: color.faint,
      ":hover": { default: null, [media.hover]: color.dim },
    },
    textDecorationLine: "underline",
    textDecorationStyle: "dotted",
    textUnderlineOffset: geometry.underlineOffset,
  },
  fixed: { flexShrink: 0 },
  /** The add field fills the header row's controls slot. */
  add: { display: "flex", minWidth: 0, flex: 1 },
  addField: { minWidth: 0, flex: 1 },
  alert: { marginBottom: space.s12 },
  completed: { marginTop: space.s20 },
  /** The panel clips while it opens. It reaches past the column by the
   *  checkbox's hit area, so neither that nor its focus ring is cut. */
  completedPanel: {
    marginInline: `calc(-1 * ${space.s14})`,
    paddingInline: space.s14,
  },
  count: { color: color.faint },
});

interface TasksProps {
  addHandler: (handler: (message: WSServerMessage) => void) => () => void;
  onOpenSession: (sessionId: string) => void;
}

const todoItemSchema = z.object({
  id: z.string(),
  user: z.string(),
  text: z.string(),
  status: z.enum(["open", "done", "dropped"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().optional(),
  note: z.string().optional(),
  due: z.string().optional(),
  remindAt: z.string().optional(),
  remindedAt: z.string().optional(),
  source: z.object({
    kind: z.enum(["session", "manual"]),
    sessionId: z.string().optional(),
    by: z.string().optional(),
  }),
}) satisfies z.ZodType<TodoItem>;

const todosResponseSchema = z.object({
  todos: z.array(todoItemSchema).optional(),
});

function formatReminder(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const now = new Date();
  const time = date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
  if (date.toDateString() === now.toDateString()) return time;
  if (Math.abs(date.getTime() - now.getTime()) < 6 * 86_400_000)
    return `${date.toLocaleDateString([], { weekday: "short" })} ${time}`;
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function TaskRow({
  task,
  onToggle,
  onDrop,
  onOpenSession,
}: {
  task: TodoItem;
  onToggle: (task: TodoItem) => void;
  onDrop: (task: TodoItem) => void;
  onOpenSession: (sessionId: string) => void;
}) {
  const done = task.status === "done";
  return (
    <li {...stylex.props(pageRowStyles.row)}>
      {/* The label is the checkbox's hit area: 44px around a 16px box,
          pulled back by its own padding so the row lays out around the box. */}
      <label {...stylex.props(styles.check)}>
        <Checkbox
          round
          checked={done}
          onCheckedChange={() => onToggle(task)}
          aria-label={done ? `Reopen ${task.text}` : `Mark ${task.text} done`}
        />
      </label>
      <div {...stylex.props(styles.body)}>
        <div {...stylex.props(styles.title, done && styles.titleDone)}>
          {task.text}
        </div>
        {task.note && <div {...stylex.props(styles.note)}>{task.note}</div>}
        {(task.due || (task.remindAt && !done) || task.source.sessionId) && (
          <div {...stylex.props(styles.meta)}>
            {task.due && <span>Due {task.due}</span>}
            {task.remindAt && !done && (
              <span {...stylex.props(!!task.remindedAt && styles.struck)}>
                {task.remindedAt ? "Reminded" : "Reminder"}{" "}
                {formatReminder(task.remindAt)}
              </span>
            )}
            {task.source.sessionId && (
              // A link, so it can open in a new tab; a plain click stays in
              // the app.
              <a
                href={sessionPath({ id: task.source.sessionId })}
                {...stylex.props(styles.source)}
                onClick={(event) => {
                  if (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  onOpenSession(task.source.sessionId!);
                }}
              >
                Open source
              </a>
            )}
          </div>
        )}
      </div>
      {!done && (
        <Button
          variant="quiet"
          size="md"
          xstyle={styles.fixed}
          onClick={() => onDrop(task)}
          aria-label={`Drop ${task.text}`}
          title="Drop task"
          icon={<IconX size={20} />}
        />
      )}
    </li>
  );
}

export function Tasks({ addHandler, onOpenSession }: TasksProps) {
  const user = getCurrentUser();
  const [tasks, setTasks] = useState<TodoItem[] | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    await (async () => {
      const response = await fetch(
        `${BASE_PATH}/api/todos?status=all&user=${encodeURIComponent(user)}`,
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = todosResponseSchema.parse(await response.json());
      setTasks(data.todos || []);
      setError(null);
    })().catch(async () => {
      setTasks((current) => current ?? []);
      setError("Tasks could not be loaded.");
    });
  }, [user]);

  useEffect(() => {
    document.title = docTitle("Tasks");
    void load();
    return () => {
      document.title = DEFAULT_DOC_TITLE;
    };
  }, [load]);

  useEffect(
    () =>
      addHandler((message) => {
        if (message.type === "todos_changed") void load();
      }),
    [addHandler, load],
  );

  async function patchTask(id: string, patch: Pick<TodoItem, "status">) {
    await (async () => {
      const response = await fetch(
        `${BASE_PATH}/api/todos/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...patch, user }),
        },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setError(null);
    })()
      .catch(async () => {
        setError("The task could not be updated.");
      })
      .finally(async () => {
        void load();
      });
  }

  function toggle(task: TodoItem) {
    const status = task.status === "done" ? "open" : "done";
    setTasks(
      (current) =>
        current?.map((item) =>
          item.id === task.id ? { ...item, status } : item,
        ) ?? current,
    );
    void patchTask(task.id, { status });
  }

  function drop(task: TodoItem) {
    setTasks(
      (current) => current?.filter((item) => item.id !== task.id) ?? current,
    );
    void patchTask(task.id, { status: "dropped" });
  }

  async function addTask() {
    const text = draft.trim();
    if (!text || adding) return;
    setAdding(true);
    await (async () => {
      const response = await fetch(`${BASE_PATH}/api/todos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, user }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setDraft("");
      setError(null);
    })()
      .catch(async () => {
        setError("The task could not be added.");
      })
      .finally(async () => {
        setAdding(false);
        void load();
      });
  }

  const formId = React.useId();
  const open = (tasks || []).filter((task) => task.status === "open");
  const done = (tasks || []).filter((task) => task.status === "done");

  return (
    <Page
      title="Tasks"
      count={open.length || null}
      controls={
        <form
          id={formId}
          {...stylex.props(styles.add)}
          onSubmit={(event) => {
            event.preventDefault();
            void addTask();
          }}
        >
          <Input
            // Placement only: the field's own styles set neither property.
            xstyle={styles.addField}
            value={draft}
            placeholder="Add a task"
            aria-label="New task"
            onChange={(event) => setDraft(event.target.value)}
          />
        </form>
      }
      action={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          icon={<IconPlus size={20} />}
          disabled={!draft.trim() || adding}
        >
          {adding ? "Adding…" : "Add task"}
        </Button>
      }
    >
      {error && (
        <InlineAlert
          appearance="plain"
          className={stylex.props(styles.alert).className}
        >
          {error}
        </InlineAlert>
      )}

      {tasks === null ? (
        <ListSkeleton
          variant="rows"
          placement="page"
          rows={4}
          label="Loading tasks"
        />
      ) : open.length ? (
        <ul {...stylex.props(styles.list)}>
          {open.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              onToggle={toggle}
              onDrop={drop}
              onOpenSession={onOpenSession}
            />
          ))}
        </ul>
      ) : (
        <EmptyState
          placement="page"
          icon={<IconListCircles size={22} />}
          title="Nothing on your list"
        >
          Add a task when something needs your attention.
        </EmptyState>
      )}

      {done.length > 0 && (
        <Disclosure
          className={stylex.props(styles.completed).className}
          panelClassName={stylex.props(styles.completedPanel).className}
          title={
            <>
              Completed{" "}
              <span {...stylex.props(styles.count)}>{done.length}</span>
            </>
          }
        >
          <ul {...stylex.props(styles.list)}>
            {done.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                onToggle={toggle}
                onDrop={drop}
                onOpenSession={onOpenSession}
              />
            ))}
          </ul>
        </Disclosure>
      )}
    </Page>
  );
}
