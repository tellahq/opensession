import { BASE_PATH } from "../lib/base";
import React from "react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import * as stylex from "@stylexjs/stylex";
import { onboardingText } from "../lib/onboarding.stylex";
import { focusStyles } from "../ui/focus-styles";
import { sx } from "../ui/sx";
import {
  color,
  corner,
  font,
  leading,
  media,
  motion,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { CopyCheck, useCopy } from "../ui/copy";
import { Input } from "../ui/input";
import { ListRow } from "../ui/list-row";
import { StatusChip } from "../ui/settings";
import { IconCopy } from "./icons";
import { z } from "zod";

// Shared vocabulary for the Settings → Setup page (Setup.tsx) and its section
// siblings (SetupTeam.tsx, SetupRepos.tsx): the /api/setup/* response shapes,
// the state chip, the inline mono tokens, and one fetch helper that unwraps
// the backend's `{error}` bodies.

export interface SetupEnvVar {
  name: string;
  required: boolean;
  description: string;
  present: boolean;
}

export interface SetupLink {
  label: string;
  url: string;
}

export interface SetupIntegration {
  id: string;
  label: string;
  doc: string;
  enabled: boolean;
  env: SetupEnvVar[];
  links: SetupLink[];
  missingRequired: string[];
}

export interface SetupGithub {
  userPrAuth: boolean;
  clientIdConfigured: boolean;
  clientSecretConfigured: boolean;
  mentionHandle: string;
  appCredentialConfigured: boolean;
  privateKeyConfigured: boolean;
  appSlug: string | null;
  installationOwner: string | null;
  appOrg?: string | null;
  appCreateUrl: string;
}

/** Whether a repo commits the lifecycle scripts that let sessions provision
 *  and boot it unattended (docs/repo-lifecycle.md). `dir` is the lifecycle
 *  directory (`.agents`), null when the repo doesn't commit one. */
export interface SetupRepoLifecycle {
  dir: string | null;
  setup: boolean;
  resume: boolean;
  portals: boolean;
}

export interface SetupRepo {
  id: string;
  label: string;
  path: string;
  defaultBranch: string;
  /** Where new code sessions run. Existing sessions keep their current checkout. */
  isolatedWorktrees: boolean;
  /** Sessions without a repository use it, so it can't be removed. Absent
   *  from servers that predate repository removal. */
  isDefault?: boolean;
  lifecycle: SetupRepoLifecycle;
}

/** Whether the instance can actually run an agent turn — the one thing the
 *  Getting-started checklist used to omit. Server-side: engine-status.ts. */
export interface SetupEngine {
  claudeBin: string | null;
  claudeAccounts: number;
  codexAccounts: number;
  xaiAccounts: number;
  defaultModel: string;
  provider?: "claude" | "codex" | "xai";
  ready: boolean;
  blocker: string | null;
  fix: string | null;
  /** The blocker is a PUT away, so the row can offer a button. */
  fixableInApp: boolean;
}

export interface SetupAccess {
  publicBaseUrl: string;
  port: number;
  tailnetIp: string | null;
  caddyInstalled: boolean;
}

export interface SetupStatus {
  /** Kept at the top level for tolerant native clients on the shared snapshot. */
  publicBaseUrl: string;
  access: SetupAccess;
  /** Fast configured value; live ingress health loads independently. */
  ingress?: { publicBaseUrl: string };
  repos: SetupRepo[];
  engine: SetupEngine;
  team: { count: number; names: string[] };
  github: SetupGithub;
  integrations: SetupIntegration[];
}

/** What a member may manage (server/roles.ts). */
export type MemberRole = "owner" | "admin" | "member";

export interface TeamMember {
  name: string;
  email?: string;
  github?: string;
  slackId?: string;
  aliases?: string[];
  role?: MemberRole;
}

export interface BrowseRepo {
  fullName: string;
  private: boolean;
  description?: string | null;
  defaultBranch?: string;
  registered: boolean;
}

/** Same-origin JSON fetch against the setup API: prefixes BASE_PATH, encodes
 * an optional `json` body, and surfaces the backend's `{error}` message (or a
 * plain status line) as a thrown Error. */
const setupErrorSchema = z.object({ error: z.string() });

export async function setupRequest<T = unknown>(
  path: string,
  init?: RequestInit & { json?: unknown },
): Promise<T> {
  const { json, ...rest } = init ?? {};
  const request: RequestInit = { ...rest };
  if (json !== undefined) {
    const headers = new Headers({ "Content-Type": "application/json" });
    new Headers(rest.headers).forEach((value, key) => headers.set(key, value));
    request.headers = headers;
    request.body = JSON.stringify(json);
  }
  const res = await fetch(`${BASE_PATH}${path}`, request);
  const body = await res.json().catch(() => null);
  const parsedError = setupErrorSchema.safeParse(body);
  if (!res.ok) {
    throw new Error(
      parsedError.success && parsedError.data.error
        ? parsedError.data.error
        : `Request failed (${res.status})`,
    );
  }
  return body;
}

export type ChipTone = "on" | "warn" | "off";

export interface ChipState {
  tone: ChipTone;
  label: string;
}

const CHIP_DOTS: Record<ChipTone, string> = {
  on: "var(--green)",
  warn: "var(--yellow)",
  off: "var(--text-faint)",
};

/** The chip's dot color on its own — the Setup wizard's step rail paints the
 *  same three states next to a step name rather than a chip label. */
export function chipDotColor(tone: ChipTone): string {
  return CHIP_DOTS[tone];
}

/** The Setup wizard's steps, in order. Lives here rather than in Setup.tsx so
 *  the checklist can offer a "jump to that step" without importing the wizard
 *  it is rendered by. */
export type SetupStepId =
  | "github"
  | "organization"
  | "models"
  | "repos"
  | "members"
  | "review";

export function integrationState(i: SetupIntegration): ChipState {
  if (i.enabled && i.missingRequired.length === 0)
    return { tone: "on", label: "On" };
  if (i.enabled)
    return { tone: "warn", label: "Enabled · missing credentials" };
  return { tone: "off", label: "Off" };
}

export function githubAuthState(g: SetupGithub): ChipState {
  if (!g.appCredentialConfigured)
    return { tone: "warn", label: "Missing App credential" };
  if (!g.appSlug) return { tone: "warn", label: "Missing App slug" };
  if (g.userPrAuth && !g.clientSecretConfigured)
    return { tone: "warn", label: "Missing client secret" };
  return { tone: "on", label: g.userPrAuth ? "GitHub" : "None" };
}

/** Does this repo carry what a session needs to prepare itself and expose
 *  its app? `.agents/portals.json` is the load-bearing half — without a
 *  declared Portal an agent has nothing to open and can't see its own UI
 *  change. `.agents/setup` alone still helps: workspaces provision, but
 *  nothing is exposed. Explained in docs/repo-lifecycle.md.
 *
 *  The chip label is the whole answer a row gives. A sentence under every
 *  repo restated the same mechanism once per row, so the footer says it once
 *  and the label carries the state. */
export function repoLifecycleState(repo: SetupRepo): ChipState {
  const { setup, portals } = repo.lifecycle;
  if (portals) return { tone: "on", label: setup ? "Ready" : "Portals only" };
  if (setup) return { tone: "warn", label: "Setup only" };
  return { tone: "off", label: "No Portals" };
}

export function StateChip({ tone, label }: { tone: ChipTone; label: string }) {
  return <StatusChip label={label} dot={CHIP_DOTS[tone]} />;
}

/** Inline monospace token — env var names, CLI commands, paths. Sits as a
 * well on the raised card surface so it reads as literal text to type. */
export function Code({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <code {...sx(styles.code, className)}>{children}</code>;
}

/** Deep links into the third-party tool where a credential is created. */
export function LinkChips({
  links,
  className,
}: {
  links: SetupLink[];
  className?: string;
}) {
  if (!links.length) return null;
  return (
    <div {...sx(styles.links, className)}>
      {links.map((link) => (
        <a
          key={link.url}
          href={link.url}
          target="_blank"
          rel="noreferrer"
          {...stylex.props(styles.link)}
        >
          {link.label}
          <span aria-hidden {...stylex.props(styles.faint)}>
            ↗
          </span>
        </a>
      ))}
    </div>
  );
}

/** A provider walkthrough: numbered, one shape everywhere. Both setup dialogs
 *  had grown their own version of this list, at different sizes and gaps. */
export function SetupSteps({ steps }: { steps: React.ReactNode[] }) {
  return (
    <ol {...stylex.props(styles.steps)}>
      {steps.map((step, index) => (
        <li key={index} {...stylex.props(styles.step)}>
          <span {...stylex.props(styles.stepNumber)}>{index + 1}</span>
          <span {...stylex.props(styles.stepBody)}>{step}</span>
        </li>
      ))}
    </ol>
  );
}

/** A labelled block inside a setup guide — the steps, the scopes, the notes. */
export function GuideBlock({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 {...stylex.props(styles.guideTitle)}>{title}</h3>
      <div {...stylex.props(styles.guideBody)}>{children}</div>
    </section>
  );
}

export interface SetupScopeGroup {
  label: string;
  items: string[];
}

/** One permission scope, as a token you can lift rather than one you have to
 *  pick out of a sentence. Copies itself and tints green for the beat after,
 *  which confirms without changing the chip's width. */
function ScopeChip({ value }: { value: string }) {
  const { copied, copy } = useCopy();
  return (
    <ListRow
      variant="bare"
      title="Copy"
      onClick={() => copy(value)}
      {...stylex.props(
        styles.scope,
        focusStyles.ring,
        copied && styles.scopeCopied,
      )}
    >
      {value}
    </ListRow>
  );
}

/**
 * The scopes a provider needs, grouped by what they buy.
 *
 * These were prose: seventeen bold runs inside four sentences, which a person
 * then had to transcribe one at a time into Slack's own form. Scopes are data,
 * so they read as data — and the whole set is one button away.
 */
export function ScopeGroups({ groups }: { groups: SetupScopeGroup[] }) {
  const all = groups.flatMap((group) => group.items);
  const { copied, copy } = useCopy();
  return (
    <div {...stylex.props(styles.scopeGroups)}>
      {groups.map((group) => (
        <div key={group.label}>
          <div {...stylex.props(styles.scopeLabel)}>{group.label}</div>
          <div {...stylex.props(styles.scopeRow)}>
            {group.items.map((item) => (
              <ScopeChip key={item} value={item} />
            ))}
          </div>
        </div>
      ))}
      <Button
        size="sm"
        xstyle={styles.alignStart}
        onClick={() =>
          copy(all.join(", "), { toast: `Copied ${all.length} scopes` })
        }
      >
        <CopyCheck copied={copied} size={14} idle={<IconCopy size={20} />} />
        {copied ? "Copied" : `Copy all ${all.length}`}
      </Button>
    </div>
  );
}

/**
 * A credential you paste once and never read back.
 *
 * Label, then what the value is, then the well — so the mono names line up in
 * a column you can scan against the provider's own docs. The state lives on
 * the right of the label row and says one thing at a time: a value that is
 * saved is not also "required", which is what made the old row show a yellow
 * warning next to a green tick on a field that was perfectly fine.
 */
export function SecretField({
  name,
  label,
  description,
  placeholder,
  present,
  required,
  cleared,
  value,
  disabled,
  type = "password",
  onChange,
  onToggleClear,
}: {
  /** The field's accessible name. `label` is what it looks like — often the
   *  same string in a mono well, which no screen reader should have to read
   *  out of an element. */
  name: string;
  label?: React.ReactNode;
  description?: React.ReactNode;
  /** Shown while the field is empty and nothing is stored — a format example
   *  ("Iv23li…") where the shape is the useful hint. */
  placeholder?: string;
  present: boolean;
  required?: boolean;
  cleared: boolean;
  value: string;
  disabled?: boolean;
  type?: "password" | "text";
  onChange: (value: string) => void;
  onToggleClear: () => void;
}) {
  return (
    <div {...stylex.props(styles.secret)}>
      <div {...stylex.props(styles.secretHead)}>
        <span {...stylex.props(styles.secretLabel)}>
          {/* A plain name takes the app's field-label treatment; a `label`
					    node (an env var in a mono well) carries its own. */}
          {label ?? <span {...stylex.props(styles.secretName)}>{name}</span>}
        </span>
        {cleared ? (
          <span {...stylex.props(styles.state, styles.stateClears)}>
            Clears on save
          </span>
        ) : present ? (
          <span {...stylex.props(styles.state, styles.stateSaved)}>Saved</span>
        ) : required ? (
          <Badge tone="warning">Required</Badge>
        ) : (
          <span {...stylex.props(styles.state, styles.faint)}>Optional</span>
        )}
        {present && (
          <Button
            variant="ghost"
            size="sm"
            xstyle={styles.clearButton}
            onClick={onToggleClear}
          >
            {cleared ? "Keep" : "Clear"}
          </Button>
        )}
      </div>
      {description && (
        <div {...stylex.props(styles.secretDescription)}>{description}</div>
      )}
      <Input
        type={type}
        // Mono for the value you paste, but not for the placeholder: every
        // placeholder here is a sentence, and a sentence set in mono reads
        // as a literal string to type rather than as a hint.
        className={stylex.props(styles.secretInput).className}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        placeholder={
          cleared
            ? "Will be unset when you save"
            : present
              ? "Leave blank to keep"
              : (placeholder ?? "Not set")
        }
        aria-label={name}
        required={required}
        autoComplete="new-password"
        autoCapitalize="none"
        spellCheck={false}
      />
    </div>
  );
}

/** The callback URL and similar values you paste elsewhere: mono well + the
 * house copy affordance (inline check swap + toast). */
export function CopyableCode({ value }: { value: string }) {
  const { copied, copy } = useCopy();
  return (
    <ListRow
      variant="bare"
      {...stylex.props(styles.copyable, focusStyles.ring)}
      onClick={() => copy(value, { toast: "Copied" })}
      title="Copy"
    >
      <span {...stylex.props(styles.copyableValue)}>{value}</span>
      <CopyCheck
        copied={copied}
        size={14}
        className={stylex.props(styles.copyGlyph).className}
        idle={<IconCopy size={20} />}
      />
    </ListRow>
  );
}

const hoverActive = {
  default: color.page,
  ":hover": { default: null, [media.hover]: color.active },
};
const colorTransition = {
  transitionProperty:
    "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
  transitionTimingFunction: motion.ease,
  transitionDuration: motion.micro,
};

const styles = stylex.create({
  /** Inline mono token: a well on the raised card surface. */
  code: {
    whiteSpace: "nowrap",
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.page,
    paddingInline: space.s6,
    paddingBlock: space.s2,
    fontFamily: font.mono,
    fontSize: onboardingText.code,
    color: color.fg,
  },
  links: {
    marginTop: space.s8,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s6,
  },
  link: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    backgroundColor: hoverActive,
    paddingInline: space.s8,
    paddingBlock: space.s4,
    fontSize: text.label,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    ...colorTransition,
  },
  faint: { color: color.faint },
  steps: {
    margin: 0,
    display: "flex",
    listStyleType: "none",
    flexDirection: "column",
    gap: space.s10,
    padding: 0,
  },
  step: {
    display: "flex",
    alignItems: "flex-start",
    gap: space.s10,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  /** The step's number: an 18px disc, nudged a hairline down to sit on the
   *  first line. */
  stepNumber: {
    marginTop: onboardingText.numberNudge,
    display: "flex",
    width: onboardingText.number,
    height: onboardingText.number,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: color.page,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  stepBody: { minWidth: 0, flex: 1 },
  guideTitle: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.faint,
  },
  guideBody: { marginTop: space.s8 },
  scope: {
    borderRadius: radius.sm,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s6,
    paddingBlock: space.s2,
    fontFamily: font.mono,
    fontSize: text.meta,
    backgroundColor: hoverActive,
    color: color.fg,
    ...colorTransition,
  },
  scopeCopied: { backgroundColor: color.greenSoft, color: color.green },
  scopeGroups: { display: "flex", flexDirection: "column", gap: space.s10 },
  scopeLabel: {
    marginBottom: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  scopeRow: { display: "flex", flexWrap: "wrap", gap: space.s4 },
  alignStart: { alignSelf: "flex-start" },
  secret: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s4,
  },
  secretHead: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  secretLabel: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  secretName: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  state: { flexShrink: 0, fontSize: text.meta, fontWeight: weight.regular },
  stateClears: { fontWeight: weight.medium, color: color.red },
  stateSaved: { color: color.green },
  clearButton: { marginBlock: onboardingText.bleed, flexShrink: 0 },
  secretDescription: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  /** Mono for the pasted value, not for the placeholder sentence. */
  secretInput: {
    marginTop: space.s2,
    fontFamily: { default: font.mono, "::placeholder": onboardingText.sans },
  },
  copyable: {
    display: "inline-flex",
    maxWidth: "100%",
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: hoverActive,
    paddingBlock: space.s2,
    paddingRight: space.s4,
    paddingLeft: space.s6,
    textAlign: "left",
    fontFamily: font.mono,
    fontSize: onboardingText.code,
    color: color.fg,
    ...colorTransition,
  },
  copyableValue: {
    minWidth: 0,
    overflowWrap: "anywhere",
    wordBreak: "break-all",
    whiteSpace: "normal",
  },
  copyGlyph: { flexShrink: 0, color: color.faint },
});
