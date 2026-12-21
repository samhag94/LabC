import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { JournalModal } from '../components/JournalModal';
import { licenseName } from '../components/MonumentDetails';
import { PoiDetailSheet } from '../components/PoiDetailSheet';
import { getBundledMapDatasets, getMunicipalityBoundary } from '../services/dataRepository';
import { getStats, NEW_GAME, type GameProgress } from '../store/progressState';
import photos from './fixtures/ksamsok-photos.json';
import record from './fixtures/ksamsok-record.json';
import { mockFetch } from './mockFetch';

const datasets = getBundledMapDatasets();
const boundary = getMunicipalityBoundary();
const fort = datasets.monuments.find(({ raaNumber }) => raaNumber === 'Huddinge 73:1')!;
const settlement = datasets.monuments.find(({ type }) => type === 'Boplats')!;
const gommaren = datasets.reserves.find(({ name }) => name === 'Gömmaren')!;
const firepit = datasets.firepits[0]!;
const at = new Date(2026, 11, 21, 12).toISOString();

const visited: GameProgress = {
  ...NEW_GAME,
  steps: { total: 1234, today: 0, day: '' },
  places: [[gommaren.center.lng, gommaren.center.lat]],
  monuments: {
    [fort.id]: { name: fort.name, type: fort.type, weather: null, at },
    [settlement.id]: { name: settlement.name, type: settlement.type, weather: null, at },
  },
  reserves: { [gommaren.id]: { name: gommaren.name, at } },
  firepits: { [firepit.id]: { name: firepit.name, at } },
  badges: { 'forsta-fyndet': at },
};

beforeEach(async () => {
  await AsyncStorage.clear();
  mockFetch(() => Promise.reject(new Error('offline')));
});

describe('PoiDetailSheet', () => {
  const base = { datasets, onClose: jest.fn(), onDiscover: jest.fn() };

  it('keeps an undiscovered monument secret and says how far away it is', async () => {
    const player = { lat: fort.location.lat + 0.01, lng: fort.location.lng };
    await render(<PoiDetailSheet {...base} poi={{ id: fort.id, kind: 'monument' }} progress={NEW_GAME} player={player} />);
    expect(screen.getByText('Oupptäckt fornlämning')).toBeTruthy();
    expect(screen.getByText('1,1 km bort')).toBeTruthy();
    expect(screen.getByText(/inom 50 m/)).toBeTruthy();
    expect(screen.queryByText(fort.name)).toBeNull();
    expect(screen.queryByText(/XP/)).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('offers the discovery with the right reward once the player is there', async () => {
    await render(<PoiDetailSheet {...base} poi={{ id: fort.id, kind: 'monument' }} progress={NEW_GAME} player={fort.location} />);
    await fireEvent.press(screen.getByText('Upptäck fornlämning! (+150 XP)'));
    expect(base.onDiscover).toHaveBeenCalledWith(fort);
  });

  it('tells the story of a discovered monument with photos and the original text', async () => {
    mockFetch((url) => (url.includes('/ksamsok/api') ? photos : record));
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<PoiDetailSheet {...base} poi={{ id: fort.id, kind: 'monument' }} progress={visited} player={fort.location} />);
    expect(screen.getAllByText(/Huddinge 73:1/).length).toBeGreaterThan(0);
    expect(screen.getByText('Upptäckt 21 december 2026')).toBeTruthy();
    expect(screen.getByText('Vad är det här?')).toBeTruthy();
    expect((await screen.findAllByText('Foto: Norrman, Jan · CC BY 4.0')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Letar i arkivet …')).toBeNull();

    await fireEvent.press(screen.getByText(/^Originaltext från Riksantikvarieämbetet/));
    expect(screen.getByRole('button', { expanded: true })).toBeTruthy();
    await fireEvent.press(screen.getByText(/Läs mer hos Riksantikvarieämbetet/));
    expect(openURL).toHaveBeenCalledWith(fort.fornsokUrl);
  });

  it('falls back to the bundled text without network', async () => {
    await render(<PoiDetailSheet {...base} poi={{ id: fort.id, kind: 'monument' }} progress={visited} player={fort.location} />);
    await fireEvent.press(screen.getByText(/^Originaltext/));
    expect(await screen.findByText(/Arkivet svarar inte/)).toBeTruthy();
    expect(screen.getByText(fort.shortDescription)).toBeTruthy();
  });

  it('shows progress in a reserve and visits to a firepit', async () => {
    const view = await render(
      <PoiDetailSheet {...base} poi={{ id: gommaren.id, kind: 'reserve' }} progress={visited} player={fort.location} />,
    );
    expect(screen.getByText(/% utforskat$/)).toBeTruthy();
    expect(screen.getByText('Besökt 21 december 2026')).toBeTruthy();
    await view.rerender(
      <PoiDetailSheet {...base} poi={{ id: firepit.id, kind: 'firepit' }} progress={NEW_GAME} player={fort.location} />,
    );
    expect(screen.getByText(/Inte besökt än/)).toBeTruthy();
  });

  it('names Creative Commons licences', () => {
    expect(licenseName('https://creativecommons.org/licenses/by-sa/4.0/')).toBe('CC BY-SA 4.0');
    expect(licenseName('http://creativecommons.org/publicdomain/mark/1.0/')).toBe('Fri från upphovsrätt');
    expect(licenseName('https://example.com')).toBe('Se licens');
  });
});

describe('JournalModal', () => {
  const props = {
    visible: true, datasets, player: gommaren.center, onClose: jest.fn(), onShowOnMap: jest.fn(),
    progress: visited, stats: getStats(visited, boundary),
  };

  it('sums up level, XP and badges', async () => {
    await render(<JournalModal {...props} />);
    expect(screen.getByText('Skogsspanare')).toBeTruthy();
    expect(screen.getByText('250 XP')).toBeTruthy();
    expect(screen.getByText('1\u00A0234 steg totalt, 0 i dag')).toBeTruthy();
    expect(screen.getByText('Badges 1 / 13')).toBeTruthy();
    expect(screen.getByLabelText('Framsteg mot Historiejägare').props.accessibilityValue.now).toBe(40);
  });

  it('lists, filters and opens discovered monuments', async () => {
    await render(<JournalModal {...props} />);
    await fireEvent.press(within(screen.getAllByRole('tab')[1]!).getByText('Fornlämningar'));
    expect(screen.getByText('2 / 769 upptäckta')).toBeTruthy();
    await fireEvent.press(screen.getByText('Borgar & värn 1'));
    expect(screen.queryByText(settlement.name)).toBeNull();
    await fireEvent.press(screen.getByLabelText(`Visa ${fort.name} på kartan`));
    expect(props.onShowOnMap).toHaveBeenCalledWith({ id: fort.id, kind: 'monument' });
    await fireEvent.press(screen.getByText(fort.name));
    expect(screen.getByText('Vad är det här?')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Stäng'));
    await fireEvent.press(screen.getByText('Gravar 0'));
    expect(screen.getByText(/inte hittat någon av den här sorten/)).toBeTruthy();
  });

  it('shows all 13 reserves with their own progress, and visited firepits', async () => {
    await render(<JournalModal {...props} />);
    await fireEvent.press(screen.getByText('Reservat & eldplatser'));
    expect(screen.getByText('Naturreservat 1 / 13 besökta')).toBeTruthy();
    expect(screen.getAllByLabelText(/^Utforskat i /)).toHaveLength(13);
    expect(screen.getAllByLabelText('Inte besökt')).toHaveLength(12);
    expect(screen.getByLabelText('Utforskat i Gömmaren').props.accessibilityValue.now).toBeGreaterThanOrEqual(0);
    expect(screen.getByText('Eldplatser 1 / 108 besökta')).toBeTruthy();
  });

  it('invites a new player to go looking', async () => {
    await render(<JournalModal {...props} progress={NEW_GAME} stats={getStats(NEW_GAME, boundary)} />);
    const tabs = screen.getAllByRole('tab');
    await fireEvent.press(within(tabs[1]!).getByText('Fornlämningar'));
    expect(screen.getByText(/Leta efter/)).toBeTruthy();
  });
});
