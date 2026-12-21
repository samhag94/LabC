/** A small rounded button that can be selected, for filters and quick choices. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text } from 'react-native';
import { COLORS } from './theme';

interface ChipProps {
  label: string;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  /** Leave out for chips that do something instead of being chosen. */
  isSelected?: boolean;
  onPress: () => void;
}

export function Chip({ label, icon, isSelected, onPress }: ChipProps) {
  const color = isSelected ? COLORS.parchment : COLORS.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={isSelected === undefined ? undefined : { selected: isSelected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, isSelected && styles.selected, pressed && styles.pressed]}
    >
      {icon && <MaterialCommunityIcons name={icon} size={18} color={color} />}
      <Text style={[styles.text, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 20,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  selected: { borderColor: COLORS.forest, backgroundColor: COLORS.forest },
  pressed: { opacity: 0.6 },
  text: { fontSize: 14, fontWeight: '600' },
});
