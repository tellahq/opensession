import { getSchema } from "@tiptap/core";
import { EditorState, type Plugin, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { prosemirrorJSONToYXmlFragment, ySyncPlugin } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import {
  DOCS_FRAGMENT,
  docsSchemaExtensions,
} from "../../../../shared/docs/schema";

export const schema = getSchema(docsSchemaExtensions());

export const text = (value: string) => ({ type: "text", text: value });
export const paragraph = (...content: object[]) => ({
  type: "paragraph",
  content,
});

/**
 * One person's editor on a page, for tests: its state bound to a Yjs document the
 * way the editor binds it, without a DOM. What it dispatches reaches the
 * other person's state as the change the collaboration binding makes.
 */
function editorOn(ydoc: Y.Doc, plugins: Plugin[]) {
  const sync = ySyncPlugin(ydoc.getXmlFragment(DOCS_FRAGMENT));
  // The binding's own view hooks, once it is attached (it renders the
  // page into the state first, before there is anything to update).
  let update: ((view: EditorView, before: EditorState) => void) | undefined;
  const view = {
    state: EditorState.create({ schema, plugins: [sync, ...plugins] }),
    hasFocus: () => false,
    dispatch(tr: Transaction) {
      const before = view.state;
      view.state = view.state.apply(tr);
      update?.(asView, before);
    },
  };
  // SAFETY: the binding reads `state`, `dispatch` and `hasFocus` only.
  const asView = view as EditorView;
  const bound = sync.spec.view?.(asView);
  update = (current, before) => bound?.update?.(current, before);
  return view;
}

/** Ada and Bo on one page, each change sent to the other as it is made. */
export function peers(blocks: object[], plugins: () => Plugin[] = () => []) {
  const first = new Y.Doc();
  const second = new Y.Doc();
  prosemirrorJSONToYXmlFragment(
    schema,
    { type: "doc", content: blocks },
    first.getXmlFragment(DOCS_FRAGMENT),
  );
  Y.applyUpdate(second, Y.encodeStateAsUpdate(first));
  first.on("update", (update: Uint8Array) => Y.applyUpdate(second, update));
  second.on("update", (update: Uint8Array) => Y.applyUpdate(first, update));
  return { ada: editorOn(first, plugins()), bo: editorOn(second, plugins()) };
}

export type Peer = ReturnType<typeof editorOn>;
