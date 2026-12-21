import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { loadPiConfig } from "./pi-config";
import { loadModelProviders } from "./model-providers";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  accountProviderForModel,
  contextWindowFor,
  fallbackTier,
  automaticFallbackModel,
  explicitEngineFor,
  fallbackPlan,
  interactiveFallbackModel,
  modelEfforts,
  modelEngineKey,
  modelLabel,
  nextFallbackModel,
  piModelLabel,
  resolveModel,
  routeModel,
  toPiModel,
  KNOWN_MODELS,
  refreshPickerModels,
} from "./models";

const originalPiConfig = process.env.OPENSESSION_PI_CONFIG;
const originalModelProvidersConfig =
  process.env.OPENSESSION_MODEL_PROVIDERS_CONFIG;
const originalHaikuFallbackModel = process.env.OPENSESSION_HAIKU_FALLBACK_MODEL;
let pickerConfigDir = "";
afterEach(async () => {
  if (originalPiConfig === undefined) delete process.env.OPENSESSION_PI_CONFIG;
  else process.env.OPENSESSION_PI_CONFIG = originalPiConfig;
  if (originalModelProvidersConfig === undefined)
    delete process.env.OPENSESSION_MODEL_PROVIDERS_CONFIG;
  else
    process.env.OPENSESSION_MODEL_PROVIDERS_CONFIG =
      originalModelProvidersConfig;
  if (originalHaikuFallbackModel === undefined)
    delete process.env.OPENSESSION_HAIKU_FALLBACK_MODEL;
  else
    process.env.OPENSESSION_HAIKU_FALLBACK_MODEL = originalHaikuFallbackModel;
  await Promise.all([loadPiConfig(), loadModelProviders()]);
  refreshPickerModels();
  if (pickerConfigDir)
    rmSync(pickerConfigDir, { recursive: true, force: true });
  pickerConfigDir = "";
});

describe("Pi-only model routing", () => {
  test("maps native model ids to Pi", async () => {
    expect(toPiModel("claude-opus-5-6")).toBe("pi/anthropic/claude-opus-5-6");
    expect(toPiModel("gpt-6.2-astra")).toBe("pi/openai/gpt-6.2-astra");
    expect(toPiModel("gpt-6.2-sol")).toBe("pi/openai/gpt-6.2-sol");
  });

  test("upgrades old Opus selections without changing historical labels", async () => {
    for (const old of ["claude-opus-5-5", "claude-opus-5", "claude-opus-4-8"]) {
      for (const prefix of [
        "",
        "anthropic/",
        "pi/anthropic/",
        "claude/anthropic/",
      ]) {
        expect(toPiModel(prefix + old)).toBe("pi/anthropic/claude-opus-5-6");
      }
    }
    for (const alias of ["opus", "opus5", "opus5.5", "opus5.6"]) {
      expect(resolveModel(alias)?.id).toBe("claude-opus-5-6");
    }
    expect(modelLabel("claude-opus-5")).toBe("Claude Opus 5");
    expect(modelLabel("claude-opus-5-5")).toBe("Claude Opus 5.5");
    expect(modelLabel("claude-opus-5-6")).toBe("Claude Opus 5.6");
    expect(modelEfforts("pi/anthropic/claude-opus-5-6")).toEqual([
      "low",
      "medium",
      "high",
      "xhigh",
      "max",
    ]);
    expect(contextWindowFor("pi/anthropic/claude-opus-5-6")).toBe(1_000_000);
    expect(fallbackTier("pi/anthropic/claude-opus-5-6")).toBe(3);
  });

  test("upgrades old Sonnet selections without changing historical labels", async () => {
    for (const old of ["claude-sonnet-5", "claude-sonnet-4-6"]) {
      for (const prefix of [
        "",
        "anthropic/",
        "pi/anthropic/",
        "claude/anthropic/",
      ]) {
        expect(toPiModel(prefix + old)).toBe("pi/anthropic/claude-sonnet-5-5");
      }
    }
    for (const alias of ["sonnet", "sonnet5", "sonnet5.5"]) {
      expect(resolveModel(alias)?.id).toBe("claude-sonnet-5-5");
    }
    expect(modelLabel("claude-sonnet-5")).toBe("Claude Sonnet 5");
    expect(modelLabel("claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
    expect(modelEfforts("pi/anthropic/claude-sonnet-5-5")).toEqual([
      "low",
      "medium",
      "high",
      "xhigh",
      "max",
    ]);
    expect(contextWindowFor("pi/anthropic/claude-sonnet-5-5")).toBe(1_000_000);
    expect(fallbackTier("pi/anthropic/claude-sonnet-5-5")).toBe(1);
  });

  test("upgrades old Haiku selections without changing historical labels", async () => {
    for (const prefix of [
      "",
      "anthropic/",
      "pi/anthropic/",
      "claude/anthropic/",
    ]) {
      expect(toPiModel(prefix + "claude-haiku-4-5")).toBe(
        "pi/anthropic/claude-haiku-5-5",
      );
    }
    for (const alias of ["haiku", "haiku4.5", "haiku5.5"]) {
      expect(resolveModel(alias)?.id).toBe("claude-haiku-5-5");
    }
    expect(modelLabel("claude-haiku-4-5")).toBe("Claude Haiku 4.5");
    expect(modelLabel("claude-haiku-5-5")).toBe("Claude Haiku 5.5");
    expect(modelEfforts("pi/anthropic/claude-haiku-5-5")).toEqual([
      "low",
      "medium",
      "high",
      "xhigh",
      "max",
    ]);
    expect(contextWindowFor("pi/anthropic/claude-haiku-5-5")).toBe(1_000_000);
    expect(fallbackTier("pi/anthropic/claude-haiku-5-5")).toBe(0);
  });

  test("preserves explicit Pi ids and case-sensitive model suffixes", async () => {
    expect(toPiModel("pi/wafer/glm-5.2")).toBe("pi/wafer/glm-5.2");
    expect(toPiModel(" pi/My-Gateway/Qwen/Qwen3-Coder ")).toBe(
      "pi/my-gateway/Qwen/Qwen3-Coder",
    );
    expect(resolveModel("pi/My-Gateway/Qwen/Qwen3-Coder")?.id).toBe(
      "pi/my-gateway/Qwen/Qwen3-Coder",
    );
    expect(explicitEngineFor("pi/openai/gpt-6.2-sol")).toBe("pi");
  });

  test("reroutes retired OpenAI slugs", async () => {
    expect(toPiModel("gpt-5.5")).toBe("pi/openai/gpt-6.2-sol");
    expect(toPiModel("openai/gpt-5.5")).toBe("pi/openai/gpt-6.2-sol");
    expect(toPiModel("pi/openai/gpt-5.4-mini")).toBe("pi/openai/gpt-6-luna");
    expect(resolveModel("gpt5.5")?.id).toBe("gpt-6.2-sol");
    expect(resolveModel("pi/openai/gpt-5.5")?.id).toBe("pi/openai/gpt-6.2-sol");
  });

  test("upgrades GPT-6 and GPT-6.1 Sol to GPT-6.2 and GPT-6 Astra to GPT-6.3", async () => {
    for (const [previous, current, label] of [
      ["gpt-6-sol", "gpt-6.2-sol", "GPT-6 Sol"],
      ["gpt-6.1-sol", "gpt-6.2-sol", "GPT-6.1 Sol"],
      ["gpt-6-astra", "gpt-6.3-astra", "GPT-6 Astra"],
    ]) {
      expect(toPiModel(previous)).toBe(`pi/openai/${current}`);
      expect(toPiModel(`pi/openai/${previous}`)).toBe(`pi/openai/${current}`);
      expect(modelLabel(previous)).toBe(label);
      expect(modelLabel(`pi/openai/${previous}`)).toBe(label);
    }
    expect(resolveModel("sol")?.id).toBe("gpt-6.2-sol");
    expect(resolveModel("sol6.1")?.id).toBe("gpt-6.2-sol");
    expect(resolveModel("astra6")?.id).toBe("gpt-6.3-astra");
  });

  test("upgrades retired Fable 5 and 5.1 ids to Fable 5.2", async () => {
    expect(resolveModel("fable")?.id).toBe("claude-fable-5-2");
    for (const retired of ["claude-fable-5", "claude-fable-5-1"]) {
      expect(resolveModel(retired)?.id).toBe("claude-fable-5-2");
      expect(toPiModel(`anthropic/${retired}`)).toBe(
        "pi/anthropic/claude-fable-5-2",
      );
      expect(toPiModel(`pi/anthropic/${retired}`)).toBe(
        "pi/anthropic/claude-fable-5-2",
      );
    }
    expect(modelLabel("claude-fable-5-1")).toBe("Claude Fable 5.1");
  });

  test("keeps Mythos 5.1 and 5.2 as distinct Fable-tier models", async () => {
    expect(resolveModel("mythos")?.id).toBe("claude-mythos-5-2");
    expect(resolveModel("mythos5.1")?.id).toBe("claude-mythos-5-1");
    for (const [id, label] of [
      ["claude-mythos-5-2", "Claude Mythos 5.2"],
      ["claude-mythos-5-1", "Claude Mythos 5.1"],
    ] as const) {
      expect(toPiModel(id)).toBe(`pi/anthropic/${id}`);
      expect(toPiModel(`pi/anthropic/${id}`)).toBe(`pi/anthropic/${id}`);
      expect(modelLabel(id)).toBe(label);
      expect(accountProviderForModel(`pi/anthropic/${id}`)).toBe("claude");
      expect(modelEfforts(`pi/anthropic/${id}`)).toEqual(
        modelEfforts("pi/anthropic/claude-fable-5-2"),
      );
      expect(fallbackTier(id)).toBe(fallbackTier("claude-fable-5-2"));
      expect(contextWindowFor(`pi/anthropic/${id}`)).toBe(1_000_000);
    }
  });

  test("routes every accepted id to Pi", async () => {
    expect(routeModel("claude-fable-5-2")).toEqual({
      engine: "pi",
      model: "pi/anthropic/claude-fable-5-2",
    });
    expect(routeModel("openai/gpt-6.2-sol")).toEqual({
      engine: "pi",
      model: "pi/openai/gpt-6.2-sol",
    });
  });

  test("resolves provider paths and Pi ids", async () => {
    expect(resolveModel("pi/anthropic/claude-opus-5-6")?.provider).toBe("pi");
    expect(resolveModel("wafer/glm-5.2")?.id).toBe("pi/wafer/glm-5.2");
  });

  test("resolves an unambiguous provider model by its visible slug", async () => {
    pickerConfigDir = mkdtempSync(join(tmpdir(), "pi-provider-alias-"));
    process.env.OPENSESSION_PI_CONFIG = join(pickerConfigDir, "pi.json");
    process.env.OPENSESSION_MODEL_PROVIDERS_CONFIG = join(
      pickerConfigDir,
      "providers.json",
    );
    writeFileSync(
      process.env.OPENSESSION_PI_CONFIG,
      JSON.stringify({
        enabled: true,
        pickerModels: ["pi/openrouter/z-ai/glm-5.3"],
      }),
    );
    writeFileSync(
      process.env.OPENSESSION_MODEL_PROVIDERS_CONFIG,
      JSON.stringify({
        enabled: true,
        providers: { openrouter: { apiKey: "test-key" } },
      }),
    );
    await Promise.all([loadPiConfig(), loadModelProviders()]);
    refreshPickerModels();

    expect(resolveModel("glm-5.3")?.id).toBe("pi/openrouter/z-ai/glm-5.3");
    expect(resolveModel("GLM 5.3")?.id).toBe("pi/openrouter/z-ai/glm-5.3");
  });

  test("routes GLM-5.3's pre-release id to the official model", async () => {
    expect(toPiModel("pi/openrouter/stealth/ox-alpha")).toBe(
      "pi/openrouter/z-ai/glm-5.3",
    );
    expect(piModelLabel("pi/openrouter/stealth/ox-alpha")).toBe("GLM-5.3");
    expect(modelEfforts("pi/openrouter/stealth/ox-alpha")).toEqual([
      "low",
      "high",
      "max",
    ]);
  });

  test("selects the account pool from Pi's upstream provider", async () => {
    expect(accountProviderForModel("pi/anthropic/claude-opus-5-6")).toBe(
      "claude",
    );
    expect(accountProviderForModel("pi/openai/gpt-6.2-sol")).toBe("codex");
    expect(accountProviderForModel("pi/wafer/glm-5.2")).toBeUndefined();
  });

  test("keeps engine keys provider-neutral", async () => {
    expect(modelEngineKey("pi/anthropic/claude-opus-5-6")).toBe(
      "claude-opus-5-6",
    );
  });

  test("builds a Pi-only fallback chain", async () => {
    const first = nextFallbackModel(
      "pi/anthropic/claude-fable-5-2",
      new Set(),
      "pi/openai/gpt-6.2-sol",
    );
    expect(first?.id.startsWith("pi/")).toBe(true);
    expect(
      fallbackPlan("pi/anthropic/claude-fable-5-2", "pi/openai/gpt-6.2-sol"),
    ).toSatisfy((hops) => hops.every((hop) => hop.id.startsWith("pi/")));
  });

  test("falls back from Fable to Opus, then Astra and Sol", async () => {
    for (const primary of [
      "claude-fable-5-2",
      "pi/anthropic/claude-fable-5-2",
    ]) {
      for (const preferred of ["pi/openai/gpt-6.2-sol", "claude-opus-5-6"]) {
        expect(nextFallbackModel(primary, new Set(), preferred)).toEqual({
          id: "pi/anthropic/claude-opus-5-6",
          mode: "auto",
        });
        expect(fallbackPlan(primary, preferred).slice(0, 3)).toEqual([
          { id: "pi/anthropic/claude-opus-5-6", mode: "auto" },
          { id: "pi/openai/gpt-6.3-astra", mode: "auto" },
          { id: "pi/openai/gpt-6.2-sol", mode: "auto" },
        ]);
      }
    }
  });

  test("keeps Astra first off other top-tier models", async () => {
    expect(
      nextFallbackModel("pi/openai/gpt-6.2-sol", new Set(), "claude-opus-5-6"),
    ).toEqual({ id: "pi/openai/gpt-6.3-astra", mode: "auto" });
  });

  test("keeps Astra available when Opus is exhausted", async () => {
    expect(
      nextFallbackModel(
        "pi/anthropic/claude-fable-5-2",
        new Set(["pi/anthropic/claude-opus-5-6"]),
        "claude-opus-5-6",
      ),
    ).toEqual({ id: "pi/openai/gpt-6.3-astra", mode: "auto" });
  });

  test("keeps automatic fallback disabled when requested", async () => {
    expect(fallbackPlan("pi/anthropic/claude-fable-5-2", "none")).toEqual([]);
    expect(fallbackPlan("pi/anthropic/claude-fable-5-2", undefined)).toEqual(
      [],
    );
  });

  test("crosses exhausted Haiku sessions to OpenAI", async () => {
    expect(automaticFallbackModel("claude-haiku-4-5")).toBe(
      "pi/openai/gpt-6-luna",
    );
    expect(interactiveFallbackModel("claude-haiku-4-5")).toBe(
      "pi/openai/gpt-6-luna",
    );
    expect(interactiveFallbackModel("pi/anthropic/claude-haiku-4-5")).toBe(
      "pi/openai/gpt-6-luna",
    );

    process.env.OPENSESSION_HAIKU_FALLBACK_MODEL = "gpt-6.2-sol";
    expect(automaticFallbackModel("claude-haiku-4-5")).toBe(
      "pi/openai/gpt-6.2-sol",
    );
  });

  test("labels Pi models without an engine prefix", async () => {
    expect(modelLabel("pi/openai/gpt-6.3-astra")).toBe("GPT-6.3 Astra");
    expect(modelLabel("pi/openai/gpt-6.2-astra")).toBe("GPT-6.2 Astra");
    expect(modelLabel("pi/openai/gpt-6.2-sol")).toBe("GPT-6.2 Sol");
  });

  test("exposes GPT-6.2 and GPT-6.3's reasoning efforts and aliases", async () => {
    expect(resolveModel("astra")?.id).toBe("gpt-6.3-astra");
    expect(resolveModel("gpt6")?.id).toBe("gpt-6.3-astra");
    expect(resolveModel("astra6.3")?.id).toBe("gpt-6.3-astra");
    // GPT-6.2 Astra stays selectable, without rerouting, for Ultrafast.
    expect(resolveModel("astra6.2")?.id).toBe("gpt-6.2-astra");
    expect(toPiModel("gpt-6.2-astra")).toBe("pi/openai/gpt-6.2-astra");
    // GPT-6.2 and GPT-6.3 Astra reject reasoning effort `none`.
    for (const model of [
      "pi/openai/gpt-6.3-astra",
      "pi/openai/gpt-6.2-astra",
      "gpt-6.2-sol",
    ]) {
      expect(modelEfforts(model)).toEqual([
        "low",
        "medium",
        "high",
        "xhigh",
        "max",
      ]);
      expect(contextWindowFor(model)).toBe(272_000);
      expect(fallbackTier(model)).toBe(3);
    }
    expect(modelEfforts("pi/openai/gpt-6-astra")).toEqual([
      "none",
      "low",
      "medium",
      "high",
      "xhigh",
    ]);
  });

  test("upgrades Sol, Terra and Luna without changing historical labels", async () => {
    for (const name of ["sol", "terra", "luna"]) {
      const version = { sol: "6.2", terra: "6.1", luna: "6" }[name];
      const current = `gpt-${version}-${name}`;
      const previous = `gpt-5.6-${name}`;
      expect(resolveModel(name)?.id).toBe(current);
      for (const prefix of ["", "openai/", "pi/openai/", "codex/openai/"]) {
        expect(toPiModel(`${prefix}${previous}`)).toBe(`pi/openai/${current}`);
        expect(toPiModel(`${prefix}${current}`)).toBe(`pi/openai/${current}`);
        expect(resolveModel(`${prefix}${previous}`)?.id).toBe(
          prefix ? `pi/openai/${current}` : current,
        );
        expect(modelEfforts(`${prefix}${current}`)).toEqual([
          ...(name === "sol" ? [] : ["none" as const]),
          "low",
          "medium",
          "high",
          "xhigh",
          "max",
        ]);
        expect(contextWindowFor(`${prefix}${current}`)).toBe(272_000);
      }
      const label = name.charAt(0).toUpperCase() + name.slice(1);
      expect(modelLabel(previous)).toBe(`GPT-5.6 ${label}`);
      expect(modelLabel(`pi/openai/${previous}`)).toBe(`GPT-5.6 ${label}`);
      expect(modelLabel(current)).toBe(`GPT-${version} ${label}`);
      expect(accountProviderForModel(current)).toBe("codex");
      expect(fallbackTier(current)).toBe(3);
    }
  });

  test("seeds subscription models without the retired pickerModels setting", async () => {
    pickerConfigDir = mkdtempSync(join(tmpdir(), "pi-picker-models-"));
    const path = join(pickerConfigDir, "pi.json");
    writeFileSync(path, JSON.stringify({ enabled: true, pickerModels: [] }));
    process.env.OPENSESSION_PI_CONFIG = path;

    await Promise.all([loadPiConfig(), loadModelProviders()]);
    refreshPickerModels();

    const pickerIds = KNOWN_MODELS.filter(
      (model) => model.provider === "pi",
    ).map((model) => model.id);
    expect(pickerIds).toContain("pi/openai/gpt-6.3-astra");
    expect(pickerIds).toContain("pi/openai/gpt-6.2-astra");
    expect(pickerIds).toContain("pi/openai/gpt-6.2-sol");
    expect(pickerIds).toContain("pi/openai/gpt-6-luna");
    expect(pickerIds).not.toContain("pi/openai/gpt-5.6-sol");
    expect(pickerIds).not.toContain("pi/openai/gpt-6-sol");
    expect(pickerIds).not.toContain("pi/openai/gpt-5.6-luna");
    expect(pickerIds).toContain("pi/anthropic/claude-fable-5-2");
  });

  test("deduplicates retired pickerModels after routing", async () => {
    pickerConfigDir = mkdtempSync(join(tmpdir(), "pi-picker-models-"));
    const path = join(pickerConfigDir, "pi.json");
    writeFileSync(
      path,
      JSON.stringify({
        enabled: true,
        pickerModels: [
          "pi/openai/gpt-5.6-sol",
          "pi/openai/gpt-5.6-luna",
          "pi/openai/gpt-6.2-sol",
          "pi/anthropic/claude-opus-5-5",
          "pi/anthropic/claude-opus-5",
          "pi/anthropic/claude-opus-4-8",
        ],
      }),
    );
    process.env.OPENSESSION_PI_CONFIG = path;

    await Promise.all([loadPiConfig(), loadModelProviders()]);
    refreshPickerModels();

    expect(
      KNOWN_MODELS.filter((model) => model.id === "pi/openai/gpt-6.2-sol"),
    ).toHaveLength(1);
    expect(
      KNOWN_MODELS.filter(
        (model) => model.id === "pi/anthropic/claude-opus-5-6",
      ),
    ).toHaveLength(1);
    expect(
      KNOWN_MODELS.some((model) => model.id === "pi/anthropic/claude-opus-5-5"),
    ).toBe(false);
    expect(
      KNOWN_MODELS.some((model) => model.id === "pi/anthropic/claude-opus-5"),
    ).toBe(false);
    expect(
      KNOWN_MODELS.some((model) => model.id === "pi/anthropic/claude-opus-4-8"),
    ).toBe(false);
  });
});

test("interactive fallback is on by default and a session can opt out", async () => {
  const model = "pi/anthropic/claude-fable-5-2";
  expect(interactiveFallbackModel(model)).toBe(automaticFallbackModel(model));
  expect(interactiveFallbackModel(model, true)).toBe(
    automaticFallbackModel(model),
  );
  for (const primary of [model, "codex-best-available", undefined]) {
    expect(interactiveFallbackModel(primary, false)).toBe("none");
    expect(
      fallbackPlan(primary, interactiveFallbackModel(primary, false)),
    ).toEqual([]);
  }
});

test("retired preset ids resolve to the model they led", async () => {
  expect(resolveModel("pi/dial/high")?.id).toBe("gpt-6.2-sol");
  expect(resolveModel("dial/opus-fable")?.id).toBe("claude-opus-5-6");
  expect(toPiModel("pi/orchestrator/fable")).toBe(
    "pi/anthropic/claude-fable-5-2",
  );
  expect(toPiModel("pi/dial/ultra")).toBe("pi/anthropic/claude-fable-5-2");
  expect(resolveModel("pi/orchestrator/missing")).toBeNull();
  expect(resolveModel("pi/workspace-preset/ws-acme/opus")).toBeNull();
  expect(toPiModel("pi/workspace-preset/ws-acme/opus")).toBeUndefined();
});
