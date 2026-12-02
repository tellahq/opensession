/** Organization and agent artwork stored beside the instance's other durable
 *  state. */

import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { createHash } from "crypto";
import { stateDir } from "./paths";

export const MAX_ORGANIZATION_ICON_BYTES = 4 * 1024 * 1024;
const MAX_ICON_SIDE = 2048;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export class OrganizationIconError extends Error {}

export function organizationIconPath(): string {
  return `${stateDir("organization")}/icon.png`;
}

/** The agent's picture: how the agent's own GitHub bot is drawn in the app
 *  (Settings → General, beside the agent name). Without one the app draws
 *  the bundled Open Session icon. */
export function agentIconPath(): string {
  return `${stateDir("organization")}/agent-icon.png`;
}

function iconRevision(bytes: Uint8Array | null): string | null {
  return bytes
    ? createHash("sha256").update(bytes).digest("hex").slice(0, 12)
    : null;
}

async function iconBytes(path: string): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(path));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function organizationIconRevision(): Promise<string | null> {
  return iconRevision(await organizationIconBytes());
}

export function organizationIconBytes(): Promise<Uint8Array | null> {
  return iconBytes(organizationIconPath());
}

export async function agentIconRevision(): Promise<string | null> {
  return iconRevision(await agentIconBytes());
}

export function agentIconBytes(): Promise<Uint8Array | null> {
  return iconBytes(agentIconPath());
}

function pngDimension(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] * 0x1000000 +
    bytes[offset + 1] * 0x10000 +
    bytes[offset + 2] * 0x100 +
    bytes[offset + 3]
  );
}

/** Check the square PNG prepared by the web or native image picker. */
function checkIcon(bytes: Uint8Array, noun: string): void {
  if (!bytes.length) throw new OrganizationIconError("The upload was empty");
  if (bytes.length > MAX_ORGANIZATION_ICON_BYTES) {
    throw new OrganizationIconError(
      "That image is too large. Icons cap at 4 MB.",
    );
  }
  if (
    bytes.length < 24 ||
    PNG_SIGNATURE.some((byte, index) => bytes[index] !== byte) ||
    String.fromCharCode(...bytes.slice(12, 16)) !== "IHDR"
  ) {
    throw new OrganizationIconError(`${noun} has to be a PNG`);
  }
  const width = pngDimension(bytes, 16);
  const height = pngDimension(bytes, 20);
  if (!width || width !== height || width > MAX_ICON_SIDE) {
    throw new OrganizationIconError(
      `Use a square icon up to ${MAX_ICON_SIDE} × ${MAX_ICON_SIDE} pixels`,
    );
  }
}

async function storeIcon(path: string, bytes: Uint8Array): Promise<void> {
  await mkdir(stateDir("organization"), { recursive: true });
  await writeFile(path, bytes);
}

export async function saveOrganizationIcon(bytes: Uint8Array): Promise<void> {
  checkIcon(bytes, "An organization icon");
  await storeIcon(organizationIconPath(), bytes);
}

export async function removeOrganizationIcon(): Promise<void> {
  await rm(organizationIconPath(), { force: true });
}

export async function saveAgentIcon(bytes: Uint8Array): Promise<void> {
  checkIcon(bytes, "An agent picture");
  await storeIcon(agentIconPath(), bytes);
}

export async function removeAgentIcon(): Promise<void> {
  await rm(agentIconPath(), { force: true });
}
