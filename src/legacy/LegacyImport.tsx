import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useDeviceValue } from '../core/deviceStorage';
import { useReadySession } from '../core/session';
import { WelcomeSheet } from './WelcomeSheet';
import { loadLegacyHouseholds } from './api';
import type { LegacyHousehold } from './data';

interface LegacyImportValue {
  /** Old households that can still be imported. */
  available: LegacyHousehold[];
  openImport: () => void;
}

const LegacyImportContext = createContext<LegacyImportValue>({ available: [], openImport: () => {} });

export const useLegacyImport = () => useContext(LegacyImportContext);

/**
 * Looks for data of the old app once per start. The first time, it shows the welcome sheet that offers
 * to import it. After that, the import is reached through the Household tab.
 */
export function LegacyImportProvider({ children }: { children: ReactNode }) {
  const { user, households, household, me } = useReadySession();
  const uid = user.uid;
  const householdId = household.id;
  const key = `${uid}:${householdId}`;
  const [found, setFound] = useState<{ key: string; households: LegacyHousehold[] } | null>(null);
  const [welcomed, setWelcomed] = useDeviceValue(`fling:welcomed:${uid}`);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    let active = true;
    loadLegacyHouseholds(uid, householdId)
      .then((households) => {
        if (active) setFound({ key: `${uid}:${householdId}`, households });
      })
      // Offline, we cannot tell whether there is old data. The welcome sheet then waits for the next start.
      .catch((error) => console.warn('Searching for old lists failed', error));
    return () => {
      active = false;
    };
  }, [uid, householdId]);

  const loaded = found?.key === key;
  const available = useMemo(() => (loaded ? found.households : []), [loaded, found]);
  const value = useMemo(() => ({ available, openImport: () => setImporting(true) }), [available]);
  const welcome = loaded && welcomed === null;

  function close() {
    setWelcomed('true');
    setImporting(false);
  }

  return (
    <LegacyImportContext.Provider value={value}>
      {children}
      {(welcome || (importing && available.length > 0)) && (
        <WelcomeSheet
          intro={welcome}
          household={household}
          households={households}
          personId={me.id}
          legacy={available}
          onImported={(ids) => {
            setFound({ key, households: available.filter((h) => !ids.includes(h.id)) });
            close();
          }}
          onClose={close}
        />
      )}
    </LegacyImportContext.Provider>
  );
}
