import * as stylex from "@stylexjs/stylex";
import { BASE_PATH } from "../lib/base";
import React, { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "../ui/button";
import { Modal } from "../ui/modal";
import { OptionSelect } from "../ui/select";
import { InlineAlert } from "../ui/state";
import { IconTile } from "./BrandTile";
import { IconPlus, IconTrash } from "./icons";
import { SectionHeading } from "./Connections";
import { SettingCard } from "../ui/settings";
import type { FeedDescriptor } from "../lib/types";
import { Input } from "../ui/input";
import { errorMessage } from "../lib/error-message";
import { ListRow } from "../ui/list-row";
import {
  color,
  corner,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import { projectScale } from "../lib/sidebar.stylex";

/**
 * Connections → Feed projects. A *project* is a source of work with its own sidebar
 * band; a registered git repo is one kind, an MCP-backed feed (Plain, videos,
 * …) the other. Either way its branches/items become workspaces — see
 * CONCEPTS.md.
 *
 * Only feeds are listed here; repository projects live under Settings →
 * Repositories. The New-project modal walks: pick a
 * connected MCP server
 * → pick its list-tool (live catalog) → fetch a sample call → the field
 * mapping is auto-suggested from the result and stays editable → optional
 * web-panel template → Save. Zero code per new project.
 */

// ── mapping suggester ────────────────────────────────────────────────────────

const jsonValueSchema = z.json();
const jsonObjectSchema = z.record(z.string(), jsonValueSchema);
const stringOrNumberSchema = z.union([z.string(), z.number()]);
type JsonValue = z.infer<typeof jsonValueSchema>;
type JsonObject = z.infer<typeof jsonObjectSchema>;

function jsonObject(value: JsonValue): JsonObject | undefined {
  const result = jsonObjectSchema.safeParse(value);
  return result.success ? result.data : undefined;
}

function findItemsPath(
  value: JsonValue,
): { path: string; sample: JsonObject } | null {
  const queue: Array<{ node: JsonValue; path: string }> = [
    { node: value, path: "" },
  ];
  let guard = 0;
  while (queue.length && guard++ < 500) {
    const { node, path } = queue.shift()!;
    if (Array.isArray(node)) {
      if (node.length === 0) continue;
      const sample = jsonObject(node[0]);
      if (sample) return { path, sample };
      continue;
    }
    const object = jsonObject(node);
    if (object)
      for (const [key, child] of Object.entries(object))
        queue.push({
          node: child,
          path: path ? `${path}.${key}` : key,
        });
  }
  return null;
}

/** Keys of `sample` (one nesting level deep, dot-joined) whose value is a string. */
function stringPaths(sample: JsonObject): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(sample)) {
    if (stringOrNumberSchema.safeParse(value).success) out.push(key);
    else {
      const object = jsonObject(value);
      if (!object) continue;
      for (const [nestedKey, nestedValue] of Object.entries(object))
        if (z.string().safeParse(nestedValue).success)
          out.push(`${key}.${nestedKey}`);
    }
  }
  return out;
}

function pick(paths: string[], patterns: RegExp[]): string {
  for (const p of patterns) {
    const hit = paths.find((k) => p.test(k.split(".").pop() || k));
    if (hit) return hit;
  }
  return "";
}

function valueAtPath(sample: JsonObject, path: string): JsonValue | undefined {
  let value: JsonValue = sample;
  for (const segment of path.split(".")) {
    const object = jsonObject(value);
    if (!object) return undefined;
    value = object[segment];
  }
  return value;
}

function suggestMap(sample: JsonObject) {
  const paths = stringPaths(sample);
  return {
    id: pick(paths, [/^id$/i, /Id$/, /^key$/i, /^slug$/i]),
    title: pick(paths, [/^(name|title|subject|label)$/i]),
    preview: pick(paths, [/^(description|preview|summary|excerpt|text)$/i]),
    ts: pick(paths, [
      /^(updatedAt|updated_at|modifiedAt)$/i,
      /^(createdAt|created_at|date|ts)$/i,
    ]),
    url:
      paths.find((path) =>
        /^https?:\/\//.test(String(valueAtPath(sample, path))),
      ) || "",
    thumbnail: pick(paths, [/thumb/i, /image/i, /avatar/i]),
  };
}

// ── component ────────────────────────────────────────────────────────────────

const styles = stylex.create({
  label: {
    marginBottom: space.s4,
    marginTop: space.s12,
    display: "block",
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  feed: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s20,
    paddingBlock: space.s12,
  },
  feedText: { minWidth: 0, flex: "1 1 0%" },
  feedTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  feedMeta: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    color: color.dim,
  },
  add: {
    display: "flex",
    width: "100%",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s20,
    paddingBlock: space.s12,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  form: {
    maxHeight: projectScale.formMaxHeight,
    overflowY: "auto",
    paddingInline: space.s4,
  },
  pair: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: space.s12,
  },
  triple: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: space.s12,
  },
  split: { display: "grid", gridTemplateColumns: "1fr 2fr", gap: space.s12 },
  splitNext: { marginTop: space.s8 },
  argsRow: { display: "flex", gap: space.s8 },
  shrink0: { flexShrink: 0 },
  sample: {
    maxHeight: projectScale.sampleMaxHeight,
    overflow: "auto",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.page,
    padding: space.s8,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.dim,
  },
  after: { marginTop: space.s12 },
  busy: { marginTop: space.s12, fontSize: text.label, color: color.faint },
  spacer: { flex: "1 1 0%" },
});
const labelCls = stylex.props(styles.label).className;

function parseArgs(text: string): JsonObject {
  let parsed;
  try {
    parsed = JSON.parse(text || "{}");
  } catch {
    throw new Error("Args must be valid JSON");
  }
  const result = jsonObjectSchema.safeParse(parsed);
  if (!result.success) throw new Error("Args must be a JSON object");
  return result.data;
}

export function ProjectsSection() {
  const [feeds, setFeeds] = useState<FeedDescriptor[] | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${BASE_PATH}/api/feeds`);
      if (res.ok) setFeeds((await res.json()).feeds || []);
      else setError(`Failed to load feeds: ${res.status}`);
    } catch (error) {
      setError(errorMessage(error, "Failed to load feeds"));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function remove(id: string) {
    if (
      !confirm(
        `Remove project "${id}"? Its sidebar band disappears; existing workspaces keep working.`,
      )
    )
      return;
    const res = await fetch(
      `${BASE_PATH}/api/feeds/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
    if (!res.ok) setError((await res.json()).error || `Failed: ${res.status}`);
    void load();
  }

  return (
    <>
      <SectionHeading>Feed projects</SectionHeading>
      {error && (
        <InlineAlert onDismiss={() => setError(null)}>{error}</InlineAlert>
      )}
      <SettingCard>
        {(feeds || []).map((f) => (
          <div key={f.id} {...stylex.props(styles.feed)}>
            <IconTile name={f.id} size={30} />
            <div {...stylex.props(styles.feedText)}>
              <div {...stylex.props(styles.feedTitle)}>{f.title}</div>
              <div {...stylex.props(styles.feedMeta)}>
                {f.fromConfig ? "Config project" : "Built-in"} · ref {f.refKind}
                {f.mcpServers?.length
                  ? ` · MCP: ${f.mcpServers.join(", ")}`
                  : ""}
              </div>
            </div>
            {f.fromConfig && (
              <Button
                variant="quiet"
                onClick={() => remove(f.id)}
                aria-label={`Remove ${f.title}`}
                icon={<IconTrash size={20} />}
              />
            )}
          </div>
        ))}
        <ListRow
          variant="bare"
          className={stylex.props(styles.add).className}
          onClick={() => setOpen(true)}
        >
          <IconPlus size={20} /> New feed project
        </ListRow>
      </SettingCard>
      <NewProjectModal
        open={open}
        onClose={() => setOpen(false)}
        onSaved={() => {
          setOpen(false);
          void load();
        }}
      />
    </>
  );
}

function NewProjectModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [servers, setServers] = useState<string[]>([]);
  const [server, setServer] = useState("");
  const [tools, setTools] = useState<{ name: string; description?: string }[]>(
    [],
  );
  const [tool, setTool] = useState("");
  const [argsText, setArgsText] = useState("{}");
  const [path, setPath] = useState("");
  const [map, setMap] = useState({
    id: "",
    title: "",
    preview: "",
    ts: "",
    url: "",
    thumbnail: "",
  });
  const [sampleItem, setSampleItem] = useState<string | null>(null);
  const [panelLabel, setPanelLabel] = useState("");
  const [panelEmbed, setPanelEmbed] = useState("");
  const [panelLinkLabel, setPanelLinkLabel] = useState("");
  const [panelLinkHref, setPanelLinkHref] = useState("");
  const [tileBg, setTileBg] = useState("#64748b");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Connected HTTP servers for the picker.
  useEffect(() => {
    if (!open) return;
    const loadServers = async () => {
      try {
        const res = await fetch(`${BASE_PATH}/api/connections`);
        if (!res.ok) {
          setError(`Failed to load MCP servers: ${res.status}`);
          return;
        }
        const body = await res.json();
        setServers(
          (body.mcpServers || [])
            .filter(
              (server: { transport: string }) => server.transport === "http",
            )
            .map((server: { name: string }) => server.name),
        );
      } catch (error) {
        setError(errorMessage(error, "Failed to load MCP servers"));
      }
    };
    void loadServers();
  }, [open]);

  // Tool catalog on server change.
  useEffect(() => {
    setTools([]);
    setTool("");
    if (!server) return;
    const loadTools = async () => {
      setBusy("Loading tool catalog…");
      try {
        const res = await fetch(
          `${BASE_PATH}/api/connections/mcp/${encodeURIComponent(server)}/tools`,
        );
        const body = await res.json();
        if (!res.ok) {
          setError(body.error || `Failed to load tool catalog: ${res.status}`);
          setBusy(null);
          return;
        }
        const all: { name: string; description?: string }[] = body.tools || [];
        // List-like tools first because feeds are built from collections.
        all.sort((a, b) => {
          const la = /^(list|search|get_all)/.test(a.name) ? 0 : 1;
          const lb = /^(list|search|get_all)/.test(b.name) ? 0 : 1;
          return la - lb || a.name.localeCompare(b.name);
        });
        setTools(all);
      } catch (error) {
        setError(errorMessage(error, "Failed to load tool catalog"));
      }
      setBusy(null);
    };
    void loadTools();
  }, [server]);

  async function fetchSample() {
    setError(null);
    setBusy("Calling the tool…");
    try {
      const args = parseArgs(argsText);
      const res = await fetch(`${BASE_PATH}/api/feeds/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ server, tool, args }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error || `Failed to fetch sample: ${res.status}`);
        setBusy(null);
        return;
      }
      const raw = jsonValueSchema.parse(
        body.result ?? JSON.parse(body.sample || "null"),
      );
      const found = findItemsPath(raw);
      if (!found) {
        setError(
          "No array of items found in the tool result. Try different args or another tool.",
        );
        setBusy(null);
        return;
      }
      setPath(found.path);
      setMap(suggestMap(found.sample));
      setSampleItem(JSON.stringify(found.sample, null, 1).slice(0, 600));
    } catch (error) {
      setError(errorMessage(error, "Failed to fetch sample"));
    }
    setBusy(null);
  }

  async function save() {
    setError(null);
    setBusy("Saving…");
    try {
      const id = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 30);
      if (!id) {
        setError("Give the project a name");
        setBusy(null);
        return;
      }
      const args = parseArgs(argsText);
      const mappedFields = Object.fromEntries(
        Object.entries(map).filter(([, value]) => value),
      );
      const itemsBase = { server, tool, args, map: mappedFields };
      const items = path ? { ...itemsBase, path } : itemsBase;
      const bodyBase = {
        id,
        title: title.trim(),
        refKind: id,
        tileBg,
        mcpServers: [server],
        items,
      };
      const panelBase = { label: panelLabel, embedUrlTemplate: panelEmbed };
      const panel =
        panelLinkLabel && panelLinkHref
          ? {
              ...panelBase,
              links: [{ label: panelLinkLabel, hrefTemplate: panelLinkHref }],
            }
          : panelBase;
      const body = panelLabel && panelEmbed ? { ...bodyBase, panel } : bodyBase;
      const res = await fetch(`${BASE_PATH}/api/feeds`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const out = await res.json();
      if (res.ok) onSaved();
      else setError(out.error || `Failed to save project: ${res.status}`);
    } catch (error) {
      setError(errorMessage(error, "Failed to save project"));
    }
    setBusy(null);
  }

  const canSave =
    !!title.trim() && !!server && !!tool && !!map.id && !!map.title;

  return (
    <Modal.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Modal.Content width="xl">
        <Modal.Header
          title="New project"
          description="A sidebar feed built from one MCP tool call. Pick a server and its list-tool, fetch a sample, then adjust the mapping."
        />
        <div {...stylex.props(styles.form)}>
          <label className={labelCls}>Name</label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Videos, Tickets, Posts…"
          />

          <div {...stylex.props(styles.pair)}>
            <div>
              <label className={labelCls}>MCP server</label>
              <OptionSelect
                label="MCP server"
                value={server}
                options={[
                  { value: "", label: "Pick…" },
                  ...servers.map((s) => ({ value: s, label: s })),
                ]}
                onChange={setServer}
              />
            </div>
            <div>
              <label className={labelCls}>List tool</label>
              <OptionSelect
                label="List tool"
                value={tool}
                disabled={!tools.length}
                options={[
                  {
                    value: "",
                    label: tools.length ? "Pick…" : "Pick a server first",
                  },
                  ...tools.map((t) => ({ value: t.name, label: t.name })),
                ]}
                onChange={setTool}
              />
            </div>
          </div>

          <label className={labelCls}>Tool args (JSON)</label>
          <div {...stylex.props(styles.argsRow)}>
            <Input
              value={argsText}
              onChange={(e) => setArgsText(e.target.value)}
            />
            <Button
              variant="primary"
              xstyle={styles.shrink0}
              onClick={fetchSample}
              disabled={!server || !tool || !!busy}
            >
              Fetch sample
            </Button>
          </div>

          {sampleItem && (
            <>
              <label className={labelCls}>
                Sample item (items path: “{path || "(root)"}”)
              </label>
              <pre {...stylex.props(styles.sample)}>{sampleItem}</pre>
            </>
          )}

          <div {...stylex.props(styles.triple)}>
            {(
              ["id", "title", "preview", "ts", "url", "thumbnail"] as const
            ).map((k) => (
              <div key={k}>
                <label className={labelCls}>
                  {k}
                  {k === "id" || k === "title" ? " *" : ""}
                </label>
                <Input
                  value={map[k]}
                  onChange={(e) =>
                    setMap((m) => ({ ...m, [k]: e.target.value }))
                  }
                  placeholder="field path"
                />
              </div>
            ))}
          </div>

          <label className={labelCls}>
            Panel (optional): tab label and {"{id}"}-templated embed URL
          </label>
          <div {...stylex.props(styles.split)}>
            <Input
              value={panelLabel}
              onChange={(e) => setPanelLabel(e.target.value)}
              placeholder="Video"
            />
            <Input
              value={panelEmbed}
              onChange={(e) => setPanelEmbed(e.target.value)}
              placeholder="https://…/{id}/embed"
            />
          </div>
          <div {...stylex.props(styles.split, styles.splitNext)}>
            <Input
              value={panelLinkLabel}
              onChange={(e) => setPanelLinkLabel(e.target.value)}
              placeholder="Open"
            />
            <Input
              value={panelLinkHref}
              onChange={(e) => setPanelLinkHref(e.target.value)}
              placeholder="https://…/{id}"
            />
          </div>

          <label className={labelCls}>Tile color</label>
          <Input value={tileBg} onChange={(e) => setTileBg(e.target.value)} />

          {error && (
            <InlineAlert className={stylex.props(styles.after).className}>
              {error}
            </InlineAlert>
          )}
          {busy && <div {...stylex.props(styles.busy)}>{busy}</div>}
        </div>
        <Modal.Footer>
          <div {...stylex.props(styles.spacer)} />
          <Modal.Close render={<Button variant="ghost">Cancel</Button>} />
          <Button
            variant="primary"
            onClick={save}
            disabled={!canSave || !!busy}
          >
            Create project
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}
