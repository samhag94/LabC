/**
 * The map screen. It connects where the player is (`useLocationTracking`), what
 * they have done (`useGameProgress`) and the map data (`useMapData`) to the map
 * and the panels on top of it.
 */
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CelebrationToast } from './src/components/CelebrationToast';
import { FantasyMapView, type FantasyMapHandle } from './src/components/FantasyMapView';
import { HudOverlay } from './src/components/HudOverlay';
import { JournalModal } from './src/components/JournalModal';
import { LocationBanner } from './src/components/LocationBanner';
import { PoiDetailSheet, type PoiRef } from './src/components/PoiDetailSheet';
import { useLocationTracking } from './src/hooks/useLocationTracking';
import { useMapData } from './src/hooks/useMapData';
import { usePedometer } from './src/hooks/usePedometer';
import { getMunicipalityBoundary } from './src/services/dataRepository';
import { START_POSITION, stepsToday } from './src/store/progressState';
import { useGameProgress } from './src/store/useGameProgress';
import type { LatLng } from './src/types/geo';
import { isInPlayArea } from './src/utils/exploration';
import { distanceToZoom } from './src/utils/mapProjection';
import { buildMapWorld } from './src/utils/mapWorld';
import { createPreviewWeather, WEATHER_PREVIEW_ORDER } from './src/utils/weatherEffects';

/** Shows the edge between the revealed land and the parchment. */
const START_VIEW = { ...START_POSITION, zoom: 14.7 };
/** Zoom when the camera jumps to the player or to a single place. */
const PLACE_ZOOM = 15.8;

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
  const boundary = getMunicipalityBoundary();
  const { datasets, weather } = useMapData();
  const { reserves, firepits } = datasets;
  const { progress, isLoaded, stats, revealed, discoveredMonumentIds, celebrations, actions } =
    useGameProgress(boundary);

  const isPlayable = useCallback((point: LatLng) => isInPlayArea(point, boundary, reserves), [boundary, reserves]);
  const tracking = useLocationTracking({ fallback: START_POSITION, isInPlayArea: isPlayable });
  const { player, source, status } = tracking;
  // One question at a time: steps are asked about once the position is settled.
  usePedometer({ enabled: isLoaded && status !== 'prompt' && status !== 'locating', onSteps: actions.addSteps });

  const map = useRef<FantasyMapHandle>(null);
  const [isMapReady, setIsMapReady] = useState(false);
  const [selected, setSelected] = useState<PoiRef | null>(null);
  const [isJournalOpen, setIsJournalOpen] = useState(false);
  const [hudHeight, setHudHeight] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(0);
  /** Position in the preview order; -1 shows the real weather. */
  const [previewIndex, setPreviewIndex] = useState(-1);

  const world = useMemo(() => buildMapWorld(datasets, boundary), [datasets, boundary]);
  const preview = useMemo(() => {
    const category = WEATHER_PREVIEW_ORDER[previewIndex];
    return category ? createPreviewWeather(category) : null;
  }, [previewIndex]);
  /** Badges are earned in real weather, not in a preview or an old sample. */
  const realWeather = weather && weather.source !== 'fallback' ? weather.data.category : null;

  // Walking uncovers land and visits reserves and firepits. The example
  // position does not, because the player has not been there.
  const { lat, lng } = player;
  const isWalking = status === 'active' || status === 'simulated';
  useEffect(() => {
    if (isLoaded && isWalking) actions.visitPlace({ lat, lng }, { boundary, reserves, firepits });
  }, [isLoaded, isWalking, lat, lng, actions, boundary, reserves, firepits]);

  // The camera follows when the map switches between the example and the real position.
  const shownSource = useRef(source);
  useEffect(() => {
    if (!isMapReady || shownSource.current === source) return;
    shownSource.current = source;
    map.current?.focusLocation({ lat, lng }, PLACE_ZOOM);
  }, [isMapReady, source, lat, lng]);

  const showOnMap = (poi: PoiRef) => {
    setIsJournalOpen(false);
    actions.markBadgesSeen();
    setSelected(poi);
    if (poi.kind === 'reserve') {
      const reserve = reserves.find(({ id }) => id === poi.id);
      // Far enough away to fit the reserve on the screen.
      if (reserve) map.current?.focusLocation(reserve.center, reserveZoom(reserve.areaHa));
      return;
    }
    const place = [...datasets.monuments, ...firepits].find(({ id }) => id === poi.id);
    if (place) map.current?.focusLocation(place.location, PLACE_ZOOM);
  };

  return (
    <View style={styles.screen}>
      <FantasyMapView
        ref={map}
        world={world}
        player={player}
        revealed={revealed}
        discoveredMonumentIds={discoveredMonumentIds}
        weather={weather?.data ?? null}
        weatherOverride={preview}
        initialView={START_VIEW}
        topInset={insets.top + 8 + hudHeight}
        bottomInset={selected ? sheetHeight + 8 : 0}
        onReady={() => setIsMapReady(true)}
        onPoiTapped={({ id, kind }) => setSelected({ id, kind })}
        onMapTapped={() => setSelected(null)}
      />

      <View style={[styles.top, { top: insets.top + 8 }]} pointerEvents="box-none">
        <View
          style={styles.panels}
          pointerEvents="box-none"
          onLayout={({ nativeEvent }) => setHudHeight(nativeEvent.layout.height)}
        >
          <HudOverlay
            level={stats.level}
            stepsToday={stepsToday(progress)}
            exploration={stats.achievements.explorationShare}
            weather={{
              weather: preview ?? weather?.data ?? null,
              kind: preview ? 'preview' : weather?.source === 'fallback' ? 'sample' : 'live',
              onPreviewNext: () =>
                setPreviewIndex((index) => (index + 1 < WEATHER_PREVIEW_ORDER.length ? index + 1 : -1)),
            }}
            hasNewBadge={progress.unseenBadges.length > 0}
            onOpenJournal={() => setIsJournalOpen(true)}
          />
          <LocationBanner status={status} onAction={tracking.requestPermission} />
        </View>
        <View style={styles.toast} pointerEvents="box-none">
          <CelebrationToast celebration={celebrations[0] ?? null} onDone={actions.dismissCelebration} />
        </View>
      </View>

      {selected && (
        <View style={[styles.bottom, { bottom: Math.max(insets.bottom, 8) }]} pointerEvents="box-none">
          <PoiDetailSheet
            poi={selected}
            datasets={datasets}
            progress={progress}
            player={player}
            onDiscover={(monument) => actions.discoverMonument(monument, player, realWeather)}
            onClose={() => setSelected(null)}
            onLayout={({ nativeEvent }) => setSheetHeight(nativeEvent.layout.height)}
          />
        </View>
      )}

      <JournalModal
        visible={isJournalOpen}
        datasets={datasets}
        progress={progress}
        stats={stats}
        player={player}
        onClose={() => {
          setIsJournalOpen(false);
          actions.markBadgesSeen();
        }}
        onShowOnMap={showOnMap}
      />
    </View>
  );
}

function reserveZoom(areaHa: number): number {
  const radius = Math.sqrt((areaHa * 10_000) / Math.PI);
  return Math.min(PLACE_ZOOM, distanceToZoom(radius * 4));
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { position: 'absolute', left: 12, right: 12, gap: 8 },
  panels: { gap: 8 },
  /** Keeps clear of the round buttons on the right. */
  toast: { marginRight: 60 },
  bottom: { position: 'absolute', left: 12, right: 12 },
});
