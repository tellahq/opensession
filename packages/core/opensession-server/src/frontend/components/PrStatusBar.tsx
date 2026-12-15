import { repoLabel } from "../lib/repo-label";
import { AGENT_NAME } from "../lib/brand";
import React, { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { PrDetails, WSClientMessage } from "../lib/types";
import {
  deriveHeadline,
  summarizeChecks,
  type PrHeadline,
} from "../lib/pr-headline";
import {
  refChipText,
  refLabel,
  refState,
  refTone,
  summarizePrSeries,
  worstPrRef,
  type SessionPrRef,
} from "../lib/pr-refs";
import {
  archiveSessionApi,
  gitPullApi,
  gitPushApi,
  mergePrApi,
  mergePrStackApi,
  triggerPrActionApi,
} from "../lib/api";
import { stackLayersTopFirst, stackMergePlan } from "../lib/pr-stack";
import { PR_WEBHOOK_FALLBACK_POLL_MS } from "../lib/poll";
import { useAncestorFlag } from "../hooks/useAncestorFlag";
import {
  useSessionGitResource,
  useSessionPrResource,
  useSessionShipResource,
} from "../hooks/useApiResources";
import { getCurrentUser } from "./UserPicker";
import { isApple, isTouchPrimary } from "../lib/platform";
import { sessionPrPresentation } from "../lib/session-prs";
import { errorMessage } from "../lib/error-message";
import { prLoadProblem } from "../lib/pr-load-problem";
import * as stylex from "@stylexjs/stylex";
import {
  prBarStyles,
  pulseStyles,
  PR_BAR_BG,
  PR_DOT_TONE,
  PR_BAR_STATE_INK,
  PR_STATE_INK,
  PR_SUMMARY_BAND_BG,
} from "../lib/pr-tone-classes";
import { prScale } from "../lib/prs.stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { focusStyles } from "../ui/focus-styles";
import { sx } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  radius,
  space,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
// The summary variant renders into the workspace summary card, so it borrows
// that card's row grammar rather than inventing a third one. The strip owns
// the PR state machine; the card owns how a row in it looks.
import {
  WS_SUMMARY_BAND_HOOK,
  wsSummary,
} from "../lib/workspace-summary-classes";
import { workspaceInfo, wsBandMarker } from "../lib/workspace.stylex";
import { Tooltip } from "../ui/tooltip";
import { ContextMenu, Menu, MENU_ICON, MenuLabel } from "../ui/menu";
import { TextShimmer } from "../ui/text-shimmer";
import { duration, ease } from "../ui/motion";
import { sendPrPrompt, usePromptPending } from "../lib/pr-prompt-pending";
import { Skeleton, SkeletonBar } from "../ui/state";
import { Dot } from "../ui/status";
import { Button, type ButtonProps } from "../ui/button";
import { useSessionPendingCreation } from "../hooks/useSessionPendingCreation";
import { useShortcutLabel } from "../hooks/useShortcutBindings";
import {
  useDeferredMergeDeadline,
  useDeferredMergePhase,
} from "../hooks/useDeferredMerge";
import {
  cancelDeferredMergeByKey,
  deferredMergeKey,
  mergeFailedMessage,
  scheduleDeferredMerge,
} from "../lib/deferred-merge";
import { toast } from "../ui/toast";
import { useConfirm } from "../ui/confirm";
import { prCapabilities, providerFromUrl } from "../lib/provider";
import {
  MERGE_CHOICE_LABEL,
  MERGE_CHOICE_SHORT,
  MERGE_CHOICE_TITLE,
  mergeChoices,
} from "../lib/merge-choices";
import { BrandMark } from "./BrandTile";
import { PrChecksPopover } from "./PrChecksPopover";
import { AgentReviewPreview } from "./pr/AgentReviewPreview";
import { agentReviewComment } from "../lib/agent-review";
import { Popover } from "../ui/popover";
import { PrSeriesRows } from "./PrSeriesRows";
import { MergeUndoTooltip, MergingLabel } from "./pr/MergeUndoControl";
import { PrStackChip } from "./pr/StackPopover";
import { PrHeadChip } from "./pr/PrHeadChip";
import { PrSurfaceButton } from "./pr/PrSurfaceButton";
import { PrStateIcon } from "./pr/PrStateIcon";
import { FloatingPillButton } from "../ui/floating-pill-button";
import { useCalmLayout } from "../lib/calm-layout";
import { useIsPhone } from "../hooks/useIsPhone";
import { FloatingSplitButton } from "../ui/floating-split-button";
import { HeldShortcut } from "../ui/held-shortcut";
import {
  SplitButton,
  SplitButtonEnd,
  SplitButtonMain,
} from "../ui/split-button";
import {
  IconArrowDownShort,
  IconArrowUpShort,
  IconArrowUpRight,
  IconPullRequest,
  IconRocket,
  IconGitMerge,
  IconUndo,
  IconCopy,
  IconHash,
  IconCheck,
  IconPlus,
  IconArchive,
  IconSparkle,
  IconChevronDown,
  IconWarningTriangle,
  IconRobot,
} from "./icons";

/**
 * Conductor-style status strip at the top of the right Workspace panel: the PR
 * number as a linked pill, one derived headline ("Ready to merge", "Merged",
 * "Checks running", "Ahead by 2 commits"…), and a single primary action on the
 * right (Merge / Push / Create PR / Archive).
 *
 * One departure from Conductor: sessions push automatically, so Push is a
 * fallback for stray local commits rather than the main flow, and "Create PR"
 * asks the session to do it (commit → push → PR with a real description)
 * instead of minting a bare PR from the header.
 */

export type { SessionPrRef } from "../lib/pr-refs";
// Re-exported so the strip stays the one import site for PR-ref presentation.
export { refTone } from "../lib/pr-refs";
export { summarizeChecks } from "../lib/pr-headline";

interface Props {
  sessionId: string;
  /** Primary repo id (for multi-repo sessions the header tracks the primary). */
  repo?: string;
  archived?: boolean;
  /**
   * Every PR this session spans (`session.prs`: primary branch + attached
   * repos + linked + footer-discovered). The headline and the primary action
   * stay on the primary branch's PR — that's the one this worktree can push,
   * pull and merge — while the rest ride along as chips, so a session that
   * shipped one feature as four PRs shows all four. No extra fetch: the refs
   * come enriched from the server's bulk PR cache.
   */
  prs?: SessionPrRef[];
  /** Prompt the session (Create PR / Resolve conflicts) — WS `prompt` message. */
  send?: (msg: WSClientMessage) => void;
  /** Clicking the headline jumps to the PR tab; a chip jumps to that PR. */
  onOpenPrTab?: (ref?: { repo: string; branch: string }) => void;
  /** Open a GitHub stack layer that is not one of this session's PR targets. */
  onOpenStackPr?: (repo: string, branch: string) => void;
  /** Open the primary PR directly on its Checks tab. */
  onOpenChecksTab?: () => void;
  /** Archive via the owning viewer so it can select the neighboring sidebar row. */
  onArchive?: () => void;
  /** Start a new session in this workspace (the tab strip's "+", as a labelled
	    button). Offered beside Archive once the PR has landed, so a merged
	    session is a fork in the road rather than a dead end: file it away, or
	    keep going in a fresh session. Left unset in the session header, which
	    carries its own "+". */
  onNewSession?: () => void;
  /**
   * - "bar" is the panel's own strip.
   * - "header" renders just the PR chip + primary action while the panel is
   *   closed.
   * - "summary" renders the primary PR and its action in the workspace
   *   summary card, followed by the other PRs in its stack. It is a variant
   *   rather than a copy because everything behind that action belongs to this
   *   component: headline derivation, the stack merge plan, deferred merge,
   *   the prompt-the-session paths, and busy state. A second implementation is
   *   a second thing that can be wrong about whether a merge is in flight.
   * - "next" renders the same state and action as floating chips at the front
   *   of the reply row over the composer (SessionNextStep), for the same
   *   reason. Without a PR its state is `leading`, the change count.
   */
  variant?: "bar" | "header" | "summary" | "next";
  /** Optional element rendered inside the strip, left of the PR chip (bar
	    variant) so it shares the strip's tone background — e.g. the globe
	    staging-deploy icon in the Workspace panel. The next variant shows it
	    as the state while there is no PR: the change count. */
  leading?: React.ReactNode;
  /**
   * Summary variant only: marks that belong to this PR but are not the strip's
   * to derive, rendered at the head of the status row before the state glyph.
   * Today that is the preview environment the PR deployed. It shares the row
   * because it shares the subject: one line for the state of the work and the
   * place to try it, not a tinted row with a loose link under it.
   *
   * The row is the band's only line, so anything passed here has to be a mark
   * rather than a labelled row. There is nowhere for a second label to go.
   */
  children?: React.ReactNode;
  /** Live run state — when it falls from running→idle the header refetches, so
	    it reflects the just-finished turn (and any auto-push) immediately. */
  running?: boolean;
  /** Bumped by the viewer on a `git_pushed` or matching `pr_updated` broadcast. */
  refreshTick?: number;
  /**
   * New-layout header only: the PR chip becomes the side panel button
   * (PrSurfaceButton), opening the summary card or the docked panel.
   */
  surfaceToggle?: { pressed: boolean; onToggle: () => void };
  /** Header only: drawn instead of nothing while there is no PR to show. */
  fallback?: React.ReactNode;
  /** Next variant only: with no PR, the work has landed some other way (a
   *  direct ship), so the action is Archive. */
  landed?: boolean;
}

// The button is a Motion element (its width glides between labels), so the
// DOM drag and animation handlers, which Motion types differently, are not
// part of its surface. No caller passes them.
interface PrBarButtonProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  | "onDrag"
  | "onDragStart"
  | "onDragEnd"
  | "onAnimationStart"
  | "onAnimationEnd"
  | "onAnimationIteration"
> {
  /** What the action is for on its band, in the Button primitive's terms:
   *  `primary` is the band's answer, the strong tones commit (Merge,
   *  Resolve, Fix checks, and Archive in the merged band's purple), `warning` is a yellow band's own action
   *  (Push, Pull, Retry, a merge that can only be forced) and takes the
   *  band's colour rather than the accent, `default` is the neutral action
   *  (Create PR, Ship, Address feedback, Pull on an untinted band) and
   *  `soft` the road not taken (Continue). */
  variant: Extract<
    NonNullable<ButtonProps["variant"]>,
    | "primary"
    | "default"
    | "soft"
    | "warning"
    | "danger-strong"
    | "success-strong"
    | "merged-strong"
  >;
  icon?: React.ReactNode;
  caret?: boolean;
  /** The session is carrying this action out: the glyph drops away and the
   *  label shimmers until the work is done. The shimmer alone says it is
   *  under way, so there is no spinner and no trailing ellipsis. */
  working?: boolean;
  /** Drop the label and square up around the glyph in a narrow strip. */
  collapseLabel?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

/** The label and glyph crossfade with a short rise, while the button's width
 *  glides to the new label's (a Motion layout animation on the button), so
 *  "Fix checks" turning into "Fixing" reads as one control changing its mind
 *  rather than a second button replacing it. */
const SWAP_MOTION = {
  initial: { opacity: 0, y: 5, filter: "blur(2px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  // The old label clears out faster than the new one settles, so the two
  // never sit on top of each other long enough to read as a smear.
  exit: {
    opacity: 0,
    y: -5,
    filter: "blur(2px)",
    transition: { type: "tween", duration: duration.micro * 0.7, ease },
  },
  transition: { type: "tween", duration: duration.base, ease },
} as const;
const LAYOUT_TRANSITION = {
  layout: { type: "spring", duration: duration.large, bounce: 0 },
} as const;

/** The next-step row draws the strip's actions as floating chips. */
const FloatingActions = React.createContext<false | "action" | "primary">(
  false,
);

/** The strip's action: a Button, rendered through a Motion element so the
 *  label can crossfade and the width glide. */
function PrBarButton({
  variant,
  icon,
  caret,
  working = false,
  collapseLabel = false,
  children,
  ...props
}: PrBarButtonProps) {
  const floating = React.useContext(FloatingActions);
  if (floating) {
    // Over the transcript the action is one of the row's chips, in full ink.
    // The tone stays with the state chip beside it.
    const { className: _className, style: _style, ...rest } = props;
    return (
      <FloatingPillButton
        kind={floating}
        aria-busy={working || undefined}
        {...rest}
      >
        {!working && icon}
        {children}
        {caret && <IconChevronDown dense size={16} />}
      </FloatingPillButton>
    );
  }
  const glyph = working ? null : icon;
  // The label crossfades and the width glides when the work starts or ends.
  // Any other change of label (Merge to Merging…) is the same control, and
  // the strip moving around it is not this button's to animate, so the layout
  // animation runs on this and nothing else.
  const phase = working ? "working" : "idle";
  return (
    <Button
      variant={variant}
      caret={caret}
      render={
        <motion.button
          type="button"
          layout
          layoutDependency={phase}
          transition={LAYOUT_TRANSITION}
        />
      }
      icon={
        glyph ? (
          <motion.span
            layout
            layoutDependency={phase}
            transition={LAYOUT_TRANSITION}
            {...stylex.props(styles.swapSlot)}
          >
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={phase}
                {...stylex.props(styles.inlineFlex)}
                {...SWAP_MOTION}
              >
                {glyph}
              </motion.span>
            </AnimatePresence>
          </motion.span>
        ) : undefined
      }
      // Pressed is still the state, not "unavailable": the shimmer says it
      // is in hand, so a working button keeps its full colour.
      busy={working}
      collapseLabel={collapseLabel}
      {...props}
    >
      {/* An icon-only button has no label: an empty span would still take
          the flex gap and push the glyph off centre. The inner span trims to
          the cap band, as Button does for a plain string label. */}
      {children != null && (
        <motion.span
          layout
          layoutDependency={phase}
          transition={LAYOUT_TRANSITION}
          {...stylex.props(styles.swapSlot)}
        >
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={phase}
              {...stylex.props(styles.capLabel)}
              {...SWAP_MOTION}
            >
              {children}
            </motion.span>
          </AnimatePresence>
        </motion.span>
      )}
    </Button>
  );
}

// The open-PR chord's handler lives in SessionViewer; the chip only
// advertises whatever it is bound to.

/**
 * The rows every right-click menu about a pull request offers: open it where it
 * lives, and take its link or its number away with you. Written once because
 * two surfaces carry the same menu: the strip's `#1234` chip and the summary
 * card's PR band. A copy action that says "Copied" in one place and
 * nothing in the other is two implementations of one gesture.
 *
 * The rows keep the popup open after a copy (`closeOnClick={false}`) so the
 * checkmark is visible where it was clicked, which is the whole confirmation.
 */
function PrCopyItems({ pr }: { pr: PrDetails }) {
  const [copied, setCopied] = useState<"link" | "number" | null>(null);
  const provider = providerFromUrl(pr.url);
  const openChord = useShortcutLabel("open-pr");
  const copyChord = useShortcutLabel("pr-copy-link");

  const copy = (kind: "link" | "number", text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(kind);
      setTimeout(() => setCopied(null), 1500);
    });
  };

  return (
    <>
      <ContextMenu.Item
        render={
          <a
            href={pr.url}
            target="_blank"
            rel="noopener"
            {...stylex.props(styles.plainLink)}
          />
        }
      >
        <IconArrowUpRight size={20} className={MENU_ICON} />
        <MenuLabel>Open on {provider.name}</MenuLabel>
        {openChord && <ContextMenu.Shortcut>{openChord}</ContextMenu.Shortcut>}
      </ContextMenu.Item>
      <ContextMenu.Item
        closeOnClick={false}
        onClick={() => copy("link", pr.url)}
      >
        {copied === "link" ? (
          <IconCheck size={20} {...stylex.props(styles.green)} />
        ) : (
          <IconCopy size={20} className={MENU_ICON} />
        )}
        <MenuLabel>{copied === "link" ? "Copied" : "Copy link"}</MenuLabel>
        {copyChord && <ContextMenu.Shortcut>{copyChord}</ContextMenu.Shortcut>}
      </ContextMenu.Item>
      <ContextMenu.Item
        closeOnClick={false}
        onClick={() => copy("number", `#${pr.number}`)}
      >
        {copied === "number" ? (
          <IconCheck size={20} {...stylex.props(styles.green)} />
        ) : (
          <IconHash size={20} className={MENU_ICON} />
        )}
        <MenuLabel>{copied === "number" ? "Copied" : "Copy number"}</MenuLabel>
      </ContextMenu.Item>
    </>
  );
}

/** A headline that links to the PR: a plain click stays in context in Open
 *  Session's Review tab, and a modified or middle click keeps the anchor's
 *  native destination. */
function openInReview(
  event: React.MouseEvent<HTMLAnchorElement>,
  open?: () => void,
) {
  if (!open || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  event.preventDefault();
  open();
}

/**
 * The PR chip links to Open Session's review by default. GitHub remains a
 * separate outbound action, while the context menu holds copy actions.
 */
function PrNumberChip({
  pr,
  tone,
  onOpenPrTab,
}: {
  pr: PrDetails;
  tone: PrHeadline["tone"];
  onOpenPrTab?: () => void;
}) {
  const provider = providerFromUrl(pr.url);
  const prChord = useShortcutLabel("open-pr");

  return (
    <div {...stylex.props(styles.chips)}>
      <ContextMenu.Root>
        <ContextMenu.Trigger
          render={
            <Button
              icon={<Dot tone={PR_DOT_TONE[tone]} size="sm" />}
              iconTone="full"
              onClick={onOpenPrTab}
              title={`Review #${pr.number}: ${pr.title}`}
            />
          }
        >
          {`#${pr.number}`}
        </ContextMenu.Trigger>
        <ContextMenu.Popup>
          <PrCopyItems pr={pr} />
        </ContextMenu.Popup>
      </ContextMenu.Root>
      <Tooltip
        label={
          prChord
            ? `Open on ${provider.name} (${prChord})`
            : `Open on ${provider.name}`
        }
      >
        <Button
          variant="ghost"
          icon={<IconArrowUpRight size={20} />}
          render={<a href={pr.url} target="_blank" rel="noopener" />}
          aria-label={`Open pull request #${pr.number} on ${provider.name}`}
        />
      </Tooltip>
    </div>
  );
}

/**
 * The session's other PRs, as compact tone-coloured chips after the primary
 * one. Their tone IS the aggregate signal — a red #72 beside a green "Ready to
 * merge" reads at a glance — and clicking one opens it in the Review tab, which
 * is where per-PR review and merge belong. Past `maxInline` (0 in the session
 * header, where there's no room) they collapse into a `+N` menu.
 */
function PrRefChips({
  refs,
  maxInline,
  primaryRepo,
  onOpen,
}: {
  refs: SessionPrRef[];
  maxInline: number;
  primaryRepo?: string;
  onOpen?: (ref: { repo: string; branch: string }) => void;
}) {
  if (refs.length === 0) return null;
  const inline = refs.slice(0, maxInline);
  const rest = refs.slice(maxInline);
  // The overflow chip carries the worst tone in the hidden set, so a failing
  // PR still shows red even while collapsed.
  const restTone = rest.some((r) => refTone(r) === "red")
    ? "red"
    : rest.some((r) => refTone(r) === "yellow")
      ? "yellow"
      : rest.every((r) => r.state === "MERGED")
        ? "purple"
        : rest.some((r) => refTone(r) === "green")
          ? "green"
          : "muted";
  return (
    <div {...stylex.props(styles.chips, styles.shrink)}>
      {inline.map((ref) => (
        <Tooltip key={`${ref.repo} ${ref.branch}`} label={refLabel(ref)}>
          <Button
            icon={<Dot tone={PR_DOT_TONE[refTone(ref)]} size="sm" />}
            iconTone="full"
            onClick={() => onOpen?.(ref)}
          >
            {refChipText(ref, primaryRepo)}
          </Button>
        </Tooltip>
      ))}
      {rest.length > 0 && (
        <Menu.Root>
          <Menu.Trigger
            render={
              <Button
                icon={<Dot tone={PR_DOT_TONE[restTone]} size="sm" />}
                iconTone="full"
                aria-label={`${rest.length} more pull request${rest.length === 1 ? "" : "s"}`}
              />
            }
          >
            {`+${rest.length}`}
          </Menu.Trigger>
          <Menu.Popup>
            {rest.map((ref) => (
              <Menu.Item
                key={`${ref.repo} ${ref.branch}`}
                onClick={() => onOpen?.(ref)}
              >
                <Dot tone={PR_DOT_TONE[refTone(ref)]} size="sm" />
                <MenuLabel>
                  {repoLabel(ref.repo)} #{ref.number}
                </MenuLabel>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Root>
      )}
    </div>
  );
}

export function PrStatusBar({
  sessionId,
  repo,
  archived,
  prs,
  send,
  onOpenPrTab,
  onOpenStackPr,
  onOpenChecksTab,
  onArchive,
  onNewSession,
  variant = "bar",
  leading,
  children,
  running,
  refreshTick,
  surfaceToggle,
  fallback,
  landed = false,
}: Props) {
  const presentation = sessionPrPresentation(prs);
  // The next-step row draws its actions as floating chips.
  const floating = variant === "next";
  const calm = useCalmLayout();
  const isPhone = useIsPhone();
  // A tab with no PR of its own can receive several workspace PRs from sibling
  // sessions. Pick one of those explicitly rather than falling through to this
  // tab's unrelated branch, which made the workspace summary say “Create PR”.
  const presented = presentation.primary ?? worstPrRef(presentation.additional);
  const promoted = presented?.source !== "primary" ? presented : undefined;
  const targetRepo = promoted?.repo || repo;
  const targetBranch = promoted?.branch;
  // A new tab's id is unknown to the server until its create lands. Asking
  // earlier caches a 404 that reads as "Session not found" in the card.
  const pendingCreation = useSessionPendingCreation();
  const prResource = useSessionPrResource(sessionId, targetRepo, targetBranch, {
    enabled: !pendingCreation,
    refreshInterval: PR_WEBHOOK_FALLBACK_POLL_MS,
  });
  const gitResource = useSessionGitResource(sessionId, repo, {
    enabled: !promoted && !pendingCreation,
    refreshInterval: PR_WEBHOOK_FALLBACK_POLL_MS,
  });
  const pr = prResource.data ?? null;
  const git = gitResource.data ?? null;
  // Only the no-PR action depends on how the session ships: Create PR, or
  // Ship straight to the default branch (ship-mode.ts on the server).
  const shipResource = useSessionShipResource(sessionId, {
    enabled: !pendingCreation && !promoted && !prResource.isLoading && !pr,
    revision: refreshTick ?? null,
  });
  const ship = shipResource.data?.available ? shipResource.data : null;
  const directShip =
    ship?.mode === "direct" && ship.checkout === "worktree"
      ? ship.buttons.find((button) => button.primary)
      : undefined;
  // A failed PR read and a branch with no PR both land here as a null `pr`.
  // Keep them apart: only the second one may claim "No PR open" and offer to
  // create one. SWR keeps the last good value, so this is only true when there
  // is nothing to show at all.
  const prProblem =
    prResource.error && !prResource.data
      ? prLoadProblem(prResource.error, "Couldn’t load pull request.")
      : null;
  const prUnavailable = prProblem
    ? prProblem.kind === "rate-limited"
      ? "rate-limited"
      : true
    : false;
  const prLoadError = prProblem?.detail ?? null;
  const prRetryAt =
    prProblem?.kind === "rate-limited" ? prProblem.retryAt : null;
  const { mutate: reloadPr } = prResource;
  // A rate limit ends at a known time: read again the moment it lifts rather
  // than waiting out the fallback poll or asking for a press.
  useEffect(() => {
    if (!prRetryAt) return;
    const timer = setTimeout(
      () => void reloadPr(),
      Math.max(0, prRetryAt - Date.now()) + 1_000,
    );
    return () => clearTimeout(timer);
  }, [prRetryAt, reloadPr]);
  const { mutate: reloadGit } = gitResource;
  const mergeKey = deferredMergeKey(pr?.url);
  const mergePhase = useDeferredMergePhase(mergeKey);
  const mergeDeadline = useDeferredMergeDeadline(mergeKey);
  const loaded =
    !pendingCreation &&
    !prResource.isLoading &&
    (Boolean(promoted) || !gitResource.isLoading);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isArchived, setIsArchived] = useState(!!archived);
  const [confirmForce, forceConfirmation] = useConfirm();

  useEffect(() => setIsArchived(!!archived), [archived]);

  // SWR's mutate is stable, so the refetch effects below can list `load`
  // without re-arming on every render.
  const hasPromoted = promoted != null;
  const load = useCallback(async () => {
    await Promise.all([
      reloadPr(),
      hasPromoted ? Promise.resolve() : reloadGit(),
    ]);
  }, [reloadPr, reloadGit, hasPromoted]);

  // Refetch the instant a turn ends (running→idle) or an auto-push lands
  // (refreshTick bump), so "Ahead by N commits" clears without waiting on a
  // webhook or fallback poll. Skip initial mount/true edges: load() above covers
  // those. Track the previous run state so only the falling edge
  // triggers (a turn *starting* can't change the pushed/ahead state).
  const prevRunning = React.useRef(running);
  useEffect(() => {
    const fell = prevRunning.current && !running;
    prevRunning.current = running;
    if (fell) load();
  }, [running, load]);
  useEffect(() => {
    if (refreshTick) load();
  }, [refreshTick, load]);

  const headline = deriveHeadline(pr, git, prUnavailable);

  // "Fixing" lasts as long as the prompt the press sent: through the queue
  // and its own turn (lib/pr-prompt-pending). Once the PR leaves the state the
  // action was for, the strip has moved on whatever the session is doing.
  const promptKey = `${sessionId}\u0000${pr?.url ?? targetRepo ?? ""}`;
  const pendingPrompt = usePromptPending(promptKey);
  const prompted =
    pendingPrompt?.headline === headline.key ? pendingPrompt : undefined;

  // Everything except the primary branch's PR (which the headline covers):
  // attached repos, manual links, and PRs discovered through their body
  // footer. Numberless refs are branches with no PR yet — nothing to chip.
  const siblings = presentation.additional;
  // A real GitHub stack is returned with the primary PR detail rather than in
  // session.prs. Expand its other layers into the same compact rows used by a
  // multi-repo series, preferring enriched session refs when both sources know
  // the layer (those refs include check counts and review state).
  const stackRows: SessionPrRef[] =
    pr?.stack && targetRepo
      ? stackLayersTopFirst(pr.stack)
          .filter((layer) => !layer.current)
          .map(
            (layer) =>
              siblings.find(
                (ref) => ref.repo === targetRepo && ref.number === layer.number,
              ) || {
                repo: targetRepo,
                branch: layer.headRefName,
                source: "discovered" as const,
                number: layer.number,
                url: layer.url,
                title: layer.title,
                state: layer.state,
                isDraft: layer.isDraft,
              },
          )
      : [];
  const stackNumbers = new Set(stackRows.map((ref) => ref.number));
  const stackTargets = new Set(
    stackRows.map((ref) => `${ref.repo}\0${ref.branch}`),
  );
  const openStatusRow = (ref: { repo: string; branch: string }) => {
    if (onOpenStackPr && stackTargets.has(`${ref.repo}\0${ref.branch}`)) {
      onOpenStackPr(ref.repo, ref.branch);
      return;
    }
    onOpenPrTab?.(ref);
  };
  const statusRows = [
    ...stackRows,
    ...siblings.filter(
      (ref) => ref.repo !== targetRepo || !stackNumbers.has(ref.number),
    ),
  ];
  // Slack/Linear sessions carry no explicit `repo` — fall back to the primary
  // ref's, so cross-repo chips still get their repo hint.
  const primaryRepoId =
    targetRepo || (prs || []).find((r) => r.source === "primary")?.repo;
  const openSiblings = statusRows.filter(
    (r) => r.state !== "MERGED" && r.state !== "CLOSED",
  ).length;
  // A feature shipped as N PRs is only done when they've all landed — so the
  // merged headline counts the series, and Archive waits for the last one.
  const seriesAllMerged =
    statusRows.length > 0 && statusRows.every((r) => r.state === "MERGED");
  // Nothing on this session's own branch, but it owns PRs elsewhere: "No PR
  // open" would be a lie with three rows sitting under it, and a bare count in
  // the neutral tone hides a failing PR one row down — so the strip borrows the
  // series' own worst tone and says how much of it is still open.
  const series = !pr ? summarizePrSeries(siblings) : null;
  const headlineTone = series ? series.tone : headline.tone;
  const headlineLabel =
    headline.key === "merged" && statusRows.length > 0
      ? seriesAllMerged
        ? `All ${statusRows.length + 1} merged`
        : `Merged · ${openSiblings} of ${statusRows.length + 1} open`
      : series
        ? series.label
        : headline.label;

  // An OPEN PR with checks keeps the headline as the checks control. The
  // headline still reports the most important state, while hover previews every
  // check and click opens Review's Checks tab.
  //
  // Once the PR has landed or been closed, its checks are history: they cannot
  // change, nobody is waiting on them, and "4 checks" in green beside Merged
  // reads as live state that still needs watching. So a settled PR drops the
  // count and goes back to opening its own tab.
  const checksSummary = summarizeChecks(pr);
  const prSettled = pr?.state === "MERGED" || pr?.state === "CLOSED";
  const checksPr = pr && !prSettled && checksSummary.total > 0 ? pr : null;
  const checksTone =
    checksSummary.failed > 0
      ? styles.red
      : checksSummary.pending > 0
        ? styles.yellow
        : checksSummary.passed > 0
          ? styles.green
          : styles.faint;
  const checksLabel = `${checksSummary.total} check${checksSummary.total === 1 ? "" : "s"}`;
  // "2 checks failed" and "3 checks pending…" already give the count that
  // matters, so a total beside them would only say "checks" twice.
  const headlineCountsChecks =
    headline.key === "failing" || headline.key === "running";

  async function run<Result>(name: string, fn: () => Promise<Result>) {
    if (busy) return;
    setBusy(name);
    setError(null);
    await (async () => {
      await fn();
      await load();
    })()
      .catch(async (error) => {
        setError(errorMessage(error, `${name} failed`));
      })
      .finally(async () => {
        setBusy(null);
      });
  }

  // Merging a stack layer means merging everything under it — GitHub takes the
  // whole set atomically, and a single-PR merge of a layer with open layers
  // below it is refused outright. So the action follows the stack whenever
  // there is more than one layer to take, and stays a plain merge otherwise
  // (a bottom layer, or one whose lower layers have already landed).
  const stackPlan = stackMergePlan(pr);
  const stackMerge =
    stackPlan && stackPlan.layers.length > 1 && !stackPlan.blockedBy
      ? stackPlan
      : null;

  function handleMerge() {
    if (!mergeKey || busy) return;
    if (mergePhase === "scheduled") {
      cancelDeferredMergeByKey(mergeKey);
      return;
    }
    if (mergePhase !== "idle") return;
    // Two branches rather than one conditional expression: the two calls
    // resolve to differently shaped results, and inferring `run`'s type
    // parameter from that union depends on check order (the Vercel build
    // rejected it while a fresh `tsc` accepted it).
    const prNumber = pr?.number;
    scheduleDeferredMerge(mergeKey, async () => {
      await run("merge", async () => {
        try {
          if (stackMerge) {
            await mergePrStackApi(
              sessionId,
              "squash",
              targetRepo,
              targetBranch,
            );
          } else {
            await mergePrApi(sessionId, "squash", targetRepo, targetBranch);
          }
        } catch (error) {
          // This strip may be gone by now (another session or workspace), so
          // the failure also goes to a toast that outlives it.
          toast(
            mergeFailedMessage(prNumber, errorMessage(error, "unknown error")),
            { variant: "error" },
          );
          throw error;
        }
      });
    });
  }

  // Review the PR again after commits landed on it. The PR reads as
  // reviewing straight away: a refetch now could still see the old run.
  function rerunReview() {
    if (busy || !pr) return;
    setBusy("re-review");
    void triggerPrActionApi(sessionId, "review", getCurrentUser(), targetRepo)
      .then((result) => {
        if (!result.ok)
          throw new Error(result.error || result.message || "Couldn't start");
        void prResource.mutate(
          { ...pr, reviewActive: true },
          { revalidate: false },
        );
      })
      .catch((error) =>
        toast(errorMessage(error, "Couldn't start the re-review"), {
          variant: "error",
        }),
      )
      .finally(() => setBusy(null));
  }

  // Branch protection holds the merge: let the host land it once the rules
  // pass, or go around them with the viewer's own rights. Auto-merge is a host
  // setting the person can turn off again, so it takes no confirm.
  function handleAutoMerge() {
    const prNumber = pr?.number;
    void run("auto-merge", async () => {
      const result = await mergePrApi(
        sessionId,
        "squash",
        targetRepo,
        targetBranch,
        { mode: "auto" },
      );
      toast(
        result.merged
          ? `Merged #${prNumber}`
          : `#${prNumber} will merge when ready`,
      );
    });
  }

  function handleForceMerge(bypasses: string[]) {
    if (!pr || !mergeKey || busy || mergePhase !== "idle") return;
    const { number: prNumber, headRefOid: headSha } = pr;
    const host = providerFromUrl(pr.url)?.name ?? "host";
    confirmForce({
      title: `Force merge #${prNumber}?`,
      description: `Squash into ${pr.baseRefName} now${bypasses.length ? `, skipping ${bypasses.join(", ")}` : ""}, using your ${host} permissions.`,
      confirmLabel: "Force merge",
      destructive: true,
      onConfirm: () =>
        scheduleDeferredMerge(mergeKey, async () => {
          await run("merge", async () => {
            try {
              await mergePrApi(sessionId, "squash", targetRepo, targetBranch, {
                mode: "admin",
                headSha,
              });
            } catch (error) {
              toast(
                mergeFailedMessage(
                  prNumber,
                  errorMessage(error, "unknown error"),
                ),
                { variant: "error" },
              );
              throw error;
            }
          });
        }),
    });
  }

  // Session-driven actions: ask the agent instead of doing bare git plumbing —
  // a session-authored PR gets a real title/description, and conflict
  // resolution needs judgment, not a button.
  function promptSession(label: string, content: string) {
    if (!send) return;
    sendPrPrompt(send, {
      key: promptKey,
      sessionId,
      user: getCurrentUser(),
      label,
      headline: headline.key,
      content,
    });
  }

  // The strip is where this branch stands against the remote and the base: the
  // PR, or failing that the commits still to push or pull. So it stands down
  // for the two states that hold neither.
  //
  //  - Clean: level with the upstream, the base and the working tree. One
  //    muted "Up to date" over a link to an empty PR tab.
  // Shared-checkout sessions stay on main by default. Their optional branch
  // move lives in the session's overflow menu rather than this status card.
  const noPr = !pr && statusRows.length === 0;
  const empty =
    noPr &&
    (headline.key === "clean" ||
      (!!git?.sharedCheckout && headline.key === "no-pr"));

  // The summary card spaces the groups under its PR group off whether that
  // group holds a band, and whether the band stands alone in it.
  const [bandEl, setBandEl] = useState<HTMLDivElement | null>(null);
  useAncestorFlag(bandEl, ".ws-summary-pr-group", "data-band");
  useAncestorFlag(
    bandEl,
    ".ws-summary-pr-group",
    "data-band-alone",
    !loaded || statusRows.length === 0,
  );

  // The strip still holds its place while the PR fetch runs (Kent: a topbar
  // that blinks in and out of existence shouldn't exist), so a session that
  // has a PR doesn't pop the bar in a GitHub round-trip late. Only when the
  // session's refs already say a PR is coming, though: reserving the row for a
  // session that turns out to have nothing is the same blink, pointed the
  // other way.
  if (!loaded) {
    if (variant === "next") return null;
    if (variant === "summary")
      // No tone to paint yet, so the band holds its shape without a fill
      // rather than guessing a colour it may have to take back.
      return (
        <div
          ref={setBandEl}
          {...sx([wsSummary.band, wsBandMarker], WS_SUMMARY_BAND_HOOK)}
        >
          <Skeleton label="Loading PR status">
            <div {...stylex.props(styles.summaryRow, styles.summaryRowLoading)}>
              {/* A round ghost mark in the status icon's place, drawn like a
                  SkeletonBar (the ghost wrapper carries the shimmer). */}
              <span {...stylex.props(styles.skeletonDot)} />
              <SkeletonBar width="58%" />
            </div>
          </Skeleton>
          {children}
        </div>
      );
    if (variant === "header" || !(prs || []).some((ref) => ref.number))
      return variant === "header" ? (fallback ?? null) : null;
    return (
      <div {...sx([prBarStyles.bar, PR_BAR_BG.muted], "pr-bar wco-chrome")}>
        {leading}
        {/* `data-pulse` keeps the breathing, gentler, under reduced motion
            (base-theme.css). */}
        <span
          data-pulse=""
          {...stylex.props(
            prBarStyles.checking,
            pulseStyles.live,
            styles.checkingPulse,
          )}
        >
          Checking status…
        </span>
      </div>
    );
  }
  // These action helpers stay above every branch that calls them: the React
  // Compiler turns some of them into `const`s, which are not hoisted, and the
  // next-step row calling one early blanked the app (PrStatusBar.test.ts).
  //
  // Primary action for the current headline (right side of the strip). It is
  // the default Button size everywhere it appears, the header, its hover card
  // and the summary card's band: at the small size its 20px glyph crowded the
  // 26px pill and the 13px label beside it (Kent, 2026-11-30).
  function withMergeUndo(button: React.ReactElement) {
    if (mergePhase !== "scheduled") return button;
    return <MergeUndoTooltip>{button}</MergeUndoTooltip>;
  }
  // File the session away, or bring it back. Offered once the work has
  // landed: a merged PR, or (in the next-step row) a direct ship.
  function renderArchive(canArchive = !isArchived): React.ReactNode {
    return isArchived ? (
      <Tooltip label="Unarchive session" side="bottom">
        <PrBarButton
          variant="default"
          icon={<IconArchive size={20} />}
          aria-label="Unarchive session"
          disabled={!!busy}
          onClick={() =>
            run("unarchive", async () => {
              if (onArchive) onArchive();
              else await archiveSessionApi(sessionId, false);
              setIsArchived(false);
            })
          }
        >
          {busy === "unarchive" ? "Unarchiving…" : "Archived"}
        </PrBarButton>
      </Tooltip>
    ) : canArchive ? (
      <PrBarButton
        // The merged strip's own purple, filled: archiving is what
        // a landed PR is for, and the band around it already says
        // purple, so the button is that colour rather than the accent.
        variant="merged-strong"
        icon={<IconArchive size={20} />}
        disabled={!!busy}
        onClick={() =>
          run("archive", async () => {
            if (onArchive) onArchive();
            else await archiveSessionApi(sessionId, true);
            setIsArchived(true);
          })
        }
      >
        {busy === "archive" ? "Archiving…" : "Archive"}
        {floating && <HeldShortcut id="session-archive" />}
      </PrBarButton>
    ) : null;
  }
  // Create PR or Ship, with the other ways to hand the work over behind the
  // chevron: a draft PR, a PR where the repository ships straight to its
  // default branch, and the repository's own buttons (Sync branch, custom).
  function renderFloatingShip(): React.ReactNode {
    const createPr = () =>
      promptSession(
        "Creating PR",
        "Commit any remaining work, push the branch, and open a PR for it.",
      );
    const extra = (ship?.buttons ?? [])
      .filter((button) => !button.primary)
      .map((button) => ({
        id: button.id,
        label: button.label,
        onSelect: () => promptSession(button.label, button.prompt),
      }));
    if (directShip)
      return (
        <FloatingSplitButton
          icon={<IconRocket size={20} />}
          label="Ship"
          title={`Push to ${ship?.target ?? "the default branch"} after the checks pass`}
          onClick={() => promptSession("Shipping", directShip.prompt)}
          menuLabel="Ship this change"
          options={[
            {
              id: "pr",
              label: "Create PR instead",
              onSelect: () =>
                promptSession(
                  "Creating PR",
                  `Don't push to ${ship?.target ?? "the default branch"}. Commit any remaining work, push the branch, and open a PR for it.`,
                ),
            },
            ...extra,
          ]}
        />
      );
    return (
      <FloatingSplitButton
        icon={<IconPullRequest size={20} />}
        label="Create PR"
        onClick={createPr}
        menuLabel="Ship this change"
        options={[
          {
            id: "draft",
            label: "Create draft PR",
            onSelect: () =>
              promptSession(
                "Creating PR",
                "Commit any remaining work, push the branch, and open a draft PR for it.",
              ),
          },
          ...extra,
        ]}
      />
    );
  }
  function renderAction(): React.ReactNode {
    return (
      <>
        {renderActionButton()}
        {forceConfirmation}
      </>
    );
  }
  // Fix checks leads with the sparkle, which reaches nearer its box's edge
  // than the glyph padding allows for, so on the card the label sat 1.6px
  // left of centre, and on the header's even padding as far right. These
  // pads leave equal room either side of the ink.
  function renderActionButton(): React.ReactNode {
    if (prompted) {
      const tone: PrBarButtonProps["variant"] =
        headline.key === "conflicts" || headline.key === "failing"
          ? "danger-strong"
          : "default";
      return (
        <PrBarButton variant={tone} working disabled>
          <TextShimmer
            xstyle={
              tone === "danger-strong"
                ? styles.shimmerOnRed
                : styles.shimmerOnPlate
            }
          >
            {prompted.label}
          </TextShimmer>
        </PrBarButton>
      );
    }
    switch (headline.key) {
      case "merged": {
        // Landed work is a fork in the road: file the session away, or keep
        // going in a fresh one. Don't offer to archive a session that still
        // has open PRs in its series just because the primary one landed.
        // The new session stands either way, since the branch is behind it.
        const canArchive = !isArchived && openSiblings === 0;
        if (!onNewSession && !canArchive && !isArchived) return null;
        return (
          <div {...stylex.props(styles.mergedActions)}>
            {onNewSession && (
              <PrBarButton
                collapseLabel
                // The quieter plate: carrying the work on is the choice
                // beside the filed-away one, not the same weight as it.
                variant="soft"
                icon={<IconPlus size={20} />}
                onClick={onNewSession}
                title="Start a new session in this workspace"
                aria-label="Continue"
              >
                {/* The label is the first thing to go on a narrow panel: the
								    headline beside it is what the strip exists to say. */}
                Continue
              </PrBarButton>
            )}
            {renderArchive(canArchive)}
          </div>
        );
      }
      case "ahead":
        return (
          <PrBarButton
            variant="warning"
            icon={<IconArrowUpShort size={20} />}
            disabled={!!busy}
            onClick={() => run("push", () => gitPushApi(sessionId, repo))}
          >
            {busy === "push" ? "Pushing…" : "Push"}
          </PrBarButton>
        );
      case "behind":
      case "behind-base":
        return (
          <PrBarButton
            // The button wears its band's tone: yellow when the branch is
            // behind its upstream, neutral when only the base moved on.
            variant={headline.key === "behind" ? "warning" : "default"}
            icon={<IconArrowDownShort size={20} />}
            disabled={!!busy}
            title={
              headline.key === "behind-base"
                ? `Merge the latest origin/${git?.baseBranch || "main"}`
                : "Fast-forward to the branch's upstream"
            }
            onClick={() =>
              run("pull", () =>
                gitPullApi(sessionId, repo, headline.key === "behind-base"),
              )
            }
          >
            {busy === "pull" ? "Pulling…" : "Pull"}
          </PrBarButton>
        );
      case "conflicts":
        return send ? (
          <PrBarButton
            variant="danger-strong"
            onClick={() =>
              promptSession(
                "Resolving",
                `The PR has merge conflicts with ${pr?.baseRefName || git?.baseBranch || "main"}. Rebase this branch on the latest origin/${pr?.baseRefName || git?.baseBranch || "main"}, resolve the conflicts, and push.`,
              )
            }
          >
            Resolve
          </PrBarButton>
        ) : null;
      // "N checks pending…" / "N checks failed" IS the affordance: hovering the
      // headline shows the checks, clicking it opens Review's Checks tab. A
      // View checks button beside it would be the same action twice.
      case "running":
        return null;
      case "failing":
        return send ? (
          <PrBarButton
            variant="danger-strong"
            icon={<IconSparkle size={20} />}
            onClick={() =>
              promptSession(
                "Fixing",
                `Investigate the failing checks on PR #${pr?.number}, fix the failures, run the relevant tests, commit the changes, and push them.`,
              )
            }
          >
            Fix checks
          </PrBarButton>
        ) : null;
      case "changes-requested":
        return send ? (
          <PrBarButton
            variant="default"
            onClick={() =>
              promptSession(
                "Addressing feedback",
                `Address the requested changes on PR #${pr?.number}, run the relevant tests, commit the changes, and push them.`,
              )
            }
          >
            Address feedback
          </PrBarButton>
        ) : null;
      // The PR read failed, so the one thing not to offer is Create PR — the
      // branch may well have a PR already. Retry is the only honest action.
      case "unavailable":
        return (
          <PrBarButton variant="warning" onClick={() => void reloadPr()}>
            Retry
          </PrBarButton>
        );
      // Nothing to press: a retry fails until the limit resets, and the bar
      // reloads by itself when it does.
      case "rate-limited":
        return null;
      case "no-pr":
        if (!send) return null;
        if (floating) return renderFloatingShip();
        if (directShip)
          return (
            <PrBarButton
              variant="default"
              icon={<IconRocket size={20} />}
              title={`Push to ${ship?.target ?? "the default branch"} after the checks pass`}
              onClick={() => promptSession("Shipping", directShip.prompt)}
            >
              Ship
            </PrBarButton>
          );
        return (
          <PrBarButton
            variant="default"
            icon={<IconPullRequest size={20} />}
            onClick={() =>
              promptSession(
                "Creating PR",
                "Commit any remaining work, push the branch, and open a PR for it.",
              )
            }
          >
            Create PR
          </PrBarButton>
        );
      case "ready": {
        const mergeScheduled = mergePhase === "scheduled";
        // The five-second window already reads as merging: the button holds
        // its place, counts down, and is the undo until the merge fires, so
        // cancelling is pressing the same thing again.
        const merging =
          mergeScheduled || mergePhase === "running" || busy === "merge";
        const mergeButton = (
          <PrBarButton
            variant="success-strong"
            icon={
              mergeScheduled ? (
                <IconUndo size={20} />
              ) : !merging ? (
                <IconGitMerge size={20} />
              ) : undefined
            }
            disabled={!!busy || (merging && !mergeScheduled)}
            onClick={handleMerge}
            title={
              mergeScheduled
                ? undefined
                : stackMerge
                  ? `Squash and merge ${stackMerge.layers
                      .map((l) => `#${l.number}`)
                      .join(
                        ", ",
                      )} into ${pr?.stack?.baseRefName || "the base branch"}, all or nothing`
                  : "Squash and merge this PR into its base branch"
            }
          >
            {merging ? (
              <MergingLabel
                deadline={mergeScheduled ? mergeDeadline : null}
                subject={stackMerge ? "stack" : undefined}
              />
            ) : stackMerge ? (
              "Merge stack"
            ) : (
              "Merge"
            )}
            {stackMerge && !merging && (
              <span {...stylex.props(styles.stackCount)}>
                {stackMerge.layers.length}
              </span>
            )}
          </PrBarButton>
        );
        if (!mergeScheduled) return mergeButton;
        return withMergeUndo(mergeButton);
      }
      // The host refuses a plain merge, so Merge would only fail. Offer what
      // gets it through instead: auto-merge once the rules pass, and force
      // merge behind the chevron. With auto-merge already on there is nothing
      // to press; the headline says it will land.
      case "blocked": {
        if (!pr || pr.autoMerge) return null;
        const choices = mergeChoices(
          pr,
          checksSummary,
          prCapabilities(pr.capabilities),
        );
        const canAuto = choices.all.includes("auto");
        const canForce = choices.all.includes("force");
        if (mergePhase !== "idle" || busy === "merge")
          return withMergeUndo(
            <PrBarButton
              variant="success-strong"
              icon={
                mergePhase === "scheduled" ? <IconUndo size={20} /> : undefined
              }
              disabled={mergePhase !== "scheduled" || !!busy}
              onClick={handleMerge}
            >
              <MergingLabel
                deadline={mergePhase === "scheduled" ? mergeDeadline : null}
              />
            </PrBarButton>,
          );
        const forceItem = (
          <Menu.Item
            onClick={() => handleForceMerge(choices.bypasses)}
            tone="danger"
          >
            <IconWarningTriangle size={20} {...stylex.props(styles.red)} />
            <MenuLabel>{MERGE_CHOICE_LABEL.force}</MenuLabel>
          </Menu.Item>
        );
        if (!canAuto)
          return canForce ? (
            <Menu.Root>
              <Menu.Trigger
                render={
                  <PrBarButton
                    variant="warning"
                    caret
                    disabled={!!busy}
                    title="Merge options"
                  />
                }
              >
                Merge
              </Menu.Trigger>
              <Menu.Popup align="end" sideOffset={6}>
                {forceItem}
              </Menu.Popup>
            </Menu.Root>
          ) : null;
        const autoLabel =
          busy === "auto-merge" ? "Turning on…" : MERGE_CHOICE_SHORT.auto;
        // Force merge is the alternative to Auto-merge, so its chevron is
        // the pill's own end, not a loose glyph beside it.
        if (canForce && floating)
          return (
            <FloatingSplitButton
              label={autoLabel}
              title={MERGE_CHOICE_TITLE.auto}
              disabled={!!busy}
              onClick={handleAutoMerge}
              menuLabel="Merge options"
              options={[
                {
                  id: "force",
                  label: MERGE_CHOICE_LABEL.force,
                  icon: <IconWarningTriangle size={20} />,
                  tone: "danger",
                  onSelect: () => handleForceMerge(choices.bypasses),
                },
              ]}
            />
          );
        if (canForce)
          return (
            <SplitButton aria-label="Auto-merge">
              <SplitButtonMain
                variant="success-strong"
                disabled={!!busy}
                onClick={handleAutoMerge}
                title={MERGE_CHOICE_TITLE.auto}
              >
                {autoLabel}
              </SplitButtonMain>
              <Menu.Root>
                <Menu.Trigger
                  render={
                    <SplitButtonEnd
                      variant="success-strong"
                      disabled={!!busy}
                      aria-label="Merge options"
                      title="Merge options"
                      icon={<IconChevronDown size={20} />}
                    />
                  }
                />
                <Menu.Popup align="end" sideOffset={6}>
                  {forceItem}
                </Menu.Popup>
              </Menu.Root>
            </SplitButton>
          );
        return (
          <PrBarButton
            variant="success-strong"
            disabled={!!busy}
            onClick={handleAutoMerge}
            title={MERGE_CHOICE_TITLE.auto}
          >
            {autoLabel}
          </PrBarButton>
        );
      }
      default:
        return null;
    }
  }

  // The next-step row: where the work stands and the one thing to do about it.
  // Without a PR the state is the change count, and with nothing changed the
  // row stays out of the way. While a turn runs only the state shows: an
  // action then would act on half a change. An action already in hand stays,
  // as its shimmer, since that is status too.
  if (variant === "next") {
    const compact = calm && isPhone;
    const status = pr ? (
      <FloatingPillButton
        kind="chip"
        render={
          <a
            href={pr.url}
            target="_blank"
            rel="noopener"
            onClick={(event) =>
              openInReview(
                event,
                checksPr ? onOpenChecksTab : () => onOpenPrTab?.(),
              )
            }
          />
        }
        title={pr.title || undefined}
      >
        <span {...stylex.props(styles.nextGlyph, PR_STATE_INK[headlineTone])}>
          <PrStateIcon state={pr.state} isDraft={pr.isDraft} size={14} />
        </span>
        <span {...stylex.props(styles.nextNumber)}>#{pr.number}</span>
        <span>
          {compact && headline.key === "ready" ? "Ready" : headlineLabel}
        </span>
        <HeldShortcut id="open-pr" />
      </FloatingPillButton>
    ) : (
      leading
    );
    // `leading` may be any falsy node (a `cond && <Chip/>` that came out
    // false): nothing to stand for, so no action after it either.
    if (!status) return null;
    // The agent's own review of the PR, its own chip after the action: the
    // score, the findings, or that it is running. It reads like a check, so
    // it opens Review rather than acting; Fix lives in its hover card.
    // Once commits land after it, Review has nothing newer to show, so the
    // chip is the one thing to do about it: review again.
    const osReview = pr?.state === "OPEN" ? pr.osReview : undefined;
    const reviewing =
      pr?.state === "OPEN" && (!!pr.reviewActive || busy === "re-review");
    const stale = !reviewing && !!osReview?.stale;
    const score = osReview?.stale ? undefined : osReview?.confidence;
    const chip = (reviewing || osReview) && (
      <FloatingPillButton
        kind="chip"
        onClick={stale ? rerunReview : () => onOpenPrTab?.()}
        disabled={stale && !!busy}
        title={
          stale
            ? `New commits since the ${AGENT_NAME} review`
            : `${AGENT_NAME} review`
        }
      >
        {(!compact || !score) && <IconRobot size={20} />}
        {reviewing ? (
          <span>Reviewing</span>
        ) : (
          <>
            {score ? (
              <span
                {...stylex.props(
                  styles.nextNumber,
                  score >= 4
                    ? styles.green
                    : score === 3
                      ? styles.yellow
                      : styles.red,
                )}
              >
                {score}/5
              </span>
            ) : null}
            <span>
              {stale
                ? "Re-review"
                : osReview?.findings
                  ? `${osReview.findings} finding${osReview.findings === 1 ? "" : "s"}`
                  : "No findings"}
            </span>
          </>
        )}
      </FloatingPillButton>
    );
    // Hovering a current reading floats the review in full, the same card
    // Review's agent row floats, so what the findings are is a glance away.
    // Its Fix asks this session to address them, the way Fix checks does.
    // A touch screen has no hover: a tap opens Review, which has the card
    // and its own Fix.
    const reviewText =
      pr && osReview && !reviewing && !stale && !isTouchPrimary
        ? agentReviewComment(pr)
        : undefined;
    const canFixReview = !!send && !!osReview?.findings && !prompted;
    const reviewChip =
      chip && reviewText && pr ? (
        <Popover.Root>
          <Popover.Trigger
            render={chip}
            nativeButton
            openOnHover
            delay={300}
            closeDelay={120}
          />
          <Popover.Popup
            // The chip ends the row, so the card grows left from its edge.
            side="top"
            align="end"
            sideOffset={8}
            xstyle={styles.reviewPopup}
          >
            <AgentReviewPreview
              pr={pr}
              repo={targetRepo}
              message={reviewText.message}
              author={reviewText.author}
              footer={
                canFixReview ? (
                  <Popover.Close
                    render={
                      <Button
                        variant="primary"
                        size="sm"
                        icon={<IconSparkle size={20} />}
                        onClick={() =>
                          promptSession(
                            "Fixing",
                            `Fix the findings in the latest ${AGENT_NAME} review on PR #${pr.number} (its review summary comment on the PR), run the relevant tests, commit the changes, and push them.`,
                          )
                        }
                      />
                    }
                  >
                    Fix
                  </Popover.Close>
                ) : undefined
              }
            />
          </Popover.Popup>
        </Popover.Root>
      ) : (
        chip
      );
    const action = prompted ? (
      <PrBarButton variant="default" working disabled>
        <TextShimmer>{prompted.label}</TextShimmer>
      </PrBarButton>
    ) : running ? null : !pr && landed ? (
      renderArchive()
    ) : (
      renderAction()
    );
    return (
      <FloatingActions
        value={calm && headline.key === "ready" ? "primary" : "action"}
      >
        {status}
        {!calm && action}
        {reviewChip}
        {calm && action}
      </FloatingActions>
    );
  }

  if (empty) return variant === "header" ? (fallback ?? null) : null;

  // Header mode: only once a PR exists — the chip is the anchor; a bare
  // Create PR/Push button in the chrome would just be noise. A session whose
  // PRs all live elsewhere (nothing on its own branch) still gets its chips.
  if (variant === "header" && !pr && siblings.length === 0)
    return fallback ?? null;

  // The summary card: one row for the PR, the way a sidebar row carries its
  // own subtext. One row for all of it, including the preview deploy, which
  // leads the row as a mark instead of taking a line of its own to say a name
  // the globe already says. Where the work stands is the line that matters, so
  // the headline follows the mark, with the check count beside it, and the PR
  // number and title sit under it as secondary, in the same order as the series
  // rows below. The title is the part that gives way on a narrow card.
  //
  // The row is a div holding two targets rather than one row-wide button,
  // which is the card's only departure from "the whole row is the target". It
  // has to be: the label opens the PR (or its checks) and the button beside it
  // merges, pushes or pulls, and a button inside a button is not a thing.
  if (variant === "summary") {
    // The label is the button, rather than a button wrapping it: it has to
    // carry the row's truncation and its flex share, and a `display:contents`
    // wrapper would drop the focus ring with the box.
    // Sized to its words rather than the row's spare room, so the PR's
    // number sits right after the headline. Centred rather than on the
    // baseline: the phone card makes the link 44px tall, and a baseline row
    // rides to the top of that box.
    const labelProps = stylex.props(
      styles.summaryLabel,
      styles.summaryLink,
      focusStyles.ring,
    );
    const provider = pr ? providerFromUrl(pr.url) : null;
    const externalHint = provider
      ? `${isApple ? "⌘" : "Ctrl"}-click opens in ${provider.name}`
      : undefined;
    // One line: the state, which PR it is (the provider's mark and number),
    // then the action at the far end. The PR's title lives in the hover: it
    // mostly repeats the session's own title, and as a second line it made
    // the band twice as tall as the rows under it.
    // A passing total adds nothing next to "Ready to merge" and took the
    // headline's room, and hovering lists every check anyway. So the count
    // only shows while it still needs watching: something pending or failed
    // that the headline doesn't already count.
    const showChecksCount =
      checksPr &&
      !headlineCountsChecks &&
      (checksSummary.failed > 0 || checksSummary.pending > 0);
    const headlineBody = (
      <>
        <span {...stylex.props(styles.headlineText)}>{headlineLabel}</span>
        {showChecksCount && (
          <span {...stylex.props(styles.checksCount, checksTone)}>
            {checksLabel}
          </span>
        )}
      </>
    );
    // The provider mark makes the modified-click destination visible without
    // competing with the state or the primary action.
    const prNumber = pr && provider && (
      <Tooltip
        label={
          <span {...stylex.props(styles.tipLines)}>
            <span>{pr.title || `#${pr.number}`}</span>
            {externalHint && (
              <span {...stylex.props(styles.tipHint)}>{externalHint}</span>
            )}
          </span>
        }
        side="bottom"
        align="start"
        multiline
      >
        <a
          // A number that does not fit wraps onto a clipped second line and
          // drops out whole (its title is in the hover), leaving the mark,
          // rather than showing a meaningless "#…".
          {...stylex.props(styles.prNumber, focusStyles.ring)}
          href={pr.url}
          target="_blank"
          rel="noopener"
          onClick={(event) =>
            openInReview(event, onOpenPrTab ? () => onOpenPrTab() : undefined)
          }
        >
          <BrandMark
            name={provider.key}
            size={12}
            className={stylex.props(styles.brand).className}
          />
          <span {...stylex.props(styles.prNumberText)}>#{pr.number}</span>
        </a>
      </Tooltip>
    );
    // The row's contents, held apart from the element that carries them: with
    // a PR the row is a right-click target and so has to be a ContextMenu
    // trigger, and without one it is a plain div. Same children either way.
    const rowBody = (
      <>
        {/* The preview environment this PR deployed leads the row, at the far
            end from Merge, Push or Pull: a 28px link next to the merge button
            was too easy to hit by mistake. Renders nothing when the PR has
            no preview, and the row closes up. */}
        {children}
        {/* When checks exist, the headline is their control: hovering lists
				    them and clicking opens Review's Checks tab. The PR's own title
				    stays as the native fallback. */}
        {checksPr ? (
          <PrChecksPopover
            // This checks preview belongs above the standing summary popup.
            // Keep its parent open while the pointer moves into the preview.
            nested
            checks={checksPr.checks}
            trigger={
              <a
                {...labelProps}
                href={checksPr.url}
                target="_blank"
                rel="noopener"
                title={`#${checksPr.number} · ${checksPr.title}. ${externalHint}`}
                onClick={(event) => openInReview(event, onOpenChecksTab)}
              >
                {headlineBody}
              </a>
            }
          />
        ) : pr ? (
          <Tooltip
            label={
              <span {...stylex.props(styles.tipLines)}>
                <span>Open review</span>
                {pr.title && (
                  <span {...stylex.props(styles.tipHint)}>{pr.title}</span>
                )}
                {externalHint && (
                  <span {...stylex.props(styles.tipHint)}>{externalHint}</span>
                )}
              </span>
            }
            side="bottom"
            align="start"
            multiline
          >
            <a
              {...labelProps}
              href={pr.url}
              target="_blank"
              rel="noopener"
              onClick={(event) =>
                openInReview(
                  event,
                  onOpenPrTab ? () => onOpenPrTab() : undefined,
                )
              }
            >
              {headlineBody}
            </a>
          </Tooltip>
        ) : (
          // Without a PR the headline is a plain statement: the action pill
          // beside it is the thing to press, and a second control here only
          // showed up as a stray grey plate on hover. A load error has its
          // own line under the row.
          <span {...stylex.props(styles.summaryLabel)}>{headlineBody}</span>
        )}
        {/* The number only takes the room left over (a zero basis that
            grows), so on a tight card it gives way before the headline is
            cut: the state matters more than which PR it is. It stands 8px
            off the headline, twice the row's gap: the mark is a second thing
            on the line, not part of the state's words. */}
        {prNumber && (
          <span {...stylex.props(styles.prNumberSlot)}>{prNumber}</span>
        )}
        <span {...stylex.props(styles.summaryAction)}>{renderAction()}</span>
      </>
    );
    // Without a preview mark, give the headline a small step from a tinted
    // band's left edge. An untinted band has no edge to step from, so the
    // headline lines up with the card's section headings and rows (16px in)
    // instead. The row keeps the card's own pitch, and 4px gaps leave
    // "Ready to merge" whole beside a preview mark and Merge in the 300px
    // card.
    const summaryRowProps = stylex.props(
      styles.summaryRow,
      headlineTone === "muted" ? styles.summaryRowFlush : styles.summaryRowStep,
    );
    const primarySummary = (
      <div
        ref={setBandEl}
        {...sx(
          [
            wsSummary.band,
            wsBandMarker,
            PR_SUMMARY_BAND_BG[headlineTone],
            // Only a band with a fill needs room inside it.
            headlineTone !== "muted" && wsSummary.bandPad,
          ],
          WS_SUMMARY_BAND_HOOK,
        )}
      >
        {pr ? (
          // Right-click anywhere on the band, not only on the two words that
          // happen to be a link: the whole row is about one pull request, so
          // that is the target for taking its link away. Same menu as the
          // strip's `#1234` chip.
          <ContextMenu.Root>
            <ContextMenu.Trigger>
              {/* The trigger is the band's right-click area, not a control:
                  the row inside it carries the layout. */}
              <div {...summaryRowProps}>{rowBody}</div>
            </ContextMenu.Trigger>
            <ContextMenu.Popup>
              <PrCopyItems pr={pr} />
            </ContextMenu.Popup>
          </ContextMenu.Root>
        ) : (
          <div {...summaryRowProps}>{rowBody}</div>
        )}
        {/* Under the headline, on its x: the headline says what happened,
            this line says why or when it ends. Secondary ink, since the
            band's tint already carries the tone. */}
        {prLoadError && (
          <p
            role={prProblem?.kind === "rate-limited" ? "status" : "alert"}
            {...stylex.props(
              styles.loadDetail,
              headlineTone === "muted"
                ? styles.loadDetailUntinted
                : styles.loadDetailTinted,
            )}
          >
            {prLoadError}
          </p>
        )}
        {/* Two lines at most: the headline and its button already say what
            to do next, so a long host refusal keeps the rest in its title. */}
        {error && (
          <p
            role="alert"
            title={error}
            {...sx([styles.bandNote, styles.clamp2, styles.red], SELECTABLE)}
          >
            {error}
          </p>
        )}
      </div>
    );
    if (statusRows.length === 0) return primarySummary;
    return (
      <>
        {primarySummary}
        <PrSeriesRows
          refs={statusRows}
          primaryRepo={primaryRepoId}
          onOpen={openStatusRow}
          variant="summary"
          sessionId={sessionId}
          refreshTick={refreshTick}
          onPrompt={
            send
              ? (content) =>
                  send({
                    type: "prompt",
                    sessionId,
                    user: getCurrentUser(),
                    content,
                  })
              : undefined
          }
        />
      </>
    );
  }

  // The window row keeps the PR to a glyph and its number. The action waits
  // in the chip's hover card, except while it is in flight (a push running,
  // a merge's undo window, a prompt the agent is on), when the row shows it
  // so it can't vanish with the card.
  if (variant === "header" && pr) {
    const actionLive = !!busy || mergePhase === "scheduled" || !!prompted;
    return (
      <div {...stylex.props(prBarStyles.head)}>
        {!surfaceToggle && (
          <PrHeadChip
            pr={pr}
            tone={headline.tone}
            label={headlineLabel}
            error={error}
            action={actionLive ? undefined : renderActionButton()}
            onOpenPrTab={() => onOpenPrTab?.()}
          />
        )}
        {/* As the side panel button, the other PRs ride in its pill as
            `+N` (the panel lists them all) instead of a chip of their own. */}
        {!surfaceToggle && (
          <PrRefChips
            refs={siblings}
            maxInline={0}
            primaryRepo={primaryRepoId}
            onOpen={onOpenPrTab}
          />
        )}
        {actionLive && renderActionButton()}
        {forceConfirmation}
        {/* As the side panel button it goes last, in the corner the panel
            opens from. */}
        {surfaceToggle && (
          <PrSurfaceButton
            number={pr.number}
            state={pr.state}
            isDraft={pr.isDraft}
            more={statusRows.length}
            tone={headline.tone}
            label={headlineLabel}
            pressed={surfaceToggle.pressed}
            onToggle={surfaceToggle.onToggle}
          />
        )}
      </div>
    );
  }

  // The PR's details are still on their way, but the session list already
  // names it: draw its button from that ref, so the window row does not
  // gain a button after it has painted and slide Share and the rest of the
  // row left under the reader's pointer.
  const pendingRef =
    !pr && prResource.isLoading && presented?.source === "primary"
      ? presented
      : undefined;
  if (variant === "header" && surfaceToggle && pendingRef?.number) {
    return (
      <div {...stylex.props(prBarStyles.head)}>
        <PrSurfaceButton
          number={pendingRef.number}
          state={pendingRef.state ?? "OPEN"}
          isDraft={pendingRef.isDraft}
          more={statusRows.length}
          tone={refTone(pendingRef)}
          label={refState(pendingRef)}
          pressed={surfaceToggle.pressed}
          onToggle={surfaceToggle.onToggle}
        />
      </div>
    );
  }

  // No PR of its own, only other PRs of the session.
  if (variant === "header") {
    return (
      <div {...stylex.props(prBarStyles.head)}>
        {/* No room for a row of chips in the session header — the siblings
				    collapse into one `+N` menu in their worst tone. */}
        {!surfaceToggle && (
          <PrRefChips
            refs={siblings}
            maxInline={0}
            primaryRepo={primaryRepoId}
            onOpen={onOpenPrTab}
          />
        )}
        {error && (
          <span {...stylex.props(prBarStyles.headError)} title={error}>
            {error}
          </span>
        )}
        {renderAction()}
        {/* No PR of its own: the panel button counts the others, in their
            worst tone, merged glyph once they have all landed. */}
        {surfaceToggle && (
          <PrSurfaceButton
            state={seriesAllMerged ? "MERGED" : "OPEN"}
            more={statusRows.length}
            tone={headlineTone}
            label={headlineLabel}
            pressed={surfaceToggle.pressed}
            onToggle={surfaceToggle.onToggle}
          />
        )}
      </div>
    );
  }

  // The primary row is the session's own branch — the one this worktree can
  // push, pull and merge. Its other PRs stack underneath, one row each.
  const primaryRow = (
    <div
      {...sx(
        [prBarStyles.bar, PR_BAR_BG[headlineTone]],
        // `pr-bar` is a hook (StagingLink's globe sits flush through it);
        // `wco-chrome` makes the row draggable in the desktop shell.
        "pr-bar wco-chrome",
      )}
    >
      {leading}
      {pr && (
        <PrStackChip
          pr={pr}
          tone={headlineTone}
          headline={headlineLabel}
          repo={primaryRepoId}
          onOpenPr={(r, branch) => onOpenPrTab?.({ repo: r, branch })}
        />
      )}
      {pr && (
        <PrNumberChip
          pr={pr}
          tone={headlineTone}
          onOpenPrTab={() => onOpenPrTab?.()}
        />
      )}
      {checksPr ? (
        <PrChecksPopover
          checks={checksPr.checks}
          trigger={
            <a
              {...stylex.props(
                prBarStyles.state,
                focusStyles.ring,
                PR_BAR_STATE_INK[headlineTone],
              )}
              href={checksPr.url}
              target="_blank"
              rel="noopener"
              onClick={(event) => openInReview(event, onOpenChecksTab)}
            >
              {headlineLabel}
            </a>
          }
        />
      ) : (
        (headline.key !== "no-pr" || statusRows.length > 0) && (
          <Tooltip
            label={prLoadError || "Open the PR tab"}
            multiline={Boolean(prLoadError)}
          >
            {pr ? (
              <a
                {...stylex.props(
                  prBarStyles.state,
                  focusStyles.ring,
                  PR_BAR_STATE_INK[headlineTone],
                )}
                href={pr.url}
                target="_blank"
                rel="noopener"
                onClick={(event) =>
                  openInReview(
                    event,
                    onOpenPrTab ? () => onOpenPrTab() : undefined,
                  )
                }
              >
                {headlineLabel}
              </a>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => onOpenPrTab?.()}>
                {headlineLabel}
              </Button>
            )}
          </Tooltip>
        )
      )}
      <span {...stylex.props(styles.spacer)} />
      {error && (
        <span {...stylex.props(prBarStyles.error)} title={error}>
          {error}
        </span>
      )}
      {renderAction()}
    </div>
  );
  if (statusRows.length === 0) return primaryRow;
  return (
    <div {...stylex.props(prBarStyles.stack)}>
      {primaryRow}
      <PrSeriesRows
        refs={statusRows}
        primaryRepo={primaryRepoId}
        onOpen={onOpenPrTab}
      />
    </div>
  );
}

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  /** The agent review's hover card over the next-step row: as wide as
   *  Review's, with its own scroller and the Fix at its foot. */
  reviewPopup: {
    display: "flex",
    minHeight: 0,
    maxHeight: workspaceInfo.reviewPopupMaxHeight,
    width: workspaceInfo.reviewPopupWidth,
  },
  swapSlot: { position: "relative", display: "inline-flex" },
  inlineFlex: { display: "inline-flex" },
  /** Trimmed to the cap band, as Button does for a plain string label. */
  capLabel: {
    display: "inline-block",
    textBoxTrim: "trim-both",
    textBoxEdge: "cap alphabetic",
  },
  plainLink: { textDecorationLine: "none" },
  /** The next-step chip: the state glyph, then the PR's number in full ink
   *  ahead of the headline in the chip's own dim. */
  nextGlyph: { display: "inline-flex" },
  nextNumber: { color: color.fg },
  green: { color: color.green },
  red: { color: color.red },
  yellow: { color: color.yellow },
  faint: { color: color.faint },
  chips: { display: "inline-flex", alignItems: "center", gap: space.s4 },
  shrink: { minWidth: 0 },
  skeletonDot: {
    width: space.s16,
    height: space.s16,
    flexShrink: 0,
    borderRadius: radius.pill,
    backgroundColor: color.hover,
  },
  /** The checking line breathes a touch slower than a dot. */
  checkingPulse: { animationDuration: prScale.checkingPulse },
  shimmerOnRed: {
    color: tint.white70,
    "--text-shimmer-highlight": color.onScrim,
  },
  shimmerOnPlate: { "--text-shimmer-highlight": color.fg },
  mergedActions: { display: "flex", alignItems: "center", gap: space.s8 },
  stackCount: {
    marginLeft: space.s6,
    borderRadius: radius.pill,
    backgroundColor: tint.white20,
    paddingInline: space.s6,
    fontVariantNumeric: "tabular-nums",
  },
  spacer: { flex: 1 },
  /** The summary card's status row (WS_SUMMARY_STATUS_ROW, inside the band):
   *  the card's own pitch, 4px gaps, and a headline that steps off a tinted
   *  band's edge unless a preview mark leads. */
  summaryRow: {
    display: "flex",
    minHeight: controlHeight.md,
    width: "100%",
    minWidth: 0,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingRight: space.s8,
    paddingLeft: space.s10,
    textAlign: "left",
    fontSize: text.itemTitle,
    color: color.fg,
  },
  summaryRowLoading: {
    minHeight: controlHeight.lg,
    gap: space.s6,
  },
  summaryRowFlush: {
    paddingLeft: {
      default: space.s10,
      ":not(:has([data-summary-preview]))": space.s8,
    },
  },
  summaryRowStep: {
    paddingLeft: {
      default: space.s10,
      ":not(:has([data-summary-preview]))": space.s12,
    },
  },
  summaryLabel: {
    display: "flex",
    minWidth: 0,
    flex: "0 1 auto",
    alignItems: "center",
    ...truncate,
  },
  summaryLink: {
    cursor: "pointer",
    gap: space.s6,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    borderStyle: "none",
    backgroundColor: color.transparent,
    padding: 0,
    textAlign: "left",
    textDecorationLine: "none",
  },
  headlineText: {
    minWidth: 0,
    ...truncate,
    fontSize: text.itemTitle,
    color: color.fg,
  },
  checksCount: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  tipLines: { display: "flex", flexDirection: "column", gap: space.s2 },
  tipHint: { fontWeight: weight.regular, color: tint.tooltipFg60 },
  /** A number that does not fit wraps onto a clipped second line and drops
   *  out whole, leaving the mark. */
  prNumber: {
    display: "flex",
    height: space.s20,
    maxWidth: "100%",
    flexWrap: "wrap",
    alignContent: "flex-start",
    alignItems: "center",
    columnGap: space.s4,
    overflow: "hidden",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    fontSize: text.meta,
    fontWeight: weight.regular,
    textDecorationLine: "none",
    color: {
      default: color.faint,
      ":hover": { default: color.faint, [media.hover]: color.dim },
    },
  },
  brand: { marginBlock: space.s4, flexShrink: 0 },
  prNumberText: { display: "flex", height: space.s20, alignItems: "center" },
  prNumberSlot: {
    marginLeft: space.s4,
    display: "flex",
    minWidth: space.s12,
    flex: 1,
  },
  summaryAction: {
    marginLeft: "auto",
    display: { default: "flex", ":empty": "none" },
    flexShrink: 0,
    alignItems: "center",
  },
  bandNote: {
    marginInline: space.s20,
    marginBottom: space.s8,
    marginTop: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
  },
  clamp2: {
    display: "-webkit-box",
    overflow: "hidden",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
  },
  loadDetail: {
    marginTop: 0,
    marginBottom: space.s8,
    color: color.dim,
    fontSize: text.meta,
    lineHeight: leading.snug,
    textWrap: "pretty",
  },
  // The headline's own inset: the row's left padding inside a tinted band,
  // and the smaller one when the band has no fill.
  loadDetailTinted: { marginInline: space.s12 },
  loadDetailUntinted: { marginInline: space.s8 },
});
