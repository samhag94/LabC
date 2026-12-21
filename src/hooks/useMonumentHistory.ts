/** Loads the full text and photos for one monument when its details are shown. */
import { useEffect, useState } from 'react';
import { getMonumentHistory } from '../services/dataRepository';
import type { DataResult, Monument, MonumentHistory } from '../types/geo';

/** Null while loading. Without network the result is the bundled short text. */
export function useMonumentHistory(monument: Monument): DataResult<MonumentHistory> | null {
  const [loaded, setLoaded] = useState<{ id: string; result: DataResult<MonumentHistory> } | null>(null);
  useEffect(() => {
    let isCurrent = true;
    getMonumentHistory(monument).then(
      (result) => isCurrent && setLoaded({ id: monument.id, result }),
      (error: unknown) => console.warn('Kunde inte läsa historien', error),
    );
    return () => {
      isCurrent = false;
    };
  }, [monument]);
  return loaded?.id === monument.id ? loaded.result : null;
}
