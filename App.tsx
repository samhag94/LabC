/**
 * The map screen. Position and discoveries are fixed example values for now;
 * GPS, experience points and saved progress plug into the same props.
 */
import { StatusBar } from 'expo-status-bar';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { FantasyMapView, type PoiTap } from './src/components/FantasyMapView';
import { PoiCard } from './src/components/PoiCard';
import { WeatherPill } from './src/components/WeatherPill';
import { useMapData } from './src/hooks/useMapData';
import { getMunicipalityBoundary } from './src/services/dataRepository';
import type { PlayerState } from './src/types/mapBridge';
import { DISCOVERY_RANGE_M } from './src/utils/mapVisibility';
import { buildMapWorld, STARTER_REVEALED } from './src/utils/mapWorld';
import { describePoi } from './src/utils/poiInfo';
import { createPreviewWeather, WEATHER_PREVIEW_ORDER } from './src/utils/weatherEffects';

/** On Gömmarrundan, a few steps from an ancient settlement. */
const START_POSITION: PlayerState = { lat: 59.25369, lng: 17.92462, heading: 60 };
/** Shows the edge between the revealed land and the parchment. */
const START_VIEW = { lat: 59.2508, lng: 17.9258, zoom: 13.55 };

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <MapScreen />
    </SafeAreaProvider>
  );
}

function MapScreen() {
  const insets = useSafeAreaInsets();
  const { datasets, weather } = useMapData();
  const [discoveredIds, setDiscoveredIds] = useState<string[]>([]);
  const [tapped, setTapped] = useState<PoiTap | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  /** Position in the preview order; -1 shows the real weather. */
  const [previewIndex, setPreviewIndex] = useState(-1);

  const world = useMemo(() => buildMapWorld(datasets, getMunicipalityBoundary()), [datasets]);
  const preview = useMemo(() => {
    const category = WEATHER_PREVIEW_ORDER[previewIndex];
    return category ? createPreviewWeather(category) : null;
  }, [previewIndex]);

  const info = tapped && describePoi(datasets, tapped, discoveredIds);
  const canDiscover =
    tapped?.kind === 'monument' &&
    !discoveredIds.includes(tapped.id) &&
    tapped.distanceMeters !== null &&
    tapped.distanceMeters <= DISCOVERY_RANGE_M;

  return (
    <View style={styles.screen}>
      <FantasyMapView
        world={world}
        player={START_POSITION}
        revealed={STARTER_REVEALED}
        discoveredMonumentIds={discoveredIds}
        weather={weather?.data ?? null}
        weatherOverride={preview}
        initialView={START_VIEW}
        bottomInset={info ? cardHeight + 8 : 0}
        onPoiTapped={setTapped}
        onMapTapped={() => setTapped(null)}
      />
      <View style={[styles.top, { top: insets.top + 8 }]} pointerEvents="box-none">
        <WeatherPill
          weather={preview ?? weather?.data ?? null}
          kind={preview ? 'preview' : weather?.source === 'fallback' ? 'sample' : 'live'}
          onPreviewNext={() =>
            setPreviewIndex((index) => (index + 1 < WEATHER_PREVIEW_ORDER.length ? index + 1 : -1))
          }
        />
      </View>
      {info && tapped && (
        <View style={[styles.bottom, { bottom: Math.max(insets.bottom, 8) }]} pointerEvents="box-none">
          <PoiCard
            info={info}
            onDiscover={canDiscover ? () => setDiscoveredIds((ids) => [...ids, tapped.id]) : undefined}
            onClose={() => setTapped(null)}
            onLayout={({ nativeEvent }) => setCardHeight(nativeEvent.layout.height)}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { position: 'absolute', left: 12, right: 12 },
  bottom: { position: 'absolute', left: 12, right: 12 },
});
