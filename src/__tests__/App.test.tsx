import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import App from '../../App';
import monuments from '../data/fallback/monuments.json';
import type { MapToRNMessage, RNToMapMessage } from '../types/mapBridge';
import { mockFetch } from './mockFetch';

const { postMessage } = jest.requireMock('react-native-webview') as { postMessage: jest.Mock };
const sent = (): RNToMapMessage[] => postMessage.mock.calls.map(([raw]) => JSON.parse(raw as string));
const last = <T extends RNToMapMessage['type']>(type: T) =>
  sent().filter((message): message is Extract<RNToMapMessage, { type: T }> => message.type === type).pop();

/** Pretends that the map engine sent a message. */
const receive = (message: MapToRNMessage) =>
  fireEvent(screen.getByTestId('map-webview'), 'message', { nativeEvent: { data: JSON.stringify(message) } });

const camera = {
  type: 'CAMERA_CHANGED', zoom: 13, centerLat: 59.25, centerLng: 17.92, bearing: 0,
  tiltMode: '3d', visiblePoiCount: 0, showDetailedPois: false,
} as const;

beforeEach(async () => {
  await AsyncStorage.clear();
  postMessage.mockClear();
  mockFetch(() => Promise.reject(new Error('offline')));
  await render(<App />);
  await screen.findByText(/Sparad prognos/);
});

async function openMap(): Promise<void> {
  await receive({ type: 'MAP_READY' });
  await receive({ type: 'WORLD_READY', buildMs: 1 });
}

it('sends the whole world to the map offline, once it is listening', async () => {
  expect(screen.getByText('Rullar ut kartan …')).toBeTruthy();
  expect(postMessage).not.toHaveBeenCalled();
  await openMap();

  expect(last('INIT_WORLD')?.world.monuments).toHaveLength(monuments.data.length);
  expect(last('UPDATE_DISCOVERED')?.circles.length).toBeGreaterThan(0);
  expect(last('UPDATE_PLAYER')?.player).toMatchObject({ lat: expect.any(Number) });
  expect(last('UPDATE_WEATHER')?.effects).toBeDefined();
  // Loading the same data again must not rebuild the map.
  expect(sent().filter(({ type }) => type === 'INIT_WORLD')).toHaveLength(1);
  expect(screen.queryByText('Rullar ut kartan …')).toBeNull();
});

it('sends everything again if the page in the WebView reloads by itself', async () => {
  await openMap();
  postMessage.mockClear();
  await receive({ type: 'MAP_READY' });
  expect(new Set(sent().map(({ type }) => type))).toEqual(
    new Set(['UPDATE_DISCOVERED', 'UPDATE_PLAYER', 'UPDATE_WEATHER', 'FOCUS_LOCATION', 'INIT_WORLD']),
  );
});

it('tells the user to zoom in while monuments are hidden', async () => {
  await openMap();
  await receive(camera);
  expect(screen.getByText('Zooma in för att upptäcka fornlämningar')).toBeTruthy();
  await receive({ ...camera, zoom: 15, showDetailedPois: true });
  expect(screen.queryByText('Zooma in för att upptäcka fornlämningar')).toBeNull();
});

it('controls the camera with the buttons', async () => {
  await openMap();
  await receive(camera);
  await fireEvent.press(screen.getByLabelText('Zooma in'));
  expect(last('ZOOM_BY')).toEqual({ type: 'ZOOM_BY', delta: 1 });
  await fireEvent.press(screen.getByLabelText('Visa kartan rakt uppifrån'));
  expect(last('SET_TILT_MODE')).toEqual({ type: 'SET_TILT_MODE', mode: '2d' });
  await receive({ ...camera, tiltMode: '2d' });
  await fireEvent.press(screen.getByLabelText('Visa kartan i 3D'));
  expect(last('SET_TILT_MODE')).toEqual({ type: 'SET_TILT_MODE', mode: '3d' });
  await fireEvent.press(screen.getByLabelText('Vrid kartan mot norr'));
  expect(last('RESET_NORTH')).toBeDefined();
  await fireEvent.press(screen.getByLabelText('Visa var jag är'));
  expect(last('FOCUS_LOCATION')).toMatchObject({ zoom: expect.any(Number) });
});

it('steps through the weather types and back to the real weather', async () => {
  await openMap();
  const next = () => fireEvent.press(screen.getByLabelText('Prova nästa väder'));
  await next();
  expect(screen.getByText('Förhandsvisning')).toBeTruthy();
  expect(last('UPDATE_WEATHER')?.weather.category).toBe('clear');
  for (let i = 0; i < 8; i++) await next();
  expect(screen.getByText('Sparad prognos')).toBeTruthy();
});

it('lets the user discover a monument that is close enough', async () => {
  const { id, name } = monuments.data[0]!;
  await openMap();
  await receive({ type: 'POI_TAPPED', id, kind: 'monument', distanceMeters: 300 });
  expect(screen.getByText('Okänd fornlämning')).toBeTruthy();
  expect(screen.queryByText('Upptäck platsen')).toBeNull();

  await receive({ type: 'POI_TAPPED', id, kind: 'monument', distanceMeters: 30 });
  await fireEvent.press(screen.getByText('Upptäck platsen'));
  expect(screen.getByText(name)).toBeTruthy();
  expect(last('UPDATE_DISCOVERED')?.discoveredMonumentIds).toEqual([id]);

  await receive({ type: 'MAP_TAPPED', lat: 59.2, lng: 18 });
  expect(screen.queryByText(name)).toBeNull();
});

it('offers a retry when the map cannot start, and survives a crashed WebView', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await receive({ type: 'MAP_ERROR', message: 'WebGL saknas' });
  await fireEvent.press(screen.getByText('Försök igen'));
  expect(screen.getByText('Rullar ut kartan …')).toBeTruthy();
  await openMap();
  await act(async () => {
    screen.getByTestId('map-webview').props.onRenderProcessGone();
  });
  expect(screen.getByText('Rullar ut kartan …')).toBeTruthy();
});
