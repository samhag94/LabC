/** Weather right now. A tap shows the next weather type on the map. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { WeatherCategory, WeatherSnapshot } from '../types/geo';
import { COLORS } from './theme';

export const WEATHER_ICONS: Record<WeatherCategory, keyof typeof MaterialCommunityIcons.glyphMap> = {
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

export interface WeatherPillProps {
  /** Null while loading. */
  weather: WeatherSnapshot | null;
  /**
   * `sample` is the forecast bundled with the app and `preview` a made-up weather.
   * `demo` is made up too, but counts as real in the game.
   */
  kind: 'live' | 'sample' | 'preview' | 'demo';
  onShowNext: () => void;
}

const SOURCE_TEXT = { live: 'SMHI', sample: 'Sparat', preview: 'Prov', demo: 'Demo' };
const SOURCE_LABEL = { live: 'från SMHI', sample: 'sparad prognos', preview: 'förhandsvisning', demo: 'demoläge' };

export function WeatherPill({ weather, kind, onShowNext }: WeatherPillProps) {
  if (!weather) return <Text style={styles.source}>Hämtar vädret …</Text>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Väder: ${weather.description}, ${formatTemperature(weather.temperature)}, ${SOURCE_LABEL[kind]}`}
      accessibilityHint="Visar nästa väder på kartan"
      hitSlop={{ top: 6, bottom: 10, left: 4, right: 8 }}
      onPress={onShowNext}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
    >
      <MaterialCommunityIcons name={WEATHER_ICONS[weather.category]} size={22} color={COLORS.forest} />
      <View>
        <Text style={styles.temperature}>{formatTemperature(weather.temperature)}</Text>
        <Text style={styles.source}>{SOURCE_TEXT[kind]}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    borderRadius: 18,
    paddingHorizontal: 10,
    backgroundColor: COLORS.parchmentDark,
  },
  pressed: { opacity: 0.7 },
  temperature: { fontSize: 15, lineHeight: 17, fontWeight: '700', color: COLORS.ink },
  source: { fontSize: 11, lineHeight: 13, color: COLORS.muted },
});
