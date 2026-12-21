/**
 * Where the player is.
 *
 * There is always a position to show: the real one when the phone is in
 * Huddinge, otherwise a starting point by Gömmaren. `status` tells why, so that
 * the user can be told. Demo mode passes `override`, which wins over both.
 */
import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Linking } from 'react-native';
import type { LatLng } from '../types/geo';
import type { PlayerState } from '../types/mapBridge';

export type LocationStatus =
  /** Permission has not been asked for; call `requestPermission`. */
  | 'prompt'
  | 'locating'
  /** Following the real position. */
  | 'active'
  /** Following, but the phone only shares a rough position. */
  | 'imprecise'
  | 'outside'
  | 'denied'
  /** Location services are off or not working. */
  | 'unavailable'
  | 'simulated';

export interface LocationTracking {
  player: PlayerState;
  source: 'gps' | 'fallback' | 'simulated';
  status: LocationStatus;
  /** Asks for permission, or starts over after a problem. */
  requestPermission: () => void;
}

interface TrackingOptions {
  /** Shown while there is no real position in Huddinge. */
  fallback: LatLng;
  /** Decides whether a real position can be used on this map. */
  isInPlayArea: (point: LatLng) => boolean;
  /** Demo mode: this position replaces the GPS for as long as it is set. */
  override?: PlayerState | null;
}

/** A position less certain than this must not uncover land on its own. */
export const MAX_ACCURACY_M = 100;
/** The compass is noisy; smaller turns are not worth a new frame. */
const HEADING_STEP_DEG = 10;

type Access = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unavailable';

interface Fix extends LatLng {
  accuracy: number | null;
}

export function useLocationTracking({ fallback, isInPlayArea, override = null }: TrackingOptions): LocationTracking {
  const [access, setAccess] = useState<Access>('unknown');
  const [fix, setFix] = useState<Fix | null>(null);
  const [heading, setHeading] = useState<number | null>(null);

  const check = useCallback(async (ask: boolean) => {
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (ask && !permission.granted) {
        // The system only shows its question a few times; after that the
        // settings are the only way in.
        if (permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
        else await Linking.openSettings();
      }
      if (!permission.granted) return setAccess(permission.status === 'undetermined' ? 'prompt' : 'denied');
      setAccess((await Location.hasServicesEnabledAsync()) ? 'granted' : 'unavailable');
    } catch (error) {
      console.warn('Platstjänsten svarar inte', error);
      setAccess('unavailable');
    }
  }, []);

  useEffect(() => {
    void check(false);
    // The user may have changed the settings while the app was in the background.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check(false);
    });
    return () => subscription.remove();
  }, [check]);

  useEffect(() => {
    if (access !== 'granted') return;
    let isCurrent = true;
    const subscriptions: Location.LocationSubscription[] = [];
    /** Keeps a subscription, or ends it if the hook has already stopped. */
    const keep = (subscription: Location.LocationSubscription) => {
      if (isCurrent) subscriptions.push(subscription);
      else subscription.remove();
    };
    const onPosition = ({ coords }: Location.LocationObject) => {
      if (isCurrent) setFix({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy });
    };
    const onError = (error: unknown) => {
      console.warn('Platsen kunde inte läsas', error);
      if (isCurrent) setAccess('unavailable');
    };

    Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        distanceInterval: 4,
        timeInterval: 1500,
        // GPS is enough; without this Android asks about Google's network positioning.
        mayShowUserSettingsDialog: false,
      },
      onPosition,
      onError,
    ).then(keep, onError);
    // Not all phones have a compass, and the map works without one.
    Location.watchHeadingAsync(({ trueHeading, magHeading }) => {
      const degrees = trueHeading >= 0 ? trueHeading : magHeading;
      if (isCurrent) setHeading((Math.round(degrees / HEADING_STEP_DEG) * HEADING_STEP_DEG) % 360);
    }).then(keep, () => {});

    return () => {
      isCurrent = false;
      subscriptions.forEach((subscription) => subscription.remove());
      setFix(null);
    };
  }, [access]);

  const isInside = useMemo(() => fix !== null && isInPlayArea(fix), [fix, isInPlayArea]);
  const requestPermission = useCallback(() => void check(true), [check]);

  return useMemo(() => {
    if (override) return { player: override, source: 'simulated', status: 'simulated', requestPermission };
    if (fix && isInside) {
      const isPrecise = fix.accuracy === null || fix.accuracy <= MAX_ACCURACY_M;
      return {
        player: { lat: fix.lat, lng: fix.lng, heading },
        source: 'gps',
        status: isPrecise ? 'active' : 'imprecise',
        requestPermission,
      };
    }
    const status = access === 'granted' ? (fix ? 'outside' : 'locating') : access === 'unknown' ? 'locating' : access;
    return { player: { ...fallback, heading: null }, source: 'fallback', status, requestPermission };
  }, [access, fallback, fix, heading, isInside, override, requestPermission]);
}
