import { useState } from "react";
import { markdownStyles } from "../lib/markdown-classes";
import { parseYouShouldKnowTitle } from "@tellahq/opensession-protocol/notices";
import { addYouShouldKnowTopic, saveYouShouldKnow } from "../lib/api";
import { errorMessage } from "../lib/error-message";
import * as stylex from "@stylexjs/stylex";
import { msgStyles } from "../lib/msg-classes";
import { sx } from "../ui/sx";
import {
  color,
  corner,
  geometry,
  leading,
  media,
  motion,
  opacity,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

import type { TranscriptEntry } from "../lib/types";
import {
  requestYouShouldKnowChat,
  youShouldKnowChatText,
} from "../lib/you-should-know";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Menu } from "../ui/menu";
import { toast } from "../ui/toast";
import {
  getYouShouldKnowUse,
  saveYouShouldKnowUse,
  youShouldKnowUseKey,
  type YouShouldKnowUse,
} from "../lib/you-should-know-used";
import {
  IconCheck,
  IconChevronDown,
  IconDotsHorizontal,
  IconLightbulb,
} from "./icons";
import { ClampedBody } from "./MessageBubble";
import { getCurrentUser } from "./UserPicker";

const styles = stylex.create({
  folded: { width: "100%", maxWidth: geometry.card, alignSelf: "flex-start" },
  regular: { fontWeight: weight.regular },
  foldedLine: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    paddingBlock: space.s2,
    textAlign: "start",
    fontWeight: weight.regular,
  },
  /** Left-aligned with the agent's replies: the note is the side agent
   *  talking, so it starts where the chat's text starts. */
  card: {
    width: "100%",
    maxWidth: geometry.card,
    alignSelf: "flex-start",
    borderRadius: radius.card,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    paddingInline: space.s16,
    paddingTop: space.s12,
    paddingBottom: space.s14,
    textAlign: "left",
  },
  head: {
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
  },
  noShrink: { flexShrink: 0 },
  tag: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  menu: { marginBlock: `-${space.s4}`, marginInlineEnd: `-${space.s8}` },
  line: {
    marginTop: space.s6,
    fontSize: text.label,
    lineHeight: leading.box22,
    color: color.fg,
  },
  explanation: { marginTop: space.s8 },
  actions: {
    marginTop: space.s12,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: { default: space.s6, [media.phone]: space.s2 },
  },
  chevron: {
    opacity: opacity.glyphMuted,
    transitionProperty: {
      default: "transform, translate, scale, rotate",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  chevronOpen: { rotate: "180deg" },
  phoneTrim: {
    paddingLeft: { default: null, [media.phone]: space.s8 },
    paddingRight: { default: null, [media.phone]: space.s8 },
  },
});

/**
 * A You should know note (server/you-should-know.ts) with the plugin's
 * answers: Learn more opens the explanation, Ask about this quotes the note
 * into the composer (with the cursor there) so the main agent can answer,
 * I knew this tells later checks to skip the topic, and Turn off (in the
 * card's ⋯ menu, so opening the menu is the confirmation the plugin's second
 * press used to be) switches the side agent off for this person. Once asked about or known, the card folds into
 * one muted line (remembered per device) that opens again on click; the
 * topic itself is remembered on the server.
 */
export function YouShouldKnowNotice({
  entry,
  sessionId,
}: {
  entry: TranscriptEntry;
  sessionId?: string;
}) {
  const notice = entry.notice!;
  const { tag, line } = parseYouShouldKnowTitle(notice.title);
  const explanation = notice.body ? entry.content : "";
  const useKey = youShouldKnowUseKey(sessionId, entry.id);
  const [use, setUseState] = useState<YouShouldKnowUse | undefined>(() =>
    getYouShouldKnowUse(useKey),
  );
  const [unfolded, setUnfolded] = useState(false);
  const [open, setOpen] = useState(false);
  const [known, setKnown] = useState(use !== undefined);
  const [off, setOff] = useState(false);

  function markUsed(next: YouShouldKnowUse | undefined) {
    setUseState(next);
    setUnfolded(false);
    setOpen(false);
    saveYouShouldKnowUse(useKey, next);
  }

  async function remember(quiet = false) {
    setKnown(true);
    if (!quiet) markUsed("known");
    try {
      await addYouShouldKnowTopic(getCurrentUser(), line);
    } catch (error) {
      setKnown(false);
      if (quiet) return;
      markUsed(undefined);
      toast(errorMessage(error, "Failed to save"), { variant: "error" });
    }
  }

  // As in the plugin, asking about a note also counts as having seen it, so
  // the same topic is not offered again.
  function ask() {
    if (!sessionId) return;
    requestYouShouldKnowChat(
      sessionId,
      youShouldKnowChatText(tag, line, explanation),
    );
    markUsed(use ?? "asked");
    if (!known) void remember(true);
  }

  async function turnOff() {
    try {
      await saveYouShouldKnow(getCurrentUser(), false);
      setOff(true);
      toast("You should know is off. Turn it back on in Settings.");
    } catch (error) {
      toast(errorMessage(error, "Failed to turn off You should know"), {
        variant: "error",
      });
    }
  }

  if (use && !unfolded) {
    return (
      <div
        {...sx([msgStyles.row, msgStyles.rowSystem], "msg")}
        data-eid={entry.id}
      >
        <Button
          // ui-audit-keep: the folded notice is a one-line system row
          // (tick, line, status), matching the transcript's system lines.
          size="sm"
          variant="quiet"
          xstyle={styles.folded}
          icon={<IconCheck />}
          trailing={
            <span {...stylex.props(styles.regular)}>
              {use === "asked" ? "Asked" : "Known"}
            </span>
          }
          onClick={() => setUnfolded(true)}
        >
          <span {...stylex.props(styles.foldedLine)}>
            {tag} · {line}
          </span>
        </Button>
      </div>
    );
  }

  // Left-aligned with the agent's replies: the note is the side agent
  // talking, so it starts where the chat's text starts rather than floating
  // centered in the column like a system pill.
  return (
    <div
      {...sx([msgStyles.row, msgStyles.rowSystem], "msg")}
      data-eid={entry.id}
    >
      <div {...stylex.props(styles.card)} role="group" aria-label={tag}>
        <div {...stylex.props(styles.head)}>
          <IconLightbulb size={20} {...stylex.props(styles.noShrink)} />
          <span {...stylex.props(styles.tag)}>{tag}</span>
          {!off && (
            <Menu.Root>
              <Menu.Trigger
                render={
                  <Button
                    size="sm"
                    variant="quiet"
                    icon={<IconDotsHorizontal size={20} />}
                    aria-label={`${tag} options`}
                    xstyle={styles.menu}
                  />
                }
              />
              <Menu.Popup align="end">
                <Menu.Item onClick={() => void turnOff()}>
                  Turn off You should know
                </Menu.Item>
              </Menu.Popup>
            </Menu.Root>
          )}
        </div>
        <p {...stylex.props(styles.line)}>{line}</p>
        {open && explanation && (
          <ClampedBody
            className={cn(
              "msg-body markdown",
              stylex.props(
                markdownStyles.root,
                msgStyles.body,
                styles.explanation,
              ).className,
            )}
            content={explanation}
            entry={entry}
            sessionId={sessionId}
          />
        )}
        <div {...stylex.props(styles.actions)}>
          {sessionId && (
            <Button size="sm" variant="soft" onClick={ask}>
              Ask about this
            </Button>
          )}
          {explanation && (
            <Button
              size="sm"
              variant="ghost"
              // Plate-less ghost actions, trimmed so the three keep one row on
              // a phone. Physical longhands outrank the size's paddingInline,
              // so this wins without a tie.
              className={stylex.props(styles.phoneTrim).className}
              aria-expanded={open}
              trailing={
                <IconChevronDown
                  size={20}
                  {...stylex.props(styles.chevron, open && styles.chevronOpen)}
                />
              }
              onClick={() => setOpen((value) => !value)}
            >
              {open ? "Hide" : "Learn more"}
            </Button>
          )}
          {!known && (
            <Button
              size="sm"
              variant="ghost"
              // Plate-less ghost actions, trimmed so the three keep one row on
              // a phone. Physical longhands outrank the size's paddingInline,
              // so this wins without a tie.
              className={stylex.props(styles.phoneTrim).className}
              onClick={() => void remember()}
            >
              I knew this
            </Button>
          )}
          {use && (
            <Button
              size="sm"
              variant="ghost"
              // Plate-less ghost actions, trimmed so the three keep one row on
              // a phone. Physical longhands outrank the size's paddingInline,
              // so this wins without a tie.
              className={stylex.props(styles.phoneTrim).className}
              onClick={() => setUnfolded(false)}
            >
              Fold
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
