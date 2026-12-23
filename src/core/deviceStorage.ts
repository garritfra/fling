import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

/** Key of the household that is active on this device. */
export const activeHouseholdKey = (uid: string | undefined) => `fling:household:${uid}`;

/**
 * A value remembered only by this device (not by the household), e.g. the selected list.
 * Returns `undefined` while loading and `null` if nothing is stored.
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
      AsyncStorage.setItem(key, value).catch((error) => console.warn('Could not write to device storage', error));
    },
    [key],
  );

  // Never show values of an earlier key.
  return [state?.key === key ? state.value : undefined, set];
}
