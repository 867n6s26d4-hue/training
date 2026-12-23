import { liveQuery } from 'dexie';
import { useEffect, useState } from 'preact/hooks';
import { onUpdateChange, updateReady } from './update';

export function useLive<T>(query: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: () => undefined });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

/** Tvingar omritning var `ms` millisekund så länge `active` är sant */
export function useInterval(active: boolean, ms: number): void {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setN((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [active, ms]);
}

/** Sant när en ny version av appen är hämtad och väntar på omladdning */
export function useUpdateReady(): boolean {
  const [on, setOn] = useState(updateReady());
  useEffect(() => onUpdateChange(() => setOn(updateReady())), []);
  return on;
}
