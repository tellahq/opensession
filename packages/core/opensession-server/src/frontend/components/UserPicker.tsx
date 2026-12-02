import React, { useState, useEffect } from "react";
import { BrandMark } from "./BrandMark";
import { UserAvatar } from "./UserAvatar";
import { IconArrowUpRight, IconCopy } from "./icons";
import { BASE_PATH } from "../lib/base";
import { PRODUCT_NAME } from "../lib/brand";
import { ensurePeople, getPeople, usePeople } from "../lib/people";
import { effectiveTheme, onThemeChanged } from "../lib/theme";
import { Button } from "../ui/button";
import * as stylex from "@stylexjs/stylex";
import { auth as authGeometry, authCodeMarker } from "../lib/composer.stylex";
import { CopyCheck, useCopy } from "../ui/copy";
import { focusStyles } from "../ui/focus-styles";
import { Tooltip } from "../ui/tooltip";
import {
  color,
  corner,
  geometry,
  leading,
  media,
  motion,
  opacity,
  radius,
  shadow,
  space,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { ListRow } from "../ui/list-row";
import { InlineAlert } from "../ui/state";
import { PulseDot } from "../ui/status";
import { AUTH_STATUS_EVENT, authGatesOut } from "../lib/auth-ready";
import { errorMessage } from "../lib/error-message";
import { returnToPortalAfterSignIn } from "../lib/portal-return";

/**
 * Mutable compatibility view for older consumers. `usePeople()` owns the
 * roster and updates this array in place after GET /api/people resolves.
 */
export const TEAM: string[] = [];
// Rename shim: read the new key first, fall back to the legacy one (existing
// browsers + tooling that presets it stay signed in); writes go to the new key.
const styles = stylex.create({
  backdrop: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    userSelect: "none",
    backgroundColor: color.page,
    backgroundSize: "cover",
    backgroundPosition: "center",
  },
  /** Before sign-in there is no sidebar or header, so the desktop shell has
   *  none of the rows it normally makes draggable. The backdrop is the
   *  handle here; the card opts back out so its controls stay clickable.
   *  `app-region` only means something inside a window-controls overlay or
   *  the desktop shell, so it is set unconditionally. */
  scene: {
    position: "relative",
    display: "flex",
    height: authGeometry.screen,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    padding: space.s24,
    WebkitAppRegion: "drag",
    appRegion: "drag",
  },
  card: {
    position: "relative",
    width: authGeometry.cardWidth,
    maxWidth: "100%",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popupGlass,
    backdropFilter: authGeometry.blur,
    padding: { default: space.s32, [media.phone]: space.s24 },
    textAlign: "center",
    boxShadow: authGeometry.edge,
    WebkitAppRegion: "no-drag",
    appRegion: "no-drag",
  },
  /** Medium, not semibold: at 19px on the card's own paper the heavier step
   *  read as a slab rather than a heading. */
  title: {
    margin: 0,
    fontSize: text.sectionTitle,
    fontWeight: weight.title,
    color: color.fg,
  },
  mark: {
    display: "block",
    marginInline: "auto",
    marginBottom: space.s20,
    width: authGeometry.mark,
    height: authGeometry.mark,
  },
  /** An uploaded org icon is a full-bleed square, so it rounds the way it
   *  does in the OrganizationSwitcher. */
  markCustom: {
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    objectFit: "cover",
  },
  /** The margin is air before whatever follows; on the cards whose sentence
   *  IS the card (the expired notice) there is nothing following, and it
   *  would only land the card off-centre. */
  copy: {
    marginInline: "auto",
    marginTop: space.s8,
    marginBottom: { default: space.s24, ":last-child": 0 },
    maxWidth: authGeometry.measure,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.body,
    color: color.dim,
  },
  grid: { display: "grid", gap: space.s8 },
  /** One tile has no column to pair with: a half-width button floating in a
   *  card reads as a layout that lost its other half. */
  gridPair: {
    gridTemplateColumns: {
      default: authGeometry.twoColumns,
      [media.phone]: authGeometry.oneColumn,
    },
  },
  gridOne: { gridTemplateColumns: authGeometry.oneColumn },
  /** The raised-control optics of Button's `default` variant, at tile
   *  proportions: a hairline is allowed here because the tile is a control,
   *  not a card (see src/frontend/AGENTS.md). */
  tile: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: geometry.hairline,
    borderColor: {
      default: color.line,
      ":hover": { default: null, [media.hover]: color.lineStrong },
    },
    backgroundColor: color.button,
    paddingInline: space.s12,
    paddingBlock: space.s16,
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
    boxShadow: shadow.xs,
    transitionProperty: "border-color, scale",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    scale: { default: null, ":active": motion.pressPlateScale },
  },
  full: { width: "100%" },
  flow: { display: "flex", flexDirection: "column", alignItems: "center" },
  strong: { fontWeight: weight.medium, color: color.fg },
  open: { display: "block", marginTop: space.s20, width: "100%" },
  waiting: {
    marginTop: space.s14,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    color: color.dim,
  },
  alert: { marginTop: space.s20, textAlign: "left" },
  /** The code is what this screen is for, so it gets a display step and a
   *  translucent paper block rather than the copy chip's control chrome. */
  code: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "none",
    backgroundColor: {
      default: tint.page85,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    paddingInline: space.s16,
    paddingBlock: space.s10,
    fontSize: text.pageTitle,
    fontWeight: weight.bold,
    color: color.fg,
    cursor: "pointer",
    transitionProperty: "background-color, scale",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    scale: { default: null, ":active": motion.pressPlateScale },
  },
  /** Cap-band centred against the copy glyph, as in ui/device-code. */
  codeText: {
    translate: geometry.opticalNudge,
    letterSpacing: geometry.codeTracking,
    marginRight: geometry.codeTrackingBack,
    textBox: "trim-both cap alphabetic",
  },
  codeGlyph: {
    transitionProperty: "opacity",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
    opacity: {
      default: opacity.glyphResting,
      [stylex.when.ancestor(":hover", authCodeMarker)]: {
        default: null,
        [media.hover]: opacity.glyphOnTone,
      },
    },
  },
});

/**
 * The device code at display size: `DeviceCode`'s copy behaviour on the
 * sign-in card's paper, in the app's sans at page-title size. A row button
 * rather than `DeviceCode` itself, whose control chrome would have to be
 * overridden property by property.
 */
function AuthCode({ code }: { code: string }) {
  const { copied, copy } = useCopy();
  const label = "Copy code";
  return (
    <Tooltip label={copied ? "Copied" : label}>
      <ListRow
        variant="bare"
        aria-label={`${label} ${code}`}
        onClick={() => copy(code, { toast: "Code copied" })}
        xstyle={[styles.code, focusStyles.ring, authCodeMarker]}
      >
        <span {...stylex.props(styles.codeText)}>{code}</span>
        <CopyCheck
          copied={copied}
          size={20}
          idle={<IconCopy size={20} {...stylex.props(styles.codeGlyph)} />}
        />
      </ListRow>
    </Tooltip>
  );
}

const KEY = "opensession-user";
const LEGACY_KEY = "backstage-user";
const CHANGE_EVENT = "opensession-user-changed";

function setStoredUser(val: string) {
  const changed = getCurrentUser() !== val;
  localStorage.setItem(KEY, val);
  // Auth verification commonly confirms the identity already restored from
  // localStorage. Do not make every per-user store hydrate again in that case.
  if (changed) window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function getCurrentUser(): string {
  return (
    localStorage.getItem(KEY) || localStorage.getItem(LEGACY_KEY) || "Anonymous"
  );
}

/** Switch the current user (used by the account menu's switcher). */
export function setCurrentUser(name: string) {
  setStoredUser(name);
}

/** Reactive current user — updates when the picker (or another tab) changes it. */
export function useCurrentUser(): string {
  const [user, setUser] = useState(() =>
    typeof localStorage === "undefined" ? "" : getCurrentUser(),
  );

  useEffect(() => {
    const handler = () => setUser(getCurrentUser());
    // Server-rendered component tests start without localStorage. Hydrate the
    // real browser identity as soon as the hook reaches the client.
    handler();
    window.addEventListener(CHANGE_EVENT, handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener(CHANGE_EVENT, handler);
      window.removeEventListener("storage", handler);
    };
  }, []);

  return user;
}

export interface AuthStatus {
  required: boolean;
  authenticated: boolean;
  /** The server's own name, answered pre-auth so the sign-in card can say
   *  whose server this is (every other source sits behind the gate). */
  organizationName?: string;
  /** The organization's configured icon, revisioned; null when the server
   *  still wears the bundled app mark. The image itself is served pre-auth
   *  as a static asset — only the URL needs this response to travel. */
  organizationIconUrl?: string | null;
  /** Signed out because GitHub permanently rejected this person's grant, not
   *  because they never signed in: `login` is still theirs, and the way back
   *  in is the same authorize. */
  reconnectRequired?: boolean;
  login?: string;
  name?: string;
  /** The viewer's role (server/roles.ts); null for a signed-in principal
   *  that is not on the roster, absent from a server that predates roles. */
  role?: "owner" | "admin" | "member" | null;
}

// Shared auth state: UserGate fetches /api/auth/status once on load; other
// components (Settings' account footer) read it reactively from here
// instead of re-fetching.
let authStatusCache: AuthStatus | null = null;

function setAuthStatusCache(status: AuthStatus) {
  authStatusCache = status;
  window.dispatchEvent(new Event(AUTH_STATUS_EVENT));
}

/** Publish an auth status discovered outside UserGate — the WebSocket layer
 *  learns the gate turned on (or that a fresh load landed on a gated instance)
 *  from a refused upgrade, and drives UserGate to the sign-in card through
 *  this, without a reload that would loop on the card's own refused socket. */
export function publishAuthStatus(status: AuthStatus): void {
  setAuthStatusCache(status);
}

/** Reactive sign-in state; null until /api/auth/status answers (or when the
 *  server predates it). `required && authenticated` ⇒ GitHub-verified user. */
export function useAuthStatus(): AuthStatus | null {
  const [status, setStatus] = useState(authStatusCache);
  useEffect(() => {
    const handler = () => setStatus(authStatusCache);
    window.addEventListener(AUTH_STATUS_EVENT, handler);
    return () => window.removeEventListener(AUTH_STATUS_EVENT, handler);
  }, []);
  return status;
}

/** Whether the viewer manages the organization: an Owner or an Admin, or
 *  anyone on a server that predates roles or has not answered yet. The
 *  server refuses a Member's admin-only change either way; this only
 *  decides what to show. */
export function useManagesOrganization(): boolean {
  const role = useAuthStatus()?.role;
  return role === undefined || role === "owner" || role === "admin";
}

/** Sign out of the GitHub web session and return to the sign-in screen. */
export async function signOut(): Promise<void> {
  await (async () => {
    await fetch(`${BASE_PATH}/api/auth/logout`, { method: "POST" });
  })().catch(async () => {});
  window.location.reload();
}

/**
 * The fixed light/dark artwork shared with marketing and onboarding. It is
 * vendored beside the app so the sign-in gate never depends on a public CDN.
 */
function AuthBackdrop() {
  const [theme, setTheme] = useState(effectiveTheme);
  useEffect(() => onThemeChanged(() => setTheme(effectiveTheme())), []);
  const name = theme === "dark" ? "onboarding-bg-dark" : "onboarding-bg";
  return (
    <div
      aria-hidden="true"
      {...stylex.props(styles.backdrop)}
      style={{ backgroundImage: `url(${BASE_PATH}/${name}.webp)` }}
    />
  );
}

/**
 * The shell every pre-app screen shares: sign-in, the local name picker, the
 * expired-session notice, the retry after a failed status check. They were
 * four hand-built boxes with their own paddings and inline styles, which is
 * why the first thing a new teammate saw looked like a different product from
 * the one behind it.
 *
 * One card, one corner, one width. Its `rounded-2xl` shape is a small step
 * softer than the standard container, and its shared popup glass lets the new
 * artwork read through without competing with the content. The popup token
 * becomes opaque when blur is unavailable or reduced transparency is enabled.
 *
 * Its edge still changes with the theme through `--auth-card-edge` (base.css):
 * light gets a restrained cast, while dark gets the hairline that holds the
 * translucent shape without muddying the backdrop.
 *
 * Every screen opens on the organization's own mark when one is configured,
 * else the product icon — the same one the loading splash shows (index.html),
 * so the app you are signing in to is what you land on. GitHub is the method,
 * and it is named on the button.
 */
function AuthCard({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div {...stylex.props(styles.scene)}>
      <AuthBackdrop />
      <div {...stylex.props(styles.card)}>
        <AuthMark />
        <h1 {...stylex.props(styles.title)}>{title}</h1>
        {children}
      </div>
    </div>
  );
}

/** The card's mark: the organization's configured icon when one exists (its
 *  URL arrives pre-auth on /api/auth/status), else the bundled app mark. A
 *  configured icon that fails to load falls back rather than leaving a hole. */
function AuthMark() {
  const fallback = `${BASE_PATH}/mac-app-icon.png?v=7`;
  const configured = useAuthStatus()?.organizationIconUrl || null;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const custom = configured !== null && configured !== failedSrc;
  const src = custom ? configured : fallback;
  return (
    <img
      src={src}
      alt=""
      width={56}
      height={56}
      // The bundled mark is drawn to the tile's edge; an uploaded org icon is
      // a full-bleed square (Settings → General crops it to one), so it rounds
      // like it does in the OrganizationSwitcher.
      {...stylex.props(styles.mark, custom && styles.markCustom)}
      onError={() => {
        if (custom) setFailedSrc(src);
      }}
    />
  );
}

/** The sentence under an AuthCard's title. */
function AuthCopy({ children }: { children: React.ReactNode }) {
  return <p {...stylex.props(styles.copy)}>{children}</p>;
}

/**
 * Identity gate. Default: the historical localStorage name picker. When
 * GitHub web sign-in is active on the server (config
 * integrations.github.userPrAuth), the picker is replaced by a real GitHub
 * sign-in (device flow → HttpOnly cookie) — the server then ignores
 * client-claimed names, so the localStorage value is display-only and is
 * synced to the verified identity here.
 */
export function UserGate({ children }: { children: React.ReactNode }) {
  const user = useCurrentUser();
  const roster = usePeople();
  TEAM.splice(0, TEAM.length, ...roster.map(({ name }) => name));
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [authFailed, setAuthFailed] = useState(false);
  const loadAuth = () => {
    setAuthFailed(false);
    fetch(`${BASE_PATH}/api/auth/status`)
      .then((r) => {
        if (!r.ok) throw new Error(`Authentication status failed: ${r.status}`);
        return r.json();
      })
      .then(async (body: AuthStatus | null) => {
        if (!body) throw new Error("Authentication status was empty");
        if (body.required && body.authenticated && body.name) {
          const user = body.name.split(" ")[0];
          setStoredUser(user);
          // Already signed in here: a Portal that redirected this browser
          // over only needed the cookie this origin holds.
          if (returnToPortalAfterSignIn()) return;
        } else if (!body.required && getCurrentUser() === "Anonymous") {
          // A fresh local instance has nobody to choose between. Wait for the
          // roster so a configured team still gets its picker, then enter an
          // empty or single-person instance directly into first-mile setup.
          await ensurePeople();
          const people = getPeople();
          if (people.length <= 1)
            setStoredUser(people[0]?.name ?? "Local User");
        }
        setAuth(body);
        // Publish readiness after localStorage carries the verified or local
        // name so deferred per-user stores hydrate the right account.
        setAuthStatusCache(body);
      })
      .catch(() => setAuthFailed(true));
  };

  useEffect(() => {
    loadAuth();
  }, []);

  // A refused WebSocket upgrade can reveal the gate is up before this
  // component's own status resolves (the optimistic paint below) or after it
  // resolved to no-gate (the gate was enabled under an open tab). Honor that
  // signal so the sign-in card, not a "reconnecting" overlay, stands in for a
  // browser the server will no longer accept.
  const liveAuth = useAuthStatus();
  const signedIn = (status: AuthStatus) => {
    if (returnToPortalAfterSignIn()) return;
    setAuth(status);
    setAuthStatusCache(status);
  };
  if (authGatesOut(liveAuth) && !(auth?.required && auth.authenticated)) {
    return (
      <GithubSignIn
        reconnect={liveAuth!.reconnectRequired === true}
        login={liveAuth!.login}
        onSignedIn={signedIn}
      />
    );
  }

  // Returning visitors already have a local identity. Let the app paint while
  // the server verifies its HttpOnly session, as it did before this check grew
  // a blocking loading screen. The server still enforces auth on every route.
  if (!auth && !authFailed && user !== "Anonymous") return <>{children}</>;

  if (!auth) {
    if (authFailed) {
      return (
        <AuthCard title="Couldn't check sign-in">
          <AuthCopy>
            The server didn't answer. It may still be starting up.
          </AuthCopy>
          <Button
            variant="primary"
            size="xl"
            xstyle={styles.full}
            onClick={loadAuth}
          >
            Try again
          </Button>
        </AuthCard>
      );
    }
    // The static launch splash stays visible while this returns nothing. Only
    // mount the sign-in scene once the server says it is actually needed.
    return null;
  }

  // GitHub sign-in is configured: it is the only way in, and the name picker
  // below is unreachable. The two are alternatives, never steps of one flow
  // (web-auth.ts: "Off (default): the UI keeps today's localStorage name
  // picker"), so nobody signing in with GitHub is ever asked to pick a name.
  if (auth?.required) {
    if (auth.authenticated) return <>{children}</>;
    return (
      <GithubSignIn
        reconnect={auth.reconnectRequired === true}
        login={auth.login}
        onSignedIn={signedIn}
      />
    );
  }

  if (user !== "Anonymous") return <>{children}</>;

  // No sign-in configured with more than one rostered person. Fresh and
  // single-person instances are assigned above and skip this choice entirely.
  return (
    <AuthCard title="Who are you?">
      <AuthCopy>
        Sign-in isn't set up here, so your name is only a label on your
        sessions.
      </AuthCopy>
      <div
        {...stylex.props(
          styles.grid,
          roster.length > 1 ? styles.gridPair : styles.gridOne,
        )}
      >
        {(roster.length ? roster.map(({ name }) => name) : ["Local User"]).map(
          (name) => (
            <ListRow
              variant="bare"
              key={name}
              xstyle={[styles.tile, focusStyles.ring]}
              onClick={() => setStoredUser(name)}
            >
              <UserAvatar name={name} size={36} />
              {roster.length ? name : "Continue locally"}
            </ListRow>
          ),
        )}
      </div>
    </AuthCard>
  );
}

/**
 * Sign in with GitHub's device flow: the code is entered on github.com in
 * whatever browser the person already trusts, and this screen waits.
 *
 * It is the only flow, deliberately. An authorization-code redirect has to
 * come back to the exact origin it left, and on the iOS PWA it returns into
 * Safari instead of the installed app, stranding the person one tab away from
 * the thing they were signing in to. Entering a code is one step longer and
 * lands everywhere.
 */
function GithubSignIn({
  reconnect = false,
  login,
  onSignedIn,
}: {
  /** The grant behind an existing session died; this is the same screen and
   *  the same flow, saying which of the two happened. */
  reconnect?: boolean;
  login?: string;
  onSignedIn: (status: AuthStatus) => void;
}) {
  const [flow, setFlow] = useState<{
    deviceCode: string;
    userCode: string;
    verificationUri: string;
    interval: number;
  } | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const serverName = useAuthStatus()?.organizationName || PRODUCT_NAME;

  // Poll GitHub (via the server) until the device code is authorized.
  useEffect(() => {
    if (!flow) return;
    let cancelled = false;
    let intervalMs = Math.max(flow.interval, 5) * 1000;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await (async () => {
        const res = await fetch(`${BASE_PATH}/api/auth/device/poll`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceCode: flow.deviceCode }),
        });
        const body = await res.json();
        if (cancelled) return;
        if (body.status === "ok") {
          if (body.name) setStoredUser(body.name.split(" ")[0]);
          onSignedIn({
            required: true,
            authenticated: true,
            login: body.login,
            name: body.name,
          });
          return;
        }
        if (body.status === "slow_down")
          intervalMs = Math.max(body.interval, 5) * 1000;
        if (body.status === "error" || body.error) {
          setError(body.error || "Sign-in failed");
          setFlow(null);
          return;
        }
      })().catch(async () => {});
      if (!cancelled) timer = setTimeout(tick, intervalMs);
    };
    timer = setTimeout(tick, intervalMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [flow, onSignedIn]);

  async function start() {
    setError(null);
    setStarting(true);
    await (async () => {
      const res = await fetch(`${BASE_PATH}/api/auth/device`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Failed: ${res.status}`);
      setFlow(body);
    })().catch(async (error) => {
      setError(errorMessage(error, "Failed to start sign-in"));
    });
    setStarting(false);
  }

  return (
    <AuthCard
      title={
        flow
          ? "Enter this code"
          : reconnect
            ? "Reconnect GitHub"
            : `Sign in to ${serverName}`
      }
    >
      {!flow ? (
        <>
          <AuthCopy>
            {reconnect ? (
              <>
                GitHub's authorization
                {login ? <> for @{login}</> : null} expired. Sign in again to
                continue.
              </>
            ) : (
              "Open Session is your team’s control room for coding agents. Sign in with GitHub so pull requests from your sessions are authored by you."
            )}
          </AuthCopy>
          <Button
            variant="primary"
            size="xl"
            xstyle={styles.full}
            icon={<BrandMark name="github" size={20} />}
            disabled={starting}
            onClick={() => void start()}
          >
            {starting
              ? "Starting…"
              : reconnect
                ? "Reconnect with GitHub"
                : "Continue with GitHub"}
          </Button>
        </>
      ) : (
        <div {...stylex.props(styles.flow)}>
          <AuthCopy>
            GitHub will ask for it at{" "}
            <span {...stylex.props(styles.strong)}>
              {flow.verificationUri.replace(/^https:\/\//, "")}
            </span>
            .
          </AuthCopy>
          <AuthCode code={flow.userCode} />
          <a
            href={flow.verificationUri}
            target="_blank"
            rel="noreferrer"
            {...stylex.props(styles.open)}
          >
            <Button
              variant="primary"
              size="xl"
              xstyle={styles.full}
              icon={<IconArrowUpRight size={20} />}
            >
              Open GitHub
            </Button>
          </a>
          <span {...stylex.props(styles.waiting)}>
            <PulseDot size={7} />
            Waiting for GitHub…
          </span>
        </div>
      )}
      {error && (
        <div {...stylex.props(styles.alert)}>
          <InlineAlert variant="error">{error}</InlineAlert>
        </div>
      )}
    </AuthCard>
  );
}
