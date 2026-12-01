import React, { use, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  suggestedTaskLink,
  type SuggestedTask,
} from "@tellahq/opensession-protocol/tool-presentation";
import { NavigationContext } from "../hooks/useNavigation";
import { createSessionApi } from "../lib/api";
import { BASE_PATH } from "../lib/base";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import {
  color,
  geometry,
  leading,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { toast } from "../ui/toast";
import { getCurrentUser } from "./UserPicker";

/**
 * A follow-up the agent proposed with `suggest_task`: work it judged worth
 * doing but out of scope for what it was asked. The agent proposes, the person
 * decides. Nothing has run until they act, and the card offers two ways to:
 * "Start session" creates a new session from the instructions as written and opens
 * it, so the new session is the person's own rather than a worker the agent
 * spawned; Edit opens the composer prefilled with the same instructions,
 * which is also where to read them before starting.
 *
 * The card stays quiet: no kicker, a title and at most two lines under it,
 * Start session and Edit under them, at a card's width rather than the
 * column's. It sits in an answer, so it must not outshout the prose; the
 * answer itself says it is a suggestion, and the composer shows the repo.
 *
 * Edit is an anchor to the same `/new?prompt=` link the tool result
 * carries, so cmd-click, middle-click and copy-link keep their meaning; a
 * plain click opens the composer in place. Start is a real button: it does
 * not navigate anywhere a link could describe. Once it has created the
 * session, `onStarted` lets the owner close the card for good.
 */
export function SuggestedTaskCard({
  task,
  onStarted,
}: {
  task: SuggestedTask;
  /** The new session exists; the owner closes the card. */
  onStarted?: () => void;
}) {
  // Null outside the app shell (a card in a test).
  const navigation = use(NavigationContext);
  const [starting, setStarting] = useState(false);
  // One id per card, so a second press while the first is in flight, or a
  // retry after a network error, lands on the same session.
  const requestIdRef = useRef<string | null>(null);
  const href = `${BASE_PATH}${suggestedTaskLink(task)}`;
  const prefill = {
    prompt: task.instructions,
    repo: task.repo,
    branch: task.branch,
    mode: task.mode ?? "code",
  } as const;

  async function start() {
    if (!navigation || starting) return;
    setStarting(true);
    if (!requestIdRef.current) requestIdRef.current = crypto.randomUUID();
    try {
      const { id } = await createSessionApi({
        ...prefill,
        user: getCurrentUser(),
        requestId: requestIdRef.current,
      });
      onStarted?.();
      navigation.openSession(id);
      return;
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
    setStarting(false);
  }

  function edit(e: React.MouseEvent<HTMLAnchorElement>) {
    // A modified click keeps the browser's meaning: cmd-click a tab, shift a
    // window. Only a plain primary click is taken in place.
    if (
      !navigation ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0
    )
      return;
    e.preventDefault();
    navigation.openPrefilledSession(prefill);
  }

  return (
    <Card
      as="article"
      data-suggested-task
      aria-label="Suggested task"
      // Card sets no padding or max width, so this class collides with
      // nothing of its own.
      className={stylex.props(styles.card).className}
    >
      <div {...stylex.props(styles.text)}>
        <div {...stylex.props(styles.title)}>{task.title}</div>
        {task.description && (
          <p {...stylex.props(styles.description)} title={task.description}>
            {task.description}
          </p>
        )}
      </div>
      <div {...stylex.props(styles.actions)}>
        <Button
          variant="primary"
          size="sm"
          disabled={!navigation || starting}
          onClick={start}
        >
          {starting ? "Starting" : "Start session"}
        </Button>
        <Button
          variant="quiet"
          size="sm"
          title="Edit the instructions before starting"
          render={<a href={href} onClick={edit} />}
        >
          Edit
        </Button>
      </div>
    </Card>
  );
}

const styles = stylex.create({
  card: {
    maxWidth: geometry.card,
    paddingInline: space.s14,
    paddingBlock: space.s12,
  },
  text: { minWidth: 0 },
  title: {
    fontSize: text.itemTitle,
    lineHeight: leading.box20,
    fontWeight: weight.medium,
    color: color.fg,
  },
  description: {
    margin: 0,
    marginTop: space.s2,
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
    fontSize: text.label,
    lineHeight: leading.box20,
    color: color.dim,
  },
  actions: {
    marginTop: space.s10,
    display: "flex",
    alignItems: "center",
    gap: space.s4,
  },
});
