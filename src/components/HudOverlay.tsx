/** The panel at the top of the map: level, experience, steps, exploration, demo mode and weather. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatCount, formatPercent } from '../utils/format';
import type { LevelInfo } from '../utils/progression';
import { ProgressBar } from './ProgressBar';
import { COLORS, FLOATING } from './theme';
import { WeatherPill, type WeatherPillProps } from './WeatherPill';

interface HudOverlayProps {
  level: LevelInfo;
  stepsToday: number;
  /** Explored share of Huddinge, from 0 to 1. */
  exploration: number;
  weather: WeatherPillProps;
  isDemo: boolean;
  /** Starts demo mode, or opens and closes its drawer. */
  onDemoPress: () => void;
  /** Shows a dot on the journal button. */
  hasNewBadge: boolean;
  onOpenJournal: () => void;
}

export function HudOverlay(props: HudOverlayProps) {
  const { level, stepsToday, exploration, weather, isDemo, onDemoPress, hasNewBadge, onOpenJournal } = props;
  return (
    <View style={styles.panel}>
      <View style={styles.row}>
        <View style={styles.level} accessible accessibilityLabel={`Nivå ${level.level}`}>
          <Text style={styles.levelText}>{level.level}</Text>
        </View>
        <View style={styles.progress}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1}>
              {level.title}
            </Text>
            <Text style={styles.xp}>
              {formatCount(level.currentXp)} / {formatCount(level.neededXp)} XP
            </Text>
          </View>
          <ProgressBar value={level.currentXp / level.neededXp} label="Erfarenhet till nästa nivå" color={COLORS.gold} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hasNewBadge ? 'Öppna upptäcktsdagboken, ny badge' : 'Öppna upptäcktsdagboken'}
          onPress={onOpenJournal}
          style={({ pressed }) => [styles.journal, pressed && styles.pressed]}
        >
          <MaterialCommunityIcons name="book-open-page-variant" size={24} color={COLORS.parchment} />
          {hasNewBadge && <View testID="new-badge-dot" style={styles.dot} />}
        </Pressable>
      </View>
      <View style={styles.row}>
        <View style={styles.stat} accessible accessibilityLabel={`${stepsToday} steg i dag`}>
          <MaterialCommunityIcons name="shoe-print" size={18} color={COLORS.forest} />
          <Text style={styles.statText}>{formatCount(stepsToday)} steg</Text>
        </View>
        <View style={styles.stat} accessible accessibilityLabel={`${formatPercent(exploration)} av Huddinge utforskat`}>
          <MaterialCommunityIcons name="map-check" size={18} color={COLORS.forest} />
          <Text style={styles.statText}>{formatPercent(exploration)}</Text>
        </View>
        <View style={styles.weather}>
          <WeatherPill {...weather} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Demoläge"
          accessibilityState={{ selected: isDemo }}
          hitSlop={{ top: 4, bottom: 10, left: 4, right: 10 }}
          onPress={onDemoPress}
          style={({ pressed }) => [styles.demo, isDemo && styles.demoOn, pressed && styles.pressed]}
        >
          <MaterialCommunityIcons name="presentation-play" size={20} color={isDemo ? COLORS.parchment : COLORS.forest} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { ...FLOATING, borderRadius: 20, padding: 10, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  level: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.forest,
    borderWidth: 2,
    borderColor: COLORS.gold,
  },
  levelText: { fontSize: 19, fontWeight: '800', color: COLORS.parchment },
  progress: { flex: 1, gap: 5 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  title: { flexShrink: 1, fontSize: 16, fontWeight: '700', color: COLORS.ink },
  xp: { fontSize: 12, color: COLORS.muted },
  journal: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.forest,
  },
  pressed: { opacity: 0.8 },
  dot: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: COLORS.parchment,
    backgroundColor: COLORS.gold,
  },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statText: { fontSize: 15, fontWeight: '600', color: COLORS.ink },
  weather: { flex: 1, alignItems: 'flex-end' },
  /** As wide as the journal button above it. */
  demo: {
    width: 46,
    height: 36,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.parchmentDark,
  },
  demoOn: { backgroundColor: COLORS.rust },
});
