import { isStandaloneDisplay } from "../../lib/platform";
import { ControlScaleScope } from "../../ui/control-scale-scope";
import { chromeGlyph } from "../../ui/control-scale";
import type { TabStripPlacement } from "../../lib/split-tabs";
import type { ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import * as stylex from "@stylexjs/stylex";
import { BASE_PATH } from "../../lib/base";
import { useCalmLayout } from "../../lib/calm-layout";
import { brandLogo } from "../../brand-logos";
import { sessionSourceName } from "../../lib/brand";
import type { NavigationActions } from "../../lib/navigation";
import { sessionWasAgentStarted } from "../../lib/sidebar-placement";
import { SOURCE_CHIP, sourceChipTone } from "../../lib/source-chip-classes";
import type { RelatedSession } from "../../lib/session-viewer-bindings";
import type { UnifiedSession } from "../../lib/types";
import {
  VIEWER_HEADER,
  VIEWER_HEADER_ACTIONS,
  VIEWER_TITLE,
} from "../../lib/session-viewer-classes";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { headerTitle } from "../../ui/header-title";
import { Input } from "../../ui/input";
import { Tooltip } from "../../ui/tooltip";
import { color, space, text } from "../../ui/tokens.stylex";
import { TopBar, TopBarActions, TopBarLeading } from "../../ui/top-bar";
import { BrandMark } from "../BrandMark";
import {
  IconArchive,
  IconChevronDown,
  IconEye,
  IconPlus,
  IconRobot,
} from "../icons";
import { RepoBar } from "../RepoBar";
import { RepoTile } from "../RepoTile";
import { SandboxBadge } from "../SandboxBadge";
import { RenameDialog } from "../RenameDialog";
import { WorkspaceTitlePopover } from "./WorkspaceTitlePopover";

interface SessionHeaderProps {
  session: UnifiedSession;
  hasWorkspace: boolean;
  workspaceName?: string;
  parentSession?: RelatedSession | null;
  openSession?: (id: string) => void;
  archiving: boolean;
  onArchive: () => void;
  renameDraft: string | null;
  onRenameDraftChange: (draft: string) => void;
  /** Commits the draft, or `title` when the title card edited it. */
  onCommitRename: (title?: string) => void;
  onCancelRename: () => void;
  canRename: boolean;
  menu: ReactNode;
  menuTrailing?: ReactNode;
  isPhone: boolean;
  openNewSession?: NavigationActions["openNewSessionInWorkspace"];
  tabStripVisible?: TabStripPlacement;
  workspaceSessionCount?: number;
  /** The workspace's sessions, totalled in the title card. */
  workspaceSessions?: UnifiedSession[];
  newSiblingKeys?: string[] | null;
  actions: ReactNode;
  headerRef: Ref<HTMLDivElement>;
  headerActionsRef: Ref<HTMLDivElement>;
  topbarEl?: HTMLElement | null;
  headerActionsEl?: HTMLElement | null;
}

export function SessionHeader({
  session,
  hasWorkspace,
  workspaceName,
  parentSession,
  openSession,
  archiving,
  onArchive,
  renameDraft,
  onRenameDraftChange,
  onCommitRename,
  onCancelRename,
  canRename,
  menu,
  menuTrailing,
  isPhone,
  openNewSession,
  tabStripVisible,
  workspaceSessionCount,
  workspaceSessions,
  newSiblingKeys,
  actions,
  headerRef,
  headerActionsRef,
  topbarEl,
  headerActionsEl,
}: SessionHeaderProps) {
  const calm = useCalmLayout();
  const showRepo = !session.desk && session.worktreeDir && hasWorkspace;
  // Repo-less sessions get a static mark instead of the repo switch/attach
  // menu: scratch names the feed it came from, an Ask session with the repo
  // turned off says so.
  const repoLessMark = session.repoLess ? (
    <span
      {...stylex.props(styles.mark)}
      title={
        session.mode === "scratch"
          ? `Scratch session · ${session.externalRefs?.[0]?.kind || "no repo"}`
          : "Ask session · no repo"
      }
    >
      {session.mode === "scratch" ? (
        <RepoTile name={session.externalRefs?.[0]?.kind || "scratch"} />
      ) : (
        <IconEye size={20} {...stylex.props(styles.fixed, styles.faint)} />
      )}
    </span>
  ) : null;
  const attachedCount = session.attachedRepos?.length ?? 0;
  const repoBar =
    showRepo && !session.repoLess ? (
      <RepoBar
        sessionId={session.id}
        primaryRepo={session.repo || "repository"}
        branch={session.branch}
        initialAttached={session.attachedRepos || []}
        variant="card"
      />
    ) : null;
  // The glyph inside the title button: the repo's tile (switching moved into
  // the card's Repository row), or the repo-less mark.
  const repoGlyph = !showRepo ? null : session.repoLess ? (
    repoLessMark
  ) : (
    <span {...stylex.props(styles.mark, styles.repoGlyph)}>
      <RepoTile name={session.repo || "repository"} />
      {attachedCount > 0 && (
        <span {...stylex.props(styles.attached)}>+{attachedCount}</span>
      )}
    </span>
  );
  // A worker's own crumb: the repo menu as before.
  const repoMark = !showRepo ? null : session.repoLess ? (
    repoLessMark
  ) : (
    <RepoBar
      sessionId={session.id}
      primaryRepo={session.repo || "repository"}
      branch={session.branch}
      initialAttached={session.attachedRepos || []}
    />
  );
  const header = (
    // On a desktop the header is the new layout's 30px row: every control in
    // it, whoever draws it, is 30px tall with a 20px glyph.
    <ControlScaleScope
      scale={isPhone ? null : "header"}
      glyph={isPhone ? null : chromeGlyph.header}
    >
      <TopBar className={VIEWER_HEADER} ref={headerRef}>
        <TopBarLeading className={VIEWER_TITLE}>
          {/* A worker keeps the repo as its own crumb, ahead of the parent
            crumb; everywhere else the repo glyph rides inside the title
            button, so the two read and hover as one thing. */}
          {parentSession ? repoMark : null}
          {/* A worker session sits UNDER the session that spawned it, so the
            bar reads repo > session > worker and the middle crumb is the way
            back up. It replaces the "worker of …" chip that used to trail the
            title while a temporary tab said the same thing again in the strip. */}
          {parentSession && openSession && (
            <>
              <Button
                variant="ghost"
                size="sm"
                xstyle={headerTitle.crumbUp}
                onClick={() => openSession(parentSession.id)}
                title={`Back to ${workspaceName || parentSession.title}`}
              >
                <span {...stylex.props(styles.crumbName)}>
                  {workspaceName || parentSession.title}
                </span>
              </Button>
              <IconChevronDown
                size={20}
                {...stylex.props(styles.crumbChevron)}
                aria-hidden="true"
              />
            </>
          )}
          {renameDraft !== null ? (
            <>
              {!parentSession && repoGlyph}
              <Input
                size="inline"
                xstyle={headerTitle.rename}
                value={renameDraft}
                autoFocus
                onChange={(event) => onRenameDraftChange(event.target.value)}
                onFocus={(event) => event.target.select()}
                onBlur={() => onCommitRename()}
                onKeyDown={(event) => {
                  if (event.key === "Enter") onCommitRename();
                  else if (event.key === "Escape") onCancelRename();
                  event.stopPropagation();
                }}
              />
            </>
          ) : (
            <WorkspaceTitlePopover
              session={session}
              leading={
                parentSession || (calm && repoBar && !attachedCount)
                  ? null
                  : repoGlyph
              }
              repoControl={repoBar}
              title={
                parentSession ? session.title : workspaceName || session.title
              }
              sessions={
                parentSession || !workspaceSessions?.length
                  ? [session]
                  : workspaceSessions
              }
              canRename={canRename}
              renameLabel={
                !parentSession && session.workspaceId
                  ? "Rename workspace"
                  : "Rename session"
              }
              onRenameTo={onCommitRename}
              onRename={() =>
                onRenameDraftChange(
                  parentSession
                    ? session.title
                    : workspaceName || session.title,
                )
              }
            />
          )}
          {/* Where the session came FROM, as a quiet mark AFTER the name. It
            used to be a tinted pill at the head of the row, which made the
            loudest thing in the bar a fact you read once — and put it in
            front of the repo, where it read as part of the path. Origins
            with a brand mark draw it in the same faint ink as the
            automation and sandbox glyphs beside it; the rest keep the
            worded chip. Ask mode isn't an origin — it's a mode you can
            change — so it rides the composer toolbar next to the model
            pill instead, where the switch is one click from where you're
            typing. "opensession" is the default origin (web UI): as a chip
            it's noise, and for backstage-repo sessions it read as the repo
            said twice. */}
          {session.source !== "opensession" &&
            (brandLogo(session.source) ? (
              <span
                {...stylex.props(styles.mark, styles.faint)}
                title={`From ${sessionSourceName(session.source)}`}
                aria-label={`From ${sessionSourceName(session.source)}`}
                role="img"
              >
                <BrandMark name={session.source} size={14} />
              </span>
            ) : (
              <span className={cn(SOURCE_CHIP, sourceChipTone(session.source))}>
                {session.source}
              </span>
            ))}
          {/* A quiet robot after the title says the opening turn came from an
            agent action. Named automation runs link to their settings; report
            tasks and delegated sessions keep the same mark without pretending
            they are owned by that automation. */}
          {session.automation ? (
            <Tooltip label={`Automation · ${session.automation}`} side="bottom">
              <Button
                variant="quiet"
                size="sm"
                xstyle={styles.pullIn}
                aria-label={`Open ${session.automation} automation settings`}
                icon={<IconRobot size={20} />}
                render={
                  <a
                    href={`${BASE_PATH}/automations/${encodeURIComponent(session.automationId || session.automation)}`}
                  />
                }
              />
            </Tooltip>
          ) : sessionWasAgentStarted(session) ? (
            <span
              {...stylex.props(styles.agentMark)}
              role="img"
              aria-label="Started by an agent"
              title="Started by an agent"
            >
              <IconRobot size={20} />
            </span>
          ) : null}
          {/* Where this session's runs execute when it is not this machine: a
            Sandbox or a Runner. Purely from session fields until opened; no
            provider polling in the header. The move into a Sandbox is in the
            ⋯ menu. */}
          <SandboxBadge
            sessionId={session.id}
            sandbox={session.sandbox}
            runner={session.runner}
          />
          {/* An archived session says so right after its name, ahead of the ⋯
            menu, so the way back sits beside the thing it restores. */}
          {session.archived && (
            <Tooltip label="Unarchive session" side="bottom">
              <Button
                variant="ghost"
                size="md"
                xstyle={styles.fixedButton}
                icon={<IconArchive size={20} aria-hidden />}
                disabled={archiving}
                onClick={onArchive}
              >
                {archiving ? "Unarchiving…" : "Unarchive"}
              </Button>
            </Tooltip>
          )}
          {/* This workspace's own controls, at the end of its own cluster: the
            ⋯ menu, then a contextual action such as the PR-session + or the
            lone-session "+ New tab". The menu used to sit at the far right of
            the bar, a whole header away from the thing it acts on and mixed in
            with the status controls; here it reads as belonging to the name,
            and the right end is left to say what the workspace is doing. The
            two are 32px ghost squares, so they take the icon cluster's own 2px
            gap rather than the row's 10px and read as one pair, and the pair
            is pulled in a little because each button already pads its glyph. */}
          {!isPhone && (
            <div {...stylex.props(styles.controls)}>
              {menu}
              {menuTrailing}
              {/* With no tab strip on screen the affordance to spawn a sibling
                session lives here beside the title (⌘⌥N does the same). The
                moment the strip appears, whether from a second session, an
                open view tab like Review, or a split, its own + takes over
                and this disappears, so the two never stack. Phone keeps this
                sibling-session action in More. Rendered AS the Button
                primitive, like the ⋯ beside it and the side-panel control at
                the other end of the bar, so the 32px square, radius, hover
                wash and press scale match by construction rather than by
                hand-matching a chip. */}
              {/* Not on a worker: its header is a level below the workspace, and
                a new tab belongs to the session above it. */}
              {!session.desk &&
                openNewSession &&
                !menuTrailing &&
                !tabStripVisible &&
                !parentSession &&
                workspaceSessionCount === 1 && (
                  <Tooltip
                    label="New tab in this workspace"
                    shortcut={newSiblingKeys ?? undefined}
                  >
                    <Button
                      variant="ghost"
                      size="md"
                      xstyle={styles.noFlex}
                      onClick={(event) => {
                        const animate =
                          event.detail > 0 &&
                          !window.matchMedia("(prefers-reduced-motion: reduce)")
                            .matches;
                        const rect = animate
                          ? event.currentTarget.getBoundingClientRect()
                          : null;
                        void openNewSession(
                          "share",
                          rect
                            ? {
                                left: rect.left,
                                top: rect.top,
                                width: rect.width,
                                height: rect.height,
                              }
                            : undefined,
                        );
                      }}
                      aria-label="New tab"
                      // 22, the standard standalone step the ⋯ and side-panel
                      // glyphs use. IconPlus now draws the set's 14.5 span, so
                      // it lands at their size and weight without a bump.
                      icon={<IconPlus size={22} />}
                    />
                  </Tooltip>
                )}
            </div>
          )}
        </TopBarLeading>
        <TopBarActions className={VIEWER_HEADER_ACTIONS} ref={headerActionsRef}>
          {isPhone ? (
            // In the phone top bar its buttons are 44px touch targets; the
            // installed app inks them in the foreground with a larger glyph.
            <ControlScaleScope
              scale={isStandaloneDisplay ? "headerStandalone" : "headerPhone"}
              glyph={isStandaloneDisplay ? chromeGlyph.standalone : null}
            >
              {actions}
            </ControlScaleScope>
          ) : (
            actions
          )}
        </TopBarActions>
      </TopBar>
    </ControlScaleScope>
  );

  // Phones: the whole header rides in the top bar's right slot (the
  // title row is CSS-hidden there — the centered bar title replaces
  // it), giving one iOS-style nav bar instead of a second chrome row.
  const portalTarget = isPhone && headerActionsEl ? headerActionsEl : topbarEl;
  return (
    <>
      {portalTarget ? createPortal(header, portalTarget) : header}
      {isPhone && (
        <RenameDialog
          title={session.workspaceId ? "Rename workspace" : "Rename session"}
          draft={renameDraft}
          onDraftChange={onRenameDraftChange}
          onCommit={onCommitRename}
          onCancel={onCancelRename}
        />
      )}
    </>
  );
}

const styles = stylex.create({
  mark: { display: "flex", flexShrink: 0, alignItems: "center" },
  repoGlyph: { gap: space.s4 },
  fixed: { flexShrink: 0 },
  faint: { color: color.faint },
  attached: { fontSize: text.label, color: color.dim },
  crumbName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  crumbChevron: {
    marginInline: `-${space.s4}`,
    flexShrink: 0,
    rotate: "-90deg",
    color: color.faint,
  },
  pullIn: { marginInlineStart: `-${space.s4}` },
  agentMark: {
    marginLeft: `-${space.s4}`,
    display: "inline-flex",
    width: space.s24,
    height: space.s24,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.faint,
  },
  fixedButton: { flexShrink: 0 },
  controls: {
    marginLeft: `-${space.s4}`,
    display: "flex",
    flex: "none",
    alignItems: "center",
    gap: space.s2,
  },
  noFlex: { flex: "none" },
});
