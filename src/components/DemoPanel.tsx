/** The drawer with the presentation tools: jumps, weather, steps and starting over. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ReactNode } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { HUDDINGE_SPOTS } from '../constants/huddinge';
import type { LatLng, WeatherCategory } from '../types/geo';
import { formatCount } from '../utils/format';
import { Chip } from './Chip';
import { COLORS, FLOATING, MAX_SHEET_SHARE } from './theme';
import { WEATHER_ICONS } from './WeatherPill';

const WEATHER_CHOICES: { category: WeatherCategory; label: string }[] = [
  { category: 'clear', label: 'Sol' },
  { category: 'partly_cloudy', label: 'Halvklart' },
  { category: 'cloudy', label: 'Molnigt' },
  { category: 'fog', label: 'Dimma' },
  { category: 'rain', label: 'Regn' },
  { category: 'heavy_rain', label: 'Skyfall' },
  { category: 'snow', label: 'Snö' },
  { category: 'thunder', label: 'Åska' },
];

const STEP_CHOICES = [100, 1000];

interface DemoPanelProps {
  weather: WeatherCategory | null;
  isTapToTeleport: boolean;
  /** False when every monument has been discovered. */
  hasMonumentsLeft: boolean;
  onWeatherChange: (weather: WeatherCategory | null) => void;
  onTapToTeleportChange: (isOn: boolean) => void;
  onJumpNearMonument: () => void;
  onJumpTo: (location: LatLng) => void;
  onAddSteps: (count: number) => void;
  /** Called after the user has confirmed. */
  onReset: () => void;
  onTurnOff: () => void;
  /** Hides the drawer; demo mode stays on. */
  onClose: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}

function confirmReset(onReset: () => void): void {
  Alert.alert(
    'Nollställa framsteg?',
    'Alla XP, steg, badges, fornlämningar och all utforskad mark raderas, även det du gjort utanför demoläget. Det går inte att ångra.',
    [
      { text: 'Avbryt', style: 'cancel' },
      { text: 'Nollställ', style: 'destructive', onPress: onReset },
    ],
    { cancelable: true },
  );
}

/** A heading with a row of chips that can be swiped sideways. */
function ChipRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{title}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.bleed}
        contentContainerStyle={styles.chips}
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function DemoPanel(props: DemoPanelProps) {
  const { weather, isTapToTeleport, hasMonumentsLeft } = props;
  const { height } = useWindowDimensions();
  return (
    <View style={[styles.panel, { maxHeight: height * MAX_SHEET_SHARE }]} onLayout={props.onLayout}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Demoläge
        </Text>
        <Switch
          accessibilityLabel="Demoläge på"
          value
          onValueChange={props.onTurnOff}
          trackColor={SWITCH_TRACK}
          thumbColor={COLORS.parchment}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dölj demopanelen"
          hitSlop={8}
          onPress={props.onClose}
          style={styles.close}
        >
          <MaterialCommunityIcons name="chevron-down" size={30} color={COLORS.muted} />
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !hasMonumentsLeft }}
          disabled={!hasMonumentsLeft}
          onPress={props.onJumpNearMonument}
          style={({ pressed }) => [styles.primary, !hasMonumentsLeft && styles.disabled, pressed && styles.pressed]}
        >
          <MaterialCommunityIcons name="map-marker-question" size={22} color={COLORS.ink} />
          <Text style={styles.primaryText}>
            {hasMonumentsLeft ? 'Hoppa nära fornlämning' : 'Alla fornlämningar är upptäckta'}
          </Text>
        </Pressable>

        <View style={styles.switchRow}>
          <Text style={styles.text}>Tryck på kartan för att teleportera</Text>
          <Switch
            accessibilityLabel="Tryck på kartan för att teleportera"
            value={isTapToTeleport}
            onValueChange={props.onTapToTeleportChange}
            trackColor={SWITCH_TRACK}
            thumbColor={COLORS.parchment}
          />
        </View>

        <ChipRow title="Väder på kartan">
          <Chip
            label="Live (SMHI)"
            icon="access-point"
            isSelected={weather === null}
            onPress={() => props.onWeatherChange(null)}
          />
          {WEATHER_CHOICES.map(({ category, label }) => (
            <Chip
              key={category}
              label={label}
              icon={WEATHER_ICONS[category]}
              isSelected={weather === category}
              onPress={() => props.onWeatherChange(category)}
            />
          ))}
        </ChipRow>

        <ChipRow title="Hoppa till">
          {HUDDINGE_SPOTS.map(({ id, name, location }) => (
            <Chip key={id} label={name} onPress={() => props.onJumpTo(location)} />
          ))}
        </ChipRow>

        <ChipRow title="Simulera steg">
          {STEP_CHOICES.map((count) => (
            <Chip
              key={count}
              label={`+${formatCount(count)} steg`}
              icon="shoe-print"
              onPress={() => props.onAddSteps(count)}
            />
          ))}
        </ChipRow>

        <Pressable
          accessibilityRole="button"
          onPress={() => confirmReset(props.onReset)}
          style={({ pressed }) => [styles.reset, pressed && styles.pressed]}
        >
          <MaterialCommunityIcons name="restart" size={20} color={COLORS.rust} />
          <Text style={styles.resetText}>Nollställ framsteg</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const SWITCH_TRACK = { false: COLORS.line, true: COLORS.leaf };
const PADDING = 16;

const styles = StyleSheet.create({
  panel: { ...FLOATING, borderRadius: 20, paddingTop: 8, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: PADDING },
  title: { flex: 1, fontSize: 19, fontWeight: '700', color: COLORS.ink },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexShrink: 1 },
  content: { gap: 12, padding: PADDING, paddingTop: 6 },
  primary: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: COLORS.gold,
  },
  primaryText: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  disabled: { backgroundColor: COLORS.parchmentDark },
  pressed: { opacity: 0.7 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1, fontSize: 15, color: COLORS.ink },
  section: { gap: 6 },
  heading: { fontSize: 13, fontWeight: '700', color: COLORS.muted },
  /** Lets the chips scroll all the way to the edges of the panel. */
  bleed: { marginHorizontal: -PADDING },
  chips: { gap: 8, paddingHorizontal: PADDING },
  reset: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.rust,
  },
  resetText: { fontSize: 15, fontWeight: '700', color: COLORS.rust },
});
