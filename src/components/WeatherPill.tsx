/** Weather right now, with a button that previews the other weather types. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { WeatherCategory, WeatherSnapshot } from '../types/geo';
import { COLORS, FLOATING } from './theme';

const ICONS: Record<WeatherCategory, keyof typeof MaterialCommunityIcons.glyphMap> = {
  clear: 'weather-sunny',
  partly_cloudy: 'weather-partly-cloudy',
  cloudy: 'weather-cloudy',
  fog: 'weather-fog',
  rain: 'weather-rainy',
  heavy_rain: 'weather-pouring',
  snow: 'weather-snowy',
  thunder: 'weather-lightning-rainy',
};

/** "−3,5°" with a decimal comma and a real minus sign. */
export const formatTemperature = (celsius: number): string =>
  `${celsius.toFixed(1).replace('.', ',').replace('-', '−')}°`;

interface WeatherPillProps {
  /** Null while loading. */
  weather: WeatherSnapshot | null;
  /** `preview` is a made-up weather, `sample` the forecast bundled with the app. */
  kind: 'live' | 'sample' | 'preview';
  onPreviewNext: () => void;
}

const SOURCE_TEXT = { live: 'SMHI', sample: 'Sparad prognos', preview: 'Förhandsvisning' };

export function WeatherPill({ weather, kind, onPreviewNext }: WeatherPillProps) {
  return (
    <View style={styles.pill}>
      {weather ? (
        <>
          <MaterialCommunityIcons name={ICONS[weather.category]} size={28} color={COLORS.forest} />
          <Text style={styles.temperature}>{formatTemperature(weather.temperature)}</Text>
          <View style={styles.text}>
            <Text style={styles.description} numberOfLines={1}>
              {weather.description}
            </Text>
            <Text style={styles.source}>{SOURCE_TEXT[kind]}</Text>
          </View>
        </>
      ) : (
        <Text style={[styles.description, styles.text]}>Hämtar vädret …</Text>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Prova nästa väder"
        hitSlop={6}
        onPress={onPreviewNext}
        style={({ pressed }) => [styles.next, pressed && styles.pressed]}
      >
        <MaterialCommunityIcons name="weather-cloudy-arrow-right" size={24} color={COLORS.ink} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    ...FLOATING,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 28,
    paddingLeft: 16,
    paddingRight: 6,
    minHeight: 56,
  },
  temperature: { fontSize: 22, fontWeight: '700', color: COLORS.ink },
  text: { flexShrink: 1, flexGrow: 1 },
  description: { fontSize: 15, color: COLORS.ink },
  source: { fontSize: 12, color: COLORS.muted },
  next: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: COLORS.parchmentDark },
});
