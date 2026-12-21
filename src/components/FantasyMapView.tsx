/**
 * The adventure map: a three.js scene in a WebView, with native controls on top.
 *
 * The component is controlled. Everything it shows comes in through props, and
 * what the user does comes out through callbacks, so GPS, discoveries and demo
 * mode can be added without touching the map. The engine is bundled with the
 * app and works without network.
 */
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import mapEngine from '../map/generated/mapEngine.json';
import type { LatLng, WeatherSnapshot } from '../types/geo';
import {
  parseMapMessage,
  type CameraState,
  type MapWorld,
  type PlayerState,
  type PoiKind,
  type RevealedCircle,
  type RNToMapMessage,
  type TiltMode,
} from '../types/mapBridge';
import { haversineDistance } from '../utils/coordinates';
import { zoomToDistance } from '../utils/mapProjection';
import { getWeatherEffects } from '../utils/weatherEffects';
import { MapControls } from './MapControls';
import { COLORS, FLOATING } from './theme';

export interface PoiTap {
  id: string;
  kind: PoiKind;
  /** The ground under the finger. */
  at: LatLng;
  /** Metres from the player when tapped; null without a position. */
  distanceMeters: number | null;
}

export interface MapView extends LatLng {
  zoom: number;
}

/** What the parent can ask the map to do through a ref. */
export interface FantasyMapHandle {
  focusLocation: (location: LatLng, zoom?: number) => void;
  setTiltMode: (mode: TiltMode) => void;
}

export interface FantasyMapViewProps {
  ref?: Ref<FantasyMapHandle>;
  /** Static map data. Pass a new object only when the data has changed. */
  world: MapWorld;
  player: PlayerState | null;
  /** Places the player has explored; these areas are shown in 3D. */
  revealed: RevealedCircle[];
  discoveredMonumentIds: string[];
  weather: WeatherSnapshot | null;
  /** Shown instead of `weather` when set, for demo mode and previews. */
  weatherOverride?: WeatherSnapshot | null;
  initialView: MapView;
  /** Where the buttons start, below the parent's own panels at the top. */
  topInset?: number;
  /** Space covered by the parent's own panels at the bottom of the map. */
  bottomInset?: number;
  /** Width covered in the bottom left corner, for example by a joystick. */
  bottomLeftInset?: number;
  onReady?: () => void;
  onPoiTapped?: (poi: PoiTap) => void;
  /** A tap on the ground, away from everything that can be tapped. */
  onMapTapped?: (location: LatLng) => void;
  onCameraChanged?: (camera: CameraState) => void;
}

/** Constant, because a new object would make the WebView reload. */
const SOURCE = { html: mapEngine.html, baseUrl: 'about:blank' };

/** Zoom when jumping to the player. */
const PLAYER_ZOOM = 15.4;

/**
 * The camera follows the player while they are this close to the middle of the
 * view, as a share of the camera distance. Panning further away stops it.
 */
const FOLLOW_REACH = 0.12;

type Status = 'loading' | 'ready' | 'failed';

export function FantasyMapView(props: FantasyMapViewProps) {
  const { ref, world, player, revealed, discoveredMonumentIds, initialView, topInset = 0, bottomInset = 0 } = props;
  const { bottomLeftInset = 0 } = props;
  const weather = props.weatherOverride ?? props.weather;
  const insets = useSafeAreaInsets();
  const webView = useRef<WebView<object>>(null);
  /**
   * Counts how many times the engine has started; 0 while it is not listening.
   * The page can reload by itself, and then everything has to be sent again.
   */
  const [connection, setConnection] = useState(0);
  const [status, setStatus] = useState<Status>('loading');
  const [reloads, setReloads] = useState(0);
  const [camera, setCamera] = useState<CameraState | null>(null);
  /** Unknown until the first layout. */
  const [height, setHeight] = useState(Infinity);
  /** Where the camera starts: later the last view, in case the page reloads. */
  const startView = useRef(initialView);

  const send = useCallback((message: RNToMapMessage) => {
    webView.current?.postMessage(JSON.stringify(message));
  }, []);

  // One effect per message type: only what has changed crosses the bridge.
  useEffect(() => {
    if (connection) send({ type: 'UPDATE_DISCOVERED', circles: revealed, discoveredMonumentIds });
  }, [connection, send, revealed, discoveredMonumentIds]);

  useEffect(() => {
    if (connection) send({ type: 'UPDATE_PLAYER', player });
  }, [connection, send, player]);

  const followed = useRef(player);
  const view = useRef<CameraState | null>(null);
  useEffect(() => {
    const previous = followed.current;
    followed.current = player;
    if (!connection || !player || !previous || !view.current) return;
    if (previous.lat === player.lat && previous.lng === player.lng) return;
    const { centerLat, centerLng, zoom } = view.current;
    const offset = haversineDistance(previous, { lat: centerLat, lng: centerLng });
    if (offset <= zoomToDistance(zoom) * FOLLOW_REACH) {
      send({ type: 'FOCUS_LOCATION', lat: player.lat, lng: player.lng, follow: true });
    }
  }, [connection, send, player]);

  useEffect(() => {
    if (connection && weather) {
      send({ type: 'UPDATE_WEATHER', weather, effects: getWeatherEffects(weather) });
    }
  }, [connection, send, weather]);

  useEffect(() => {
    if (connection) send({ type: 'FOCUS_LOCATION', ...startView.current, instant: true });
  }, [connection, send]);

  // Last, so that the first frame already has the right place and weather.
  useEffect(() => {
    if (connection) send({ type: 'INIT_WORLD', world });
  }, [connection, send, world]);

  useEffect(() => {
    if (!connection) return;
    const subscription = AppState.addEventListener('change', (state) =>
      send({ type: 'SET_PAUSED', paused: state === 'background' }),
    );
    return () => subscription.remove();
  }, [connection, send]);

  useImperativeHandle(
    ref,
    () => ({
      focusLocation: ({ lat, lng }, zoom) => send({ type: 'FOCUS_LOCATION', lat, lng, zoom }),
      setTiltMode: (mode) => send({ type: 'SET_TILT_MODE', mode }),
    }),
    [send],
  );

  const reload = useCallback(() => {
    setConnection(0);
    setStatus('loading');
    setReloads((count) => count + 1);
  }, []);

  const handleMessage = (event: WebViewMessageEvent) => {
    const message = parseMapMessage(event.nativeEvent.data);
    switch (message?.type) {
      case 'MAP_READY':
        return setConnection((count) => count + 1);
      case 'WORLD_READY':
        setStatus('ready');
        return props.onReady?.();
      case 'POI_TAPPED': {
        const { id, kind, at, distanceMeters } = message;
        return props.onPoiTapped?.({ id, kind, at, distanceMeters });
      }
      case 'MAP_TAPPED':
        return props.onMapTapped?.({ lat: message.lat, lng: message.lng });
      case 'CAMERA_CHANGED': {
        const { type: _, ...next } = message;
        setCamera(next);
        view.current = next;
        if (status === 'ready') startView.current = { lat: next.centerLat, lng: next.centerLng, zoom: next.zoom };
        return props.onCameraChanged?.(next);
      }
      case 'MAP_ERROR':
        console.warn(`Kartan: ${message.message}`);
        // A map that already works is kept; only a failed start is reported.
        if (message.message === 'webglcontextlost') return reload();
        return setStatus((current) => (current === 'ready' ? current : 'failed'));
    }
  };

  const controlsTop = Math.max(topInset, insets.top) + 12;
  const bottom = Math.max(insets.bottom, 8) + bottomInset;

  return (
    <View
      testID="map"
      style={styles.container}
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
    >
      <WebView<object>
        key={reloads}
        ref={webView}
        testID="map-webview"
        source={SOURCE}
        originWhitelist={['about:*']}
        onMessage={handleMessage}
        onError={() => setStatus('failed')}
        // The system may stop a WebView in the background to free memory.
        onContentProcessDidTerminate={reload}
        onRenderProcessGone={reload}
        style={styles.web}
        javaScriptEnabled
        scrollEnabled={false}
        bounces={false}
        // The page fills the screen by itself; iOS must not move it for the notch.
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        overScrollMode="never"
        nestedScrollEnabled={false}
        allowsInlineMediaPlayback
        setBuiltInZoomControls={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        textZoom={100}
        allowsLinkPreview={false}
        webviewDebuggingEnabled={__DEV__}
      />

      {status === 'ready' && (
        <>
          <View style={[styles.controls, { top: controlsTop, right: insets.right + 12 }]} pointerEvents="box-none">
            <MapControls
              bearing={camera?.bearing ?? 0}
              tiltMode={camera?.tiltMode ?? '3d'}
              canRecenter={player !== null}
              height={height - controlsTop - bottom}
              onResetNorth={() => send({ type: 'RESET_NORTH' })}
              onToggleTilt={() =>
                send({ type: 'SET_TILT_MODE', mode: (camera?.tiltMode ?? '3d') === '3d' ? '2d' : '3d' })
              }
              onZoom={(delta) => send({ type: 'ZOOM_BY', delta })}
              onRecenter={() =>
                player && send({ type: 'FOCUS_LOCATION', lat: player.lat, lng: player.lng, zoom: PLAYER_ZOOM })
              }
            />
          </View>
          <View style={[styles.bottom, { bottom, left: 12 + bottomLeftInset }]} pointerEvents="none">
            {camera && !camera.showDetailedPois && (
              <Text style={styles.hint}>Zooma in för att upptäcka fornlämningar</Text>
            )}
            <Text style={styles.credit}>© OpenStreetMaps bidragsgivare</Text>
          </View>
        </>
      )}

      {status !== 'ready' && (
        <View style={styles.cover}>
          {status === 'loading' ? (
            <>
              <ActivityIndicator size="large" color={COLORS.forest} />
              <Text style={styles.coverText}>Rullar ut kartan …</Text>
            </>
          ) : (
            <>
              <Text style={styles.coverText}>Kartan kunde inte visas på den här telefonen.</Text>
              <Pressable accessibilityRole="button" onPress={reload} style={styles.retry}>
                <Text style={styles.retryText}>Försök igen</Text>
              </Pressable>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.parchmentDark },
  web: { flex: 1, backgroundColor: COLORS.parchmentDark },
  controls: { position: 'absolute' },
  bottom: { position: 'absolute', right: 12, alignItems: 'center', gap: 8 },
  hint: {
    ...FLOATING,
    overflow: 'hidden',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    fontSize: 15,
    textAlign: 'center',
    color: COLORS.ink,
  },
  credit: {
    alignSelf: 'flex-start',
    borderRadius: 4,
    overflow: 'hidden',
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 11,
    color: COLORS.ink,
    backgroundColor: 'rgba(248,239,214,0.75)',
  },
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 32,
    backgroundColor: COLORS.parchmentDark,
  },
  coverText: { fontSize: 18, textAlign: 'center', color: COLORS.ink },
  retry: { backgroundColor: COLORS.forest, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 14 },
  retryText: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
});
