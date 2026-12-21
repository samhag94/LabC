/** Swedish texts for the top of the detail sheet, one function for all kinds of places. */
import type MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { MapDatasets } from '../services/dataRepository';
import type { PoiKind } from '../types/mapBridge';
import { formatCount, formatDistance } from './format';
import { DISCOVERY_RANGE_M } from './mapVisibility';

export interface PoiInfo {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  /** Short facts shown on one line. */
  facts: string[];
  body: string | null;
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
          title: 'Oupptäckt fornlämning',
          facts: away,
          body: inRange
            ? 'Du är framme! Här finns något från förr att upptäcka.'
            : `Gå närmare (inom ${DISCOVERY_RANGE_M} m) för att låsa upp vad som finns här.`,
        };
      }
      const facts = [monument.type === monument.name ? null : monument.type, monument.raaNumber, ...away];
      return {
        icon: 'pillar',
        title: monument.name,
        facts: facts.filter((fact): fact is string => fact !== null),
        body: null,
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
        facts: ['Naturreservat', `${formatCount(reserve.areaHa)} hektar`],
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
