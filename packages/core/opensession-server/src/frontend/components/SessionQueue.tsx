import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { isGitHubAttribution } from "@tellahq/opensession-protocol/notices";
import { pastedTextLineLabel } from "@tellahq/opensession-protocol/pasted-text";
import { Reorder } from "motion/react";
import type { TranscriptEntry } from "../lib/types";
import { attachedFileRefsSchema } from "../lib/images";
import {
  queueAttribution,
  classifyQueuedContent,
} from "../lib/transcript-state";
import type { OptimisticPendingPrompt } from "../lib/pending-reconcile";
import type { PromptOutboxItem } from "../lib/prompt-outbox";
import { queueDeleteLabel, type QueueReceipt } from "../lib/session-queue";
import { personKey } from "../lib/review-queue";
import { composerFlap } from "../ui/composer-flap";
import { Button } from "../ui/button";
import { section } from "../ui/section";
import {
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  media,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { sx } from "../ui/sx";
import { TextShimmer } from "../ui/text-shimmer";
import { Tooltip } from "../ui/tooltip";
import { useIsPhone } from "../hooks/useIsPhone";
import { FileBadge } from "./FileChips";
import { IconArrowUp, IconPencil, IconPullRequest, IconTrash } from "./icons";

/** The label carries its own motion instead of standing next to a spinner:
 *  a highlight crosses the word, which reads as "not settled yet" without a
 *  second moving thing in the row. Settled states ("Queued") do not take it. */

const styles = stylex.create({
  /** The sending label's shimmer: faint ink, a dim highlight, an even
   *  1.8s sweep. */
  sending: {
    color: color.faint,
    "--text-shimmer-highlight": color.dim,
    "--text-shimmer-duration": "1.8s",
    "--text-shimmer-easing": "linear",
  },
  list: { display: "flex", flexDirection: "column", gap: space.s8 },
  /** One queued row. Centred: the body is a single truncated line, so the
   *  tallest thing in it is the attachment preview, if any. */
  item: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    gap: space.s8,
  },
  /** The hairline above every row but the flap's first. */
  separated: {
    borderTopWidth: geometry.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.line,
    paddingTop: space.s8,
  },
  /** Drag to reorder: the whole row is the grab surface. The action buttons
   *  still take clicks, since a drag only starts once the pointer moves. */
  draggable: {
    cursor: { default: "grab", ":active": "grabbing" },
    touchAction: "none",
  },
  failed: { flexDirection: "column", alignItems: "stretch", gap: space.s6 },
  failedRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
  failedText: {
    minWidth: 0,
    flex: 1,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.red,
  },
  /** An optimistic send: a readout, not a control, so it has no border. */
  status: {
    display: "inline-flex",
    height: controlHeight.md,
    flexShrink: 0,
    alignItems: "center",
    paddingInline: space.s8,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.faint,
  },
  content: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s8,
  },
  /** The first image, at a file chip's badge size; the row centres on it. */
  thumb: {
    display: "block",
    width: geometry.fileChipBadge,
    height: geometry.fileChipBadge,
    flexShrink: 0,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderWidth: geometry.hairline,
    borderStyle: "solid",
    borderColor: color.line,
    objectFit: "cover",
  },
  glyph: { flexShrink: 0, color: color.faint },
  /** The message itself, one line with an ellipsis. */
  body: {
    minWidth: 0,
    flex: 1,
    cursor: "text",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    lineHeight: leading.body,
    color: color.fg,
  },
  bodyDim: { color: color.dim },
  /** A lone row names its own state instead of standing under a
   *  "1 message queued" heading: one line, not two. */
  lead: {
    marginRight: space.s8,
    fontWeight: weight.medium,
    color: color.faint,
  },
  /** Whose message it is: a teammate's name, or "GitHub". */
  from: {
    marginRight: space.s6,
    fontWeight: weight.strong,
    color: color.faint,
  },
  /** What rides with the text: "· 3 images · clip.mp4 · Pasted text 60
   *  lines". */
  note: { whiteSpace: "nowrap", color: color.faint },
  /** A row's controls, at its trailing edge (written first, painted last).
   *  The negative block margins keep the cluster from setting the height of
   *  a one-line row. */
  actions: {
    order: 1,
    zIndex: 1,
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: { default: space.s2, [media.phone]: space.s0 },
    marginBlock: {
      default: `calc(-1 * ${space.s4})`,
      [media.phone]: `calc(-1 * ${space.s12})`,
    },
  },
  /** An icon button in that cluster. A phone keeps the full 44px height
   *  but not the 44px width: three of those side by side spread the
   *  glyphs a thumb apart, and the row reads as gaps. */
  action: { width: { default: null, [media.phone]: controlHeight.lg } },
});

interface Props {
  currentUser: string;
  queueTitle: string;
  shownQueued: QueueReceipt[];
  queuedClassified: TranscriptEntry[];
  pendingQueue: OptimisticPendingPrompt[];
  durableOutbox: PromptOutboxItem[];
  settingUpWorkspace: boolean;
  onReorder: (items: QueueReceipt[]) => void;
  onReorderStart: () => void;
  onReorderEnd: () => void;
  onEditQueued: (item: QueueReceipt) => void;
  onDeleteQueued: (queueId: string | undefined, queueIndex: number) => void;
  onSteerQueued: (queueId: string | undefined, queueIndex: number) => void;
  onRetryOutbox: (clientId: string) => void;
  onEditOutbox: (item: PromptOutboxItem) => void;
  onDiscardOutbox: (item: PromptOutboxItem) => void;
}

interface QueueContentProps {
  item: Pick<
    QueueReceipt,
    "content" | "user" | "images" | "files" | "pastedTexts"
  >;
  classified: TranscriptEntry;
  currentUser: string;
  github?: boolean;
  /** GitHub and in-flight rows read dim. */
  dim?: boolean;
  /** Leads the line with "Queued" when it stands alone in the flap. */
  lead?: boolean;
}

function QueueContent({
  item,
  classified,
  currentUser,
  github = false,
  dim = false,
  lead = false,
}: QueueContentProps) {
  const firstImage = item.images?.[0];
  const imageCount = item.images?.length ?? 0;
  // A paste rides beside the text, so a queued row names it rather than
  // reading as if the message lost it.
  const pasted = item.pastedTexts?.length ? item.pastedTexts : undefined;
  const pastedLabel = pasted
    ? pasted.length === 1
      ? `Pasted text ${pastedTextLineLabel(pasted[0]!)}`
      : `${pasted.length} pasted texts`
    : null;
  const files = attachedFileRefsSchema.parse(item.files ?? []);
  const firstFile = files[0];
  const isReview = classified.notice?.kind === "review-handoff";
  const from = isReview ? null : queueAttribution(classified, currentUser);
  const text = isReview
    ? `${classified.notice!.title} · Runs after this turn`
    : classified.content;
  // A message that is only a file reads as that file, not an empty line.
  const fileOnly = !text.trim() && !firstImage && firstFile;
  const body = fileOnly ? firstFile.name : text;
  const otherFiles = fileOnly ? files.length - 1 : files.length;
  const notes = [
    imageCount > 1 ? `${imageCount} images` : null,
    otherFiles === 1 && !fileOnly
      ? firstFile!.name
      : otherFiles > 0
        ? `${otherFiles} ${fileOnly ? "more " : ""}${otherFiles === 1 ? "file" : "files"}`
        : null,
    pastedLabel,
  ].filter(Boolean);

  return (
    <div {...stylex.props(styles.content)}>
      {isReview && (
        <IconPullRequest size={20} {...stylex.props(styles.glyph)} />
      )}
      {firstImage ? (
        <img {...stylex.props(styles.thumb)} src={firstImage} alt="" />
      ) : (
        firstFile && (
          <FileBadge
            name={firstFile.name}
            path={firstFile.path}
            type={firstFile.type}
          />
        )
      )}
      {/* Genuine user content: `SELECTABLE` opts it back in from the app
          chrome's global selection block. */}
      <div {...sx([styles.body, dim && styles.bodyDim], SELECTABLE)}>
        {lead && <span {...stylex.props(styles.lead)}>Queued</span>}
        {from && <span {...stylex.props(styles.from)}>{from}</span>}
        {github && !isReview && (
          <span {...stylex.props(styles.from)}>GitHub</span>
        )}
        {body}
        {notes.length > 0 && (
          <span {...stylex.props(styles.note)}>
            {" · "}
            {notes.join(" · ")}
          </span>
        )}
      </div>
    </div>
  );
}

export function SessionQueue({
  currentUser,
  queueTitle,
  shownQueued,
  queuedClassified,
  pendingQueue,
  durableOutbox,
  settingUpWorkspace,
  onReorder,
  onReorderStart,
  onReorderEnd,
  onEditQueued,
  onDeleteQueued,
  onSteerQueued,
  onRetryOutbox,
  onEditOutbox,
  onDiscardOutbox,
}: Props) {
  const phone = useIsPhone();
  // One queued message needs no heading over it: the row says "Queued"
  // itself, or on a phone, where the word would cost the message its room,
  // the flap over "Queue for when it finishes" does. In-flight rows
  // already carry their own status.
  const lone =
    shownQueued.length === 1 &&
    pendingQueue.length === 0 &&
    durableOutbox.length === 0;
  return (
    <div {...stylex.props(composerFlap.flap)} aria-label="Queued messages">
      {!lone && <div {...stylex.props(section.label)}>{queueTitle}</div>}
      <Reorder.Group
        as="div"
        axis="y"
        values={shownQueued}
        onReorder={onReorder}
        {...stylex.props(styles.list)}
      >
        {shownQueued.map((item, index) => {
          const classified = queuedClassified[index]!;
          const github = isGitHubAttribution(item.user);
          const delegated =
            classified.notice?.kind === "worker-report" ||
            classified.notice?.kind === "session-notice";
          const canSteer =
            !github &&
            !(Array.isArray(item.files) && item.files.length > 0) &&
            !item.contextSessions?.length;
          const canEdit =
            !github &&
            !delegated &&
            item.editable === true &&
            personKey(item.user || "") === personKey(currentUser);
          const canReorder = shownQueued.length > 1 && !github && !delegated;
          const label = queueDeleteLabel(classified);
          return (
            <Reorder.Item
              as="div"
              key={item.id || `queued-${index}`}
              value={item}
              dragListener={canReorder}
              onDragStart={onReorderStart}
              onDragEnd={onReorderEnd}
              whileDrag={{ scale: 1.01, zIndex: 2 }}
              {...stylex.props(
                styles.item,
                index > 0 && styles.separated,
                canReorder && styles.draggable,
              )}
            >
              <div {...stylex.props(styles.actions)}>
                {canEdit && (
                  <Tooltip label="Edit in composer">
                    <Button
                      variant="quiet"
                      size="sm"
                      icon={<IconPencil />}
                      xstyle={styles.action}
                      aria-label="Edit in composer"
                      onClick={() => onEditQueued(item)}
                    />
                  </Tooltip>
                )}
                <Tooltip label={label}>
                  <Button
                    variant="quiet"
                    size="sm"
                    icon={<IconTrash />}
                    xstyle={styles.action}
                    aria-label={label}
                    onClick={() => onDeleteQueued(item.id, index)}
                  />
                </Tooltip>
                {!github && (
                  <Tooltip
                    label={
                      canSteer
                        ? "Send now: add to the conversation and deliver after the current step"
                        : "Messages with files must remain queued"
                    }
                  >
                    {/* Labelled where there is room: a bare up arrow in a
                        list you can drag reads as "move up". */}
                    {phone ? (
                      <Button
                        variant="quiet"
                        size="sm"
                        icon={<IconArrowUp />}
                        xstyle={styles.action}
                        aria-label="Send now"
                        disabled={!canSteer}
                        onClick={() => onSteerQueued(item.id, index)}
                      />
                    ) : (
                      <Button
                        variant="soft"
                        size="sm"
                        disabled={!canSteer}
                        onClick={() => onSteerQueued(item.id, index)}
                      >
                        Send now
                      </Button>
                    )}
                  </Tooltip>
                )}
              </div>
              <QueueContent
                item={item}
                classified={classified}
                currentUser={currentUser}
                github={github}
                dim={github}
                lead={lone && !phone}
              />
            </Reorder.Item>
          );
        })}
      </Reorder.Group>

      {pendingQueue.map((item, index) => (
        <div
          key={item.id}
          {...stylex.props(
            styles.item,
            (index > 0 || shownQueued.length > 0) && styles.separated,
          )}
        >
          <div {...stylex.props(styles.actions)}>
            <span {...stylex.props(styles.status)} role="status">
              {settingUpWorkspace ? (
                "Queued"
              ) : (
                <TextShimmer className={stylex.props(styles.sending).className}>
                  Queueing
                </TextShimmer>
              )}
            </span>
          </div>
          <QueueContent
            item={item}
            classified={classifyQueuedContent(item.content, item.user)}
            currentUser={currentUser}
            dim
          />
        </div>
      ))}

      {durableOutbox.map((item, index) => (
        <div
          key={item.clientId}
          {...stylex.props(
            styles.item,
            item.state === "failed" && styles.failed,
            (index > 0 || shownQueued.length > 0 || pendingQueue.length > 0) &&
              styles.separated,
          )}
        >
          {item.state !== "failed" && (
            <div {...stylex.props(styles.actions)}>
              <span {...stylex.props(styles.status)} role="status">
                <TextShimmer className={stylex.props(styles.sending).className}>
                  {item.state === "sending" ? "Sending" : "Waiting to send"}
                </TextShimmer>
              </span>
            </div>
          )}
          <QueueContent
            item={item}
            classified={classifyQueuedContent(item.content, item.user)}
            currentUser={currentUser}
            dim
          />
          {item.state === "failed" && (
            <div {...stylex.props(styles.failedRow)}>
              <span {...stylex.props(styles.failedText)} role="alert">
                {item.error || "This message could not be delivered."}
              </span>
              <Button
                variant="soft"
                size="sm"
                onClick={() => onRetryOutbox(item.clientId)}
              >
                Retry
              </Button>
              <Button
                variant="soft"
                size="sm"
                onClick={() => onEditOutbox(item)}
              >
                Edit
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => onDiscardOutbox(item)}
              >
                Discard
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
