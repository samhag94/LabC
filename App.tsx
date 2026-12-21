/**
 * Bootstrap status screen: loads every dataset through the repository and shows
 * how many objects were found and whether they are live, cached or bundled.
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  getFirepits,
  getMonuments,
  getNatureReserves,
  getTrails,
  getWeather,
  type LoadOptions,
} from './src/services/dataRepository';
import type { DataResult, DataSource, WeatherSnapshot } from './src/types/geo';

interface Row {
  key: string;
  label: string;
  provider: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  /** Loads the dataset and reduces it to the text shown on the row. */
  load: (options: LoadOptions) => Promise<DataResult<string>>;
}

const counted =
  (load: (options: LoadOptions) => Promise<DataResult<unknown[]>>): Row['load'] =>
  async (options) => {
    const result = await load(options);
    return { ...result, data: String(result.data.length) };
  };

const formatWeather = ({ temperature, description }: WeatherSnapshot): string =>
  `${temperature.toFixed(1).replace('.', ',').replace('-', '−')} °C, ${description.toLowerCase()}`;

const ROWS: Row[] = [
  {
    key: 'monuments',
    label: 'Fornlämningar',
    provider: 'Riksantikvarieämbetet',
    icon: 'pillar',
    load: counted(getMonuments),
  },
  {
    key: 'reserves',
    label: 'Naturreservat',
    provider: 'Naturvårdsverket',
    icon: 'pine-tree',
    load: counted(getNatureReserves),
  },
  {
    key: 'trails',
    label: 'Leder',
    provider: 'Naturvårdsverket',
    icon: 'hiking',
    load: counted(getTrails),
  },
  {
    key: 'firepits',
    label: 'Eldplatser',
    provider: '© OpenStreetMaps bidragsgivare',
    icon: 'campfire',
    load: counted(getFirepits),
  },
  {
    key: 'weather',
    label: 'Väder',
    provider: 'SMHI',
    icon: 'weather-partly-cloudy',
    load: async (options) => {
      const result = await getWeather(options);
      return { ...result, data: formatWeather(result.data) };
    },
  },
];

const SOURCE_LABELS: Record<DataSource, string> = {
  live: 'Direkt från källan',
  cache: 'Sparad på telefonen',
  fallback: 'Medföljande data',
};

const formatTime = (iso: string): string => {
  const date = new Date(iso);
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${date.getDate()}/${date.getMonth() + 1} ${two(date.getHours())}.${two(date.getMinutes())}`;
};

type RowState = DataResult<string> | { failed: string } | undefined;

export default function App() {
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [isLoading, setIsLoading] = useState(true);
  const isMounted = useRef(true);

  const loadAll = useCallback(async (options: LoadOptions) => {
    setIsLoading(true);
    // Each row is updated as soon as it is ready; a slow API never blocks the rest.
    await Promise.all(
      ROWS.map(async ({ key, load }) => {
        const state: RowState = await load(options).catch((error: unknown) => ({
          failed: error instanceof Error ? error.message : String(error),
        }));
        if (isMounted.current) setRows((previous) => ({ ...previous, [key]: state }));
      }),
    );
    if (isMounted.current) setIsLoading(false);
  }, []);

  useEffect(() => {
    isMounted.current = true;
    void loadAll({});
    return () => {
      isMounted.current = false;
    };
  }, [loadAll]);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title} accessibilityRole="header">
            Huddinge Äventyrskarta
          </Text>
          <Text style={styles.intro}>Det här finns att upptäcka i Huddinge just nu.</Text>

          {ROWS.map((row) => (
            <StatusRow key={row.key} row={row} state={rows[row.key]} />
          ))}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: isLoading, disabled: isLoading }}
            disabled={isLoading}
            onPress={() => void loadAll({ forceRefresh: true })}
            style={({ pressed }) => [styles.button, (pressed || isLoading) && styles.buttonDimmed]}
          >
            <Text style={styles.buttonText}>{isLoading ? 'Hämtar…' : 'Uppdatera'}</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function StatusRow({ row, state }: { row: Row; state: RowState }) {
  return (
    <View style={styles.row}>
      <MaterialCommunityIcons name={row.icon} size={28} color={COLORS.forest} />
      <View style={styles.rowBody}>
        <Text style={styles.label}>{row.label}</Text>
        {!state && <ActivityIndicator style={styles.spinner} color={COLORS.forest} />}
        {state && 'failed' in state && <Text style={styles.warning}>{state.failed}</Text>}
        {state && 'data' in state && (
          <>
            <Text style={styles.value}>{state.data}</Text>
            <Text style={styles.meta}>
              {SOURCE_LABELS[state.source]}, {formatTime(state.fetchedAt)}
            </Text>
            {state.error && <Text style={styles.warning}>{state.error}</Text>}
          </>
        )}
        <Text style={styles.meta}>{row.provider}</Text>
      </View>
    </View>
  );
}

const COLORS = {
  parchment: '#F6EFDD',
  line: '#D9CDAF',
  ink: '#2B2A22',
  muted: '#5F5A48',
  forest: '#2F5D3A',
  rust: '#96401C',
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.parchment },
  content: { padding: 24, paddingBottom: 40 },
  title: { fontSize: 28, fontWeight: '700', color: COLORS.ink },
  intro: { fontSize: 16, lineHeight: 23, color: COLORS.muted, marginTop: 6, marginBottom: 16 },
  row: {
    flexDirection: 'row',
    gap: 16,
    paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.line,
  },
  rowBody: { flex: 1 },
  label: { fontSize: 16, color: COLORS.ink },
  value: { fontSize: 24, fontWeight: '700', color: COLORS.forest, marginVertical: 2 },
  meta: { fontSize: 13, lineHeight: 19, color: COLORS.muted },
  warning: { fontSize: 13, lineHeight: 19, color: COLORS.rust },
  spinner: { alignSelf: 'flex-start', marginVertical: 8 },
  button: {
    marginTop: 20,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.forest,
  },
  buttonDimmed: { opacity: 0.65 },
  buttonText: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
});
