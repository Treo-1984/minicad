/**
 * Historique pour annuler / rétablir. Comme le document est immuable, on
 * garde simplement les versions précédentes et suivantes.
 */

const MAX_UNDO = 200;

/** @template T @param {T} present */
export function createHistory(present) {
  return { past: [], present, future: [] };
}

/** Enregistre une nouvelle version ; efface ce qui pouvait être rétabli. */
export function commit(history, next) {
  if (next === history.present) return history;
  return {
    past: [...history.past, history.present].slice(-MAX_UNDO),
    present: next,
    future: [],
  };
}

export function undo(history) {
  if (history.past.length === 0) return history;
  return {
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  };
}

export function redo(history) {
  if (history.future.length === 0) return history;
  return {
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  };
}

export const canUndo = (history) => history.past.length > 0;
export const canRedo = (history) => history.future.length > 0;
