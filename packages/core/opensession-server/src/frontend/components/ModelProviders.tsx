import { BASE_PATH } from "../lib/base";
import React, { useCallback, useEffect, useState } from "react";
import { useRememberedHeight } from "../hooks/useRememberedHeight";
import { toast } from "../ui/toast";
import { Button } from "../ui/button";
import { InlineAlert, ListSkeleton } from "../ui/state";
import {
  SettingCard,
  SettingRow,
  SettingRowControl,
  SettingRowDescription,
  SettingRowText,
  SettingRowTitle,
  SettingsField,
  SettingsForm,
  SettingsFormActions,
  SettingsFormRow,
  SettingsFormTitle,
  SettingsGroupLabel,
  SettingsHint,
  RowMenuButton,
} from "../ui/settings";
import { Input, Textarea } from "../ui/input";
import { Menu } from "../ui/menu";
import { Checkbox } from "../ui/checkbox";
import { IconTile } from "./BrandTile";
import { IconRefresh, IconSearch, IconTrash } from "./icons";
import { errorMessage } from "../lib/error-message";
import { modelProviderSettingsPayload } from "../lib/model-provider-settings";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import {
  color,
  corner,
  font,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";

/** Overrides of a settings primitive's own value are stated per width: a
 *  media rule outranks the primitive's plain one, which would otherwise win
 *  the tie on value order. */
const styles = stylex.create({
  /** A provider row: the brand tile sits closer to its text. */
  row: {
    columnGap: {
      default: space.s12,
      [media.phone]: space.s12,
      [media.desktop]: space.s12,
    },
  },
  /** Top-aligned. Stated per width: a media rule outranks the settings
   *  row's own centring, which would otherwise tie with it. */
  rowTop: {
    alignItems: {
      default: "flex-start",
      [media.phone]: "flex-start",
      [media.desktop]: "flex-start",
    },
  },
  link: { color: color.link, textDecorationLine: "underline" },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
    paddingInline: space.s20,
    paddingBlock: space.s16,
  },
  formHead: { display: "flex", alignItems: "flex-start", columnGap: space.s12 },
  singleColumn: {
    gridTemplateColumns: {
      default: "repeat(1, minmax(0, 1fr))",
      [media.phone]: "repeat(1, minmax(0, 1fr))",
      [media.desktop]: "repeat(1, minmax(0, 1fr))",
    },
  },
  flushField: {
    marginBottom: { default: 0, [media.phone]: 0, [media.desktop]: 0 },
  },
  /** The key in meta type at both widths, phone included. */
  keyField: {
    fontFamily: font.mono,
    fontSize: {
      default: text.meta,
      [media.phone]: text.meta,
      [media.desktop]: text.meta,
    },
  },
  providerId: {
    marginLeft: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  models: {
    marginTop: space.s6,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s4,
  },
  model: {
    borderRadius: radius.sm,
    backgroundColor: color.active,
    paddingInline: space.s6,
    paddingBlock: stroke.hairline,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
  noModels: {
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  /** Pulled up under the form title. The top margin is stated per width so
   *  it outranks the description's own. */
  formIntro: {
    marginTop: {
      default: `calc(-1 * ${space.s8})`,
      [media.phone]: `calc(-1 * ${space.s8})`,
      [media.desktop]: `calc(-1 * ${space.s8})`,
    },
    marginBottom: space.s12,
  },
  options: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "flex-end",
    gap: space.s8,
    paddingBottom: space.s6,
  },
  option: {
    display: "flex",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
  },
});

// Settings → Model providers: third-party Pi providers (xai, openrouter,
// groq, …) — API key + optional baseURL, stored server-side (0600, returned
// masked) — plus the model ids each one surfaces in the model picker. The
// anthropic/openai bridges are configured under Accounts, never here; the server
// rejects those ids.

interface ProviderInfo {
  id: string;
  apiKeyMasked: string;
  baseURL?: string;
  /** Set when the id is a custom OpenAI-compatible gateway rather than a
   *  slug Pi already knows. */
  api?: string;
  name?: string;
  /** Google Vertex AI: the project set in Settings, the one it bills (that
   *  project, else the service account's own), and the location. */
  project?: string;
  billedProject?: string;
  location?: string;
  discoverModels?: boolean;
  discoveredAt?: string;
  catalogFile?: string;
  /** The server can list this provider's models (base URL, or Gemini). */
  canDiscover?: boolean;
  /** Rows in the operator catalog (inline, file, or discovered). */
  catalogModels: number;
  /** Full picker ids (pi/<provider>/<model>) registered for it. */
  models: string[];
}

/** Pi's slug for the Gemini API (a Google AI Studio key). */
const GEMINI_PROVIDER_ID = "google";
const GEMINI_KEY_URL = "https://aistudio.google.com/apikey";
const GEMINI_BILLING_URL = "https://aistudio.google.com/billing";

/** Pi's slug for Vertex AI (a Google Cloud service account or API key). */
const VERTEX_PROVIDER_ID = "google-vertex";
const VERTEX_KEY_URL =
  "https://cloud.google.com/iam/docs/keys-create-delete#creating";

/** Common pi provider slugs, offered as datalist suggestions. */
const COMMON_PROVIDER_IDS = [
  "xai",
  "meta",
  "openrouter",
  "google",
  "groq",
  "mistral",
  "deepseek",
  "cerebras",
  "wafer",
  "fireworks",
  "together",
];

const PROVIDER_MODEL_DEFAULTS = new Map([
  ["cerebras", "gpt-oss-120b, gemma-4-31b, zai-glm-4.7"],
  [
    "wafer",
    "deepseek-v4-flash-0731-fast, glm-5.2, glm5.2-fast, glm-5.1, kimi-k3, kimi-k3-fast, kimi-k2.6",
  ],
]);

export function ModelProvidersPanel() {
  const [providers, setProviders] = useState<ProviderInfo[] | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const load = useCallback(async () => {
    await (async () => {
      const res = await fetch(`${BASE_PATH}/api/settings/model-providers`);
      if (res.ok) setProviders((await res.json()).providers);
    })().catch(async () => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleDiscover(p: ProviderInfo) {
    await (async () => {
      const res = await fetch(
        `${BASE_PATH}/api/settings/model-providers/${encodeURIComponent(p.id)}/discover`,
        { method: "POST" },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Failed: ${res.status}`);
      toast(
        `${body.models.length} models listed, ${body.added} added to the picker`,
      );
      load();
    })().catch(async (error) => {
      toast(errorMessage(error, "Failed to discover models"), {
        variant: "error",
      });
    });
  }

  async function handleRemove(p: ProviderInfo) {
    if (
      !confirm(
        `Remove provider "${p.id}"? Its API key and its ${p.models.length} picker model${
          p.models.length === 1 ? "" : "s"
        } are deleted; runs on its models will stop authenticating.`,
      )
    )
      return;
    await (async () => {
      const res = await fetch(
        `${BASE_PATH}/api/settings/model-providers/${encodeURIComponent(p.id)}`,
        { method: "DELETE" },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Failed: ${res.status}`);
      toast(`Provider ${p.id} removed`);
      load();
    })().catch(async (error) => {
      toast(errorMessage(error, "Failed to remove provider"), {
        variant: "error",
      });
    });
  }

  // The card loads at the height it had last time, so the hint and the
  // groups under it do not drop when the provider rows arrive.
  const { ref: keysRef, reserved: keysReserved } = useRememberedHeight(
    "settings-api-keys",
    !!providers,
  );
  const gemini = providers?.find((p) => p.id === GEMINI_PROVIDER_ID);
  const vertex = providers?.find((p) => p.id === VERTEX_PROVIDER_ID);
  const ownProviders =
    providers?.filter(
      (p) => p.id !== GEMINI_PROVIDER_ID && p.id !== VERTEX_PROVIDER_ID,
    ) ?? [];

  return (
    <>
      <SettingsGroupLabel
        actions={
          <Button size="sm" onClick={() => setShowAdd(true)}>
            Add provider
          </Button>
        }
      >
        API keys
      </SettingsGroupLabel>

      {showAdd && (
        <AddProviderForm
          onClose={() => setShowAdd(false)}
          onSaved={() => {
            setShowAdd(false);
            load();
          }}
        />
      )}

      <SettingCard
        ref={keysRef}
        style={
          !providers && keysReserved ? { minHeight: keysReserved } : undefined
        }
      >
        {!providers ? (
          <ListSkeleton variant="rows" rows={3} label="Loading providers" />
        ) : (
          <>
            <GeminiKeyRow
              provider={gemini}
              onSaved={load}
              onDiscover={handleDiscover}
              onRemove={handleRemove}
            />
            <VertexRow
              provider={vertex}
              onSaved={load}
              onRemove={handleRemove}
            />
            {ownProviders.map((p) => (
              <ProviderRow
                key={p.id}
                provider={p}
                onDiscover={handleDiscover}
                onRemove={handleRemove}
              />
            ))}
          </>
        )}
      </SettingCard>
      <SettingsHint>
        Keys stay on this server. Add provider takes any OpenAI-compatible
        gateway.
      </SettingsHint>
    </>
  );
}

/** A provider not set up yet: one row with a button that opens its form in
 *  place, rather than the form standing open on the page. */
function SetUpRow({
  tile,
  title,
  desc,
  onSetUp,
}: {
  tile: string;
  title: string;
  desc: React.ReactNode;
  onSetUp: () => void;
}) {
  return (
    <SettingRow className={stylex.props(styles.row).className}>
      <IconTile name={tile} size={28} />
      <SettingRowText>
        <SettingRowTitle>{title}</SettingRowTitle>
        <SettingRowDescription>{desc}</SettingRowDescription>
      </SettingRowText>
      <SettingRowControl>
        <Button size="sm" onClick={onSetUp}>
          Set up
        </Button>
      </SettingRowControl>
    </SettingRow>
  );
}

/** Gemini through a Google AI Studio key: the supported way to run Gemini in
 * a third-party agent. A Google AI Pro or Ultra plan pays for it through
 * monthly developer credits. Saving lists the key's models. */
function GeminiKeyRow({
  provider,
  onSaved,
  onDiscover,
  onRemove,
}: {
  provider: ProviderInfo | undefined;
  onSaved: () => void;
  onDiscover: (p: ProviderInfo) => void;
  onRemove: (p: ProviderInfo) => void;
}) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <GeminiKeyForm
        replacing={!!provider}
        onCancel={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          onSaved();
        }}
      />
    );
  if (!provider)
    return (
      <SetUpRow
        tile="gemini"
        title="Gemini"
        desc={
          <>
            Google AI Pro and Ultra include{" "}
            <a
              href={GEMINI_BILLING_URL}
              target="_blank"
              rel="noreferrer"
              {...stylex.props(styles.link)}
            >
              monthly credits
            </a>
            .
          </>
        }
        onSetUp={() => setEditing(true)}
      />
    );
  return (
    <ProviderRow
      provider={provider}
      title="Gemini"
      tile="gemini"
      onDiscover={onDiscover}
      onRemove={onRemove}
      menuItems={
        <Menu.Item onClick={() => setEditing(true)}>
          <IconRefresh size={20} />
          Replace key
        </Menu.Item>
      }
    />
  );
}

function GeminiKeyForm({
  replacing,
  onCancel,
  onSaved,
}: {
  replacing: boolean;
  onCancel?: () => void;
  onSaved: () => void;
}) {
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setError(null);
    await (async () => {
      const res = await fetch(
        `${BASE_PATH}/api/settings/model-providers/${GEMINI_PROVIDER_ID}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            apiKey: apiKey.replace(/\s+/g, ""),
            discoverModels: true,
          }),
        },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Failed: ${res.status}`);
      if (body.discoveryError) {
        toast(`Gemini key saved. ${body.discoveryError}`, { variant: "error" });
      } else if (body.discovery) {
        toast(
          `Gemini key saved, ${body.discovery.models.length} models available`,
        );
      } else toast("Gemini key saved");
      setSaving(false);
      onSaved();
    })().catch(async (error) => {
      setError(errorMessage(error, "Failed to save the Gemini key"));
      setSaving(false);
    });
  }

  return (
    <form
      {...stylex.props(styles.form)}
      onSubmit={(event) => {
        event.preventDefault();
        if (apiKey.trim() && !saving) void handleSave();
      }}
    >
      <div {...stylex.props(styles.formHead)}>
        <IconTile name="gemini" size={28} />
        <SettingRowText>
          <SettingRowTitle>
            {replacing ? "Replace Gemini API key" : "Gemini API key"}
          </SettingRowTitle>
          <SettingRowDescription>
            Create a key in{" "}
            <a
              href={GEMINI_KEY_URL}
              target="_blank"
              rel="noreferrer"
              {...stylex.props(styles.link)}
            >
              Google AI Studio
            </a>{" "}
            and paste it here.
          </SettingRowDescription>
        </SettingRowText>
      </div>
      <SettingsFormRow className={stylex.props(styles.singleColumn).className}>
        <SettingsField className={stylex.props(styles.flushField).className}>
          API key
          <Input
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="AIza…"
          />
        </SettingsField>
      </SettingsFormRow>
      {error && <InlineAlert>{error}</InlineAlert>}
      <SettingsFormActions>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        )}
        <Button
          variant="primary"
          type="submit"
          disabled={saving || !apiKey.trim()}
        >
          {saving ? "Saving…" : "Save key"}
        </Button>
      </SettingsFormActions>
    </form>
  );
}

/** Vertex AI runs Gemini on a Google Cloud project: a service account key
 * (or a Vertex API key) bills that project's Vertex quota and terms. */
function VertexRow({
  provider,
  onSaved,
  onRemove,
}: {
  provider: ProviderInfo | undefined;
  onSaved: () => void;
  onRemove: (p: ProviderInfo) => void;
}) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <VertexForm
        provider={provider}
        onCancel={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          onSaved();
        }}
      />
    );
  if (!provider)
    return (
      <SetUpRow
        tile="gemini"
        title="Vertex AI"
        desc="Gemini on your Google Cloud project."
        onSetUp={() => setEditing(true)}
      />
    );
  return (
    <ProviderRow
      provider={provider}
      title="Vertex AI"
      tile="gemini"
      details={[provider.billedProject, provider.location]
        .filter(Boolean)
        .join(" · ")}
      onRemove={onRemove}
      menuItems={
        <Menu.Item onClick={() => setEditing(true)}>
          <IconRefresh size={20} />
          Edit
        </Menu.Item>
      }
    />
  );
}

/** What the Vertex form sends to the provider settings route. */
interface VertexSettingsPayload {
  project: string;
  location: string;
  apiKey?: string;
  models?: string[];
}

function VertexForm({
  provider,
  onCancel,
  onSaved,
}: {
  provider: ProviderInfo | undefined;
  onCancel?: () => void;
  onSaved: () => void;
}) {
  const [credential, setCredential] = useState("");
  const [project, setProject] = useState(provider?.project ?? "");
  const [location, setLocation] = useState(provider?.location ?? "global");
  const [models, setModels] = useState(
    provider?.models.map((m) => m.split("/").slice(2).join("/")).join(", ") ??
      "",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSave = !saving && (!!provider || !!credential.trim());

  async function handleSave() {
    setSaving(true);
    setError(null);
    await (async () => {
      const modelIds = models
        .split(/[\s,]+/)
        .map((m) => m.trim())
        .filter(Boolean);
      const payload: VertexSettingsPayload = {
        project: project.trim(),
        location: location.trim(),
      };
      // An edit without a new key keeps the stored one.
      if (credential.trim()) payload.apiKey = credential;
      if (modelIds.length) payload.models = modelIds;
      const res = await fetch(
        `${BASE_PATH}/api/settings/model-providers/${VERTEX_PROVIDER_ID}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Failed: ${res.status}`);
      toast("Vertex AI saved");
      setSaving(false);
      onSaved();
    })().catch(async (error) => {
      setError(errorMessage(error, "Failed to save Vertex AI"));
      setSaving(false);
    });
  }

  return (
    <form
      {...stylex.props(styles.form)}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) void handleSave();
      }}
    >
      <div {...stylex.props(styles.formHead)}>
        <IconTile name="gemini" size={28} />
        <SettingRowText>
          <SettingRowTitle>
            {provider ? "Edit Vertex AI" : "Vertex AI"}
          </SettingRowTitle>
          <SettingRowDescription>
            Paste a{" "}
            <a
              href={VERTEX_KEY_URL}
              target="_blank"
              rel="noreferrer"
              {...stylex.props(styles.link)}
            >
              service account key
            </a>{" "}
            with the Vertex AI User role, or a Vertex API key.
          </SettingRowDescription>
        </SettingRowText>
      </div>
      <SettingsFormRow className={stylex.props(styles.singleColumn).className}>
        <SettingsField className={stylex.props(styles.flushField).className}>
          {provider
            ? "Replace key (optional)"
            : "Service account key or API key"}
          <Textarea
            xstyle={styles.keyField}
            rows={4}
            spellCheck={false}
            autoComplete="off"
            value={credential}
            onChange={(e) => setCredential(e.target.value)}
            placeholder='{"type": "service_account", …}'
          />
        </SettingsField>
      </SettingsFormRow>
      <SettingsFormRow>
        <SettingsField className={stylex.props(styles.flushField).className}>
          Project
          <Input
            value={project}
            onChange={(e) => setProject(e.target.value)}
            placeholder={provider?.billedProject ?? "From the key file"}
          />
        </SettingsField>
        <SettingsField className={stylex.props(styles.flushField).className}>
          Location
          <Input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="global"
          />
        </SettingsField>
      </SettingsFormRow>
      <SettingsFormRow className={stylex.props(styles.singleColumn).className}>
        <SettingsField className={stylex.props(styles.flushField).className}>
          Picker models
          <Input
            value={models}
            onChange={(e) => setModels(e.target.value)}
            placeholder="gemini-3.8-flash, gemini-3.1-pro-preview"
          />
        </SettingsField>
      </SettingsFormRow>
      {error && <InlineAlert>{error}</InlineAlert>}
      <SettingsFormActions>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        )}
        <Button variant="primary" type="submit" disabled={!canSave}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </SettingsFormActions>
    </form>
  );
}

function ProviderRow({
  provider: p,
  title,
  tile,
  details,
  menuItems,
  onDiscover,
  onRemove,
}: {
  provider: ProviderInfo;
  /** Extra summary text after the masked key. */
  details?: string;
  /** Replaces the id-based title (the Gemini row names the product). */
  title?: string;
  /** Brand tile name, when it differs from the provider id. */
  tile?: string;
  /** Extra menu items ahead of Discover and Remove. */
  menuItems?: React.ReactNode;
  onDiscover?: (p: ProviderInfo) => void;
  onRemove: (p: ProviderInfo) => void;
}) {
  return (
    <SettingRow className={stylex.props(styles.row, styles.rowTop).className}>
      <IconTile name={tile || p.id} size={28} />
      <SettingRowText>
        <SettingRowTitle>
          {title || p.name || p.id}
          {(title || p.name) && (
            <span {...stylex.props(styles.providerId)}>{p.id}</span>
          )}
        </SettingRowTitle>
        <SettingRowDescription
          className={stylex.props(styles.truncate).className}
        >
          {p.apiKeyMasked || "no API key stored"}
          {details && ` · ${details}`}
          {p.baseURL && ` · ${p.baseURL}`}
          {p.api && " · OpenAI-compatible"}
          {p.catalogModels > 0 &&
            ` · ${p.catalogModels} catalog ${
              p.catalogModels === 1 ? "row" : "rows"
            }`}
          {p.discoverModels && " · discovery on"}
        </SettingRowDescription>
        {p.models.length > 0 ? (
          <div {...stylex.props(styles.models)}>
            {p.models.map((m) => (
              <span key={m} {...stylex.props(styles.model)} title={m}>
                {m.split("/").slice(2).join("/")}
              </span>
            ))}
          </div>
        ) : (
          <div {...sx(styles.noModels, SELECTABLE)}>
            No picker models, so its models are type-in only (pi/{p.id}
            /&lt;model&gt;).
          </div>
        )}
      </SettingRowText>
      <SettingRowControl>
        <Menu.Root>
          <Menu.Trigger
            aria-label={`Manage ${p.id}`}
            render={<RowMenuButton />}
          />
          <Menu.Popup align="end" sideOffset={4}>
            {menuItems}
            {p.canDiscover && onDiscover && (
              <Menu.Item onClick={() => onDiscover(p)}>
                <IconSearch size={20} />
                Discover models
              </Menu.Item>
            )}
            <Menu.Item onClick={() => onRemove(p)} tone="danger">
              <IconTrash size={20} />
              Remove provider
            </Menu.Item>
          </Menu.Popup>
        </Menu.Root>
      </SettingRowControl>
    </SettingRow>
  );
}

function AddProviderForm({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const [id, setId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [baseURL, setBaseURL] = useState("");
  const [models, setModels] = useState("");
  const [custom, setCustom] = useState(false);
  const [name, setName] = useState("");
  const [discover, setDiscover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanId = id.trim().toLowerCase();
  const idValid = /^[a-z0-9-]+$/.test(cleanId);
  const needsBaseURL = (custom || discover) && !baseURL.trim();

  async function handleSave() {
    setSaving(true);
    setError(null);
    await (async () => {
      const modelIds = models
        .split(/[\s,]+/)
        .map((m) => m.trim())
        .filter(Boolean);
      const res = await fetch(
        `${BASE_PATH}/api/settings/model-providers/${encodeURIComponent(cleanId)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            modelProviderSettingsPayload({
              apiKey,
              baseURL,
              models: modelIds,
              custom,
              name,
              discoverModels: discover,
            }),
          ),
        },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Failed: ${res.status}`);
      if (body.discoveryError) {
        toast(`Provider ${cleanId} saved. ${body.discoveryError}`, {
          variant: "error",
        });
      } else if (body.discovery) {
        toast(
          `Provider ${cleanId} saved, ${body.discovery.models.length} models discovered`,
        );
      } else toast(`Provider ${cleanId} saved`);
      onSaved();
    })().catch(async (error) => {
      setError(errorMessage(error, "Failed to save provider"));
      setSaving(false);
    });
  }

  return (
    <SettingsForm>
      <SettingsFormTitle>Add provider</SettingsFormTitle>
      <SettingRowDescription
        className={stylex.props(styles.formIntro).className}
      >
        Use pi's slug for a known provider (xai, openrouter, groq, …), or any id
        with a base URL for an OpenAI-compatible gateway. Models are registered
        in the picker as <code>pi/&lt;provider&gt;/&lt;model&gt;</code>. List
        the provider's own model ids, e.g. <code>grok-4</code> for xai.
      </SettingRowDescription>

      <SettingsFormRow>
        <SettingsField>
          Provider id
          <Input
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder="xai"
            list="model-provider-ids"
          />
          <datalist id="model-provider-ids">
            {COMMON_PROVIDER_IDS.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </SettingsField>
        <SettingsField>
          API key
          <Input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="xai-…"
          />
        </SettingsField>
      </SettingsFormRow>
      <SettingsFormRow>
        <SettingsField>
          Base URL (optional)
          <Input
            value={baseURL}
            onChange={(e) => setBaseURL(e.target.value)}
            placeholder="https://api.x.ai/v1"
          />
        </SettingsField>
        <SettingsField>
          Model ids (optional, comma or space separated)
          <Input
            value={models}
            onChange={(e) => setModels(e.target.value)}
            placeholder={
              PROVIDER_MODEL_DEFAULTS.get(cleanId) || "grok-4, grok-4-mini"
            }
          />
        </SettingsField>
      </SettingsFormRow>

      <SettingsFormRow>
        <SettingsField>
          Display name (optional)
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="My gateway"
          />
        </SettingsField>
        <div {...stylex.props(styles.options)}>
          <label {...stylex.props(styles.option)}>
            <Checkbox
              checked={custom}
              onCheckedChange={(v) => setCustom(v === true)}
            />
            OpenAI-compatible gateway (id not known to pi)
          </label>
          <label {...stylex.props(styles.option)}>
            <Checkbox
              checked={discover}
              onCheckedChange={(v) => setDiscover(v === true)}
            />
            Discover models from /v1/models on save
          </label>
        </div>
      </SettingsFormRow>
      {needsBaseURL && (
        <SettingsHint>A base URL is required for these options.</SettingsHint>
      )}

      {error && <InlineAlert>{error}</InlineAlert>}

      <SettingsFormActions>
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button
          variant="primary"
          onClick={handleSave}
          disabled={
            saving || !cleanId || !idValid || !apiKey.trim() || needsBaseURL
          }
        >
          {saving ? "Saving…" : "Save provider"}
        </Button>
      </SettingsFormActions>
    </SettingsForm>
  );
}
