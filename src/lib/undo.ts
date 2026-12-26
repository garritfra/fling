/** Takes back a change. Only restores what that change touched, so that newer edits by others are kept. */
export type Undo = () => void;

export interface UndoOffer {
  /** Tells apart two offers with the same text. */
  id: number;
  message: string;
  undo: Undo;
  /** Set by `offerUndoTogether`. */
  series?: { key: string; count: number };
}

let current: UndoOffer | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function set(offer: UndoOffer | null): void {
  current = offer;
  listeners.forEach((listener) => listener());
}

/** Says what was done and offers to take it back. A new offer replaces the previous one. */
export function offerUndo(message: string, undo: Undo): void {
  set({ id: nextId++, message, undo });
}

/**
 * For something done one by one, e.g. checking off entries: as long as the previous offer is still there
 * and has the same `key`, both become one that takes back everything. `message` gets the number.
 */
export function offerUndoTogether(key: string, message: (count: number) => string, undo: Undo): void {
  const previous = current?.series?.key === key ? current : null;
  const count = (previous?.series?.count ?? 0) + 1;
  set({
    id: nextId++,
    message: message(count),
    undo: previous ? combineUndo(undo, previous.undo) : undo,
    series: { key, count },
  });
}

export function currentUndo(): UndoOffer | null {
  return current;
}

/** Without `id`: whatever is offered. With it: only this offer, not one that has replaced it. */
export function dismissUndo(id?: number): void {
  if (current && (id === undefined || current.id === id)) set(null);
}

/** Takes back the change. A second tap does nothing. */
export function performUndo(id: number): void {
  if (current?.id !== id) return;
  const { undo } = current;
  set(null);
  undo();
}

export function subscribeToUndo(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Runs several undos as one. */
export function combineUndo(...undos: Undo[]): Undo {
  return () => undos.forEach((undo) => undo());
}
