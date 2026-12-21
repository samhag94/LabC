/** Round buttons on the right-hand side of the map. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TiltMode } from '../types/mapBridge';
import { COLORS, FLOATING } from './theme';

interface MapControlsProps {
  bearing: number;
  tiltMode: TiltMode;
  canRecenter: boolean;
  /**
   * Free height for the column. When it is too low, the zoom buttons go first,
   * since pinching does the same, and then the compass.
   */
  height: number;
  onResetNorth: () => void;
  onToggleTilt: () => void;
  onZoom: (delta: number) => void;
  onRecenter: () => void;
}

function RoundButton({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const Icon = ({ name }: { name: keyof typeof MaterialCommunityIcons.glyphMap }) => (
  <MaterialCommunityIcons name={name} size={26} color={COLORS.ink} />
);

const BUTTON = 48;
const GAP = 10;

export function MapControls(props: MapControlsProps) {
  const { bearing, tiltMode, canRecenter, height, onResetNorth, onToggleTilt, onZoom, onRecenter } = props;
  /** How many buttons there is room for. */
  const slots = Math.floor((height + GAP) / (BUTTON + GAP));
  return (
    <View style={styles.column} pointerEvents="box-none">
      {slots >= 3 && (
        <RoundButton label="Vrid kartan mot norr" onPress={onResetNorth}>
          <View style={{ transform: [{ rotate: `${-bearing}deg` }] }}>
            <View style={[styles.needle, styles.north]} />
            <View style={[styles.needle, styles.south]} />
          </View>
        </RoundButton>
      )}
      <RoundButton
        label={tiltMode === '3d' ? 'Visa kartan rakt uppifrån' : 'Visa kartan i 3D'}
        onPress={onToggleTilt}
      >
        <Text style={styles.tilt}>{tiltMode === '3d' ? '2D' : '3D'}</Text>
      </RoundButton>
      {slots >= 5 && (
        <>
          <RoundButton label="Zooma in" onPress={() => onZoom(1)}>
            <Icon name="plus" />
          </RoundButton>
          <RoundButton label="Zooma ut" onPress={() => onZoom(-1)}>
            <Icon name="minus" />
          </RoundButton>
        </>
      )}
      {canRecenter && (
        <RoundButton label="Visa var jag är" onPress={onRecenter}>
          <Icon name="crosshairs-gps" />
        </RoundButton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: GAP },
  button: {
    ...FLOATING,
    width: BUTTON,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: COLORS.parchmentDark },
  tilt: { fontSize: 17, fontWeight: '700', color: COLORS.ink },
  needle: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  north: { borderBottomWidth: 15, borderBottomColor: COLORS.rust },
  south: { borderTopWidth: 15, borderTopColor: COLORS.muted },
});
