/** Tells the user when the map does not follow them, why, and what to do about it. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LocationStatus } from '../hooks/useLocationTracking';
import { COLORS, FLOATING } from './theme';

interface Message {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  text: string;
  action?: string;
}

/** Nothing is shown while everything works, or in demo mode. */
const MESSAGES: Partial<Record<LocationStatus, Message>> = {
  prompt: {
    icon: 'map-marker',
    text: 'Tillåt plats och rörelse, så följer kartan med och räknar dina steg när du går.',
    action: 'Börja',
  },
  locating: { icon: 'crosshairs-question', text: 'Söker efter din plats …' },
  outside: { icon: 'map-marker-off', text: 'Du är utanför Huddinge. Kartan visar Gömmaren så länge.' },
  denied: {
    icon: 'map-marker-off',
    text: 'Appen får inte se din plats. Kartan visar Gömmaren så länge.',
    action: 'Tillåt',
  },
  unavailable: {
    icon: 'map-marker-off',
    text: 'Telefonens plats är avstängd. Kartan visar Gömmaren så länge.',
    action: 'Försök igen',
  },
  imprecise: {
    icon: 'crosshairs-question',
    text: 'Platsen är osäker just nu. Ny mark utforskas när signalen blir bättre.',
  },
};

interface LocationBannerProps {
  status: LocationStatus;
  onAction: () => void;
}

export function LocationBanner({ status, onAction }: LocationBannerProps) {
  const message = MESSAGES[status];
  if (!message) return null;
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <MaterialCommunityIcons name={message.icon} size={20} color={COLORS.rust} />
      <Text style={styles.text}>{message.text}</Text>
      {message.action && (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={onAction}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text style={styles.actionText}>{message.action}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    ...FLOATING,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  text: { flex: 1, fontSize: 13, lineHeight: 18, color: COLORS.ink },
  action: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: COLORS.forest },
  pressed: { opacity: 0.8 },
  actionText: { fontSize: 14, fontWeight: '700', color: COLORS.parchment },
});
