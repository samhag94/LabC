/** Small card at the bottom with the essentials about what was tapped. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import type { PoiInfo } from '../utils/poiInfo';
import { COLORS, FLOATING } from './theme';

interface PoiCardProps {
  info: PoiInfo;
  /** Set when the player is close enough to discover the monument. */
  onDiscover?: () => void;
  onClose: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}

export function PoiCard({ info, onDiscover, onClose, onLayout }: PoiCardProps) {
  return (
    <View style={styles.card} onLayout={onLayout}>
      <View style={styles.header}>
        <MaterialCommunityIcons name={info.icon} size={30} color={COLORS.forest} />
        <View style={styles.heading}>
          <Text style={styles.title} accessibilityRole="header">
            {info.title}
          </Text>
          {info.facts.length > 0 && <Text style={styles.facts}>{info.facts.join(' · ')}</Text>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Stäng" hitSlop={8} onPress={onClose} style={styles.close}>
          <MaterialCommunityIcons name="close" size={24} color={COLORS.muted} />
        </Pressable>
      </View>
      {info.body && (
        <Text style={styles.body} numberOfLines={4}>
          {info.body}
        </Text>
      )}
      {onDiscover && (
        <Pressable
          accessibilityRole="button"
          onPress={onDiscover}
          style={({ pressed }) => [styles.discover, pressed && styles.discoverPressed]}
        >
          <Text style={styles.discoverText}>Upptäck platsen</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...FLOATING, borderRadius: 20, padding: 16, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heading: { flex: 1 },
  title: { fontSize: 19, fontWeight: '700', color: COLORS.ink },
  facts: { fontSize: 14, lineHeight: 20, color: COLORS.muted },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  body: { fontSize: 15, lineHeight: 22, color: COLORS.ink },
  discover: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
  },
  discoverPressed: { opacity: 0.8 },
  discoverText: { fontSize: 17, fontWeight: '700', color: COLORS.ink },
});
