/** The thumbstick that walks the simulated player around in demo mode. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import type { StickVector, WalkSpeed } from '../utils/demoMovement';
import { COLORS, FLOATING } from './theme';

/** Diameter of the pad and of the knob in the middle. */
const PAD = 120;
const KNOB = 54;
/** How far the knob can be pulled from the middle. */
export const STICK_REACH = (PAD - KNOB) / 2;
/** Smaller movements are an unsteady thumb. */
const DEAD_ZONE = 0.18;

/** Total space the joystick takes in the corner, for panels that must avoid it. */
export const JOYSTICK_WIDTH = 132;

const CENTER: StickVector = { x: 0, y: 0 };

const SPEEDS: { speed: WalkSpeed; label: string; name: string; icon: 'walk' | 'run-fast' }[] = [
  { speed: 'stroll', label: 'Gå', name: 'Promenad', icon: 'walk' },
  { speed: 'fast', label: 'Snabb', name: 'Snabb utforskning', icon: 'run-fast' },
];

interface VirtualJoystickProps {
  speed: WalkSpeed;
  onSpeedChange: (speed: WalkSpeed) => void;
  /** Called while the thumb moves, and with zeros when it lets go. */
  onSteer: (stick: StickVector) => void;
}

export function VirtualJoystick({ speed, onSpeedChange, onSteer }: VirtualJoystickProps) {
  const [knob] = useState(() => new Animated.ValueXY());
  const steer = useRef(onSteer);
  useEffect(() => {
    steer.current = onSteer;
  }, [onSteer]);

  // If the joystick disappears under the thumb, the player must not walk on.
  useEffect(() => () => steer.current(CENTER), []);

  const [pan] = useState(() => {
    /** Where on the pad the finger landed, measured from the middle. */
    let start = { x: 0, y: 0 };
    const pull = (x: number, y: number) => {
      const length = Math.hypot(x, y);
      const scale = length > STICK_REACH ? STICK_REACH / length : 1;
      knob.setValue({ x: x * scale, y: y * scale });
      const strength = Math.min(1, length / STICK_REACH);
      // Screen coordinates grow downwards, the stick's upwards.
      steer.current(strength < DEAD_ZONE ? CENTER : { x: (x * scale) / STICK_REACH, y: (-y * scale) / STICK_REACH });
    };
    const release = () => {
      Animated.spring(knob, { toValue: CENTER, useNativeDriver: true, speed: 30, bounciness: 6 }).start();
      steer.current(CENTER);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // The map underneath must not take over in the middle of a walk.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) => {
        knob.stopAnimation();
        start = { x: nativeEvent.locationX - PAD / 2, y: nativeEvent.locationY - PAD / 2 };
        pull(start.x, start.y);
      },
      onPanResponderMove: (_, { dx, dy }) => pull(start.x + dx, start.y + dy),
      onPanResponderRelease: release,
      onPanResponderTerminate: release,
    });
  });

  return (
    <View style={styles.container} pointerEvents="box-none">
      <View style={styles.speeds} accessibilityRole="radiogroup">
        {SPEEDS.map((option) => {
          const isSelected = option.speed === speed;
          const color = isSelected ? COLORS.parchment : COLORS.ink;
          return (
            <Pressable
              key={option.speed}
              accessibilityRole="radio"
              accessibilityLabel={option.name}
              accessibilityState={{ checked: isSelected }}
              onPress={() => onSpeedChange(option.speed)}
              style={[styles.speed, isSelected && styles.speedSelected]}
            >
              <MaterialCommunityIcons name={option.icon} size={18} color={color} />
              <Text style={[styles.speedText, { color }]} maxFontSizeMultiplier={1.2}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View
        {...pan.panHandlers}
        testID="joystick"
        accessible
        accessibilityLabel="Styrspak"
        accessibilityHint="Dra åt det håll du vill gå"
        style={styles.pad}
      >
        {/* The knob must not catch touches, since they are measured from the pad. */}
        <View style={styles.arrows} pointerEvents="none">
          <MaterialCommunityIcons name="arrow-all" size={PAD - 16} color={COLORS.line} />
        </View>
        <Animated.View
          testID="joystick-knob"
          pointerEvents="none"
          style={[styles.knob, { transform: knob.getTranslateTransform() }]}
        >
          <MaterialCommunityIcons name="hiking" size={28} color={COLORS.parchment} />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: JOYSTICK_WIDTH, alignItems: 'center', gap: 8 },
  speeds: { ...FLOATING, flexDirection: 'row', alignSelf: 'stretch', borderRadius: 20, padding: 3 },
  speed: {
    flex: 1,
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 17,
  },
  speedSelected: { backgroundColor: COLORS.forest },
  speedText: { fontSize: 13, fontWeight: '700' },
  pad: {
    ...FLOATING,
    width: PAD,
    height: PAD,
    borderRadius: PAD / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(248,239,214,0.88)',
    // Android draws the shadow through a see-through background.
    elevation: 0,
  },
  arrows: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', opacity: 0.45 },
  knob: {
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.gold,
    backgroundColor: COLORS.forest,
  },
});
