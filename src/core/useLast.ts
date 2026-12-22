import { useState } from 'react';

/**
 * Hält den letzten vorhandenen Wert fest. Für Screens, deren Dokument gerade gelöscht oder
 * verschoben wurde: Während der Screen noch ausgeblendet wird, soll er nicht auf „nicht gefunden“ springen.
 */
export function useLast<T>(value: T | undefined): T | undefined {
  const [last, setLast] = useState(value);
  // Abgeleiteter State: beim Rendern aktualisieren statt in einem Effect.
  if (value !== undefined && value !== last) setLast(value);
  return value ?? last;
}
