/** The label that always shows while the position is made up, and what else is. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text } from 'react-native';
import { COLORS, FLOATING } from './theme';

interface DemoPillProps {
  isWeatherSimulated: boolean;
  onPress: () => void;
}

export function DemoPill({ isWeatherSimulated, onPress }: DemoPillProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Öppnar demopanelen"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
    >
      <MaterialCommunityIcons name="presentation-play" size={16} color={COLORS.parchment} />
      <Text style={styles.title}>DEMOLÄGE</Text>
      <Text style={styles.detail} numberOfLines={1}>
        {isWeatherSimulated ? 'påhittad plats och väder' : 'påhittad plats'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    ...FLOATING,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 30,
    borderRadius: 15,
    paddingHorizontal: 12,
    borderColor: COLORS.gold,
    backgroundColor: COLORS.rust,
  },
  pressed: { opacity: 0.8 },
  title: { fontSize: 13, fontWeight: '800', letterSpacing: 0.8, color: '#FFFFFF' },
  detail: { flexShrink: 1, fontSize: 12, color: COLORS.parchment },
});
