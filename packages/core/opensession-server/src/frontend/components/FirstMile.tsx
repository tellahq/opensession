import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BASE_PATH } from "../lib/base";
import { PHONE_QUERY } from "../lib/breakpoints";
import { facepileAvatarStyle } from "../lib/presence";
import { DEFAULT_DOC_TITLE, PRODUCT_NAME } from "../lib/brand";
import { useSetupStatus } from "../hooks/useSetupStatus";
import { copyToClipboard } from "../lib/share-link";
import { effectiveTheme, onThemeChanged } from "../lib/theme";
import { Button } from "../ui/button";
import { focusStyles } from "../ui/focus-styles";
import { duration, ease } from "../ui/motion";
import { SettingCardSkeleton } from "../ui/settings";
import { ListRow } from "../ui/list-row";
import { LoadingState } from "../ui/state";
import { Dot } from "../ui/status";
import { sx } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  geometry,
  layer,
  leading,
  media,
  motion as motionTokens,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import { firstMile, firstMileStepMarker } from "../lib/onboarding.stylex";
import { BrandMark } from "./BrandTile";
import { GithubAccounts } from "./Connections";
import { RepoTile } from "./RepoTile";
import { GithubAuthCard } from "./SetupIntegrations";
import { ReposSection } from "./SetupRepos";
import { SetupRestart } from "./SetupRestart";
import { UserAvatar } from "./UserAvatar";
import { OrganizationProfileSection } from "./settings/GeneralPanel";
import { ProviderAccountsSection } from "./settings/ModelAccounts";
import { IconCheck, IconGlobe, IconLink } from "./icons";
import { githubAuthState, type SetupStatus } from "./setup-shared";
import { SettingsOnboarding } from "../ui/settings-onboarding";

interface FirstMileStep {
  id:
    | "welcome"
    | "github"
    | "github-account"
    | "organization"
    | "ai"
    | "repos"
    | "ready";
  label: string;
  title: string;
  description: string;
}

type FirstMileStepId = FirstMileStep["id"];

interface PanelSize {
  phase: "measuring" | "animating" | "settled";
  fromStep: FirstMileStepId;
  width: number;
  height: number;
  targetWidth: number;
  maxHeight: number;
  footerHeight: number;
}

const PANEL_MAX_WIDTH: Record<FirstMileStepId, number> = {
  welcome: 560,
  organization: 760,
  ai: 760,
  github: 760,
  "github-account": 760,
  repos: 760,
  ready: 920,
};

// Organization and model setup come first. GitHub App creation no longer
// depends on a public callback origin: the manifest returns its credentials to
// the private app, while Domains and public callbacks stay in Settings. Team
// members are not a step: they join through the invite link on the final page,
// so onboarding stays focused on the server itself.
const STEPS: FirstMileStep[] = [
  {
    id: "welcome",
    label: "Welcome",
    title: `Welcome to ${PRODUCT_NAME}`,
    description: "Set up this server before you start using Open Session.",
  },
  {
    id: "organization",
    label: "Organization",
    title: "Your organization",
    description:
      "Choose how your organization appears to your team in Open Session.",
  },
  {
    id: "ai",
    label: "Models",
    title: "Models",
    description:
      "Connect the AI subscriptions your team will use to run sessions.",
  },
  {
    id: "github",
    label: "GitHub",
    title: "Connect GitHub",
    description:
      "Connect a GitHub App so sessions can access repositories, push changes, and create and review pull requests.",
  },
  {
    id: "github-account",
    label: "Personal GitHub",
    title: "Sign in to GitHub",
    description:
      "Sign in so interactive sessions can open pull requests as you.",
  },
  {
    id: "repos",
    label: "Repositories",
    title: "Repositories",
    description: "Add the repositories you want sessions to work in.",
  },
  {
    id: "ready",
    label: "Ready",
    title: "You’re ready",
    description: "Review your setup before entering Open Session.",
  },
];

function initialFirstMileIndex(): number {
  if (typeof window === "undefined") return 0;
  const stored = window.sessionStorage.getItem("opensession:first-mile-step");
  window.sessionStorage.removeItem("opensession:first-mile-step");
  const requested =
    new URLSearchParams(window.location.search).get("step") || stored;
  if (!requested) return 0;
  const index = STEPS.findIndex((item) => item.id === requested);
  return index < 0 ? 0 : index;
}

/** The GitHub organization this instance is wired to, for the organization
 *  step's defaults. Reads the App's own owner first, then falls back to the
 *  org named in the App-create URL the wizard built. */
function connectedGithubOrganization(status: SetupStatus): string {
  if (status.github.appOrg) return status.github.appOrg;
  try {
    const match = new URL(status.github.appCreateUrl).pathname.match(
      /^\/organizations\/([^/]+)/,
    );
    return match?.[1] ? decodeURIComponent(match[1]) : "";
  } catch {
    return "";
  }
}

function PreviewOverflow({
  count,
  transparent = false,
}: {
  count: number;
  transparent?: boolean;
}) {
  if (count <= 0) return null;
  return (
    <span
      {...stylex.props(
        styles.overflow,
        styles.overlap,
        transparent ? styles.overflowClear : styles.overflowPlate,
      )}
    >
      +{count}
    </span>
  );
}

function FirstMileSummary({
  status,
  onSelect,
  inviteCopied,
  onCopyInviteLink,
}: {
  status: SetupStatus;
  onSelect: (step: FirstMileStep["id"]) => void;
  inviteCopied: boolean;
  onCopyInviteLink: () => void;
}) {
  const github = githubAuthState(status.github);
  let serverHost = status.publicBaseUrl;
  try {
    serverHost = new URL(status.publicBaseUrl).host;
  } catch {}
  let githubOrganization = status.github.appOrg || "";
  if (!githubOrganization) {
    try {
      const match = new URL(status.github.appCreateUrl).pathname.match(
        /^\/organizations\/([^/]+)/,
      );
      githubOrganization = match?.[1] ? decodeURIComponent(match[1]) : "";
    } catch {}
  }
  const accountCount =
    status.engine.claudeAccounts +
    status.engine.codexAccounts +
    status.engine.xaiAccounts;
  const accounts = [
    ...Array.from({ length: status.engine.claudeAccounts }, () => ({
      label: "Claude subscription",
      provider: "claude" as const,
    })),
    ...Array.from({ length: status.engine.codexAccounts }, () => ({
      label: "OpenAI subscription",
      provider: "codex" as const,
    })),
    ...Array.from({ length: status.engine.xaiAccounts }, () => ({
      label: "SuperGrok subscription",
      provider: "xai" as const,
    })),
  ];
  const tiles = [
    {
      title: "Server",
      step: null,
      ready: true,
      label: "Online",
      preview: (
        <div {...stylex.props(styles.chip)}>
          <span {...stylex.props(styles.chipGlyph, styles.chipGlyphPlate)}>
            <IconGlobe size={20} />
          </span>
          <span {...stylex.props(styles.truncate)}>{serverHost}</span>
        </div>
      ),
    },
    {
      title: "GitHub",
      step: "github" as const,
      ready: github.tone === "on",
      label: github.label,
      preview: (
        <div {...stylex.props(styles.chip)}>
          {githubOrganization ? (
            <span {...stylex.props(styles.orgAvatar)}>
              <UserAvatar
                name={githubOrganization}
                login={githubOrganization}
                size={24}
                style={CIRCLE}
              />
              <span {...stylex.props(styles.orgBadge)}>
                <BrandMark name="github" size={7} />
              </span>
            </span>
          ) : (
            <span {...stylex.props(styles.chipGlyph, styles.chipGlyphInk)}>
              <BrandMark name="github" size={15} />
            </span>
          )}
          <span {...stylex.props(styles.truncate)}>
            {githubOrganization || "GitHub"}
          </span>
        </div>
      ),
    },
    {
      title: "AI subscriptions",
      step: "ai" as const,
      ready: status.engine.ready,
      label: `${accountCount} ${accountCount === 1 ? "account" : "accounts"} connected`,
      preview: (
        <div {...stylex.props(styles.pile)}>
          {accounts.slice(0, 4).map((account, index) => (
            <span
              key={`${account.provider}-${index}`}
              title={account.label}
              {...stylex.props(styles.provider, index > 0 && styles.overlap)}
            >
              <BrandMark name={account.provider} size={15} />
            </span>
          ))}
          <PreviewOverflow count={accounts.length - 4} />
        </div>
      ),
    },
    {
      title: "Repositories",
      step: "repos" as const,
      ready: status.repos.length > 0,
      label:
        status.repos.length > 0 ? `${status.repos.length} added` : "None added",
      preview: (
        <div {...stylex.props(styles.pile)}>
          {status.repos.slice(0, 4).map((repo, index) => (
            <span
              key={repo.id}
              title={repo.label}
              {...stylex.props(styles.repo, index > 0 && styles.overlap)}
            >
              <RepoTile
                name={repo.id}
                size={28}
                className={stylex.props(styles.repoRing).className}
              />
            </span>
          ))}
          <PreviewOverflow count={status.repos.length - 4} />
        </div>
      ),
    },
    {
      title: "Members",
      step: null,
      ready: status.team.count > 0,
      copyInvite: true,
      label:
        status.team.count === 1 ? "1 member" : `${status.team.count} members`,
      preview: (
        <div {...stylex.props(styles.pile)}>
          {status.team.names.slice(0, 4).map((name, index, shown) => (
            <UserAvatar
              key={name}
              name={name}
              size={28}
              xstyle={index > 0 && styles.overlap}
              style={facepileAvatarStyle(
                index,
                shown.length,
                "var(--popup-surface)",
              )}
            />
          ))}
          <PreviewOverflow count={status.team.count - 4} transparent />
        </div>
      ),
    },
  ];

  return (
    <div {...stylex.props(styles.tiles)}>
      {tiles.map((tile) => {
        const tileProps = stylex.props(
          styles.tile,
          tile.step && [styles.tileAction, focusStyles.ring],
        );
        const content = (
          <>
            <div {...stylex.props(styles.tileHead)}>
              <div {...stylex.props(styles.shrinkable)}>{tile.preview}</div>
              <div
                {...stylex.props(
                  styles.tileState,
                  tile.ready ? styles.tileReady : styles.tilePending,
                )}
              >
                {tile.ready ? <IconCheck size={20} /> : <Dot tone="current" />}
              </div>
            </div>
            <div {...stylex.props(styles.shrinkable)}>
              {"copyInvite" in tile && (
                <Button
                  variant="soft"
                  onClick={onCopyInviteLink}
                  icon={
                    inviteCopied ? (
                      <IconCheck size={20} />
                    ) : (
                      <IconLink size={20} />
                    )
                  }
                  xstyle={styles.invite}
                >
                  {inviteCopied ? "Invite link copied" : "Copy invite link"}
                </Button>
              )}
              <div {...stylex.props(styles.tileTitle)}>{tile.title}</div>
              <div {...stylex.props(styles.tileLabel)}>{tile.label}</div>
            </div>
          </>
        );
        return tile.step ? (
          <ListRow
            variant="bare"
            key={tile.title}
            onClick={() => onSelect(tile.step)}
            aria-label={`Edit ${tile.title}`}
            {...tileProps}
          >
            {content}
          </ListRow>
        ) : (
          <div key={tile.title} {...tileProps}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

export function FirstMile({ onDone }: { onDone: () => Promise<void> }) {
  const setup = useSetupStatus();
  const { status, failed, refetch } = setup;
  const [index, setIndex] = useState(initialFirstMileIndex);
  const [contentVisible, setContentVisible] = useState(true);
  const [navigationVisible, setNavigationVisible] = useState(true);
  const [panelVisible, setPanelVisible] = useState(true);
  const [crossfade, setCrossfade] = useState<{
    target: number;
    phase: "out" | "in";
  } | null>(null);
  const [panelSize, setPanelSize] = useState<PanelSize | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [personalGithubVisited, setPersonalGithubVisited] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [theme, setTheme] = useState(effectiveTheme);
  const rootRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const panelBodyRef = useRef<HTMLDivElement>(null);
  const panelHeaderRef = useRef<HTMLElement>(null);
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const panelScrollContentRef = useRef<HTMLDivElement>(null);
  const panelFooterRef = useRef<HTMLElement>(null);
  const panelResizeFrameRef = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const reducedMotion = useReducedMotion();
  const steps = STEPS;
  const step = steps[index]!;
  const githubIndex = steps.findIndex((item) => item.id === "github");
  const personalGithubIndex = steps.findIndex(
    (item) => item.id === "github-account",
  );
  const repositoriesIndex = steps.findIndex((item) => item.id === "repos");

  useEffect(() => {
    document.title = `Welcome to ${PRODUCT_NAME}`;
    return () => {
      document.title = DEFAULT_DOC_TITLE;
    };
  }, []);

  useEffect(() => onThemeChanged(() => setTheme(effectiveTheme())), []);

  useEffect(() => {
    const releaseSize = () => {
      window.cancelAnimationFrame(panelResizeFrameRef.current);
      setPanelSize(null);
      setContentVisible(true);
      setNavigationVisible(true);
    };
    window.addEventListener("resize", releaseSize);
    return () => {
      window.cancelAnimationFrame(panelResizeFrameRef.current);
      window.removeEventListener("resize", releaseSize);
    };
  }, []);

  useEffect(() => {
    if (contentVisible && index > 0) {
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [contentVisible, index]);

  // The next step mounts invisibly at its final width while the shell keeps
  // the previous step's exact dimensions. Once that layout has settled, the
  // shell receives one width/height target and animates to it. Keeping the
  // settled pixel size for the rest of the step means a late async row can
  // become scrollable, but cannot make the dialog jump a second time.
  useEffect(() => {
    if (panelSize?.phase !== "measuring") return;
    const body = panelBodyRef.current;
    if (!body) {
      setContentVisible(true);
      setNavigationVisible(true);
      setPanelSize(null);
      return;
    }

    let done = false;
    let quietTimer = 0;
    const started = performance.now();
    const unknownContentPending = () =>
      Array.from(body.querySelectorAll('[role="status"]')).some(
        (node) => !node.hasAttribute("aria-label"),
      );
    const finishMeasurement = () => {
      if (done) return;
      done = true;
      window.clearTimeout(quietTimer);
      const footerHeight =
        panelFooterRef.current?.getBoundingClientRect().height ?? 0;
      const targetHeight = Math.min(
        panelSize.maxHeight,
        Math.ceil(body.getBoundingClientRect().height + footerHeight),
      );
      setPanelSize((current) =>
        current?.phase === "measuring"
          ? {
              ...current,
              phase: reducedMotion ? "settled" : "animating",
              width: current.targetWidth,
              height: targetHeight,
            }
          : current,
      );
      setContentVisible(true);
      setNavigationVisible(true);
    };
    const scheduleMeasurement = () => {
      window.clearTimeout(quietTimer);
      quietTimer = window.setTimeout(() => {
        // Loading marks without a reserved shape get a short chance to resolve.
        // Skeletons carry aria-label and already describe their final geometry.
        if (unknownContentPending() && performance.now() - started < 700)
          return;
        finishMeasurement();
      }, 100);
    };
    const observer = new ResizeObserver(scheduleMeasurement);
    observer.observe(body);
    const mutations = new MutationObserver(scheduleMeasurement);
    mutations.observe(body, { childList: true, subtree: true });
    const deadline = window.setTimeout(finishMeasurement, 700);
    scheduleMeasurement();

    return () => {
      done = true;
      window.clearTimeout(quietTimer);
      window.clearTimeout(deadline);
      observer.disconnect();
      mutations.disconnect();
    };
  }, [panelSize?.phase, panelSize?.maxHeight, reducedMotion]);

  useEffect(() => {
    if (panelSize?.phase !== "animating") return;
    const timer = window.setTimeout(() => {
      setPanelSize((current) =>
        current?.phase === "animating"
          ? { ...current, phase: "settled" }
          : current,
      );
    }, duration.large * 1000);
    return () => window.clearTimeout(timer);
  }, [panelSize?.phase]);

  function resizePanelForContentChange() {
    const panel = panelRef.current;
    const root = rootRef.current;
    const progress = progressRef.current;
    const header = panelHeaderRef.current;
    const scroll = panelScrollRef.current;
    const scrollContent = panelScrollContentRef.current;
    const footer = panelFooterRef.current;
    if (
      !panel ||
      !root ||
      !progress ||
      !header ||
      !scroll ||
      !scrollContent ||
      !footer ||
      window.matchMedia(PHONE_QUERY).matches ||
      crossfade ||
      panelSize?.phase === "measuring"
    )
      return;

    const panelRect = panel.getBoundingClientRect();
    const rootStyle = window.getComputedStyle(root);
    const maxHeight =
      root.clientHeight -
      parseFloat(rootStyle.paddingTop) -
      parseFloat(rootStyle.paddingBottom) -
      progress.getBoundingClientRect().height -
      (parseFloat(rootStyle.rowGap) || 0);
    const footerHeight = footer.getBoundingClientRect().height;
    setPanelSize({
      phase: "settled",
      fromStep: step.id,
      width: panelRect.width,
      height: panelRect.height,
      targetWidth: panelRect.width,
      maxHeight,
      footerHeight,
    });
    window.cancelAnimationFrame(panelResizeFrameRef.current);
    panelResizeFrameRef.current = window.requestAnimationFrame(() => {
      const scrollStyle = window.getComputedStyle(scroll);
      const contentHeight =
        parseFloat(scrollStyle.paddingTop) +
        scrollContent.getBoundingClientRect().height +
        parseFloat(scrollStyle.paddingBottom);
      const targetHeight = Math.min(
        maxHeight,
        Math.ceil(
          header.getBoundingClientRect().height + contentHeight + footerHeight,
        ),
      );
      setPanelSize((current) =>
        current?.phase === "settled" && current.fromStep === step.id
          ? {
              ...current,
              phase: reducedMotion ? "settled" : "animating",
              height: targetHeight,
            }
          : current,
      );
    });
  }

  function goTo(next: number) {
    const nextIndex = Math.min(Math.max(next, 0), steps.length - 1);
    if (
      nextIndex === index ||
      crossfade ||
      panelSize?.phase === "measuring" ||
      panelSize?.phase === "animating"
    )
      return;
    const nextStep = steps[nextIndex]!;
    const readyCrossfade =
      (step.id === "repos" && nextStep.id === "ready") ||
      (step.id === "ready" && nextStep.id === "repos");
    if (readyCrossfade) {
      setCrossfade({ target: nextIndex, phase: "out" });
      setPanelVisible(false);
      void refetch();
      return;
    }

    const panel = panelRef.current;
    const root = rootRef.current;
    const progress = progressRef.current;
    const phone = window.matchMedia(PHONE_QUERY).matches;
    if (!panel || !root || !progress || phone) {
      setPanelSize(null);
      setIndex(nextIndex);
      void refetch();
      return;
    }

    const panelRect = panel.getBoundingClientRect();
    const rootStyle = window.getComputedStyle(root);
    const horizontalPadding =
      parseFloat(rootStyle.paddingLeft) + parseFloat(rootStyle.paddingRight);
    const verticalPadding =
      parseFloat(rootStyle.paddingTop) + parseFloat(rootStyle.paddingBottom);
    const rowGap = parseFloat(rootStyle.rowGap) || 0;
    setPanelSize({
      phase: "measuring",
      fromStep: step.id,
      width: panelRect.width,
      height: panelRect.height,
      targetWidth: Math.min(
        PANEL_MAX_WIDTH[nextStep.id],
        root.clientWidth - horizontalPadding,
      ),
      maxHeight:
        root.clientHeight -
        verticalPadding -
        progress.getBoundingClientRect().height -
        rowGap,
      footerHeight: panelFooterRef.current?.getBoundingClientRect().height ?? 0,
    });
    setContentVisible(false);
    setIndex(nextIndex);
    void refetch();
  }

  function finishPanelCrossfade() {
    if (!crossfade) return;
    if (crossfade.phase === "out") {
      setIndex(crossfade.target);
      setPanelSize(null);
      setCrossfade({ ...crossfade, phase: "in" });
      setPanelVisible(true);
      return;
    }
    setCrossfade(null);
  }

  function openPersonalGithub() {
    setPersonalGithubVisited(true);
    void goTo(personalGithubIndex);
  }

  function goBack() {
    if (step.id === "repos") {
      void goTo(personalGithubVisited ? personalGithubIndex : githubIndex);
      return;
    }
    void goTo(index - 1);
  }

  function goForward() {
    if (step.id === "ready") {
      void finish();
      return;
    }
    if (step.id === "github") {
      setPersonalGithubVisited(false);
      void goTo(repositoriesIndex);
      return;
    }
    if (step.id === "github-account") {
      setPersonalGithubVisited(true);
      void goTo(repositoriesIndex);
      return;
    }
    void goTo(index + 1);
  }

  async function finish() {
    if (finishing) return;
    setNavigationVisible(false);
    setFinishing(true);
    await onDone();
    setFinishing(false);
    setNavigationVisible(true);
  }

  // The invite link is just this server's address: anyone on the network signs
  // in with GitHub, so there is nothing more to mint or provision.
  function copyInviteLink() {
    copyToClipboard(`${window.location.origin}${BASE_PATH}/`, () => {
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2000);
    });
  }

  const backdropName =
    theme === "dark" ? "onboarding-bg-dark" : "onboarding-bg";
  const nextLabel =
    index === 0
      ? "Set up server"
      : index === steps.length - 1
        ? finishing
          ? "Finishing…"
          : null
        : index === steps.length - 2
          ? "Review"
          : "Next";

  const panelTransitioning =
    !!crossfade ||
    panelSize?.phase === "measuring" ||
    panelSize?.phase === "animating";
  const surfaceStep =
    panelSize?.phase === "measuring" ? panelSize.fromStep : step.id;
  const edgeSurface = surfaceStep === "welcome" || surfaceStep === "ready";
  const stagedPanel =
    panelSize?.phase === "measuring" || panelSize?.phase === "animating";

  return (
    <div
      ref={rootRef}
      data-first-mile
      {...stylex.props(
        styles.root,
        // The vendored marketing artwork keeps first run independent of a CDN.
        styles.backdrop(`url(${BASE_PATH}/${backdropName}.webp)`),
      )}
    >
      <nav
        ref={progressRef}
        aria-label="Onboarding progress"
        // This top row doubles as the Electron window drag region; base.css
        // carves its step buttons back out so they remain clickable.
        {...sx(styles.progress, "wco-chrome")}
      >
        {steps.map((item, stepIndex) => (
          <ListRow
            variant="bare"
            key={item.id}
            disabled={panelTransitioning}
            onClick={() => {
              if (item.id === "github-account") setPersonalGithubVisited(true);
              goTo(stepIndex);
            }}
            aria-label={`${item.label}, step ${stepIndex + 1} of ${steps.length}`}
            aria-current={stepIndex === index ? "step" : undefined}
            {...stylex.props(
              styles.stepButton,
              focusStyles.ring,
              firstMileStepMarker,
            )}
          >
            <span
              aria-hidden="true"
              {...stylex.props(
                styles.stepDot,
                stepIndex === index
                  ? styles.stepCurrent
                  : stepIndex < index
                    ? styles.stepDone
                    : styles.stepAhead,
              )}
            />
          </ListRow>
        ))}
      </nav>

      {!status ? (
        <div {...stylex.props(styles.loading)}>
          <LoadingState>
            {failed ? "Couldn't load setup." : "Preparing your workspace…"}
          </LoadingState>
        </div>
      ) : (
        <motion.section
          ref={panelRef}
          initial={false}
          animate={{ opacity: panelVisible ? 1 : 0 }}
          transition={{ type: "tween", duration: duration.micro, ease }}
          onAnimationComplete={finishPanelCrossfade}
          className={
            stylex.props(
              styles.panel,
              panelSize
                ? styles.panelFree
                : step.id === "ready"
                  ? styles.panelWide
                  : step.id === "welcome"
                    ? styles.panelCard
                    : styles.panelNarrow,
              edgeSurface ? styles.panelClear : styles.panelGlass,
              panelSize?.phase === "animating" && styles.panelResizing,
            ).className
          }
          style={
            panelSize
              ? { width: panelSize.width, height: panelSize.height }
              : undefined
          }
        >
          <div
            ref={panelBodyRef}
            className={
              stylex.props(
                styles.body,
                stagedPanel ? styles.bodyStaged : styles.bodySettled,
              ).className
            }
            style={
              stagedPanel
                ? {
                    width: panelSize.targetWidth,
                    maxHeight: panelSize.maxHeight - panelSize.footerHeight,
                  }
                : undefined
            }
          >
            <div
              key={step.id}
              aria-hidden={!contentVisible}
              inert={!contentVisible}
              {...stylex.props(
                styles.step,
                !contentVisible && styles.stepHidden,
              )}
            >
              <header ref={panelHeaderRef} {...stylex.props(styles.header)}>
                {step.id === "welcome" && (
                  <img
                    src={`${BASE_PATH}/mac-app-icon.png`}
                    alt=""
                    {...stylex.props(styles.appIcon)}
                  />
                )}
                <h1
                  ref={headingRef}
                  tabIndex={index > 0 ? -1 : undefined}
                  {...stylex.props(styles.title)}
                >
                  {step.title}
                </h1>
              </header>

              <div
                ref={panelScrollRef}
                {...stylex.props(
                  styles.scroll,
                  step.id === "welcome"
                    ? styles.scrollWelcome
                    : styles.scrollBody,
                )}
              >
                {step.id !== "welcome" && (
                  <div
                    ref={panelScrollContentRef}
                    {...stylex.props(
                      styles.content,
                      step.id === "ready"
                        ? styles.contentWide
                        : styles.contentNarrow,
                    )}
                  >
                    {/* The settings sections hosted here are other
                        components'. The step promotes their titles, sizes
                        their fields and lays their plates flat onto its
                        panel; the personal account step keeps its card's
                        plate. */}
                    <SettingsOnboarding
                      value={step.id === "github-account" ? "plated" : "flat"}
                    >
                      {step.id === "github" && (
                        <GithubAuthCard
                          github={status.github}
                          onSaved={setup.applyGithub}
                          onboarding
                          onPersonalSignIn={openPersonalGithub}
                          onContentSizeChange={resizePanelForContentChange}
                        />
                      )}
                      {step.id === "github-account" && (
                        <div {...stylex.props(styles.account)}>
                          <GithubAccounts
                            personal
                            showHeading={false}
                            showHint={false}
                            cancelOutside
                            // Its card sits on a control's plate here.
                            cardAppearance="control"
                            onContentSizeChange={resizePanelForContentChange}
                            loadingFallback={
                              <SettingCardSkeleton
                                rows={1}
                                icon={30}
                                label="Loading GitHub account"
                                appearance="control"
                              />
                            }
                          />
                        </div>
                      )}
                      {step.id === "organization" && (
                        <OrganizationProfileSection
                          githubOrganization={connectedGithubOrganization(
                            status,
                          )}
                          onboarding
                        />
                      )}
                      {step.id === "ai" && (
                        <ProviderAccountsSection
                          onboarding
                          onChanged={refetch}
                        />
                      )}
                      {step.id === "repos" && (
                        <ReposSection
                          repos={status.repos}
                          onChanged={refetch}
                          compact
                          showLifecycleStatus={false}
                        />
                      )}
                      {step.id === "ready" && (
                        <FirstMileSummary
                          status={status}
                          onSelect={(stepId) =>
                            goTo(steps.findIndex((item) => item.id === stepId))
                          }
                          inviteCopied={inviteCopied}
                          onCopyInviteLink={copyInviteLink}
                        />
                      )}
                    </SettingsOnboarding>
                  </div>
                )}
              </div>
            </div>
          </div>

          <motion.footer
            ref={panelFooterRef}
            initial={false}
            animate={{ opacity: navigationVisible ? 1 : 0 }}
            transition={{ type: "tween", duration: duration.micro, ease }}
            aria-hidden={!navigationVisible}
            inert={!navigationVisible}
            className={
              stylex.props(styles.footer, !navigationVisible && styles.inert)
                .className
            }
          >
            <div
              {...stylex.props(
                styles.actions,
                index === 0 || step.id === "ready"
                  ? styles.actionsCentered
                  : styles.actionsSpread,
              )}
            >
              {index > 0 && step.id !== "ready" && (
                <Button variant="soft" size="lg" onClick={goBack}>
                  Back
                </Button>
              )}

              <Button
                variant="primary"
                size="lg"
                onClick={goForward}
                disabled={finishing}
              >
                {nextLabel ?? `Enter ${PRODUCT_NAME}`}
              </Button>
            </div>
          </motion.footer>
        </motion.section>
      )}

      <SetupRestart setup={setup} />
    </div>
  );
}

/** The GitHub organization's avatar, a true circle (UserAvatar takes no
 *  StyleX, and its own corner would win over a class). */
const CIRCLE = {
  borderRadius: radius.pill,
  ["cornerShape"]: "round",
};

const styles = stylex.create({
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  shrinkable: { minWidth: 0 },
  /** A facepile: each mark after the first tucks 8px under the one before. */
  pile: { display: "flex" },
  overlap: { marginInlineStart: firstMile.overlap },
  overflow: {
    display: "flex",
    width: geometry.popupRow,
    height: geometry.popupRow,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.dim,
  },
  overflowClear: {
    borderColor: color.transparent,
    backgroundColor: color.transparent,
  },
  overflowPlate: { borderColor: color.line, backgroundColor: tint.page85 },
  chip: {
    display: "flex",
    maxWidth: "100%",
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.pill,
    backgroundColor: tint.page65,
    paddingBlock: space.s4,
    paddingRight: space.s8,
    paddingLeft: space.s4,
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.fg,
  },
  chipGlyph: {
    display: "flex",
    width: space.s24,
    height: space.s24,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  chipGlyphPlate: { backgroundColor: tint.page85, color: color.dim },
  chipGlyphInk: { backgroundColor: color.fg, color: color.page },
  orgAvatar: {
    position: "relative",
    display: "flex",
    width: space.s24,
    height: space.s24,
    flexShrink: 0,
  },
  orgBadge: {
    position: "absolute",
    right: firstMile.badgeOffset,
    bottom: firstMile.badgeOffset,
    display: "flex",
    width: space.s12,
    height: space.s12,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: color.fg,
    color: color.page,
    boxShadow: firstMile.badgeRing,
  },
  provider: {
    display: "flex",
    width: geometry.popupRow,
    height: geometry.popupRow,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: tint.page85,
    color: color.fg,
  },
  repo: {
    display: "flex",
    width: geometry.popupRow,
    height: geometry.popupRow,
  },
  repoRing: { boxShadow: firstMile.repoRing },
  tiles: {
    display: "grid",
    justifyContent: "center",
    gap: { default: space.s16, [media.phone]: space.s12 },
    gridTemplateColumns: {
      default: null,
      [media.phone]: "repeat(2, minmax(0, 1fr))",
      [media.desktop]: firstMile.tileColumns,
    },
  },
  tile: {
    display: "flex",
    aspectRatio: "1 / 1",
    minWidth: 0,
    flexDirection: "column",
    justifyContent: "space-between",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    borderStyle: "none",
    backgroundColor: color.popupGlass,
    padding: { default: space.s20, [media.phone]: space.s14 },
    textAlign: "left",
    color: "inherit",
    boxShadow: shadow.sm,
    backdropFilter: firstMile.popupBlur,
    width: { default: null, [media.desktop]: firstMile.tile },
    height: { default: null, [media.desktop]: firstMile.tile },
  },
  tileAction: {
    cursor: "pointer",
    transitionProperty: "transform, filter",
    transitionTimingFunction: motionTokens.ease,
    transitionDuration: motionTokens.micro,
    filter: {
      default: null,
      ":hover": { default: null, [media.hover]: firstMile.hoverDim },
    },
    scale: {
      default: null,
      ":active": motionTokens.pressScale,
    },
  },
  tileHead: {
    display: "flex",
    minWidth: 0,
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: space.s8,
  },
  tileState: {
    display: "flex",
    width: controlHeight.md,
    height: controlHeight.md,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  tileReady: { backgroundColor: color.blue, color: color.onScrim },
  tilePending: { backgroundColor: tint.faint10, color: color.faint },
  invite: { marginBottom: space.s12, width: "100%" },
  tileTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  tileLabel: {
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.dim,
  },
  root: {
    position: "relative",
    display: "grid",
    height: geometry.fullHeight,
    width: "100%",
    gridTemplateRows: firstMile.rows,
    rowGap: { default: space.s12, [media.phone]: 0 },
    overflow: "hidden",
    backgroundColor: color.page,
    backgroundSize: "cover",
    backgroundPosition: "center",
    paddingInline: { default: space.s24, [media.phone]: 0 },
    paddingTop: { default: space.s24, [media.phone]: firstMile.phoneTop },
    paddingBottom: { default: space.s24, [media.phone]: 0 },
    color: color.fg,
  },
  backdrop: (image: string) => ({ backgroundImage: image }),
  /** The top row doubles as the Electron window drag region; base.css carves
   *  its step buttons back out so they remain clickable. */
  progress: {
    position: "relative",
    zIndex: layer.float,
    display: "flex",
    height: controlHeight.touch,
    flexShrink: 0,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  stepButton: {
    display: "flex",
    height: { default: controlHeight.xl, [media.phone]: controlHeight.touch },
    width: { default: controlHeight.md, [media.phone]: controlHeight.lg },
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "none",
    backgroundColor: color.transparent,
    padding: 0,
  },
  stepDot: {
    height: space.s8,
    borderRadius: radius.pill,
    transitionProperty: {
      default: "width, background-color, opacity",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motionTokens.ease,
    transitionDuration: motionTokens.standard,
  },
  stepCurrent: { width: space.s24, backgroundColor: color.fg },
  stepDone: {
    width: space.s8,
    backgroundColor: {
      default: tint.fg45,
      [stylex.when.ancestor(":hover", firstMileStepMarker)]: {
        default: null,
        [media.hover]: tint.fg65,
      },
    },
  },
  stepAhead: {
    width: space.s8,
    backgroundColor: {
      default: tint.faint35,
      [stylex.when.ancestor(":hover", firstMileStepMarker)]: {
        default: null,
        [media.hover]: tint.faint60,
      },
    },
  },
  loading: {
    display: "flex",
    minHeight: firstMile.loadingMinHeight,
    width: "100%",
    maxWidth: geometry.card,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    justifySelf: "center",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popupGlass,
    paddingInline: space.s32,
    paddingBlock: space.s48,
    boxShadow: shadow.ringLg,
    backdropFilter: firstMile.popupBlur,
    "--smooth-ring-color": color.dialogRing,
  },
  panel: {
    position: "relative",
    zIndex: layer.sticky,
    display: "flex",
    maxHeight: { default: "100%", [media.phone]: "none" },
    height: { default: null, [media.phone]: "100%" },
    width: "100%",
    flexDirection: "column",
    alignSelf: { default: "center", [media.phone]: "stretch" },
    justifySelf: "center",
    overflow: "hidden",
    borderRadius: { default: radius.xxl, [media.phone]: 0 },
    ["cornerShape"]: corner.squircle,
  },
  panelFree: { maxWidth: "none" },
  panelWide: {
    maxWidth: { default: geometry.pageWide, [media.phone]: "none" },
  },
  panelCard: { maxWidth: { default: geometry.card, [media.phone]: "none" } },
  panelNarrow: {
    maxWidth: { default: geometry.pageNarrow, [media.phone]: "none" },
  },
  panelClear: {
    backgroundColor: color.transparent,
    backdropFilter: "none",
    boxShadow: { default: null, [media.phone]: "none" },
  },
  panelGlass: {
    backgroundColor: color.popupGlass,
    boxShadow: { default: shadow.ringLg, [media.phone]: "none" },
    backdropFilter: firstMile.popupBlur,
    "--smooth-ring-color": color.dialogRing,
  },
  panelResizing: {
    transitionProperty: {
      default: "width, height",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motionTokens.ease,
    transitionDuration: motionTokens.long,
  },
  body: {
    display: "flex",
    maxHeight: "100%",
    minHeight: 0,
    flexDirection: "column",
  },
  /** The next step mounts at its final width, centred, while the shell keeps
   *  the previous step's size. */
  bodyStaged: {
    position: "absolute",
    top: 0,
    left: "50%",
    translate: "-50% 0",
  },
  bodySettled: { width: "100%", flex: 1 },
  step: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    transitionProperty: { default: "opacity", [media.reducedMotion]: "none" },
    transitionTimingFunction: motionTokens.ease,
    transitionDuration: motionTokens.micro,
  },
  stepHidden: { opacity: 0 },
  header: {
    flexShrink: 0,
    paddingInline: { default: space.s40, [media.phone]: space.s20 },
    paddingTop: { default: space.s40, [media.phone]: space.s24 },
    paddingBottom: space.s8,
    textAlign: "center",
  },
  appIcon: {
    marginInline: "auto",
    marginBottom: { default: space.s32, [media.phone]: space.s24 },
    width: geometry.stampTop,
    height: geometry.stampTop,
    filter: firstMile.iconShadow,
  },
  title: {
    margin: 0,
    fontSize: { default: text.pageTitle, [media.phone]: text.sectionTitle },
    lineHeight: leading.title,
    fontWeight: weight.title,
    letterSpacing: tracking.tight,
    textWrap: "balance",
    color: color.fg,
    outlineStyle: "none",
  },
  scroll: { minHeight: 0 },
  scrollWelcome: { height: space.s16, flexShrink: 0 },
  /** The step's body fades out under the footer. */
  scrollBody: {
    flex: 1,
    overflowY: "auto",
    overscrollBehavior: "contain",
    scrollbarWidth: "thin",
    maskImage: firstMile.scrollFade,
    WebkitMaskImage: firstMile.scrollFade,
    paddingInline: { default: space.s40, [media.phone]: space.s16 },
    paddingTop: { default: space.s20, [media.phone]: space.s16 },
    paddingBottom: space.s48,
  },
  content: { marginInline: "auto", width: "100%" },
  contentWide: { maxWidth: geometry.pageWide },
  contentNarrow: { maxWidth: geometry.pageNarrow },
  account: {
    width: "100%",
    paddingInline: { default: space.s32, [media.phone]: space.s20 },
  },
  footer: {
    position: "relative",
    zIndex: layer.float,
    marginTop: "auto",
    flexShrink: 0,
    paddingInline: { default: space.s24, [media.phone]: space.s12 },
    paddingTop: { default: space.s16, [media.phone]: space.s12 },
    paddingBottom: { default: space.s20, [media.phone]: firstMile.phoneBottom },
  },
  inert: { pointerEvents: "none" },
  actions: { display: "flex", alignItems: "center", gap: space.s12 },
  actionsCentered: { justifyContent: "center" },
  actionsSpread: { justifyContent: "space-between" },
});
