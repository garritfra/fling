import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useDeviceValue } from '../core/deviceStorage';
import { useReadySession } from '../core/session';
import { WelcomeSheet } from './WelcomeSheet';
import { loadLegacyHouseholds } from './api';
import type { LegacyHousehold } from './data';

interface LegacyImportValue {
  /** Alte Haushalte, die sich noch übernehmen lassen. */
  available: LegacyHousehold[];
  openImport: () => void;
}

const LegacyImportContext = createContext<LegacyImportValue>({ available: [], openImport: () => {} });

export const useLegacyImport = () => useContext(LegacyImportContext);

/**
 * Sucht einmal pro Start nach Daten der alten App und zeigt beim ersten Mal die Begrüßung, die sie
 * zur Übernahme anbietet. Danach führt der Weg dorthin über den Haushalt-Tab.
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
      // Ohne Netz bleibt offen, ob es alte Daten gibt. Die Begrüßung wartet dann auf den nächsten Start.
      .catch((error) => console.warn('Suche nach alten Listen fehlgeschlagen', error));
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
