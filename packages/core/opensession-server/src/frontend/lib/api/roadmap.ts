import type {
  Idea,
  IdeaStatus,
  RoadmapDirection,
  RoadmapProduct,
  Initiative,
  InitiativeHealth,
  Roadmap,
  RoadmapHorizon,
  RoadmapLink,
  RoadmapUpdate,
  SignalSource,
} from "../../../shared/roadmap";
import { getCurrentUser } from "../../components/UserPicker";
import { request } from "./request";

// The company roadmap (server/routes/roadmap.ts). Writes carry the person's
// name for an instance without sign-in; a signed-in request is attributed
// by the server.

export interface InitiativeFields {
  /** A product id; null for the company level. */
  product?: string | null;
  title?: string;
  summary?: string;
  horizon?: RoadmapHorizon;
  health?: InitiativeHealth | null;
  target?: string | null;
  owner?: string | null;
}

export interface IdeaFields {
  /** A product id; null for the company level. */
  product?: string | null;
  title?: string;
  problem?: string;
  status?: IdeaStatus;
  /** Plans the idea into this initiative; null takes it out. */
  initiativeId?: string | null;
}

export interface NewIdeaFields {
  title: string;
  /** A product id; absent for the company level. */
  product?: string;
  /** Add the evidence to this idea instead of filing a new one. */
  ideaId?: string;
  problem?: string;
  signal?: { source: SignalSource; text: string; who?: string; url?: string };
}

export interface InitiativeUpdateFields {
  text: string;
  /** Sets the initiative's health along with the update. */
  health?: InitiativeHealth;
}

export interface ProductFields {
  name?: string;
  /** Registered repository ids. */
  repos?: string[];
}

interface DirectionFields {
  text: string;
  /** A product id for that product's direction. */
  product?: string;
}

type WriteBody =
  | ProductFields
  | DirectionFields
  | InitiativeFields
  | IdeaFields
  | NewIdeaFields
  | InitiativeUpdateFields
  | { url?: string; sessionId?: string; title?: string };

interface Done {
  ok: boolean;
}

function send<T>(path: string, method: string, body?: WriteBody): Promise<T> {
  return request<T>(`/roadmap${path}`, {
    method,
    body: { ...body, user: getCurrentUser() },
    label: "Couldn't save the roadmap",
  });
}

export function fetchRoadmap(): Promise<Roadmap> {
  return request("/roadmap", { label: "Couldn't load the roadmap" });
}

/** The company's direction, or `product`'s. */
export function saveDirection(
  text: string,
  product?: string,
): Promise<{ direction: RoadmapDirection }> {
  const body: DirectionFields = { text };
  if (product) body.product = product;
  return send("/direction", "PUT", body);
}

export function createProductApi(
  fields: ProductFields,
): Promise<{ product: RoadmapProduct }> {
  return send("/products", "POST", fields);
}

export function updateProductApi(
  id: string,
  fields: ProductFields,
): Promise<{ product: RoadmapProduct }> {
  return send(`/products/${encodeURIComponent(id)}`, "PATCH", fields);
}

export function deleteProductApi(id: string): Promise<Done> {
  return send(`/products/${encodeURIComponent(id)}`, "DELETE");
}

export function createInitiativeApi(
  fields: InitiativeFields,
): Promise<{ initiative: Initiative }> {
  return send("/initiatives", "POST", fields);
}

export function updateInitiativeApi(
  id: string,
  fields: InitiativeFields,
): Promise<{ initiative: Initiative }> {
  return send(`/initiatives/${encodeURIComponent(id)}`, "PATCH", fields);
}

export function deleteInitiativeApi(id: string): Promise<Done> {
  return send(`/initiatives/${encodeURIComponent(id)}`, "DELETE");
}

export function postInitiativeUpdateApi(
  id: string,
  update: InitiativeUpdateFields,
): Promise<{ update: RoadmapUpdate }> {
  return send(`/initiatives/${encodeURIComponent(id)}/updates`, "POST", update);
}

export function linkInitiativeApi(
  id: string,
  link: { url?: string; sessionId?: string; title?: string },
): Promise<{ link: RoadmapLink }> {
  return send(`/initiatives/${encodeURIComponent(id)}/links`, "POST", link);
}

export function unlinkInitiativeApi(id: string, linkId: string) {
  return send<Done>(
    `/initiatives/${encodeURIComponent(id)}/links/${encodeURIComponent(linkId)}`,
    "DELETE",
  );
}

export function createIdeaApi(
  fields: NewIdeaFields,
): Promise<{ idea: Idea; merged: boolean }> {
  return send("/ideas", "POST", fields);
}

export function updateIdeaApi(
  id: string,
  fields: IdeaFields,
): Promise<{ idea: Idea }> {
  return send(`/ideas/${encodeURIComponent(id)}`, "PATCH", fields);
}

export function deleteIdeaApi(id: string): Promise<Done> {
  return send(`/ideas/${encodeURIComponent(id)}`, "DELETE");
}
