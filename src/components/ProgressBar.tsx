/** A thin bar that fills up from the left. */
import { StyleSheet, View } from 'react-native';
import { COLORS } from './theme';

interface ProgressBarProps {
  /** From 0 to 1. */
  value: number;
  /** What the bar measures, for screen readers. */
  label: string;
  color?: string;
}

export function ProgressBar({ value, label, color = COLORS.leaf }: ProgressBarProps) {
  const percent = Math.min(1, Math.max(0, value)) * 100;
  return (
    <View
      style={styles.track}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.floor(percent) }}
    >
      {/* A sliver is shown as soon as something has been done. */}
      <View style={[styles.fill, { width: `${percent > 0 ? Math.max(2, percent) : 0}%`, backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: COLORS.parchmentDark },
  fill: { height: '100%', borderRadius: 4 },
});
