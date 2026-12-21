/** The sheet that opens when something on the map, or in the journal, is tapped. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import type { MapDatasets } from '../services/dataRepository';
import type { GameProgress } from '../store/progressState';
import type { LatLng, Monument } from '../types/geo';
import type { PoiKind } from '../types/mapBridge';
import { haversineDistance } from '../utils/coordinates';
import { explorationShare } from '../utils/exploration';
import { formatDate, formatPercent } from '../utils/format';
import { isWithinDiscoveryRange } from '../utils/mapVisibility';
import { describePoi } from '../utils/poiInfo';
import { monumentXp, XP } from '../utils/progression';
import { MonumentDetails } from './MonumentDetails';
import { ProgressBar } from './ProgressBar';
import { SourceLink } from './SourceLink';
import { COLORS, FLOATING } from './theme';

export interface PoiRef {
  id: string;
  kind: PoiKind;
}

interface PoiDetailSheetProps {
  poi: PoiRef;
  datasets: MapDatasets;
  progress: GameProgress;
  /** The distance is measured from here, so it changes as the player walks. */
  player: LatLng;
  onDiscover?: (monument: Monument) => void;
  onClose: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}

/** Leaves the middle of the map visible, where the chosen place is. */
const MAX_HEIGHT_SHARE = 0.46;

/** The glow around the button tells children where to press. */
function DiscoverButton({ xp, onPress }: { xp: number; onPress: () => void }) {
  const [glow] = useState(() => new Animated.Value(0.35));
  useEffect(() => {
    const step = (toValue: number) => Animated.timing(glow, { toValue, duration: 800, useNativeDriver: true });
    const animation = Animated.loop(Animated.sequence([step(1), step(0.35)]));
    animation.start();
    return () => animation.stop();
  }, [glow]);
  return (
    <View style={styles.discoverArea}>
      <Animated.View style={[styles.glow, { opacity: glow }]} />
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.discover, pressed && styles.pressed]}
      >
        <Text style={styles.discoverText}>Upptäck fornlämning! (+{xp} XP)</Text>
      </Pressable>
    </View>
  );
}

/** A line with a check mark once the place has been visited. */
function Visited({ at, missing }: { at: string | undefined; missing: string }) {
  return (
    <View style={styles.visited}>
      <MaterialCommunityIcons
        name={at ? 'check-circle' : 'circle-outline'}
        size={20}
        color={at ? COLORS.leaf : COLORS.muted}
      />
      <Text style={styles.visitedText}>{at ? `Besökt ${formatDate(at)}` : missing}</Text>
    </View>
  );
}

export function PoiDetailSheet({ poi, datasets, progress, player, onDiscover, onClose, onLayout }: PoiDetailSheetProps) {
  const { height } = useWindowDimensions();
  const monument = poi.kind === 'monument' ? datasets.monuments.find(({ id }) => id === poi.id) : undefined;
  const firepit = poi.kind === 'firepit' ? datasets.firepits.find(({ id }) => id === poi.id) : undefined;
  const reserve = poi.kind === 'reserve' ? datasets.reserves.find(({ id }) => id === poi.id) : undefined;
  const location = (monument ?? firepit)?.location;
  const discovery = progress.monuments[poi.id];

  const info = describePoi(
    datasets,
    { ...poi, distanceMeters: location ? haversineDistance(player, location) : null },
    Object.keys(progress.monuments),
  );
  // The data can be replaced by a newer version while the sheet is open.
  if (!info) return null;

  const canDiscover = monument && !discovery && onDiscover && isWithinDiscoveryRange(player, monument.location);
  const explored = reserve ? explorationShare(reserve.polygons, progress.places) : 0;

  return (
    <View style={styles.sheet} onLayout={onLayout}>
      <View style={styles.header}>
        <MaterialCommunityIcons name={info.icon} size={30} color={COLORS.forest} />
        <View style={styles.heading}>
          <Text style={styles.title} accessibilityRole="header">
            {info.title}
          </Text>
          {info.facts.length > 0 && <Text style={styles.facts}>{info.facts.join(' · ')}</Text>}
          {discovery && <Text style={styles.facts}>Upptäckt {formatDate(discovery.at)}</Text>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Stäng" hitSlop={8} onPress={onClose} style={styles.close}>
          <MaterialCommunityIcons name="close" size={24} color={COLORS.muted} />
        </Pressable>
      </View>
      <ScrollView
        key={`${poi.id}:${Boolean(discovery)}`}
        style={{ maxHeight: height * MAX_HEIGHT_SHARE - 80 }}
        contentContainerStyle={styles.content}
      >
        {reserve && (
          <View style={styles.exploration}>
            <Text style={styles.visitedText}>{formatPercent(explored)} utforskat</Text>
            <ProgressBar value={explored} label={`Utforskat i ${reserve.name}`} />
            <Visited at={progress.reserves[poi.id]?.at} missing={`Inte besökt än. Gå dit för +${XP.reserve} XP!`} />
          </View>
        )}
        {firepit && <Visited at={progress.firepits[poi.id]?.at} missing={`Inte besökt än. Gå dit för +${XP.firepit} XP!`} />}
        {info.body && <Text style={styles.body}>{info.body}</Text>}
        {monument && discovery && <MonumentDetails monument={monument} />}
        {reserve && <SourceLink label="Läs mer hos Naturvårdsverket" url={reserve.url} />}
      </ScrollView>
      {canDiscover && <DiscoverButton xp={monumentXp(monument.type)} onPress={() => onDiscover(monument)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { ...FLOATING, borderRadius: 20, padding: 16, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heading: { flex: 1 },
  title: { fontSize: 19, fontWeight: '700', color: COLORS.ink },
  facts: { fontSize: 14, lineHeight: 20, color: COLORS.muted },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  content: { gap: 12 },
  body: { fontSize: 15, lineHeight: 22, color: COLORS.ink },
  exploration: { gap: 8 },
  visited: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  visitedText: { fontSize: 15, fontWeight: '600', color: COLORS.ink },
  discoverArea: { margin: 4 },
  glow: {
    position: 'absolute',
    top: -5,
    bottom: -5,
    left: -5,
    right: -5,
    borderRadius: 19,
    backgroundColor: '#FFD566',
  },
  discover: {
    minHeight: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
  },
  pressed: { opacity: 0.85 },
  discoverText: { fontSize: 17, fontWeight: '800', color: COLORS.ink },
});
