/** Counts steps with the phone's own pedometer while the app is open. */
import { Pedometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';

export type PedometerStatus = 'waiting' | 'counting' | 'denied' | 'unavailable';

interface PedometerOptions {
  /** Set to true when it is a good time to ask for permission. */
  enabled: boolean;
  /** Called with the number of new steps, never with a running total. */
  onSteps: (count: number) => void;
}

export function usePedometer({ enabled, onSteps }: PedometerOptions): PedometerStatus {
  const [status, setStatus] = useState<PedometerStatus>('waiting');
  const callback = useRef(onSteps);
  useEffect(() => {
    callback.current = onSteps;
  }, [onSteps]);

  useEffect(() => {
    if (!enabled) return;
    let isCurrent = true;
    let subscription: { remove: () => void } | null = null;

    const start = async (): Promise<PedometerStatus> => {
      if (!(await Pedometer.isAvailableAsync())) return 'unavailable';
      const current = await Pedometer.getPermissionsAsync();
      const { granted } =
        current.granted || !current.canAskAgain ? current : await Pedometer.requestPermissionsAsync();
      if (!granted) return 'denied';
      if (!isCurrent) return 'waiting';
      let last = 0;
      subscription = Pedometer.watchStepCount(({ steps }) => {
        // The sensor reports steps since the subscription started. A lower
        // number means that it has started over.
        const added = steps >= last ? steps - last : steps;
        last = steps;
        if (added > 0) callback.current(added);
      });
      return 'counting';
    };

    start().then(
      (next) => isCurrent && setStatus(next),
      (error: unknown) => {
        console.warn('Stegräknaren kunde inte starta', error);
        if (isCurrent) setStatus('unavailable');
      },
    );
    return () => {
      isCurrent = false;
      subscription?.remove();
    };
  }, [enabled]);

  return status;
}
