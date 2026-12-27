import { useSegments } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useDeviceValue } from '../core/deviceStorage';
import { usePendingLink } from '../core/pendingLink';
import { useReadySession, useSession } from '../core/session';
import { WelcomeSheet } from './WelcomeSheet';
import { loadLegacyHouseholds } from './api';
import type { LegacyHousehold } from './data';

interface LegacyImportValue {
  /** Old households that can still be imported. */
  available: LegacyHousehold[];
  openImport: () => void;
}

const none: LegacyImportValue = { available: [], openImport: () => {} };

const LegacyImportContext = createContext<LegacyImportValue>(none);

export const useLegacyImport = () => useContext(LegacyImportContext);

/**
 * Looks for data of the old app once per start. The first time, it shows the welcome sheet that offers
 * to import it. After that, the import is reached through the settings.
 *
 * Wraps the whole navigator, so that every screen can offer the import. It only does something while
 * the session is ready.
 */
export function LegacyImportProvider({ children }: { children: ReactNode }) {
  const ready = useSession().status === 'ready';
  const [value, setValue] = useState(none);
  return (
    <LegacyImportContext.Provider value={ready ? value : none}>
      {children}
      {ready && <LegacyImport onChange={setValue} />}
    </LegacyImportContext.Provider>
  );
}

function LegacyImport({ onChange }: { onChange: (value: LegacyImportValue) => void }) {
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
  useEffect(() => onChange(value), [onChange, value]);
  // Whoever comes from a link first gets what they came for, also a list that was shared with them.
  const segments: string[] = useSegments();
  const onTab = segments[0] === '(tabs)' && !segments.includes('[id]');
  const pending = usePendingLink() !== null;
  const welcome = loaded && welcomed === null && onTab && !pending;

  function close() {
    setWelcomed('true');
    setImporting(false);
  }

  if (!welcome && !(importing && available.length > 0)) return null;
  return (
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
  );
}
