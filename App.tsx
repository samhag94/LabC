/**
 * The map screen. It connects where the player is (`useLocationTracking`), what
 * they have done (`useGameProgress`) and the map data (`useMapData`) to the map
 * and the panels on top of it. Demo mode (`useDemoMode`) replaces the position
 * and the weather at the source, so nothing further down knows the difference.
 */
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CelebrationToast } from './src/components/CelebrationToast';
import { DemoPanel } from './src/components/DemoPanel';
import { DemoPill } from './src/components/DemoPill';
import { FantasyMapView, type FantasyMapHandle, type PoiTap } from './src/components/FantasyMapView';
import { HudOverlay } from './src/components/HudOverlay';
import { JournalModal } from './src/components/JournalModal';
import { LocationBanner } from './src/components/LocationBanner';
import { PoiDetailSheet, type PoiRef } from './src/components/PoiDetailSheet';
import { JOYSTICK_WIDTH, VirtualJoystick } from './src/components/VirtualJoystick';
import { useBackButton } from './src/hooks/useBackButton';
import { useDemoMode } from './src/hooks/useDemoMode';
import { useLocationTracking } from './src/hooks/useLocationTracking';
import { useMapData } from './src/hooks/useMapData';
import { usePedometer } from './src/hooks/usePedometer';
import { getMunicipalityBoundary } from './src/services/dataRepository';
import { START_POSITION, stepsToday } from './src/store/progressState';
import { useGameProgress } from './src/store/useGameProgress';
import type { LatLng } from './src/types/geo';
import type { CameraState } from './src/types/mapBridge';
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

  const map = useRef<FantasyMapHandle>(null);
  const camera = useRef<CameraState | null>(null);
  const focus = useCallback((place: LatLng, zoom?: number) => map.current?.focusLocation(place, zoom), []);
  const demo = useDemoMode({ boundary, datasets, discoveredMonumentIds, actions, camera, focus });

  const isPlayable = useCallback((point: LatLng) => isInPlayArea(point, boundary, reserves), [boundary, reserves]);
  const tracking = useLocationTracking({
    fallback: START_POSITION,
    isInPlayArea: isPlayable,
    override: demo.player,
  });
  const { player, source, status } = tracking;
  // One question at a time: steps are asked about once the position is settled.
  // Demo mode has its own steps, and must not be interrupted by a question.
  const isSettled = status !== 'prompt' && status !== 'locating' && status !== 'simulated';
  usePedometer({ enabled: isLoaded && isSettled, onSteps: actions.addSteps });

  const [isMapReady, setIsMapReady] = useState(false);
  const [selected, setSelected] = useState<PoiRef | null>(null);
  const [isJournalOpen, setIsJournalOpen] = useState(false);
  const [isDemoPanelOpen, setIsDemoPanelOpen] = useState(false);
  const [hudHeight, setHudHeight] = useState(0);
  /** Height of the panel at the bottom: a place or the demo tools, never both. */
  const [sheetHeight, setSheetHeight] = useState(0);
  const hasSheet = selected !== null || isDemoPanelOpen;

  const select = (poi: PoiRef | null) => {
    setSelected(poi);
    setIsDemoPanelOpen(false);
  };
  const openDemoPanel = () => {
    setSelected(null);
    setIsDemoPanelOpen(true);
  };
  // The journal is a modal and handles the back button by itself.
  useBackButton(hasSheet, () => select(null));

  const world = useMemo(() => buildMapWorld(datasets, boundary), [datasets, boundary]);
  const chosenWeather = useMemo(() => (demo.weather ? createPreviewWeather(demo.weather) : null), [demo.weather]);
  /** After the last weather type comes the real weather again. */
  const showNextWeather = () => {
    const index = demo.weather ? WEATHER_PREVIEW_ORDER.indexOf(demo.weather) : -1;
    demo.setWeather(WEATHER_PREVIEW_ORDER[index + 1] ?? null);
  };
  /**
   * The weather that badges are earned in: the real one, or the one chosen in demo
   * mode. A preview outside demo mode does not count, nor does an old sample.
   */
  const realWeather = weather && weather.source !== 'fallback' ? weather.data.category : null;
  const gameWeather = (demo.isActive && demo.weather) || realWeather;
  const forecastKind = weather?.source === 'fallback' ? 'sample' : 'live';
  const chosenKind = demo.isActive ? 'demo' : 'preview';
  const weatherKind = chosenWeather ? chosenKind : forecastKind;

  // Walking uncovers land and visits reserves and firepits. The example
  // position does not, because the player has not been there.
  const { lat, lng } = player;
  const isWalking = status === 'active' || (status === 'simulated' && demo.hasMoved);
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
    select(poi);
    if (poi.kind === 'reserve') {
      const reserve = reserves.find(({ id }) => id === poi.id);
      // Far enough away to fit the reserve on the screen.
      if (reserve) map.current?.focusLocation(reserve.center, reserveZoom(reserve.areaHa));
      return;
    }
    const place = [...datasets.monuments, ...firepits].find(({ id }) => id === poi.id);
    if (place) map.current?.focusLocation(place.location, PLACE_ZOOM);
  };

  /** It shares the bottom of the screen with the sheets, so it makes way for them. */
  const isJoystickShown = demo.isActive && isMapReady && !hasSheet;

  const tapMap = (place: LatLng) => {
    // A tap beside an open place closes it, and does not move the player away.
    if (demo.isActive && demo.isTapToTeleport && !selected) demo.teleport(place);
    select(null);
  };

  const tapPoi = ({ id, kind, at }: PoiTap) => {
    // Trails and reserve signs cover a lot of ground, so they do not stop a teleport.
    const isGround = kind === 'trail' || kind === 'reserve';
    if (demo.isActive && demo.isTapToTeleport && isGround) return tapMap(at);
    select({ id, kind });
  };

  const pressDemoButton = () => {
    if (isDemoPanelOpen) return setIsDemoPanelOpen(false);
    if (!demo.isActive) demo.turnOn(player);
    openDemoPanel();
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
        weatherOverride={chosenWeather}
        initialView={START_VIEW}
        topInset={insets.top + 8 + hudHeight}
        bottomInset={hasSheet ? sheetHeight + 8 : 0}
        bottomLeftInset={isJoystickShown ? JOYSTICK_WIDTH + 8 : 0}
        onReady={() => setIsMapReady(true)}
        onPoiTapped={tapPoi}
        onMapTapped={tapMap}
        onCameraChanged={(next) => {
          camera.current = next;
        }}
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
              weather: chosenWeather ?? weather?.data ?? null,
              kind: weatherKind,
              onShowNext: showNextWeather,
            }}
            isDemo={demo.isActive}
            onDemoPress={pressDemoButton}
            hasNewBadge={progress.unseenBadges.length > 0}
            onOpenJournal={() => setIsJournalOpen(true)}
          />
          <LocationBanner status={status} onAction={tracking.requestPermission} />
          {demo.isActive && <DemoPill isWeatherSimulated={demo.weather !== null} onPress={openDemoPanel} />}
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
            onDiscover={(monument) => actions.discoverMonument(monument, player, gameWeather)}
            onClose={() => select(null)}
            onLayout={({ nativeEvent }) => setSheetHeight(nativeEvent.layout.height)}
          />
        </View>
      )}

      {isDemoPanelOpen && (
        <View style={[styles.bottom, { bottom: Math.max(insets.bottom, 8) }]} pointerEvents="box-none">
          <DemoPanel
            weather={demo.weather}
            isTapToTeleport={demo.isTapToTeleport}
            hasMonumentsLeft={discoveredMonumentIds.length < datasets.monuments.length}
            onWeatherChange={demo.setWeather}
            onTapToTeleportChange={demo.setIsTapToTeleport}
            // The drawer closes after a jump, to show where the player landed.
            onJumpNearMonument={() => {
              demo.jumpNearMonument();
              setIsDemoPanelOpen(false);
            }}
            onJumpTo={(place) => {
              demo.teleport(place);
              setIsDemoPanelOpen(false);
            }}
            onAddSteps={actions.addSimulatedSteps}
            onReset={() => {
              void demo.reset();
              setIsDemoPanelOpen(false);
            }}
            onTurnOff={() => {
              demo.turnOff();
              setIsDemoPanelOpen(false);
            }}
            onClose={() => setIsDemoPanelOpen(false)}
            onLayout={({ nativeEvent }) => setSheetHeight(nativeEvent.layout.height)}
          />
        </View>
      )}

      {isJoystickShown && (
        <View
          style={[styles.joystick, { bottom: Math.max(insets.bottom, 8), left: insets.left + 12 }]}
          pointerEvents="box-none"
        >
          <VirtualJoystick speed={demo.speed} onSpeedChange={demo.setSpeed} onSteer={demo.steer} />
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
  joystick: { position: 'absolute' },
});
