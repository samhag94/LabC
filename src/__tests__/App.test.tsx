import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import App from '../../App';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { Pedometer } from 'expo-sensors';
import { Alert, BackHandler } from 'react-native';
import monuments from '../data/fallback/monuments.json';
import { NEW_GAME, START_POSITION } from '../store/progressState';
import { PROGRESS_KEY } from '../store/useGameProgress';
import type { MapToRNMessage, RNToMapMessage } from '../types/mapBridge';
import { haversineDistance } from '../utils/coordinates';
import { POI_MIN_ZOOM } from '../utils/mapVisibility';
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

/** 42 m from the starting point. */
const NEARBY = monuments.data.find(({ raaNumber }) => raaNumber === 'Huddinge 257:1')!;

const savedGame = async () => JSON.parse((await AsyncStorage.getItem(PROGRESS_KEY)) ?? 'null');

/** Answers yes to the permission question and returns a way to move the phone. */
async function startWalking() {
  await fireEvent.press(screen.getByText('Börja'));
  const [, onPosition] = jest.mocked(Location.watchPositionAsync).mock.lastCall!;
  return (lat: number, lng: number, accuracy = 8) =>
    act(async () => onPosition({ coords: { latitude: lat, longitude: lng, accuracy } } as Location.LocationObject));
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  postMessage.mockClear();
  mockFetch(() => Promise.reject(new Error('offline')));
  await render(<App />);
  await screen.findByText('Sparat');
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
  const next = () => fireEvent.press(screen.getByLabelText(/^Väder:/));
  await next();
  expect(screen.getByLabelText(/förhandsvisning$/)).toBeTruthy();
  expect(last('UPDATE_WEATHER')?.weather.category).toBe('clear');
  for (let i = 0; i < 8; i++) await next();
  expect(screen.getByLabelText(/sparad prognos$/)).toBeTruthy();
});

it('discovers a monument that is close enough, celebrates it and saves it', async () => {
  const far = monuments.data[0]!;
  await openMap();
  await receive({ type: 'POI_TAPPED', id: far.id, kind: 'monument', at: far.location, distanceMeters: 300 });
  expect(screen.getByText('Oupptäckt fornlämning')).toBeTruthy();
  expect(screen.queryByText(/Upptäck fornlämning!/)).toBeNull();

  await receive({ type: 'POI_TAPPED', id: NEARBY.id, kind: 'monument', at: NEARBY.location, distanceMeters: 42 });
  await fireEvent.press(screen.getByText('Upptäck fornlämning! (+100 XP)'));
  expect(screen.getByText('Boplats')).toBeTruthy();
  expect(screen.getByText('Vad är det här?')).toBeTruthy();
  expect(last('UPDATE_DISCOVERED')?.discoveredMonumentIds).toEqual([NEARBY.id]);
  expect(screen.getByText('+100 XP!')).toBeTruthy();
  expect(Haptics.notificationAsync).toHaveBeenCalled();
  // The forecast is an old sample, so it must not count as today's weather.
  expect((await savedGame()).monuments[NEARBY.id]).toMatchObject({ name: 'Boplats', weather: null });

  await receive({ type: 'MAP_TAPPED', lat: 59.2, lng: 18 });
  expect(screen.queryByText('Vad är det här?')).toBeNull();
});

it('uncovers land and visits the reserve while walking in Huddinge', async () => {
  await openMap();
  const circles = () => last('UPDATE_DISCOVERED')!.circles.length;
  const before = circles();
  const walkTo = await startWalking();
  await walkTo(59.2553, 17.9205);
  // The place itself and a starting area around it.
  expect(circles()).toBe(before + 2);
  expect(last('UPDATE_PLAYER')?.player).toMatchObject({ lat: 59.2553, lng: 17.9205 });
  expect(last('FOCUS_LOCATION')).toMatchObject({ lat: 59.2553, lng: 17.9205 });
  expect(Object.values((await savedGame()).reserves)).toMatchObject([{ name: 'Gömmaren' }]);

  await walkTo(59.25532, 17.9205);
  expect(circles()).toBe(before + 2);
  await walkTo(59.2558, 17.9205);
  expect(circles()).toBe(before + 3);
  await walkTo(59.2568, 17.9205, 400);
  expect(circles()).toBe(before + 3);
  expect(screen.getByText(/Platsen är osäker/)).toBeTruthy();
});

it('follows the player until the user pans away', async () => {
  await openMap();
  const walkTo = await startWalking();
  await walkTo(59.2553, 17.9205);
  await receive({ ...camera, zoom: 15.8, centerLat: 59.2553, centerLng: 17.9205 });
  await walkTo(59.2554, 17.9205);
  // Without a zoom, so that the user's own zoom is kept.
  expect(last('FOCUS_LOCATION')).toEqual({ type: 'FOCUS_LOCATION', lat: 59.2554, lng: 17.9205, follow: true });

  await receive({ ...camera, zoom: 15.8, centerLat: 59.265, centerLng: 17.9205 });
  await walkTo(59.2555, 17.9205);
  expect(last('FOCUS_LOCATION')).toMatchObject({ lat: 59.2554 });
});

it('stays by Gömmaren when the phone is somewhere else, without giving progress', async () => {
  await openMap();
  expect(screen.getByText(/Tillåt plats/)).toBeTruthy();
  const walkTo = await startWalking();
  expect(screen.getByText(/Söker efter din plats/)).toBeTruthy();
  await walkTo(59.3293, 18.0686);
  expect(screen.getByText(/utanför Huddinge/)).toBeTruthy();
  expect(last('UPDATE_PLAYER')?.player).toMatchObject({ lat: 59.25369, lng: 17.92462 });
  expect(await savedGame()).toBeNull();
});

it('explains when the position may not be used, and still works', async () => {
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValueOnce({
    granted: false, canAskAgain: false, status: 'denied',
  } as Location.LocationPermissionResponse);
  await openMap();
  await fireEvent.press(screen.getByText('Börja'));
  expect(screen.getByText(/får inte se din plats/)).toBeTruthy();
  expect(last('UPDATE_PLAYER')?.player).not.toBeNull();
});

it('counts only new steps from the pedometer', async () => {
  const walkTo = await startWalking();
  await walkTo(59.2553, 17.9205);
  const report = jest.mocked(Pedometer.watchStepCount).mock.lastCall![0];
  // The second report includes the first; the third is from a restarted sensor.
  for (const steps of [600, 1500, 20]) await act(async () => report({ steps }));
  expect(screen.getByText('1\u00A0520 steg')).toBeTruthy();
});

it('opens the journal and jumps from it to a place on the map', async () => {
  await openMap();
  await receive({ type: 'POI_TAPPED', id: NEARBY.id, kind: 'monument', at: NEARBY.location, distanceMeters: 42 });
  await fireEvent.press(screen.getByText(/Upptäck fornlämning!/));
  expect(screen.getByTestId('new-badge-dot')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Öppna upptäcktsdagboken, ny badge'));
  expect(screen.getByText('Ny!')).toBeTruthy();
  await fireEvent.press(screen.getByText('Reservat & eldplatser'));
  await fireEvent.press(screen.getByLabelText('Visa Orlången på kartan'));
  expect(screen.queryByText('Upptäcktsdagbok')).toBeNull();
  expect(screen.queryByTestId('new-badge-dot')).toBeNull();
  expect(last('FOCUS_LOCATION')).toMatchObject({ lat: expect.closeTo(59.21, 1), zoom: expect.any(Number) });
  expect(screen.getByText(/1 742 hektar/)).toBeTruthy();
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

describe('demo mode', () => {
  const startDemo = () => fireEvent.press(screen.getByLabelText('Demoläge'));
  const playerNow = () => last('UPDATE_PLAYER')!.player!;

  it('shows clearly when it is on, and gives the position back when it is off', async () => {
    await openMap();
    expect(screen.queryByText('DEMOLÄGE')).toBeNull();
    expect(screen.getByText(/Tillåt plats/)).toBeTruthy();
    await startDemo();
    expect(screen.getByText('DEMOLÄGE')).toBeTruthy();
    expect(screen.getByText('påhittad plats')).toBeTruthy();
    expect(screen.queryByText(/Tillåt plats/)).toBeNull();
    // Nothing is won, and nothing is asked, just by starting.
    expect(await savedGame()).toBeNull();
    expect(Pedometer.isAvailableAsync).not.toHaveBeenCalled();

    await fireEvent(screen.getByLabelText('Demoläge på'), 'valueChange', false);
    expect(screen.queryByText('DEMOLÄGE')).toBeNull();
    expect(screen.getByText(/Tillåt plats/)).toBeTruthy();
  });

  it('shows the joystick when no panel is in its way', async () => {
    await openMap();
    expect(screen.queryByTestId('joystick')).toBeNull();
    await startDemo();
    expect(screen.queryByTestId('joystick')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Dölj demopanelen'));
    expect(screen.getByTestId('joystick')).toBeTruthy();
    await receive({ type: 'POI_TAPPED', id: NEARBY.id, kind: 'monument', at: NEARBY.location, distanceMeters: 42 });
    expect(screen.queryByTestId('joystick')).toBeNull();
  });

  it('goes from the button to a discovery that unlocks Väderbiten in chosen rain', async () => {
    await openMap();
    await startDemo();
    await fireEvent.press(screen.getByText('Regn'));
    expect(last('UPDATE_WEATHER')?.weather.category).toBe('rain');
    expect(screen.getByText('påhittad plats och väder')).toBeTruthy();

    await fireEvent.press(screen.getByText('Hoppa nära fornlämning'));
    const target = monuments.data
      .map(({ id, location }) => ({ id, location, distance: haversineDistance(playerNow(), location) }))
      .sort((a, b) => a.distance - b.distance)[0]!;
    expect(target.distance).toBeLessThan(25);
    expect(last('FOCUS_LOCATION')?.zoom).toBeGreaterThan(POI_MIN_ZOOM);

    await receive({ type: 'POI_TAPPED', id: target.id, kind: 'monument', at: target.location, distanceMeters: 22 });
    await fireEvent.press(screen.getByText(/Upptäck fornlämning!/));
    const saved = await savedGame();
    expect(saved.monuments[target.id]).toMatchObject({ weather: 'rain' });
    expect(saved.badges).toHaveProperty('vaderbiten');
  });

  it('does not count a weather preview outside demo mode', async () => {
    await openMap();
    for (let i = 0; i < 5; i++) await fireEvent.press(screen.getByLabelText(/^Väder:/));
    expect(last('UPDATE_WEATHER')?.weather.category).toBe('rain');
    await receive({ type: 'POI_TAPPED', id: NEARBY.id, kind: 'monument', at: NEARBY.location, distanceMeters: 42 });
    await fireEvent.press(screen.getByText(/Upptäck fornlämning!/));
    const saved = await savedGame();
    expect(saved.monuments[NEARBY.id]).toMatchObject({ weather: null });
    expect(saved.badges).not.toHaveProperty('vaderbiten');
  });

  it('teleports to a tap on the ground or a trail, but only when switched on', async () => {
    const [first, second] = [{ lat: 59.2112, lng: 18.0379 }, { lat: 59.2042, lng: 17.968 }];
    const trail = { type: 'POI_TAPPED', id: 'way/1', kind: 'trail', at: second, distanceMeters: 5 } as const;
    await openMap();
    await startDemo();
    await receive({ type: 'MAP_TAPPED', ...first });
    expect(playerNow()).toMatchObject(START_POSITION);

    await startDemo();
    await fireEvent(screen.getByLabelText('Tryck på kartan för att teleportera'), 'valueChange', true);
    const before = last('UPDATE_DISCOVERED')!.circles.length;
    await receive({ type: 'MAP_TAPPED', ...first });
    expect(playerNow()).toMatchObject(first);
    expect(last('FOCUS_LOCATION')).toMatchObject(first);
    expect(last('UPDATE_DISCOVERED')!.circles.length).toBeGreaterThan(before);
    await receive(trail);
    expect(playerNow()).toMatchObject(second);

    // A tap beside an open place only closes it.
    await receive({ type: 'POI_TAPPED', id: NEARBY.id, kind: 'monument', at: NEARBY.location, distanceMeters: 900 });
    await receive({ type: 'MAP_TAPPED', ...first });
    expect(screen.queryByText('Oupptäckt fornlämning')).toBeNull();
    expect(playerNow()).toMatchObject(second);
  });

  it('starts over after the question has been answered', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openMap();
    await startDemo();
    await fireEvent.press(screen.getByText('+1\u00A0000 steg'));
    await fireEvent.press(screen.getByText('Paradiset'));
    expect(Object.values((await savedGame()).reserves)).toMatchObject([{ name: 'Paradiset' }]);
    await startDemo();
    await fireEvent.press(screen.getByText('Nollställ framsteg'));
    await act(async () => alert.mock.lastCall![2]![1]!.onPress!());
    expect(await savedGame()).toBeNull();
    expect(screen.getByText('0 steg')).toBeTruthy();
    expect(screen.getByText('Nyfiken Vandrare')).toBeTruthy();
    expect(playerNow()).toMatchObject(START_POSITION);
    expect(last('UPDATE_DISCOVERED')).toMatchObject({ circles: NEW_GAME.starters, discoveredMonumentIds: [] });
  });

  it('closes the panel at the bottom with the back button on Android', async () => {
    const listeners = new Set<() => boolean | null | undefined>();
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, listener) => {
      const handler = listener as () => boolean;
      listeners.add(handler);
      return { remove: () => void listeners.delete(handler) };
    });
    const goBack = () => act(async () => [...listeners].forEach((listener) => expect(listener()).toBe(true)));
    await openMap();
    // With nothing open, back leaves the app as usual.
    expect(listeners.size).toBe(0);
    await startDemo();
    expect(listeners.size).toBe(1);
    await goBack();
    expect(screen.queryByText('Hoppa nära fornlämning')).toBeNull();
    expect(screen.getByText('DEMOLÄGE')).toBeTruthy();
    await receive({ type: 'POI_TAPPED', id: NEARBY.id, kind: 'monument', at: NEARBY.location, distanceMeters: 42 });
    await goBack();
    expect(screen.queryByText('Oupptäckt fornlämning')).toBeNull();
    expect(listeners.size).toBe(0);
  });

  it('leaves out buttons on the map that there is no room for', async () => {
    await openMap();
    const layout = (height: number) =>
      fireEvent(screen.getByTestId('map'), 'layout', { nativeEvent: { layout: { height, width: 360, x: 0, y: 0 } } });
    await layout(800);
    expect(screen.getByLabelText('Zooma in')).toBeTruthy();
    await layout(250);
    expect(screen.queryByLabelText('Zooma in')).toBeNull();
    expect(screen.getByLabelText('Vrid kartan mot norr')).toBeTruthy();
    await layout(150);
    expect(screen.queryByLabelText('Vrid kartan mot norr')).toBeNull();
    expect(screen.getByLabelText('Visa var jag är')).toBeTruthy();
  });
});
