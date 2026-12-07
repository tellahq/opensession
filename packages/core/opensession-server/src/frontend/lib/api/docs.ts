import useSWR, { mutate } from "swr";
import { z } from "zod";
import type {
  DocsActivity,
  DocsHistoryEntry,
  DocsPage,
  DocsSearchHit,
  DocsSpaceInfo,
  DocsTrashEntry,
  DocsTreeEntry,
} from "../../../shared/docs/types";
import { API_BASE, request } from "./request";

/** Docs API (server: routes/docs.ts). */

const q = (params: Record<string, string | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== null) search.set(key, value);
  return search.toString();
};

export const docsKeys = {
  spaces: "docs:spaces",
  tree: (space: string) => `docs:tree:${space}`,
  backlinks: (space: string, path: string) => `docs:backlinks:${space}:${path}`,
  activity: "docs:activity",
  trash: (space: string) => `docs:trash:${space}`,
};

export function fetchDocsSpaces() {
  return request<{ spaces: DocsSpaceInfo[] }>("/docs/spaces").then(
    (r) => r.spaces,
  );
}

export function fetchDocsTree(space: string) {
  return request<{ entries: DocsTreeEntry[] }>(
    `/docs/tree?${q({ space })}`,
  ).then((r) => r.entries);
}

export function fetchDocsPage(space: string, path: string) {
  return request<{ page: DocsPage }>(`/docs/page?${q({ space, path })}`).then(
    (r) => r.page,
  );
}

export function createDocsPage(
  space: string,
  input: {
    parent?: string | null;
    folder?: string | null;
    title?: string;
    markdown?: string;
  },
) {
  return request<{ page: DocsPage }>("/docs/pages", {
    method: "POST",
    body: { space, ...input },
  }).then((r) => r.page);
}

export function createDocsFolder(space: string, path: string) {
  return request<{ path: string }>("/docs/folders", {
    method: "POST",
    body: { space, path },
  }).then((r) => r.path);
}

export function moveDocsEntry(
  space: string,
  from: string,
  to: string | null,
  options: { toSpace?: string; toFolder?: string | null } = {},
) {
  return request<{ space: string; path: string }>("/docs/move", {
    method: "POST",
    body: { space, from, to, ...options },
  });
}

export function deleteDocsEntry(space: string, path: string) {
  return request<{ ok: true }>(`/docs/page?${q({ space, path })}`, {
    method: "DELETE",
  });
}

export function fetchDocsTrash(space: string) {
  return request<{ entries: DocsTrashEntry[] }>(
    `/docs/trash?${q({ space })}`,
  ).then((r) => r.entries);
}

export function restoreDocsTrash(space: string, path: string) {
  return request<{ path: string }>("/docs/trash/restore", {
    method: "POST",
    body: { space, path },
  }).then((r) => r.path);
}

export function deleteDocsForever(space: string, path: string) {
  return request<{ ok: true }>(`/docs/trash?${q({ space, path })}`, {
    method: "DELETE",
  });
}

export function searchDocs(
  query: string,
  options: { space?: string; limit?: number } = {},
) {
  return request<{ hits: DocsSearchHit[] }>(
    `/docs/search?${q({ q: query, space: options.space, limit: options.limit ? String(options.limit) : undefined })}`,
  ).then((r) => r.hits);
}

export function fetchDocsBacklinks(space: string, path: string) {
  return request<{ hits: DocsSearchHit[] }>(
    `/docs/backlinks?${q({ space, path })}`,
  ).then((r) => r.hits);
}

export function resolveDocsLink(space: string, target: string, from?: string) {
  return request<{ path: string | null }>(
    `/docs/resolve?${q({ space, target, from })}`,
  ).then((r) => r.path);
}

/** Where the page written at `path` in commit `version` is now, or null
 *  once it is gone (see DocsService.locate). */
export function locateDocsPage(space: string, path: string, version: string) {
  return request<{ path: string | null }>(
    `/docs/locate?${q({ space, path, version })}`,
  ).then((r) => r.path);
}

export function fetchDocsHistory(space: string, path: string) {
  return request<{ entries: DocsHistoryEntry[] }>(
    `/docs/history?${q({ space, path })}`,
  ).then((r) => r.entries);
}

export function fetchDocsVersion(space: string, path: string, sha: string) {
  return request<{ markdown: string }>(
    `/docs/version?${q({ space, path, sha })}`,
  ).then((r) => r.markdown);
}

/**
 * Make version `sha` the page's text again. `at` is the page's newest
 * version as the history showed it: it says which page is meant, so the
 * restore fails if that page moved, went, or was replaced meanwhile.
 */
export function restoreDocsVersion(
  space: string,
  path: string,
  sha: string,
  at: string,
) {
  return request<{ page: DocsPage }>("/docs/restore-version", {
    method: "POST",
    body: { space, path, sha, at },
  }).then((r) => r.page);
}

export function fetchDocsActivity() {
  return request<{ activity: DocsActivity[] }>("/docs/activity").then(
    (r) => r.activity,
  );
}

const uploadResponse = z.object({
  path: z.string().optional(),
  link: z.string().optional(),
  error: z.string().optional(),
});

export async function uploadDocsFile(space: string, page: string, file: File) {
  const res = await fetch(
    `${API_BASE}/docs/upload?${q({ space, page, name: file.name || "image.png" })}`,
    {
      method: "POST",
      body: file,
      headers: { "Content-Type": file.type || "application/octet-stream" },
    },
  );
  const parsed = uploadResponse.safeParse(await res.json().catch(() => null));
  const body = parsed.success ? parsed.data : null;
  if (!res.ok || !body?.path || !body.link)
    throw new Error(body?.error || "Upload failed.");
  return { path: body.path, link: body.link };
}

/** URL of a file in a space, for <img src>. */
export function docsFileUrl(space: string, path: string): string {
  return `${API_BASE}/docs/file?${q({ space, path })}`;
}

// ---------------------------------------------------------------------------
// Hooks

export function useDocsSpaces() {
  return useSWR(docsKeys.spaces, fetchDocsSpaces, { revalidateOnFocus: false });
}

export function useDocsTree(space: string | null | undefined) {
  return useSWR(
    space ? docsKeys.tree(space) : null,
    () => fetchDocsTree(space!),
    {
      refreshInterval: 30_000,
      keepPreviousData: true,
    },
  );
}

export function useDocsBacklinks(space: string, path: string) {
  return useSWR(
    docsKeys.backlinks(space, path),
    () => fetchDocsBacklinks(space, path),
    {
      refreshInterval: 60_000,
    },
  );
}

export function useDocsActivity() {
  return useSWR(docsKeys.activity, fetchDocsActivity, {
    refreshInterval: 60_000,
  });
}

export function useDocsTrash(space: string | null) {
  return useSWR(space ? docsKeys.trash(space) : null, () =>
    fetchDocsTrash(space!),
  );
}

/** Refetch everything that lists pages after a change. */
export function refreshDocs(space?: string) {
  void mutate((key) => {
    const parsed = z.string().safeParse(key);
    if (!parsed.success) return false;
    const name = parsed.data;
    return (
      name.startsWith("docs:") &&
      name !== docsKeys.spaces &&
      (!space ||
        !name.startsWith("docs:tree:") ||
        name === docsKeys.tree(space))
    );
  });
}
