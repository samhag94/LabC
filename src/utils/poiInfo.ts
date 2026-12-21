/** Swedish texts for the preview card, one function for all kinds of places. */
import type MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { MapDatasets } from '../services/dataRepository';
import type { PoiKind } from '../types/mapBridge';
import { DISCOVERY_RANGE_M } from './mapVisibility';

export interface PoiInfo {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  /** Short facts shown on one line. */
  facts: string[];
  body: string | null;
}

const decimal = (value: number): string => value.toFixed(1).replace('.', ',');

/** "340 m" or "2,4 km". */
export function formatDistance(meters: number): string {
  if (meters < 995) return `${Math.round(meters / 5) * 5} m`;
  return meters < 9950 ? `${decimal(meters / 1000)} km` : `${Math.round(meters / 1000)} km`;
}

/** Looks up a tapped place. Null if the data has been replaced since the tap. */
export function describePoi(
  data: MapDatasets,
  poi: { id: string; kind: PoiKind; distanceMeters: number | null },
  discoveredIds: readonly string[],
): PoiInfo | null {
  const away = poi.distanceMeters === null ? [] : [`${formatDistance(poi.distanceMeters)} bort`];
  switch (poi.kind) {
    case 'monument': {
      const monument = data.monuments.find(({ id }) => id === poi.id);
      if (!monument) return null;
      if (!discoveredIds.includes(monument.id)) {
        const inRange = poi.distanceMeters !== null && poi.distanceMeters <= DISCOVERY_RANGE_M;
        return {
          icon: 'help-circle-outline',
          title: 'Okänd fornlämning',
          facts: away,
          body: inRange
            ? 'Du är framme! Här finns något från förr att upptäcka.'
            : `Gå närmare än ${DISCOVERY_RANGE_M} meter för att upptäcka vad som finns här.`,
        };
      }
      const facts = [monument.type === monument.name ? null : monument.type, monument.raaNumber, ...away];
      return {
        icon: 'pillar',
        title: monument.name,
        facts: facts.filter((fact): fact is string => fact !== null),
        body: monument.shortDescription || null,
      };
    }
    case 'firepit': {
      const firepit = data.firepits.find(({ id }) => id === poi.id);
      if (!firepit) return null;
      return {
        icon: 'campfire',
        title: firepit.name,
        facts: [...(firepit.hasShelter ? ['Vindskydd'] : []), ...away],
        body: firepit.description ?? 'Kolla alltid att det inte råder eldningsförbud innan du tänder.',
      };
    }
    case 'reserve': {
      const reserve = data.reserves.find(({ id }) => id === poi.id);
      if (!reserve) return null;
      return {
        icon: 'pine-tree',
        title: reserve.name,
        facts: ['Naturreservat', `${Math.round(reserve.areaHa)} hektar`],
        body: reserve.description || null,
      };
    }
    case 'trail': {
      const trail = data.trails.find(({ id }) => id === poi.id);
      if (!trail) return null;
      return {
        icon: 'hiking',
        title: trail.name,
        facts: [
          formatDistance(trail.lengthMeters),
          ...(trail.marking ? [`Markering: ${trail.marking.toLowerCase()}`] : []),
        ],
        body: trail.description,
      };
    }
  }
}
