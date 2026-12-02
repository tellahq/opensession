/**
 * The company roadmap store: direction, initiatives and ideas (the model and
 * its helpers are in src/shared/roadmap.ts). One instance-wide roadmap that
 * everyone signed in shares, edited from Library → Roadmap and by agents
 * through the opensession-roadmap tools (agents/slack/roadmap-tools.ts).
 *
 * Storage: one JSON file under stateDir("roadmap"), written atomically, with
 * every read-modify-write serialized. Mutations broadcast `roadmap_changed`
 * so open pages reload, and mirror into the audit log.
 */
import { randomUUIDv7 } from "bun";
import {
  EMPTY_ROADMAP,
  INITIATIVE_HEALTHS,
  IDEA_STATUSES,
  ROADMAP_HORIZONS,
  SIGNAL_SOURCES,
  productSlug,
  resolveProduct,
  sameIdeaTitle,
  type Idea,
  type IdeaStatus,
  type Initiative,
  type InitiativeHealth,
  type Roadmap,
  type RoadmapHorizon,
  type RoadmapLink,
  type RoadmapProduct,
  type RoadmapSignal,
  type RoadmapUpdate,
  type SignalSource,
} from "../shared/roadmap";
import { audit } from "./audit";
import { stateDir } from "./paths";
import { keyedOrder, readTextIfExists } from "./shared/async-fs";
import { writeJsonAtomicAsync } from "./shared/atomic-write";
import { broadcastToAll } from "./ws-hub";

/** Resolved per call so a test or dev instance that repoints the state root
 *  never touches the live roadmap. */
function roadmapPath(): string {
  return `${stateDir("roadmap")}/roadmap.json`;
}

const LIMITS = {
  title: 200,
  summary: 8_000,
  direction: 8_000,
  target: 80,
  owner: 80,
  update: 4_000,
  signal: 2_000,
  who: 120,
  url: 2_000,
  initiatives: 300,
  products: 20,
  productName: 60,
  reposPerProduct: 50,
  ideas: 3_000,
  signalsPerIdea: 200,
  updatesPerInitiative: 200,
  linksPerInitiative: 300,
};

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function optional(value: unknown, max: number): string | undefined {
  return clean(value, max) || undefined;
}

export function isHorizon(value: unknown): value is RoadmapHorizon {
  return ROADMAP_HORIZONS.includes(value as RoadmapHorizon);
}
export function isHealth(value: unknown): value is InitiativeHealth {
  return INITIATIVE_HEALTHS.includes(value as InitiativeHealth);
}
export function isIdeaStatus(value: unknown): value is IdeaStatus {
  return IDEA_STATUSES.includes(value as IdeaStatus);
}
export function isSignalSource(value: unknown): value is SignalSource {
  return SIGNAL_SOURCES.includes(value as SignalSource);
}

/** A link's URL: http(s) only, so a stored link never becomes a script. */
function safeUrl(value: unknown): string | undefined {
  const url = clean(value, LIMITS.url);
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

async function readStore(): Promise<Roadmap> {
  try {
    const text = await readTextIfExists(roadmapPath());
    if (text !== undefined) {
      const parsed = JSON.parse(text) as Partial<Roadmap>;
      return {
        direction: parsed.direction ?? { ...EMPTY_ROADMAP.direction },
        products: parsed.products ?? [],
        initiatives: parsed.initiatives ?? [],
        ideas: parsed.ideas ?? [],
      };
    }
  } catch (e) {
    console.error("[roadmap] failed to read store:", e);
  }
  return structuredClone(EMPTY_ROADMAP);
}

const storeOrder = keyedOrder();

/** One serialized read-modify-write. `fn` mutates the store in place and
 *  returns what the caller gets back; a throw writes nothing. */
async function mutate<T>(fn: (store: Roadmap) => T): Promise<T> {
  const result = await storeOrder(roadmapPath(), async () => {
    const store = await readStore();
    const out = fn(store);
    await writeJsonAtomicAsync(roadmapPath(), store);
    return out;
  });
  broadcastToAll({ type: "roadmap_changed" });
  return result;
}

export function getRoadmap(): Promise<Roadmap> {
  return readStore();
}

function now(): string {
  return new Date().toISOString();
}

function newId(prefix: string): string {
  return `${prefix}-${randomUUIDv7()}`;
}

function findInitiative(store: Roadmap, id: string): Initiative {
  const item = store.initiatives.find((i) => i.id === id);
  if (!item) throw new Error(`unknown initiative "${id}"`);
  return item;
}

function findIdea(store: Roadmap, id: string): Idea {
  const item = store.ideas.find((i) => i.id === id);
  if (!item) throw new Error(`unknown idea "${id}"`);
  return item;
}

/** The product an item is filed under: a known product's id, or undefined
 *  for the company level. Names resolve too, any case. */
function productOf(store: Roadmap, ref: unknown): string | undefined {
  return typeof ref === "string" ? resolveProduct(store, ref)?.id : undefined;
}

// ── Direction ────────────────────────────────────────────────────────────────

/** The company's direction, or a product's (`product`, an id or a name). */
export async function setDirection(
  text: string,
  by?: string,
  product?: string,
): Promise<Roadmap["direction"]> {
  const direction = await mutate((store) => {
    const next = {
      text: clean(text, LIMITS.direction),
      updatedAt: now(),
      ...(by ? { updatedBy: by } : {}),
    };
    const owner = resolveProduct(store, product);
    if (owner) owner.direction = next;
    else store.direction = next;
    return next;
  });
  audit({
    kind: "roadmap_direction",
    by,
    product,
    message: direction.text,
  });
  return direction;
}

// ── Products ─────────────────────────────────────────────────────────────────

function cleanRepos(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const repos = value
    .filter((r): r is string => typeof r === "string")
    .map((r) => r.trim().slice(0, 200))
    .filter(Boolean);
  return [...new Set(repos)].slice(0, LIMITS.reposPerProduct);
}

export async function createProduct(
  input: { name?: unknown; repos?: unknown },
  by?: string,
): Promise<RoadmapProduct> {
  const name = clean(input.name, LIMITS.productName);
  if (!name) throw new Error("a product needs a name");
  const product = await mutate((store) => {
    if (store.products.length >= LIMITS.products)
      throw new Error("there are too many products");
    if (store.products.some((p) => p.name.toLowerCase() === name.toLowerCase()))
      throw new Error(`there is already a product called ${name}`);
    const base = productSlug(name);
    let id = base === "company" || base === "all" ? `${base}-product` : base;
    for (let n = 2; store.products.some((p) => p.id === id); n++)
      id = `${base}-${n}`;
    const product: RoadmapProduct = {
      id,
      name,
      repos: cleanRepos(input.repos),
      direction: { text: "" },
      createdAt: now(),
      ...(by ? { createdBy: by } : {}),
    };
    store.products.push(product);
    return product;
  });
  audit({ kind: "roadmap_product_added", by, message: name });
  return product;
}

export async function updateProduct(
  id: string,
  patch: { name?: unknown; repos?: unknown },
  by?: string,
): Promise<RoadmapProduct> {
  const product = await mutate((store) => {
    const product = store.products.find((p) => p.id === id);
    if (!product) throw new Error(`unknown product "${id}"`);
    const name = clean(patch.name, LIMITS.productName);
    if (name) {
      if (
        store.products.some(
          (p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase(),
        )
      )
        throw new Error(`there is already a product called ${name}`);
      product.name = name;
    }
    if (patch.repos !== undefined) product.repos = cleanRepos(patch.repos);
    return product;
  });
  audit({ kind: "roadmap_product_updated", by, message: product.name });
  return product;
}

/** Remove a product. Its initiatives and ideas stay, at the company level. */
export async function deleteProduct(id: string, by?: string): Promise<void> {
  const name = await mutate((store) => {
    const product = store.products.find((p) => p.id === id);
    if (!product) throw new Error(`unknown product "${id}"`);
    store.products = store.products.filter((p) => p.id !== id);
    for (const item of [...store.initiatives, ...store.ideas])
      if (item.product === id) delete item.product;
    return product.name;
  });
  audit({ kind: "roadmap_product_deleted", by, message: name });
}

// ── Initiatives ──────────────────────────────────────────────────────────────

export interface InitiativeInput {
  /** A product id or name; absent for the company level. */
  product?: unknown;
  title?: unknown;
  summary?: unknown;
  horizon?: unknown;
  health?: unknown;
  target?: unknown;
  owner?: unknown;
}

export async function createInitiative(
  input: InitiativeInput,
  by?: string,
): Promise<Initiative> {
  const title = clean(input.title, LIMITS.title);
  if (!title) throw new Error("an initiative needs a title");
  const at = now();
  const horizon = isHorizon(input.horizon) ? input.horizon : "next";
  const item: Initiative = {
    id: newId("ini"),
    title,
    summary: clean(input.summary, LIMITS.summary),
    horizon,
    ...(isHealth(input.health) ? { health: input.health } : {}),
    ...(optional(input.target, LIMITS.target)
      ? { target: optional(input.target, LIMITS.target) }
      : {}),
    ...(optional(input.owner, LIMITS.owner)
      ? { owner: optional(input.owner, LIMITS.owner) }
      : {}),
    links: [],
    updates: [],
    createdAt: at,
    updatedAt: at,
    ...(by ? { createdBy: by } : {}),
    ...(horizon === "done" ? { completedAt: at } : {}),
  };
  await mutate((store) => {
    if (store.initiatives.length >= LIMITS.initiatives)
      throw new Error("the roadmap is full: close or delete an initiative");
    const product = productOf(store, input.product);
    if (product) item.product = product;
    store.initiatives.push(item);
  });
  audit({ kind: "roadmap_initiative_added", by, message: title });
  return item;
}

/** `null` clears an optional field; `product: null` moves it to the
 *  company level. */
export interface InitiativePatch {
  product?: unknown;
  title?: unknown;
  summary?: unknown;
  horizon?: unknown;
  health?: unknown;
  target?: unknown;
  owner?: unknown;
}

export async function updateInitiative(
  id: string,
  patch: InitiativePatch,
  by?: string,
): Promise<Initiative> {
  const item = await mutate((store) => {
    const item = findInitiative(store, id);
    const title = clean(patch.title, LIMITS.title);
    if (title) item.title = title;
    if (patch.product === null) delete item.product;
    else if (typeof patch.product === "string") {
      const product = productOf(store, patch.product);
      if (product) item.product = product;
      else delete item.product;
    }
    if (typeof patch.summary === "string")
      item.summary = clean(patch.summary, LIMITS.summary);
    if (isHorizon(patch.horizon) && patch.horizon !== item.horizon) {
      item.horizon = patch.horizon;
      if (patch.horizon === "done") item.completedAt = now();
      else delete item.completedAt;
      // Moving an initiative moves it to the end of its new column.
      store.initiatives = [
        ...store.initiatives.filter((i) => i.id !== id),
        item,
      ];
    }
    if (patch.health === null) delete item.health;
    else if (isHealth(patch.health)) item.health = patch.health;
    for (const key of ["target", "owner"] as const) {
      if (patch[key] === null) delete item[key];
      else if (typeof patch[key] === "string") {
        const value = optional(patch[key], LIMITS[key]);
        if (value) item[key] = value;
        else delete item[key];
      }
    }
    item.updatedAt = now();
    return item;
  });
  audit({ kind: "roadmap_initiative_updated", by, message: item.title });
  return item;
}

export async function deleteInitiative(id: string, by?: string): Promise<void> {
  const title = await mutate((store) => {
    const item = findInitiative(store, id);
    store.initiatives = store.initiatives.filter((i) => i.id !== id);
    // Its ideas go back to the pile rather than pointing at nothing.
    for (const idea of store.ideas)
      if (idea.initiativeId === id) {
        delete idea.initiativeId;
        if (idea.status === "planned") idea.status = "new";
      }
    return item.title;
  });
  audit({ kind: "roadmap_initiative_deleted", by, message: title });
}

export async function postInitiativeUpdate(
  id: string,
  input: { text?: unknown; health?: unknown },
  by?: string,
): Promise<RoadmapUpdate> {
  const text = clean(input.text, LIMITS.update);
  if (!text) throw new Error("an update needs text");
  const update: RoadmapUpdate = {
    id: newId("upd"),
    at: now(),
    text,
    ...(by ? { by } : {}),
    ...(isHealth(input.health) ? { health: input.health } : {}),
  };
  await mutate((store) => {
    const item = findInitiative(store, id);
    item.updates.push(update);
    if (item.updates.length > LIMITS.updatesPerInitiative)
      item.updates = item.updates.slice(-LIMITS.updatesPerInitiative);
    if (update.health) item.health = update.health;
    item.updatedAt = update.at;
  });
  audit({ kind: "roadmap_initiative_update", by, message: text });
  return update;
}

export async function linkWork(
  id: string,
  input: { sessionId?: unknown; url?: unknown; title?: unknown },
  by?: string,
): Promise<RoadmapLink> {
  const sessionId = clean(input.sessionId, 200);
  const url = safeUrl(input.url);
  if (!sessionId && !url)
    throw new Error("link a session id or an http(s) URL");
  const kind: RoadmapLink["kind"] = sessionId
    ? "session"
    : /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/.test(url!)
      ? "pr"
      : "url";
  const ref = sessionId || url!;
  return mutate((store) => {
    const item = findInitiative(store, id);
    const existing = item.links.find((l) => l.kind === kind && l.ref === ref);
    const title = optional(input.title, LIMITS.title);
    if (existing) {
      if (title) existing.title = title;
      return existing;
    }
    if (item.links.length >= LIMITS.linksPerInitiative)
      throw new Error("this initiative has too many links");
    const link: RoadmapLink = {
      id: newId("lnk"),
      kind,
      ref,
      ...(title ? { title } : {}),
      addedAt: now(),
      ...(by ? { addedBy: by } : {}),
    };
    item.links.push(link);
    item.updatedAt = link.addedAt;
    return link;
  });
}

export async function unlinkWork(id: string, linkId: string): Promise<void> {
  await mutate((store) => {
    const item = findInitiative(store, id);
    item.links = item.links.filter((l) => l.id !== linkId);
  });
}

// ── Ideas ────────────────────────────────────────────────────────────────────

export interface SignalInput {
  source?: unknown;
  text?: unknown;
  who?: unknown;
  url?: unknown;
  sessionId?: unknown;
}

function makeSignal(input: SignalInput, by?: string): RoadmapSignal | null {
  const text = clean(input.text, LIMITS.signal);
  if (!text) return null;
  const who = optional(input.who, LIMITS.who);
  const url = safeUrl(input.url);
  const sessionId = optional(input.sessionId, 200);
  return {
    id: newId("sig"),
    at: now(),
    source: isSignalSource(input.source) ? input.source : "team",
    text,
    ...(who ? { who } : {}),
    ...(url ? { url } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(by ? { by } : {}),
  };
}

function addSignal(idea: Idea, signal: RoadmapSignal): void {
  idea.signals.push(signal);
  if (idea.signals.length > LIMITS.signalsPerIdea)
    idea.signals = idea.signals.slice(-LIMITS.signalsPerIdea);
  idea.updatedAt = signal.at;
}

/**
 * File an idea, or add evidence to one that exists: `ideaId` names it, or an
 * idea with the same title is found. A dismissed idea asked for again stays
 * dismissed, but its demand still grows, so the pile shows it came back.
 */
export async function suggestIdea(
  input: {
    title?: unknown;
    problem?: unknown;
    /** A product id or name for a new idea; absent for the company level.
     *  Evidence added to an idea that exists keeps that idea's product. */
    product?: unknown;
    ideaId?: unknown;
    initiativeId?: unknown;
    signal?: SignalInput;
  },
  by?: string,
): Promise<{ idea: Idea; merged: boolean }> {
  const title = clean(input.title, LIMITS.title);
  const ideaId = clean(input.ideaId, 200);
  if (!title && !ideaId) throw new Error("an idea needs a title");
  const signal = input.signal ? makeSignal(input.signal, by) : null;
  const result = await mutate((store) => {
    const existing = ideaId
      ? findIdea(store, ideaId)
      : store.ideas.find((i) => sameIdeaTitle(i.title, title));
    if (existing) {
      if (signal) addSignal(existing, signal);
      const problem = clean(input.problem, LIMITS.summary);
      if (problem && !existing.problem) existing.problem = problem;
      existing.updatedAt = now();
      return { idea: existing, merged: true };
    }
    if (store.ideas.length >= LIMITS.ideas)
      throw new Error("the idea list is full: dismiss or delete some ideas");
    const initiativeId = clean(input.initiativeId, 200);
    const initiative = initiativeId
      ? findInitiative(store, initiativeId)
      : undefined;
    // Planned into an initiative, an idea takes that initiative's product.
    const product = initiative
      ? initiative.product
      : productOf(store, input.product);
    const at = now();
    const idea: Idea = {
      id: newId("idea"),
      ...(product ? { product } : {}),
      title,
      ...(optional(input.problem, LIMITS.summary)
        ? { problem: optional(input.problem, LIMITS.summary) }
        : {}),
      status: initiativeId ? "planned" : "new",
      ...(initiativeId ? { initiativeId } : {}),
      signals: signal ? [signal] : [],
      createdAt: at,
      updatedAt: at,
      ...(by ? { createdBy: by } : {}),
    };
    store.ideas.push(idea);
    return { idea, merged: false };
  });
  audit({
    kind: result.merged ? "roadmap_idea_signal" : "roadmap_idea_added",
    by,
    message: result.idea.title,
  });
  return result;
}

export interface IdeaPatch {
  /** A product id or name; null moves it to the company level. */
  product?: unknown;
  title?: unknown;
  problem?: unknown;
  status?: unknown;
  /** An initiative id plans the idea into it; null takes it out. */
  initiativeId?: unknown;
}

export async function updateIdea(
  id: string,
  patch: IdeaPatch,
  by?: string,
): Promise<Idea> {
  const idea = await mutate((store) => {
    const idea = findIdea(store, id);
    const title = clean(patch.title, LIMITS.title);
    if (title) idea.title = title;
    if (patch.product === null) delete idea.product;
    else if (typeof patch.product === "string") {
      const product = productOf(store, patch.product);
      if (product) idea.product = product;
      else delete idea.product;
    }
    if (patch.problem === null) delete idea.problem;
    else if (typeof patch.problem === "string") {
      const problem = optional(patch.problem, LIMITS.summary);
      if (problem) idea.problem = problem;
      else delete idea.problem;
    }
    if (patch.initiativeId === null) {
      delete idea.initiativeId;
      if (idea.status === "planned") idea.status = "new";
    } else if (typeof patch.initiativeId === "string" && patch.initiativeId) {
      findInitiative(store, patch.initiativeId);
      idea.initiativeId = patch.initiativeId;
      idea.status = "planned";
    }
    if (isIdeaStatus(patch.status)) {
      idea.status = patch.status;
      if (patch.status !== "planned") delete idea.initiativeId;
    }
    idea.updatedAt = now();
    return idea;
  });
  audit({ kind: "roadmap_idea_updated", by, message: idea.title });
  return idea;
}

export async function deleteIdea(id: string, by?: string): Promise<void> {
  const title = await mutate((store) => {
    const idea = findIdea(store, id);
    store.ideas = store.ideas.filter((i) => i.id !== id);
    return idea.title;
  });
  audit({ kind: "roadmap_idea_deleted", by, message: title });
}
