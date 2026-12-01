import * as stylex from "@stylexjs/stylex";
import { classString } from "../../ui/sx";
import { color, leading, space, text, weight } from "../../ui/tokens.stylex";
import { huddleScale } from "../../lib/channels.stylex";
import { useEffect, useRef, useState } from "react";
import { sendHuddleChat } from "../../lib/huddle";
import type { HuddleChatMessage } from "../../lib/types";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { clockOptions } from "../../lib/time";

function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
}

/**
 * The huddle's text chat: for a link, a command, or a word from someone who
 * can't talk right now. It lasts as long as the huddle, and with notes on it
 * goes into the summary too.
 */
export function HuddleChat({ messages }: { messages: HuddleChatMessage[] }) {
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const count = messages.length;
  useEffect(() => {
    const list = listRef.current;
    if (list && count > 0) list.scrollTop = list.scrollHeight;
  }, [count]);

  return (
    <div {...stylex.props(styles.chat)}>
      <div
        ref={listRef}
        role="log"
        aria-label="Huddle chat"
        {...stylex.props(styles.log)}
      >
        {count === 0 ? (
          <p {...stylex.props(styles.empty)}>
            Nothing yet. Messages last as long as the huddle.
          </p>
        ) : (
          messages.map((m, i) => {
            const continued =
              i > 0 &&
              messages[i - 1]?.user === m.user &&
              m.at - (messages[i - 1]?.at ?? 0) < 120_000;
            return (
              <div key={m.id} {...stylex.props(styles.message)}>
                {!continued && (
                  <div {...stylex.props(styles.head)}>
                    <span {...stylex.props(styles.name)}>
                      {m.user}
                    </span>
                    <span {...stylex.props(styles.time)}>{clock(m.at)}</span>
                  </div>
                )}
                <p {...stylex.props(styles.text)}>
                  {m.text}
                </p>
              </div>
            );
          })
        )}
      </div>
      <form
        {...stylex.props(styles.form)}
        onSubmit={(event) => {
          event.preventDefault();
          sendHuddleChat(draft);
          setDraft("");
        }}
      >
        <Input
          value={draft}
          maxLength={2000}
          placeholder="Message the huddle"
          aria-label="Message the huddle"
          className={classString(styles.field)}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button variant="soft" type="submit" disabled={!draft.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}

const styles = stylex.create({
  chat: { display: "flex", flexDirection: "column", gap: space.s6 },
  log: {
    display: "flex",
    maxHeight: huddleScale.chatMaxHeight,
    flexDirection: "column",
    gap: space.s6,
    overflowY: "auto",
    paddingInline: space.s2,
  },
  empty: {
    margin: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  message: { minWidth: 0 },
  head: {
    display: "flex",
    alignItems: "baseline",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  name: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: weight.strong,
    color: color.fg,
  },
  time: { flexShrink: 0, color: color.faint },
  text: {
    margin: 0,
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.fg,
  },
  form: { display: "flex", alignItems: "center", gap: space.s4 },
  field: { minWidth: 0, flex: "1 1 0%" },
});
