import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

/**
 * Ein Wert, den sich nur dieses Gerät merkt (nicht der Haushalt), z. B. die gewählte Liste.
 * Liefert `undefined`, solange noch geladen wird, und `null`, wenn nichts gespeichert ist.
 */
export function useDeviceValue(key: string): [string | null | undefined, (value: string) => void] {
  const [state, setState] = useState<{ key: string; value: string | null } | undefined>(undefined);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(key)
      .catch(() => null)
      .then((value) => {
        if (active) setState({ key, value });
      });
    return () => {
      active = false;
    };
  }, [key]);

  const set = useCallback(
    (value: string) => {
      setState({ key, value });
      AsyncStorage.setItem(key, value).catch((error) => console.warn('Gerätespeicher nicht schreibbar', error));
    },
    [key],
  );

  // Werte eines früheren Schlüssels nie anzeigen.
  return [state?.key === key ? state.value : undefined, set];
}
