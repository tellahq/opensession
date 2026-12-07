import type { Editor } from "@tiptap/core";
import { z } from "zod";
import {
  serializeMarkdown,
  type JSONNode,
} from "../../../shared/docs/markdown";

/**
 * Node attributes and awareness states arrive untyped (Tiptap and Yjs keep
 * them as plain JSON). These read them once, at the edge, into the values
 * the editor works with.
 */

/** A string attribute, or null when it is unset or not a string. */
export const stringAttr = z.string().nullable().catch(null);

/** A number attribute, or null when it is unset or not a number. */
export const numberAttr = z.number().finite().nullable().catch(null);

/** The href of the link under the selection, or "". */
export function linkHref(editor: Editor): string {
  return stringAttr.parse(editor.getAttributes("link").href ?? null) ?? "";
}

const collabUser = z.object({ name: z.string(), color: z.string().optional() });
export type CollabUser = z.infer<typeof collabUser>;

/** The `user` a peer publishes in awareness, or null without a name. */
export const awarenessUser = z
  .object({ user: collabUser })
  .transform((state) => state.user)
  .nullable()
  .catch(null);

/** A caret's user as CollaborationCaret hands it to the renderer. */
export const caretUser = collabUser.catch({ name: "" });

/** The editor's page as Markdown, with its frontmatter in front. */
export function editorMarkdown(
  editor: Editor,
  frontmatter: string | null,
): string {
  // SAFETY: the editor's schema is docsSchemaExtensions, the same node set
  // markdown.ts serializes, so its JSON is a JSONNode tree.
  const doc = editor.getJSON() as JSONNode;
  return serializeMarkdown(doc, { frontmatter });
}
