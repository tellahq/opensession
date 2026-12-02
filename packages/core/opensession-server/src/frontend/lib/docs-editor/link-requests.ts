/**
 * Cmd/Ctrl+K in a page: the editor's shortcut asks the format toolbar to
 * edit the selection's link. A counter the toolbar reads, so each press is
 * one request.
 */
export interface LinkRequests {
  request: () => void;
  get: () => number;
  subscribe: (listener: () => void) => () => void;
}

export function createLinkRequests(): LinkRequests {
  let count = 0;
  const listeners = new Set<() => void>();
  return {
    request: () => {
      count++;
      for (const listener of listeners) listener();
    },
    get: () => count,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
