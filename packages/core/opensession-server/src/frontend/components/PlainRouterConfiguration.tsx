import { Textarea } from "../ui/input";
import { useEffect, useState } from "react";
import { modelCatalogPath } from "../lib/api/automations";
import { BASE_PATH } from "../lib/base";
import { errorMessage } from "../lib/error-message";
import { Button } from "../ui/button";
import { OptionSelect } from "../ui/select";
import { SettingCardSkeleton, SettingsSection } from "../ui/settings";
import { InlineAlert } from "../ui/state";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import {
  color,
  leading,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

const styles = stylex.create({
  /** A tighter pad than a settings section's own. Longhands, so they
   *  outrank its shorthand. */
  section: {
    paddingTop: space.s16,
    paddingRight: space.s16,
    paddingBottom: space.s16,
    paddingLeft: space.s16,
  },
  fit: { minWidth: 0 },
  title: {
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  intro: {
    margin: 0,
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  alert: { marginTop: space.s12 },
  model: {
    marginTop: space.s16,
    display: "flex",
    minWidth: 0,
    flexDirection: { default: "row", [media.phone]: "column" },
    alignItems: { default: "center", [media.phone]: "stretch" },
    gap: space.s10,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  nowrap: { whiteSpace: "nowrap" },
  select: { minWidth: 0, flex: 1 },
  /** Body type on the prompt. The desktop value is stated in a media rule so
   *  it outranks the field's label size; a phone keeps the field's 16px+
   *  input size, which is the same step there. */
  prompt: {
    marginTop: space.s12,
    fontSize: { default: text.body, [media.desktop]: text.body },
  },
  actions: {
    marginTop: space.s8,
    display: "flex",
    minWidth: 0,
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s10,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
});

interface ModelInfo {
  id: string;
  provider: "claude" | "codex";
  label: string;
}

interface RouterConfig {
  prompt: string;
  isCustom: boolean;
  basicModel: string;
  defaultPrompt: string;
  defaultBasicModel: string;
}

/** Plain's pre-triage spam gate and basic-ticket model routing. Kept with the
 * integration that feeds it rather than on the general MCP connections page. */
export function PlainRouterConfiguration() {
  const [config, setConfig] = useState<RouterConfig | null>(null);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(0);

  useEffect(() => {
    void fetch(`${BASE_PATH}/api/connections/plain-router`)
      .then((response) => {
        if (!response.ok)
          throw new Error(
            `Could not load the triage router (${response.status})`,
          );
        return response.json();
      })
      .then((body: RouterConfig) => {
        setConfig(body);
        setDraft(body.prompt);
      })
      .catch((cause: unknown) => {
        setLoadError(errorMessage(cause, "Could not load the triage router"));
      });
    void fetch(`${BASE_PATH}/api${modelCatalogPath()}`)
      .then((response) => {
        if (!response.ok)
          throw new Error(`Could not load models (${response.status})`);
        return response.json();
      })
      .then((body) =>
        setModels(
          (body.models || []).filter(
            (model: ModelInfo) => model.provider === "claude",
          ),
        ),
      )
      .catch((cause: unknown) => {
        setError(errorMessage(cause, "Could not load models"));
      });
  }, []);

  async function save(patch: { prompt?: string; basicModel?: string }) {
    setSaving(true);
    setError(null);
    await (async () => {
      const response = await fetch(
        `${BASE_PATH}/api/connections/plain-router`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
      );
      const body = await response.json();
      if (!response.ok)
        return Promise.reject(
          new Error(body.error || `Failed: ${response.status}`),
        );
      setConfig((current) => (current ? { ...current, ...body } : current));
      if ("prompt" in patch) setDraft(body.prompt);
      setSavedAt(Date.now());
    })().catch(async (cause: unknown) => {
      setError(errorMessage(cause, "Could not save the triage router"));
    });
    setSaving(false);
  }

  if (!config) {
    return (
      <SettingsSection className={stylex.props(styles.section).className}>
        {loadError ? (
          <InlineAlert>{loadError}</InlineAlert>
        ) : (
          <SettingCardSkeleton rows={3} label="Loading triage router" />
        )}
      </SettingsSection>
    );
  }

  const dirty = draft !== config.prompt;

  return (
    <SettingsSection
      className={stylex.props(styles.section, styles.fit).className}
    >
      <div {...stylex.props(styles.title)}>Triage router</div>
      <p {...sx(styles.intro, SELECTABLE)}>
        New tickets first run through a lightweight spam and complexity check.
        Basic tickets use the model below; everything else uses the triage
        automation’s model. Changes apply to the next ticket.
      </p>
      {error && (
        <InlineAlert
          className={stylex.props(styles.alert).className}
          onDismiss={() => setError(null)}
        >
          {error}
        </InlineAlert>
      )}
      <div {...stylex.props(styles.model)}>
        <span {...stylex.props(styles.nowrap)}>Model for basic tickets</span>
        <OptionSelect
          className={stylex.props(styles.select).className}
          label="Model for basic tickets"
          value={config.basicModel}
          disabled={saving}
          options={models.map((model) => ({
            value: model.id,
            label: model.label,
          }))}
          onChange={(basicModel) => void save({ basicModel })}
        />
      </div>
      <Textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        rows={12}
        spellCheck={false}
        aria-label="Routing prompt"
        xstyle={styles.prompt}
      />
      <div {...stylex.props(styles.actions)}>
        <Button
          variant="primary"
          disabled={saving || !dirty}
          onClick={() => void save({ prompt: draft })}
        >
          {saving ? "Saving…" : "Save prompt"}
        </Button>
        <Button
          variant="soft"
          disabled={saving || (!config.isCustom && !dirty)}
          onClick={() => void save({ prompt: "" })}
        >
          Reset to default
        </Button>
        <span {...stylex.props(styles.fit)}>
          {dirty
            ? "Unsaved changes"
            : savedAt
              ? "Saved."
              : config.isCustom
                ? "Custom prompt active"
                : "Using the built-in default"}
        </span>
      </div>
    </SettingsSection>
  );
}
