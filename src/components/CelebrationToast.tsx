/** Shows celebrations one at a time in a small banner, with a buzz for the big ones. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { CelebrationKind } from '../store/progressState';
import type { QueuedCelebration } from '../store/useGameProgress';
import { COLORS, FLOATING } from './theme';

const ICONS: Record<CelebrationKind, keyof typeof MaterialCommunityIcons.glyphMap> = {
  monument: 'creation',
  reserve: 'pine-tree',
  firepit: 'campfire',
  land: 'map-check',
  badge: 'shield-star',
  level: 'arrow-up-bold',
};

const SHOW_MS = 2600;
/** New land comes often while walking, so its banner is quick and silent. */
const SHOW_LAND_MS = 1600;

function buzz(kind: CelebrationKind): void {
  if (kind === 'land') return;
  const feedback =
    kind === 'monument' || kind === 'badge' || kind === 'level'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  // Some phones and tablets cannot vibrate.
  feedback.catch(() => {});
}

interface CelebrationToastProps {
  /** Null hides the banner. */
  celebration: QueuedCelebration | null;
  /** Called when it is time for the next one. */
  onDone: (id: number) => void;
}

export function CelebrationToast({ celebration, onDone }: CelebrationToastProps) {
  // The key restarts the animation and the timer for each celebration.
  return celebration && <Toast key={celebration.id} celebration={celebration} onDone={onDone} />;
}

function Toast({ celebration, onDone }: { celebration: QueuedCelebration; onDone: (id: number) => void }) {
  const { id, kind, title, detail } = celebration;
  const [entrance] = useState(() => new Animated.Value(0));

  useEffect(() => {
    buzz(kind);
    Animated.spring(entrance, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 10 }).start();
    const timer = setTimeout(() => onDone(id), kind === 'land' ? SHOW_LAND_MS : SHOW_MS);
    return () => clearTimeout(timer);
  }, [entrance, id, kind, onDone]);

  useEffect(() => {
    if (kind !== 'land') AccessibilityInfo.announceForAccessibility(`${title} ${detail}`);
  }, [kind, title, detail]);

  return (
    <Animated.View
      style={{
        opacity: entrance,
        transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }],
      }}
    >
      <Pressable
        accessibilityHint="Stänger meddelandet"
        onPress={() => onDone(id)}
        style={[styles.toast, kind === 'land' && styles.quiet]}
      >
        <MaterialCommunityIcons name={ICONS[kind]} size={kind === 'land' ? 20 : 28} color={COLORS.gold} />
        <View style={styles.text}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.detail} numberOfLines={2}>
            {detail}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    ...FLOATING,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderColor: COLORS.gold,
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: COLORS.forest,
  },
  quiet: { paddingVertical: 6 },
  text: { flexShrink: 1 },
  title: { fontSize: 17, fontWeight: '800', color: '#FFFFFF' },
  detail: { fontSize: 14, color: COLORS.parchment },
});
