import { useEffect, useState } from 'react';
import { dayOf } from '../lib/days';

const INTERVAL_MS = 30_000;

/** The current day, see `src/lib/days.ts`. Changes at midnight, also while the app stays open. */
export function useToday(): string {
  const [today, setToday] = useState(() => dayOf(new Date()));
  useEffect(() => {
    // The same day again does not render anything.
    const timer = setInterval(() => setToday(dayOf(new Date())), INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);
  return today;
}
