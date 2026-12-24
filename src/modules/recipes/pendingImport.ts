import type { ImportResult } from './recipeFiles';

/** The file being reviewed. Only kept in memory: whoever leaves the review chooses the file again. */
let pending: ImportResult | undefined;

export function setPendingImport(result: ImportResult): void {
  pending = result;
}

export function pendingImport(): ImportResult | undefined {
  return pending;
}
