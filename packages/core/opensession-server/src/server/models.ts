/**
 * Pi-only model catalog, labels, account-pool selection and fallback routing.
 * Native and provider/model ids are normalized to pi/<provider>/<model> at dispatch.
 */

import { readFile } from "fs/promises";
import { writeJsonAtomicAsync } from "./shared/atomic-write";
import {
  canonicalProviderPickerModelId,
  configuredCatalogModel,
  configuredPickerModels,
  modelProviders,
  waferModelEfforts,
  waferModelName,
  BRIDGE_PROVIDER_IDS,
  GLM_5_3_MODEL_ID,
  type ModelProviderConfig,
} from "./model-providers";
import { demoDatasetDir } from "./demo/account/dataset";
import { stateDir } from "./paths";
import { piEngineEnabled, piPickerModels } from "./pi-config";
import {
  hasXaiAccounts,
  xaiSubscriptionModelEfforts,
  xaiSubscriptionModelName,
  xaiSubscriptionPickerModels,
} from "./xai-accounts";
import { XAI_OAUTH_PROVIDER } from "./xai-provider-id";

// "claude" and "codex" are LEGACY provider tags: the CLI-era engines and the
// removed direct-SDK engines stored them on sessions (and readers still key
// engine-id slots on them), but routing never produces them anymore.
export type Provider = "claude" | "codex" | "pi";

/** Every engine id that can lead a model id, as a routing prefix — including
 *  the removed direct engines' claude/ and codex/, which legacy stored ids
 *  still carry. Keep this in step with the Provider union above: it is the
 *  single place the id grammar's engine axis is spelled out, so an engine
 *  prefix can't silently lose efforts, tiering or account-pool
 *  detection. */
const ENGINE_PREFIX_RE = /^(?:pi|claude|codex)\//;

/** `<engine>/<upstream vendor>/…` — captures the vendor segment of a routed
 *  id, whichever engine carries it. */
const ENGINE_UPSTREAM_RE = /^(?:pi|claude|codex)\/([^/]+)\//;

export interface ModelInfo {
  id: string;
  provider: Provider;
  label: string;
  aliases: string[];
}

export const SESSION_EFFORTS = [
  "none",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;
export type SessionEffort = (typeof SESSION_EFFORTS)[number];

const OPENAI_EFFORTS: SessionEffort[] = [
  "none",
  "low",
  "medium",
  "high",
  "xhigh",
];
// GPT-6.2 and GPT-6.3 Astra reject reasoning effort `none`.
const OPENAI_REASONING_EFFORTS: SessionEffort[] = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];
const CLAUDE_EFFORTS: SessionEffort[] = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

/** Pi variants exposed by the configured model. Keep this aligned with
 * `Pi models <provider> --verbose`; the selected value is sent verbatim
 * as the prompt's `variant`. */
export function modelEfforts(
  model: string,
  providers: Record<string, ModelProviderConfig> = modelProviders(),
): SessionEffort[] {
  // Every engine exposes the same variants as its Pi sibling: our
  // effort levels map 1:1 onto pi's ThinkingLevel (pi-runner.ts) and onto the
  // direct SDKs' reasoning levels.
  const rawId = model.replace(ENGINE_PREFIX_RE, "");
  const id = canonicalProviderPickerModelId(`pi/${rawId}`).slice("pi/".length);
  const slash = id.indexOf("/");
  const provider =
    slash === -1
      ? id.startsWith("claude-")
        ? "anthropic"
        : id.startsWith("gpt-")
          ? "openai"
          : ""
      : id.slice(0, slash);
  const slug = slash === -1 ? id : id.slice(slash + 1);

  if (
    provider === "openai" &&
    /^(?:gpt-6\.3-astra|gpt-6\.2-astra|gpt-6\.2-sol)$/.test(slug)
  )
    return OPENAI_REASONING_EFFORTS;
  if (
    provider === "openai" &&
    /^(?:gpt-6\.1-sol|gpt-6\.1-terra|gpt-6-sol|gpt-6-luna)$/.test(slug)
  )
    return [...OPENAI_EFFORTS, "max"];
  if (
    provider === "openai" &&
    (/^gpt-5\./.test(slug) || slug === "gpt-6-astra")
  )
    return OPENAI_EFFORTS;
  if (provider === "anthropic") {
    if (slug.startsWith("claude-haiku-4-5")) return ["high", "max"];
    if (/^claude-(?:fable|mythos|opus|sonnet|haiku)-/.test(slug))
      return CLAUDE_EFFORTS;
  }
  if (provider === "cerebras" && slug === "gpt-oss-120b")
    return ["low", "medium", "high"];
  if (provider === "openrouter" && slug === GLM_5_3_MODEL_ID)
    return ["low", "high", "max"];
  // Wafer's ladder is per model (its catalog owns the table) and doubles as
  // the thinking switch: Wafer serves every model with reasoning off until a
  // request carries an effort.
  if (provider === "wafer") {
    const efforts = waferModelEfforts(slug);
    if (efforts.length) return [...efforts];
  }
  if (provider === "meta" && slug === "muse-spark-1.1") return OPENAI_EFFORTS;
  // SuperGrok: the subscription catalog says which models take an effort.
  if (provider === XAI_OAUTH_PROVIDER) return xaiSubscriptionModelEfforts(slug);
  // An operator's catalog row names the levels its gateway accepts.
  const configured = provider
    ? configuredCatalogModel(provider, slug, providers)
    : null;
  if (configured?.efforts?.length) return [...configured.efforts];
  return [];
}

/** Preserve a supported selection, otherwise prefer High (the UI default). */
export function normalizeModelEffort(
  model: string,
  effort?: string | null,
): SessionEffort | undefined {
  const supported = modelEfforts(model);
  if (!supported.length) return undefined;
  const normalized = effort?.trim().toLowerCase() as SessionEffort | undefined;
  if (normalized && supported.includes(normalized)) return normalized;
  return supported.includes("high") ? "high" : supported[0];
}

/** Retired Claude slugs upgrade persisted sessions to the current release. */
const RETIRED_CLAUDE_REROUTE: Record<string, string> = {
  "claude-fable-5": "claude-fable-5-2",
  "claude-fable-5-1": "claude-fable-5-2",
  "claude-opus-5-5": "claude-opus-5-6",
  "claude-opus-5": "claude-opus-5-6",
  "claude-opus-4-8": "claude-opus-5-6",
  "claude-sonnet-5": "claude-sonnet-5-5",
  "claude-sonnet-4-6": "claude-sonnet-5-5",
  "claude-haiku-4-5": "claude-haiku-5-5",
};

function rerouteRetiredClaudeModel(model: string): string {
  const segments = model.split("/");
  const tail = segments.at(-1) || "";
  const replacement = RETIRED_CLAUDE_REROUTE[tail];
  if (!replacement) return model;
  segments[segments.length - 1] = replacement;
  return segments.join("/");
}

export const DEFAULT_BRIDGE_PICKER_MODELS = [
  "claude-fable-5-2",
  "claude-mythos-5-2",
  "claude-mythos-5-1",
  "claude-opus-5-6",
  "claude-sonnet-5-5",
  "claude-haiku-5-5",
  "gpt-6.3-astra",
  "gpt-6.2-astra",
  "gpt-6.2-sol",
  "gpt-6.1-terra",
  "gpt-6-luna",
] as const;

export const KNOWN_MODELS: ModelInfo[] = [
  {
    id: "claude-fable-5-2",
    provider: "claude",
    label: "Claude Fable 5.2",
    aliases: ["fable", "fable5.2"],
  },
  // Keep the old ids resolvable for persisted sessions. Dispatch upgrades them
  // to Fable 5.2 through RETIRED_CLAUDE_REROUTE.
  {
    id: "claude-fable-5-1",
    provider: "claude",
    label: "Claude Fable 5.1",
    aliases: ["fable5.1"],
  },
  {
    id: "claude-fable-5",
    provider: "claude",
    label: "Claude Fable 5",
    aliases: ["fable5"],
  },
  // Mythos is Fable for organizations verified through Anthropic's
  // verification programs. Both releases stay selectable.
  {
    id: "claude-mythos-5-2",
    provider: "claude",
    label: "Claude Mythos 5.2",
    aliases: ["mythos", "mythos5.2"],
  },
  {
    id: "claude-mythos-5-1",
    provider: "claude",
    label: "Claude Mythos 5.1",
    aliases: ["mythos5.1"],
  },
  {
    id: "claude-opus-5-6",
    provider: "claude",
    label: "Claude Opus 5.6",
    aliases: ["opus", "opus5.6"],
  },
  // Keep retired Opus ids for historical labels; dispatch upgrades them to
  // Opus 5.6 through RETIRED_CLAUDE_REROUTE.
  {
    id: "claude-opus-5-5",
    provider: "claude",
    label: "Claude Opus 5.5",
    aliases: ["opus5.5"],
  },
  {
    id: "claude-opus-5",
    provider: "claude",
    label: "Claude Opus 5",
    aliases: ["opus5"],
  },
  {
    id: "claude-opus-4-8",
    provider: "claude",
    label: "Claude Opus 4.8",
    aliases: ["opus4.8"],
  },
  {
    id: "claude-sonnet-5-5",
    provider: "claude",
    label: "Claude Sonnet 5.5",
    aliases: ["sonnet", "sonnet5.5"],
  },
  // Keep retired Sonnet ids for historical labels; dispatch upgrades them.
  {
    id: "claude-sonnet-5",
    provider: "claude",
    label: "Claude Sonnet 5",
    aliases: ["sonnet5"],
  },
  {
    id: "claude-sonnet-4-6",
    provider: "claude",
    label: "Claude Sonnet 4.6",
    aliases: ["sonnet4.6"],
  },
  {
    id: "claude-haiku-5-5",
    provider: "claude",
    label: "Claude Haiku 5.5",
    aliases: ["haiku", "haiku5.5"],
  },
  // Keep the retired Haiku id for historical labels; dispatch upgrades it.
  {
    id: "claude-haiku-4-5",
    provider: "claude",
    label: "Claude Haiku 4.5",
    aliases: ["haiku4.5"],
  },
  {
    id: "codex-best-available",
    provider: "codex",
    label: "Best available (Codex)",
    aliases: ["best", "best-available", "best-codex"],
  },
  {
    id: "gpt-6.3-astra",
    provider: "codex",
    label: "GPT-6.3 Astra",
    aliases: ["astra", "astra6.3", "gpt6"],
  },
  // Superseded by GPT-6.3 Astra but still selectable: GPT-6.3 Astra has no
  // Ultrafast tier, so Pro $500 logins keep GPT-6.2 Astra for it.
  {
    id: "gpt-6.2-astra",
    provider: "codex",
    label: "GPT-6.2 Astra",
    aliases: ["astra6.2"],
  },
  {
    id: "gpt-6.2-sol",
    provider: "codex",
    label: "GPT-6.2 Sol",
    aliases: ["sol", "sol6.2", "codex", "gpt"],
  },
  // Superseded by GPT-6.2 Astra and Sol. Kept resolvable for persisted
  // sessions; dispatch upgrades them through RETIRED_CODEX_REROUTE.
  {
    id: "gpt-6-astra",
    provider: "codex",
    label: "GPT-6 Astra",
    aliases: ["astra6"],
  },
  {
    id: "gpt-6.1-sol",
    provider: "codex",
    label: "GPT-6.1 Sol",
    aliases: ["sol6.1"],
  },
  {
    id: "gpt-6-sol",
    provider: "codex",
    label: "GPT-6 Sol",
    aliases: ["sol6"],
  },
  {
    id: "gpt-5.6-sol",
    provider: "codex",
    label: "GPT-5.6 Sol",
    aliases: ["sol5.6", "gpt5.6"],
  },
  {
    id: "gpt-6.1-terra",
    provider: "codex",
    label: "GPT-6.1 Terra",
    aliases: ["terra", "terra6.1"],
  },
  // Superseded by GPT-6.1 Terra. Kept resolvable for persisted sessions;
  // dispatch upgrades it through RETIRED_CODEX_REROUTE.
  {
    id: "gpt-5.6-terra",
    provider: "codex",
    label: "GPT-5.6 Terra",
    aliases: ["terra5.6"],
  },
  {
    id: "gpt-6-luna",
    provider: "codex",
    label: "GPT-6 Luna",
    aliases: ["luna", "luna6"],
  },
  {
    id: "gpt-5.6-luna",
    provider: "codex",
    label: "GPT-5.6 Luna",
    aliases: ["luna5.6"],
  },
  // Retired (operator decision: drop 5.5/5.4 and spark) but
  // kept resolvable for old sessions' labels/pricing — toPiModel
  // reroutes any dispatch of them to a current model (see RETIRED_CODEX_REROUTE
  // for why: 272k backend window − 128k output reservation leaves a 144k
  // input cap, which our ~125k fixed session payload turns into a
  // compact-every-turn loop).
  {
    id: "gpt-5.5",
    provider: "codex",
    label: "GPT-5.5 (Codex)",
    aliases: ["gpt5.5"],
  },
  {
    id: "gpt-5.4",
    provider: "codex",
    label: "GPT-5.4 (Codex)",
    aliases: ["gpt5.4"],
  },
  {
    id: "gpt-5.4-mini",
    provider: "codex",
    label: "GPT-5.4 mini (Codex)",
    aliases: ["mini"],
  },
  {
    id: "gpt-5.3-codex-spark",
    provider: "codex",
    label: "GPT-5.3 Codex Spark",
    aliases: ["spark"],
  },
];

/**
 * Retired picker presets (The Dial, The Orchestrator, and one-off combos)
 * bundled a model with an effort and companion agents. They are gone; stored
 * sessions that still carry one of these ids run on the model it led.
 */
const RETIRED_PRESET_MODELS: Record<string, string> = {
  "dial/ultra": "claude-fable-5-2",
  "dial/high": "gpt-6.2-sol",
  "dial/medium": "gpt-6.2-sol",
  "dial/low": "gpt-6-luna",
  "dial/opus-fable": "claude-opus-5-6",
  "orchestrator/fable": "claude-fable-5-2",
  "orchestrator/fable-sol": "claude-fable-5-2",
  "orchestrator/sol": "gpt-6.2-sol",
};

/** The model a retired preset id ran on, or undefined. Strips a leading
 *  engine prefix ("pi/dial/high"). */
export function retiredPresetModel(model?: string | null): string | undefined {
  const id = (model || "").trim().toLowerCase().replace(ENGINE_PREFIX_RE, "");
  return RETIRED_PRESET_MODELS[id];
}

/** Any other preset id is unresolvable: workspace ("Custom") presets named a
 *  lead model only the removed workspace preset store knew, and unknown Dial
 *  or Orchestrator ids never ran. Callers fall back to the default model. */
function isRetiredPresetId(model: string): boolean {
  return /^(?:pi\/)?(?:workspace-preset|dial|orchestrator)\//.test(
    model.trim().toLowerCase(),
  );
}

/** "claude-opus-4-8" → "Opus 4.8", "gpt-5.4-mini" → "GPT-5.4 mini". Fallback
 * prettifier for model slugs with no native registry entry to borrow from. */
function prettifyModelSlug(slug: string): string {
  if (slug === "gpt-oss-120b") return "GPT OSS 120B";
  if (slug === "gemma-4-31b") return "Gemma 4 31B";
  const glm = slug.match(/^(zai-)?glm-?(\d+(?:\.\d+)*)(?:-(.+))?$/i);
  if (glm) {
    const prefix = glm[1] ? "Z.ai " : "";
    const suffix = glm[3]
      ? ` ${glm[3]
          .split("-")
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(" ")}`
      : "";
    return `${prefix}GLM-${glm[2]}${suffix}`;
  }
  // Wafer's ids carry version and tier segments ("DeepSeek-V4-Flash-0731-Fast")
  // that the word/number split below mangles; its catalog names them.
  const wafer = waferModelName(slug);
  if (wafer) return wafer;
  if (slug.startsWith("gpt-")) {
    const m = slug.slice(4).match(/^(\d+(?:[.-]\d+)*)(?:-(.+))?$/);
    if (m) {
      const suffix = m[2]
        ?.replace(/-/g, " ")
        .replace(
          /^(sol|terra|luna)$/i,
          (name) => name.charAt(0).toUpperCase() + name.slice(1).toLowerCase(),
        );
      return `GPT-${m[1].replace(/-/g, ".")}${suffix ? ` ${suffix}` : ""}`;
    }
    return `GPT-${slug.slice(4)}`;
  }
  const words: string[] = [];
  const nums: string[] = [];
  for (const part of slug.replace(/^claude-/, "").split("-")) {
    if (/^\d/.test(part)) nums.push(part);
    else if (part) words.push(part.charAt(0).toUpperCase() + part.slice(1));
  }
  return [words.join(" "), nums.join(".")].filter(Boolean).join(" ") || slug;
}

/** Friendly model label for a Pi model id. The engine is now an
 * implementation detail, so names stay model-first in every picker. */
export function piModelLabel(
  id: string,
  providers: Record<string, ModelProviderConfig> = modelProviders(),
): string {
  const retired = retiredPresetModel(id);
  if (retired) return piModelLabel(retired, providers);
  const canonical = canonicalProviderPickerModelId(
    id.startsWith("pi/") ? id : `pi/${id}`,
  );
  const tail = canonical.split("/").pop() || id;
  // A configured catalog row's name beats the generic prettifier.
  const [, provider, ...rest] = canonical.split("/");
  const configured =
    provider && rest.length
      ? configuredCatalogModel(provider, rest.join("/"), providers)
      : undefined;
  if (configured?.name) return configured.name;
  if (provider === XAI_OAUTH_PROVIDER) {
    const name = xaiSubscriptionModelName(rest.join("/"));
    if (name) return name;
  }
  const native = KNOWN_MODELS.find((m) => m.provider !== "pi" && m.id === tail);
  return (native?.label || prettifyModelSlug(tail))
    .replace(/^Claude\s+/i, "")
    .replace(/\s*\(Codex\)$/i, "");
}

/** Friendly label for a legacy direct-SDK id retained in model history. */
export function directModelLabel(id: string): string {
  const engine = id.startsWith("codex/") ? "Codex" : "Claude";
  return `${engine} · ${piModelLabel(id)}`;
}

/** Models selectable for new turns. Every advertised id routes to Pi. */
export function selectableModels(): { id: string; label: string }[] {
  const list = KNOWN_MODELS.filter((m) => m.provider === "pi");
  return list.map((m) => ({ id: m.id, label: m.label }));
}

/** Refresh the configured Pi model catalog after Settings writes. */
export function refreshPickerModels(): void {
  for (let i = KNOWN_MODELS.length - 1; i >= 0; i--) {
    if (KNOWN_MODELS[i].provider === "pi") KNOWN_MODELS.splice(i, 1);
  }
  try {
    // One config read per refresh: the per-model label lookup below would
    // otherwise reparse the file (and every catalog file) once per entry.
    const providers = modelProviders();
    const keyed = new Set(
      Object.entries(providers)
        .filter(([, provider]) => !!provider.apiKey)
        .map(([id]) => id),
    );
    const subscriptionXai = hasXaiAccounts();
    const usable = (id: string) => {
      const provider = id.split("/")[1] || "";
      return (
        BRIDGE_PROVIDER_IDS.has(provider) ||
        keyed.has(provider) ||
        (provider === XAI_OAUTH_PROVIDER && subscriptionXai)
      );
    };
    // Subscription-backed models are the normal catalog, not legacy direct-SDK
    // entries. Surface their Pi ids whenever Pi is enabled; the models route
    // filters them to the account providers actually configured on this server.
    const bridgeModels = piEngineEnabled() ? DEFAULT_BRIDGE_PICKER_MODELS : [];
    const configuredModels = [
      ...bridgeModels,
      ...(piEngineEnabled() ? xaiSubscriptionPickerModels() : []),
      ...piPickerModels(),
      ...configuredPickerModels(),
    ];
    // Deduplicate after routing: the seeded native id `gpt-6.2-sol` and a
    // retained compatibility id `pi/openai/gpt-6.2-sol` are different input
    // strings, but both become the same picker row.
    const ids = new Set<string>();
    for (const configured of configuredModels) {
      const id = toPiModel(configured);
      if (!id || !usable(id) || ids.has(id)) continue;
      ids.add(id);
      KNOWN_MODELS.push({
        id,
        provider: "pi",
        label: piModelLabel(id, providers),
        aliases: [],
      });
    }
  } catch {}
}
refreshPickerModels();

/** Per-provider defaults: claude-fable-5-2 for Anthropic, gpt-6.2-sol for OpenAI. */
export const DEFAULT_CLAUDE_MODEL = "claude-fable-5-2";
export const DEFAULT_CODEX_MODEL = "gpt-6.2-sol";
export const BEST_AVAILABLE_CODEX_MODEL = "codex-best-available";

const CODEX_MODEL_ORDER = ["gpt-6.2-sol", "gpt-6.1-terra", "gpt-6-luna"];

/**
 * Fallback ROUTING tiers (higher = smarter). NOT an absolute capability
 * ranking — it encodes the configured rotation policy: keep a run going on
 * an equal-or-smarter model automatically, but ASK a human before dropping to a
 * dumber one. "smart→smart / medium→smart = fine (auto); smart→dumb /
 * medium→dumb = ask." Concrete edges that policy yields: Fable→Opus auto,
 * Fable→Astra auto, Opus→Astra auto, and Opus→Sonnet ask.
 *
 * Unlisted models default to tier 1 (treated as a downgrade from any premium
 * primary, so the human is asked — the safe default).
 */
const FALLBACK_TIER: Record<string, number> = {
  "claude-fable-5-2": 3,
  "claude-fable-5-1": 3,
  "claude-mythos-5-2": 3,
  "claude-mythos-5-1": 3,
  "gpt-6.3-astra": 3,
  "gpt-6.2-astra": 3,
  "gpt-6.2-sol": 3,
  "gpt-6-astra": 3,
  "gpt-6.1-sol": 3,
  "gpt-6-sol": 3,
  "claude-opus-5-6": 3,
  "claude-opus-5-5": 3,
  "claude-opus-5": 3,
  "gpt-6.1-terra": 3,
  "gpt-5.6-terra": 3,
  "gpt-6-luna": 3,
  "claude-opus-4-8": 2,
  "gpt-5.5": 2,
  "claude-sonnet-5-5": 1,
  "claude-sonnet-5": 1,
  "gpt-5.4": 1,
  "claude-sonnet-4-6": 1,
  "claude-haiku-5-5": 0,
  "claude-haiku-4-5": 0,
  "gpt-5.4-mini": 0,
  "gpt-5.3-codex-spark": 0,
};

/**
 * Ordered fallback DESTINATIONS, most-desirable first. A run that exhausts its
 * model walks this list for the next usable one; the per-hop auto/ask mode then
 * comes from the tier comparison (nextFallbackModel).
 *
 * Fable and Mythos are deliberately ABSENT — they are fallback *sources*, never
 * destinations: their shared weekly-scoped credit pool is the scarce thing we're
 * usually falling *off* of, so routing another exhausted model back into it
 * would just re-hit the cap.
 */
const FALLBACK_DESTINATIONS = [
  "gpt-6.3-astra",
  "gpt-6.2-sol",
  // Prefer Opus before Terra/Luna once Sol is unavailable.
  "claude-opus-5-6",
  // Terra/Luna remain automatic top-tier fallbacks after Opus.
  "gpt-6.1-terra",
  "gpt-6-luna",
  // gpt-5.5 / gpt-5.4 / gpt-5.4-mini / spark removed 2026-07-25: retired
  // 272k-window models (RETIRED_CODEX_REROUTE) — falling back onto them would
  // land every session in the compact-every-turn loop.
  "claude-sonnet-5-5",
  "claude-haiku-5-5",
];

/** Leaving the Fable/Mythos credit pool goes to Opus first, then the usual
 *  OpenAI chain. Other models keep FALLBACK_DESTINATIONS order. */
const FABLE_FALLBACK_DESTINATIONS = [
  "claude-opus-5-6",
  ...FALLBACK_DESTINATIONS.filter((id) => id !== "claude-opus-5-6"),
];

function fallbackDestinations(currentModel: string): readonly string[] {
  return /^claude-(fable|mythos)-/.test(nativeModelId(currentModel))
    ? FABLE_FALLBACK_DESTINATIONS
    : FALLBACK_DESTINATIONS;
}

/**
 * Persisted override for the global default model, set from the Connections UI
 * (PUT /api/models/default). Lets us switch what new sessions run on without a
 * code change or restart. Resolution order: this override → OPENSESSION_MODEL env
 * → DEFAULT_CLAUDE_MODEL. Stored as { model: "<id>" | null } in this file.
 */
/** Stored as { model, interactiveModel? }: `model` is the GLOBAL default every
 *  consumer of getDefaultModel() sees (Slack/Linear/Plain loops, workflows);
 *  `interactiveModel` overrides what NEW interactive sessions (the composer's
 *  preselected row) start on, without touching those loops. */
const defaultModelStore = () => stateDir("default-model.json");
const FALLBACK_AUTO_STORE = stateDir("model-fallback.json");

// undefined = not yet loaded from disk; null = no override set.
let overrideCache: string | null | undefined;
let interactiveOverrideCache: string | null | undefined;

/** Test seam (bun tests only) — mirrors codex-accounts's __setXForTest naming.
 *  Drops the memoized default-model override reads so a test's scratch
 *  OPENSESSION_STATE_DIR takes effect: `bun test` shares one process across
 *  files, so an earlier file's read would otherwise bake this host's real
 *  default-model store into the caches. */
export async function __resetModelCachesForTest(): Promise<void> {
  await loadModelDefaults();
}

/** The parsed file, or undefined when it is missing or unreadable. */
async function readJsonQuietly(path: string): Promise<any> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return undefined;
  }
}

// The stored defaults as last read from disk, keyed by the store path so a
// repointed state root is never answered from another root's file.
let storedDefaults: { path: string; raw: any } | undefined;
let storedFallbackAuto: any;

/**
 * Read the persisted default-model and auto-fallback choices. Runs at import;
 * a test that repoints the state root awaits it (via
 * __resetModelCachesForTest) before reading.
 */
export async function loadModelDefaults(): Promise<void> {
  const path = defaultModelStore();
  const [raw, fallback] = await Promise.all([
    readJsonQuietly(path),
    readJsonQuietly(FALLBACK_AUTO_STORE),
  ]);
  storedDefaults = { path, raw };
  storedFallbackAuto = fallback;
  overrideCache = undefined;
  interactiveOverrideCache = undefined;
  fallbackAutoCache = undefined;
}

function loadStoredDefault(
  field: "model" | "interactiveModel",
): string | null | undefined {
  if (storedDefaults?.path !== defaultModelStore()) {
    // Not read for this state root yet: answer "no override" until it is.
    void loadModelDefaults();
    return undefined;
  }
  try {
    const raw = storedDefaults.raw;
    const id = typeof raw?.[field] === "string" ? raw[field].trim() : "";
    return id && resolveModel(id) ? resolveModel(id)!.id : null;
  } catch {}
  return null;
}

function loadOverride(): string | null {
  if (overrideCache === undefined) overrideCache = loadStoredDefault("model");
  return overrideCache ?? null;
}

function loadInteractiveOverride(): string | null {
  if (interactiveOverrideCache === undefined) {
    interactiveOverrideCache = loadStoredDefault("interactiveModel");
  }
  return interactiveOverrideCache ?? null;
}

// Read-modify-write cycles span awaits; one at a time so the two default
// fields never clobber each other.
let defaultStoreWrite: Promise<unknown> = Promise.resolve();

/** Read-modify-write so the two default fields never clobber each other. */
function patchDefaultModelStore(
  patch: Record<string, string | null>,
): Promise<void> {
  const run = defaultStoreWrite.then(async () => {
    const path = defaultModelStore();
    const parsed = await readJsonQuietly(path);
    const raw =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    const next = { ...raw, ...patch };
    await writeJsonAtomicAsync(path, next);
    storedDefaults = { path, raw: next };
  });
  defaultStoreWrite = run.catch(() => {});
  return run;
}

/**
 * Global default when a session has no model set: UI override → OPENSESSION_MODEL
 * env → DEFAULT_CLAUDE_MODEL. Read fresh per call so UI changes take effect on
 * the next run without a restart.
 */
export function getDefaultModel(): string {
  return (
    loadOverride() || process.env.OPENSESSION_MODEL || DEFAULT_CLAUDE_MODEL
  );
}

/**
 * Persist the UI-selected default model (or clear it with null to fall back to
 * env/constant). Returns the resolved default after the change; throws on an
 * unknown model id.
 */
export async function setDefaultModel(input: string | null): Promise<string> {
  if (input === null || input.trim() === "") {
    overrideCache = null;
    try {
      await patchDefaultModelStore({ model: null });
    } catch {}
    return getDefaultModel();
  }
  const m = resolveModel(input);
  if (!m) throw new Error(`Unknown model: ${input}`);
  overrideCache = m.id;
  await patchDefaultModelStore({ model: m.id });
  return m.id;
}

/**
 * Persist the default for NEW interactive sessions only (the composer's
 * preselected model) — the global default above, and everything that reads it
 * (Slack/Linear/Plain loops, workflows), stays untouched. null clears back to
 * the Pi-mapped global default.
 */
export async function setInteractiveDefaultModel(
  input: string | null,
): Promise<string> {
  if (input === null || input.trim() === "") {
    interactiveOverrideCache = null;
    try {
      await patchDefaultModelStore({ interactiveModel: null });
    } catch {}
    return interactiveDefaultModel();
  }
  const m = resolveModel(input);
  if (!m) throw new Error(`Unknown model: ${input}`);
  interactiveOverrideCache = m.id;
  await patchDefaultModelStore({ interactiveModel: m.id });
  return m.id;
}

/**
 * Global fallback model when a run dies on usage limits with every account in
 * its pool exhausted (e.g. the weekly-scoped Fable cap). Defaults to Opus —
 * strong and abundant, so an interactive session keeps working instead of
 * stalling on the limit notice. Override with OPENSESSION_FALLBACK_MODEL, or
 * set it to "none" to disable the automatic fallback entirely.
 */
export const DEFAULT_FALLBACK_MODEL: string | undefined = (() => {
  const v = (process.env.OPENSESSION_FALLBACK_MODEL || "").trim().toLowerCase();
  if (v === "none") return undefined;
  return v || "claude-opus-5-6";
})();

/** Haiku is primarily used for fast/cheap work. When its Claude pool is dry,
 * keep that work automatic and cross providers to the matching OpenAI tier. */
export const DEFAULT_HAIKU_FALLBACK_MODEL = "gpt-6-luna";

export function configuredHaikuFallbackModel(): string | undefined {
  const configured = (
    process.env.OPENSESSION_HAIKU_FALLBACK_MODEL || DEFAULT_HAIKU_FALLBACK_MODEL
  ).trim();
  if (!configured || configured.toLowerCase() === "none") return undefined;
  const routed = toPiModel(configured);
  return routed?.startsWith("pi/openai/") ? routed : undefined;
}

/** Default provider failover for any run kind. Explicit per-run fallbacks may
 * still override this, but an otherwise-default Haiku run always crosses to
 * OpenAI instead of spending another attempt in the exhausted Claude pool. */
export function automaticFallbackModel(
  primaryModel?: string,
): string | undefined {
  if (toPiModel(primaryModel)?.startsWith("pi/anthropic/claude-haiku-")) {
    return configuredHaikuFallbackModel();
  }
  return DEFAULT_FALLBACK_MODEL;
}

/**
 * Whether interactive sessions auto-switch when they have an explicit fallback
 * model. On (the default) = use that configured fallback; off ("manual") = stop
 * on the limit notice and let the human pick the next model. Persisted so the
 * choice survives a restart; read fresh per run so a UI toggle takes effect
 * without one.
 *
 * Stored as { auto: boolean } in FALLBACK_AUTO_STORE. This toggle only governs
 * interactive sessions; it does not create a fallback model by itself.
 */
let fallbackAutoCache: boolean | undefined;

export function getModelFallbackAuto(): boolean {
  if (fallbackAutoCache !== undefined) return fallbackAutoCache;
  // Loaded at import (loadModelDefaults); default on for anything but an
  // explicit false, including a missing or unreadable file.
  fallbackAutoCache = storedFallbackAuto?.auto !== false;
  return fallbackAutoCache;
}

export async function setModelFallbackAuto(auto: boolean): Promise<boolean> {
  fallbackAutoCache = auto;
  try {
    await writeJsonAtomicAsync(FALLBACK_AUTO_STORE, { auto });
    storedFallbackAuto = { auto };
  } catch {}
  return auto;
}

export function resolveConcreteModel(
  model?: string | null,
  exclude?: Set<string>,
): string {
  const resolved = model
    ? resolveModel(model)
    : resolveModel(getDefaultModel());
  if (resolved?.id !== BEST_AVAILABLE_CODEX_MODEL) {
    return resolved?.id || getDefaultModel();
  }

  for (const id of CODEX_MODEL_ORDER) {
    if (!exclude?.has(id)) return id;
  }
  return DEFAULT_CODEX_MODEL;
}

/** Fallback model for an interactive session. Haiku crosses to its explicit
 * OpenAI peer; other models retain the configured global preference. A session
 * opt-out uses the explicit sentinel so even dynamic selectors cannot switch. */
export function interactiveFallbackModel(
  primaryModel?: string,
  autoFallback?: boolean,
): string | undefined {
  // A demo has one model, and no accounts for another.
  if (autoFallback === false || demoDatasetDir()) return "none";
  if (!getModelFallbackAuto()) return undefined;
  return automaticFallbackModel(primaryModel);
}

/** Retired OpenAI slugs map onto their current equivalents. */
const RETIRED_CODEX_REROUTE: Record<string, string> = {
  "gpt-6-astra": "gpt-6.3-astra",
  "gpt-6.1-sol": "gpt-6.2-sol",
  "gpt-6-sol": "gpt-6.2-sol",
  "gpt-5.6-sol": "gpt-6.2-sol",
  "gpt-5.6-terra": "gpt-6.1-terra",
  "gpt-5.6-luna": "gpt-6-luna",
  "gpt-5.5": "gpt-6.2-sol",
  "gpt-5.4": "gpt-6.2-sol",
  "gpt-5.4-mini": "gpt-6-luna",
  "gpt-5.3-codex-spark": "gpt-6-luna",
};

/** Route a model to Pi. Explicit Pi ids keep the model suffix's
 * casing because OpenAI-compatible gateways may treat model ids as
 * case-sensitive; only the provider segment is normalized. */
export function toPiModel(model?: string | null): string | undefined {
  const raw = (model || "").trim();
  let requested = raw.toLowerCase();
  if (!requested) return model ?? undefined;
  const inputLower = requested;
  if (requested.startsWith("claude/") || requested.startsWith("codex/")) {
    requested = requested.slice(requested.indexOf("/") + 1);
  }
  requested = rerouteRetiredClaudeModel(requested);
  const pickerId = requested.startsWith("pi/")
    ? requested.slice("pi/".length)
    : requested;
  const retired = retiredPresetModel(pickerId);
  if (retired) return toPiModel(retired);
  if (isRetiredPresetId(pickerId)) return undefined;
  if (requested.includes("/")) {
    const piId = requested.startsWith("pi/") ? requested : `pi/${requested}`;
    const canonical = canonicalProviderPickerModelId(piId);
    if (canonical !== piId) return canonical;
  }
  if (requested.startsWith("pi/")) {
    const match = requested.match(/^pi\/openai\/(.+)$/);
    const replacement = match && RETIRED_CODEX_REROUTE[match[1]];
    if (replacement) return `pi/openai/${replacement}`;

    const explicitSource = requested !== inputLower ? requested : raw;
    const explicit = explicitSource.match(/^pi\/([^/]+)\/(.+)$/i);
    if (explicit) {
      const provider = explicit[1]!.toLowerCase();
      const suffix = explicit[2]!;
      // Provider model ids are case-sensitive, so prefer the picker/catalog's
      // exact casing when known and otherwise preserve what the caller supplied.
      const lowerId = `pi/${provider}/${suffix.toLowerCase()}`;
      const known = KNOWN_MODELS.find(
        (candidate) => candidate.id.toLowerCase() === lowerId,
      );
      return known?.id ?? `pi/${provider}/${suffix}`;
    }
    return requested;
  }
  if (requested.startsWith("openai/")) {
    const native = requested.slice("openai/".length);
    return `pi/openai/${RETIRED_CODEX_REROUTE[native] || native}`;
  }
  if (
    requested === BEST_AVAILABLE_CODEX_MODEL ||
    requested.startsWith("codex-")
  ) {
    return `pi/openai/${DEFAULT_CODEX_MODEL}`;
  }
  if (requested.startsWith("gpt-")) {
    return `pi/openai/${RETIRED_CODEX_REROUTE[requested] || requested}`;
  }
  if (requested.startsWith("claude-")) return `pi/anthropic/${requested}`;
  if (requested.includes("/")) return `pi/${requested}`;
  return undefined;
}

/** Pi is the only execution engine. */
export function toEngineModel(
  model: string | null | undefined,
  _engine: Provider,
): string | undefined {
  return toPiModel(model);
}

export function explicitEngineFor(model?: string | null): Provider | null {
  return (model || "").trim().toLowerCase().startsWith("pi/") ? "pi" : null;
}

function pickerBaseId(id: string): string {
  const value = id.trim();
  if (!value.startsWith("pi/")) return value;
  return value.slice("pi/".length).split("/").slice(1).join("/");
}

export function modelEngineKey(model?: string | null): string {
  return pickerBaseId((model || "").trim());
}

export function modelSupportsSteer(_model?: string | null): boolean {
  return true;
}

export function routeModel(
  model: string | null | undefined,
  _opts?: { interactive?: boolean },
): { engine: "pi"; model: string } {
  const requested = (model || "").trim();
  return {
    engine: "pi",
    model: toPiModel(requested) || toPiModel(getDefaultModel())!,
  };
}

export type AccountProvider = "claude" | "codex" | "xai";

/** Account pool used by a model after resolving legacy ids. */
export function accountProviderForModel(
  model?: string | null,
): AccountProvider | undefined {
  const requested = model || interactiveDefaultModel();
  const resolved = toPiModel(requested) || requested;
  const upstream = resolved.match(ENGINE_UPSTREAM_RE)?.[1];
  if (upstream === "anthropic" || resolved.startsWith("claude-"))
    return "claude";
  if (
    upstream === "openai" ||
    resolved.startsWith("gpt-") ||
    resolved.startsWith("codex-")
  ) {
    return "codex";
  }
  if (upstream === XAI_OAUTH_PROVIDER) return "xai";
  return undefined;
}

/** Default model for new interactive sessions, always routed to Pi. */
export function interactiveDefaultModel(): string {
  const configured = loadInteractiveOverride() || getDefaultModel();
  return toPiModel(configured) || toPiModel(getDefaultModel())!;
}

/** Strip the engine prefix so a mapped id ("Pi/openai/gpt-6.2-sol",
 *  "pi/anthropic/claude-opus-5", "claude/anthropic/claude-opus-5") resolves to
 *  its native key for tier lookup. Native ids pass through unchanged. */
function nativeModelId(id: string | undefined | null): string {
  return (id || "").replace(ENGINE_UPSTREAM_RE, "");
}

/** Routing tier for a model id (native or Pi-mapped). Unlisted → 1. */
export function fallbackTier(id: string | undefined | null): number {
  const t = FALLBACK_TIER[nativeModelId(id)];
  return t === undefined ? 1 : t;
}

export type FallbackMode = "auto" | "ask";
export interface FallbackHop {
  /** Pi-mapped id to run next */
  id: string;
  /** "auto" = keep going silently (equal-or-smarter); "ask" = confirm with a
   *  human first (downgrade to a dumber model). */
  mode: FallbackMode;
}

/**
 * The next model to try after `currentModel` has run out (usage-exhausted on
 * every account, or hit an unrecoverable transient failure). Walks
 * FALLBACK_DESTINATIONS (plus an explicitly-configured `preferred` first),
 * skipping the current engine model and anything already exhausted this run,
 * and orders auto-eligible (equal-or-smarter) candidates ahead of downgrades so
 * we keep the strongest usable model. Returns null when nothing is left.
 *
 * `mode` is the tier comparison against the model we're LEAVING: equal-or-higher
 * tier ⇒ "auto" (Fable→Opus, Astra→Sol), lower ⇒ "ask" (Opus→Sonnet).
 * Fallbacks preserve an explicit Pi engine choice; legacy and
 * unrouted primaries keep mapping onto Pi.
 */
export function nextFallbackModel(
  currentModel: string,
  exhausted: Set<string>,
  preferredFallbackModel?: string,
): FallbackHop | null {
  const currentRouted = toPiModel(currentModel) || currentModel;
  const currentTier = fallbackTier(currentRouted);

  const candidates: string[] = [];
  const add = (id: string | undefined | null) => {
    if (!id) return;
    if (id === BEST_AVAILABLE_CODEX_MODEL) {
      for (const c of CODEX_MODEL_ORDER) add(c);
      return;
    }
    const routed = toPiModel(id);
    if (
      !routed ||
      routed === currentRouted ||
      exhausted.has(routed) ||
      candidates.includes(routed)
    )
      return;
    if (!resolveModel(routed)) return;
    candidates.push(routed);
  };
  const destinations = fallbackDestinations(currentRouted);
  if (preferredFallbackModel && preferredFallbackModel !== "none")
    add(preferredFallbackModel);
  for (const id of destinations) add(id);
  if (!candidates.length) return null;

  // Auto-eligible models stay ahead of downgrades. Within a tier, use the
  // explicit destination order rather than candidate insertion order, so the
  // first hop off Fable is Opus regardless of the configured preference.
  candidates.sort((a, b) => {
    const aDown = fallbackTier(a) >= currentTier ? 0 : 1;
    const bDown = fallbackTier(b) >= currentTier ? 0 : 1;
    if (aDown !== bDown) return aDown - bDown;
    const tierDelta = fallbackTier(b) - fallbackTier(a);
    if (tierDelta) return tierDelta;
    const destinationRank = (id: string) => {
      const native = nativeModelId(id);
      const rank = destinations.indexOf(native);
      return rank < 0 ? Number.MAX_SAFE_INTEGER : rank;
    };
    return destinationRank(a) - destinationRank(b);
  });

  const to = candidates[0];
  return { id: to, mode: fallbackTier(to) >= currentTier ? "auto" : "ask" };
}

/**
 * The full ordered fallback plan from a primary model — repeated
 * nextFallbackModel hops until the graph is dry. Exported for tests and any
 * caller that wants to preview the chain; the live runner uses nextFallbackModel
 * directly so a hop's mode is evaluated against the model actually being left.
 */
export function fallbackPlan(
  primaryModel: string | undefined,
  preferredFallbackModel: string | undefined,
): FallbackHop[] {
  if (!preferredFallbackModel || preferredFallbackModel === "none") return [];
  const exhausted = new Set<string>();
  const out: FallbackHop[] = [];
  let current =
    toPiModel(primaryModel || getDefaultModel()) || getDefaultModel();
  for (let i = 0; i < 32; i++) {
    const hop = nextFallbackModel(current, exhausted, preferredFallbackModel);
    if (!hop) break;
    out.push(hop);
    exhausted.add(hop.id);
    current = hop.id;
  }
  return out;
}

/**
 * Resolve user input (alias or id, any case) to a model. Unknown ids that
 * carry a clear provider prefix pass through so new models work without a
 * registry bump; anything else is rejected.
 */
export function resolveModel(input: string): ModelInfo | null {
  const raw = input.trim();
  const value = raw.toLowerCase();
  if (!value) return null;
  for (const model of KNOWN_MODELS) {
    if (model.id.toLowerCase() === value || model.aliases.includes(value)) {
      const replacement =
        RETIRED_CLAUDE_REROUTE[model.id] || RETIRED_CODEX_REROUTE[model.id];
      return replacement
        ? KNOWN_MODELS.find((candidate) => candidate.id === replacement)!
        : model;
    }
  }
  // Provider-backed picker ids can carry extra routing segments that are not
  // part of the model's human name (`pi/openrouter/z-ai/glm-5.3`). Agents
  // naturally pass the visible final slug (`glm-5.3`) to create_session. Let
  // that shorthand resolve when it names exactly one selectable Pi model;
  // collisions stay rejected rather than silently choosing a provider.
  const pickerAlias = value.replace(/\s+/g, "-");
  const pickerMatches = KNOWN_MODELS.filter(
    (model) =>
      model.provider === "pi" &&
      model.id.split("/").at(-1)?.toLowerCase() === pickerAlias,
  );
  if (pickerMatches.length === 1) return pickerMatches[0];
  const retired = retiredPresetModel(value);
  if (retired) return resolveModel(retired);
  if (isRetiredPresetId(value)) return null;
  if (value.startsWith("pi/")) {
    const routed = toPiModel(raw) || raw;
    return routed.slice("pi/".length).includes("/")
      ? { id: routed, provider: "pi", label: piModelLabel(routed), aliases: [] }
      : null;
  }
  if (value.startsWith("claude-"))
    return { id: value, provider: "claude", label: value, aliases: [] };
  if (value.startsWith("gpt-") || value.startsWith("codex-")) {
    return { id: value, provider: "codex", label: value, aliases: [] };
  }
  if (value.startsWith("claude/") || value.startsWith("codex/")) {
    return resolveModel(value.slice(value.indexOf("/") + 1));
  }
  if (value.includes("/")) {
    const id = toPiModel(raw);
    return id
      ? { id, provider: "pi", label: piModelLabel(id), aliases: [] }
      : null;
  }
  return null;
}

/** Execution provider for a session model. */
export function providerFor(_model?: string | null): Provider {
  return "pi";
}

export function modelLabel(model?: string | null): string {
  const id = model || getDefaultModel();
  return (
    KNOWN_MODELS.find((entry) => entry.id === id)?.label ||
    (id.startsWith("pi/") ? piModelLabel(id) : directModelLabel(id))
  );
}

/** The short reason an automatic model fallback gives in its notice. */
export function switchReasonLabel(reason?: string | null): string {
  if (!reason || reason === "fell back") return "unavailable";
  if (reason === "hit a transient engine error") return "had an error";
  return reason;
}

// ── Context windows (for live context reporting) ────────────────────────────
//
// USD cost is returned by the engine on each completed provider message. Keep
// only context ceilings here for the live context-fill gauge.

const CONTEXT_WINDOWS: Record<string, number> = {
  "claude-fable-5-2": 1_000_000,
  "claude-fable-5-1": 1_000_000,
  "claude-mythos-5-2": 1_000_000,
  "claude-mythos-5-1": 1_000_000,
  "claude-opus-5-6": 1_000_000,
  "claude-opus-5-5": 1_000_000,
  "claude-opus-5": 1_000_000,
  "claude-opus-4-8": 1_000_000,
  "claude-opus-4-7": 1_000_000,
  "claude-sonnet-5-5": 1_000_000,
  "claude-sonnet-5": 1_000_000,
  "claude-sonnet-4-6": 1_000_000,
  "claude-haiku-5-5": 1_000_000,
  "claude-haiku-4-5": 200_000,
  // Pi's catalog caps GPT-6 at 272K (the long-context price tier starts
  // there), so the engine compacts at that ceiling.
  "gpt-6.3-astra": 272_000,
  "gpt-6.2-astra": 272_000,
  "gpt-6.2-sol": 272_000,
  "gpt-6.1-sol": 272_000,
  "gpt-6.1-terra": 272_000,
  "gpt-6-sol": 272_000,
  "gpt-6-luna": 272_000,
  // Older Codex/GPT — approximate.
  "gpt-5.5": 400_000,
  "gpt-5.4": 400_000,
  "gpt-5.4-mini": 400_000,
  "gpt-5.3-codex-spark": 400_000,
};

function pricingKey(model?: string | null): string {
  return resolveModel(model || "")?.id || model || "";
}

/** Context-window token ceiling for a model (0 if unknown → gauge hidden). */
export function contextWindowFor(model?: string | null): number {
  const id = pricingKey(model || getDefaultModel());
  return CONTEXT_WINDOWS[modelEngineKey(id)] ?? 0;
}

/** Human list for /model help output. */
export function formatModelList(current?: string | null): string {
  const cur = current || getDefaultModel();
  return KNOWN_MODELS.map((m) => {
    const marker = m.id === cur ? "→ " : "   ";
    const aliases = m.aliases.length ? ` (${m.aliases.join(", ")})` : "";
    return `${marker}${m.id}${aliases} — ${m.label}`;
  }).join("\n");
}

await loadModelDefaults();
