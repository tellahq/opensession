import { use } from "react";
import { NavigationContext } from "../hooks/useNavigation";
import { isApple } from "../lib/platform";
import type { UnifiedSession } from "../lib/types";
import { useStagingDeploy } from "../hooks/useStagingDeploy";
import { stagingHref } from "../lib/preview-url";
import * as stylex from "@stylexjs/stylex";
import { markStyles } from "../lib/pr-tone-classes";
import { prScale } from "../lib/prs.stylex";
import { focusStyles } from "../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  motion,
  radius,
  space,
  stroke,
} from "../ui/tokens.stylex";
import { Tooltip } from "../ui/tooltip";
import { Button, type ButtonLayoutStyles } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { toast } from "../ui/toast";
import { CopyCheck, useCopy } from "../ui/copy";
import { ContextMenu, MENU_ICON, MenuLabel } from "../ui/menu";
import {
  IconArrowUpRight,
  IconCheck,
  IconCopy,
  IconGlobe,
  type IconSize,
} from "./icons";
import { useShortcutLabel } from "../hooks/useShortcutBindings";
import { useLinksInBrowserTab } from "../lib/links-in-browser-tab";

// The open-preview chord's handler lives in SessionViewer: this component
// mounts once per layout variant, so a listener here would register several
// times. All that happens here is advertising whatever it is bound to.

/**
 * Header link to the PR's preview environment (a per-branch deploy, e.g. a
 * Vercel preview) so a change can be tested on real infra in one click. The
 * URL comes from the PR details endpoint, which parses the deploy bot's
 * preview-table comment, so the link only appears when a deploy actually
 * exists for the PR (PRs that never deploy never get one). While the deploy is still building the link renders
 * dimmed; it flips live on the next poll.
 *
 * Before butler posts the comment at all there's still a window where we KNOW a
 * deploy is coming — the Vercel preview shows up as a pending StatusContext in
 * the PR checks first. In that window we render a shimmering placeholder globe
 * (no URL to click yet) so the staging affordance loads in lockstep with the
 * checks headline instead of popping in cold once the URL lands. The shimmer is
 * gated on a *pending deploy check* so it never appears on backend-only PRs
 * that will never deploy (they'd otherwise shimmer forever).
 */
export function StagingLink({
  session,
  variant,
  refreshTick,
  xstyle,
}: {
  session: UnifiedSession;
  /** "header" = a compact state-colored icon; "summary" = a mark in the
   *  header's workspace summary card. */
  variant: "header" | "summary";
  /** Bumped when GitHub reports PR/check/deployment activity for this session. */
  refreshTick?: number;
  /** Placement of the header globe in its row (the PR strip's nudge). */
  xstyle?: ButtonLayoutStyles;
}) {
  const { copied, copy } = useCopy();
  // Read up here with the other hooks, not beside the tooltip it feeds. Every
  // state below this line returns early, so a call further down runs on some
  // renders and not others: the render where the URL lands would add a hook the
  // previous render didn't have, and React tears the whole tree down over it.
  const openChord = useShortcutLabel("open-preview");
  // Optional so the link still renders (as a plain external link) outside
  // the app shell, e.g. in isolated component tests.
  // With "Open links in the Browser tab" off, there is no in-app tab to
  // open: every click is the anchor's own and lands in the browser.
  const shell = use(NavigationContext);
  const navigation = useLinksInBrowserTab() ? shell : null;

  // The link is the place to try the change: the PR's preview while it is
  // open, and after the merge until production carries it, then the
  // production site. Repos without deployment metadata return no staging URL.
  const { relevant, staging, deployPending, building, rebuilding } =
    useStagingDeploy(session, refreshTick);

  if (!relevant) return null;

  // No URL yet. If a deploy is on its way (pending check), hold the slot with a
  // shimmering globe so the affordance loads alongside the checks; otherwise
  // (backend-only PR, no deploy) render nothing.
  if (!staging) {
    if (!deployPending) return null;
    const shimmerGlobe = (size: IconSize) => (
      <span {...stylex.props(styles.globe, styles.shimmer)} aria-hidden="true">
        <IconGlobe size={size} />
      </span>
    );
    if (variant === "header") {
      return (
        <Tooltip
          label="Preview environment starting… the link appears once it's up"
          side="bottom"
          multiline
        >
          {/* `data-staging-icon` is a hook, not styling: PrStatusBar's strip
					    nudges this globe flush-left through it. */}
          <span
            data-staging-icon
            {...stylex.props(styles.pending, xstyle)}
            aria-disabled="true"
          >
            {shimmerGlobe(24)}
          </span>
        </Tooltip>
      );
    }
    return (
      <Tooltip
        label="Preview environment starting… the link appears once it's up"
        side="bottom"
        multiline
      >
        <span
          // PrStatusBar uses this marker to add breathing room only when
          // the preview mark is absent.
          data-summary-preview
          // Nothing to open yet, so the mark drops its pointer and its
          // plate rather than offering a target that does nothing.
          {...stylex.props(
            styles.summary,
            focusStyles.ring,
            styles.faint,
            markStyles.inert,
          )}
          aria-label="Preview environment starting"
        >
          {shimmerGlobe(20)}
        </span>
      </Tooltip>
    );
  }

  // A push mid-review kicks off a *new* Vercel preview, but butler's
  // preview-table comment still advertises the previous deploy as Ready — so
  // staging.status alone leaves the globe green while a rebuild is in flight.
  // The branch alias keeps serving the last Ready deploy until the new one
  // lands, so a rebuild only means "possibly one push behind", never a dead
  // link: keep it clickable, spin the globe, and say so in the tooltip. Only a
  // first deploy with nothing behind the alias yet gets a dead (swallowed)
  // click: before that the alias 404s. useStagingDeploy decides which.
  // Deep-link to the agent-flagged route (set_preview_path) so the button
  // opens the feature under test, not the app root.
  const href = stagingHref(staging, session.previewPath);

  // A plain click opens the preview in the workspace's in-app Preview tab, so
  // testing the change stays next to the session. ⌘/Ctrl-click, shift-click
  // and middle-click keep the anchor's native meaning and open it in the
  // browser. With "Open links in the Browser tab" off, `navigation` is null and
  // every click is the anchor's own. Copying lives in the right-click menu.
  const onClick = (e: React.MouseEvent) => {
    // Before the first deploy goes Ready the alias 404s, so swallow a plain
    // click — but never silently (an unexplained dead link reads as a bug).
    if (building) {
      e.preventDefault();
      toast(
        `Preview environment is ${staging.status.toLowerCase()}. The link goes live once the first deploy finishes.`,
      );
      return;
    }
    if (
      !navigation ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    )
      return;
    e.preventDefault();
    navigation.openStaging();
  };
  const browserHint = navigation
    ? `${isApple ? "⌘" : "Ctrl"}-click opens in browser`
    : "";

  // The globe carries a spinning ring while any deploy is in flight — first
  // build (link dead until it lands) and rebuild (link opens the previous
  // deploy) alike. After a copy from the right-click menu the globe morphs into
  // a drawing checkmark for a beat and then settles back.
  //
  // The glyph shows the deploy's state and nothing else. It used to repaint into
  // a chain link whenever ⌘ was held, which hid both the globe and its spinner
  // behind a transient keypress — and a macOS screenshot chord holds ⌘, so no
  // capture ever showed the real state.
  const spinning = building || rebuilding;
  const production = !!staging.production;
  const label = production ? "Production" : "Preview environment";
  const restingIcon = (size: IconSize) => <IconGlobe size={size} />;
  const globe = (size: IconSize) =>
    copied ? (
      <CopyCheck copied size={size} idle={restingIcon(size)} />
    ) : (
      <span {...stylex.props(styles.globe)}>
        {spinning && (
          <span {...stylex.props(styles.ring)}>
            <Spinner size="lg" weight={1} track={false} />
          </span>
        )}
        {restingIcon(size)}
      </span>
    );

  /* The parenthetical is built from whatever hints this surface actually has:
	   the phone grid cell has no right-click, so it passes none and must not end
	   up with a dangling "( )". */
  const tooltip = (copyHint: string) => {
    const hints = [openChord, browserHint, copyHint].filter(Boolean).join("; ");
    const aside = hints ? ` (${hints})` : "";
    if (copied) return "Link copied";
    if (building)
      return `Preview environment ${staging.status.toLowerCase()}…${copyHint ? ` ${copyHint}` : ""}`;
    if (rebuilding)
      return `Redeploying for the latest push. Opens the previous deploy until it lands${aside}`;
    if (production) return `Deployed. Open it in production${aside}`;
    if (staging.awaitingProduction)
      return `Merged, not in production yet. Opens the preview environment until it is${aside}`;
    return `Open the preview environment to test this PR${aside}`;
  };

  /**
   * A left click opens the preview — that is the whole point of the control, so
   * nothing else competes for the click. Taking the link away is a right-click
   * menu, the same gesture the PR chip beside it already answers to, instead of
   * a modifier that only the tooltip could ever have told you about.
   */
  const withCopyMenu = (anchor: React.ReactElement) => (
    <ContextMenu.Root>
      {/* The anchor is the trigger, so the popup measures a real box. The
			    tooltip wraps the trigger and forwards its props to the same anchor. */}
      <Tooltip
        label={tooltip("right-click to copy the link")}
        side="bottom"
        multiline
      >
        <ContextMenu.Trigger render={anchor} />
      </Tooltip>
      <ContextMenu.Popup>
        <ContextMenu.Item
          render={
            <a
              href={href}
              target="_blank"
              rel="noopener"
              {...stylex.props(styles.plainLink)}
            />
          }
        >
          <IconArrowUpRight size={20} className={MENU_ICON} />
          <MenuLabel>Open in browser</MenuLabel>
        </ContextMenu.Item>
        {/* Keeps the popup open so the checkmark lands where it was clicked,
				    matching the PR menu's copy rows. */}
        <ContextMenu.Item closeOnClick={false} onClick={() => copy(href)}>
          {copied ? (
            <IconCheck size={20} {...stylex.props(styles.green)} />
          ) : (
            <IconCopy size={20} className={MENU_ICON} />
          )}
          <MenuLabel>{copied ? "Copied" : "Copy link"}</MenuLabel>
        </ContextMenu.Item>
      </ContextMenu.Popup>
    </ContextMenu.Root>
  );

  if (variant === "header") {
    // A ghost icon Button like its neighbours in the header; the globe
    // carries the deploy's state in its own ink: green once the preview is
    // up, amber while a deploy is in flight. It is a link, so it renders as
    // the anchor and keeps middle-click and the browser's own menu.
    return withCopyMenu(
      <Button
        variant="ghost"
        aria-label={label}
        // A hook, not styling: PrStatusBar's strip nudges this globe
        // flush-left through it.
        data-staging-icon
        xstyle={xstyle}
        // The globe glyph only fills ~60% of its box (thin circle in a 24
        // viewBox), so it still needs a hair more than the play/sidebar
        // icons to read at the same weight in the top bar.
        icon={
          <span
            {...stylex.props(
              styles.inline,
              spinning ? styles.yellow : styles.green,
            )}
          >
            {globe(24)}
          </span>
        }
        render={
          <a
            href={href}
            target="_blank"
            rel="noopener"
            onClick={onClick}
            aria-disabled={building || undefined}
          />
        }
      />,
    );
  }
  // The band is at the top of a floating card, so the tip hangs below it
  // rather than over the header the card came from.
  return withCopyMenu(
    <a
      href={href}
      target="_blank"
      rel="noopener"
      onClick={onClick}
      aria-disabled={building || undefined}
      data-summary-preview
      // The label the mark used to carry is now the tooltip's first line,
      // and the deploy's own state rides in there with it: an icon cannot
      // say "Redeploying" and the band has no room for a word that is only
      // true for a minute at a time.
      aria-label={label}
      {...stylex.props(
        styles.summary,
        focusStyles.ring,
        // Same three-state colouring as the header globe, because it is
        // the same control moved into the card: green once the preview is
        // up and testable, amber while a deploy is in flight. "Up" is the
        // state you act on here, so it is not the state that goes quiet.
        spinning ? styles.yellow : styles.green,
        building ? markStyles.inert : markStyles.live,
      )}
    >
      {globe(20)}
    </a>,
  );
}

/* Deploy is on its way but no preview URL is posted yet: the globe breathes
   in a muted tone to read as "loading" until the Building link takes over. */
const shimmer = stylex.keyframes({
  "0%, 100%": { opacity: 0.35 },
  "50%": { opacity: 0.85 },
});

const styles = stylex.create({
  /* The header globe's placeholder while a deploy is on its way: the same
     32px square as the Button the live link becomes, with nothing to press
     yet. */
  pending: {
    display: "inline-flex",
    width: controlHeight.md,
    height: controlHeight.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.transparent,
    backgroundColor: color.transparent,
    textDecorationLine: "none",
    cursor: "default",
    color: color.dim,
  },
  /* The summary card's preview mark. It leads the PR band's status row, at
     the far end from Merge, Push or Pull, so a 28px target never sits beside
     the one button that is hard to undo. It IS the target, so it is bigger
     than the card's 20px rail marks. It stays bare at rest so it belongs to
     the tinted band; its own ink supplies the hover and press washes.

     The 20px glyph sits inside the box, so the box takes another 4px off the
     headline to land a 14px gap between the globe and the words. */
  summary: {
    display: "grid",
    width: controlHeight.sm,
    height: controlHeight.sm,
    flexShrink: 0,
    placeItems: "center",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    textDecorationLine: "none",
    transitionProperty: "background-color, scale",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    marginRight: space.s4,
  },
  globe: {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  },
  shimmer: {
    animationName: shimmer,
    animationDuration: motion.pulse,
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  /* Spinning arc around the globe while the preview environment builds. It
     picks up the amber/green icon tone and sits just outside the thin globe
     circle at a hairline weight with no track, so it reads as a halo, not a
     second outline: the 20px spinner grown to 22px. */
  ring: {
    pointerEvents: "none",
    position: "absolute",
    top: "50%",
    left: "50%",
    display: "flex",
    translate: "-50% -50%",
    scale: prScale.ringScale,
    opacity: prScale.ringOpacity,
  },
  inline: { display: "inline-flex" },
  plainLink: { textDecorationLine: "none" },
  faint: { color: color.faint },
  green: { color: color.green },
  yellow: { color: color.yellow },
});
