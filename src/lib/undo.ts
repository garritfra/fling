/** Takes back a change. Only restores what that change touched, so that newer edits by others are kept. */
export type Undo = () => void;

export interface UndoOffer {
  /** Tells apart two offers with the same text. */
  id: number;
  message: string;
  undo: Undo;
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
