import {
  fetchMonumentHistory,
  findTimePeriod,
  parseDescriptions,
  parseImages,
  type JsonLdRecord,
  type PresentationRecord,
} from '../services/api/ksamsok';
import { asArray, parseSearch, type KsamsokSearchResponse } from '../services/api/ksamsokClient';
import {
  fetchMonuments,
  parseMonument,
  parseMonuments,
  shorten,
  type KsamsokFieldRecord,
  type KsamsokPresentationRecord,
} from '../services/api/raa';
import type { Monument } from '../types/geo';
import { buildMonumentCard, getMonumentStory } from '../utils/monumentStory';
import bundle from '../data/fallback/monuments.json';
import errorFixture from './fixtures/ksamsok-error.json';
import monumentFixture from './fixtures/ksamsok-monuments.json';
import photoFixture from './fixtures/ksamsok-photos.json';
import recordFixture from './fixtures/ksamsok-record.json';
import { mockFetch } from './mockFetch';

const fields = parseSearch(monumentFixture.fields as unknown as KsamsokSearchResponse<KsamsokFieldRecord>);
const presentation = parseSearch(
  monumentFixture.presentation as unknown as KsamsokSearchResponse<KsamsokPresentationRecord>,
);
const excluded = parseSearch(monumentFixture.excluded as unknown as KsamsokSearchResponse<KsamsokFieldRecord>);
const photos = parseSearch(photoFixture as unknown as KsamsokSearchResponse<PresentationRecord>);
const record = recordFixture as unknown as JsonLdRecord;
const monuments = parseMonuments(fields.records, presentation.records);
const byNumber = (number: string): Monument => monuments.find((m) => m.lamningNumber === number)!;

describe('K-samsök responses', () => {
  it('normalizes single elements to arrays', () => {
    expect(asArray(undefined)).toEqual([]);
    expect(asArray('a')).toEqual(['a']);
    // hitsPerPage=1 gives an object instead of a list.
    expect(excluded.records).toHaveLength(1);
    expect(parseSearch({ result: { totalHits: 0, records: [] } })).toEqual({ total: 0, records: [] });
  });

  it('turns API errors into exceptions', () => {
    expect(() => parseSearch(errorFixture)).toThrow('K-samsök: Det efterfrågade fältet');
  });
});

describe('RAÄ monuments', () => {
  it('parses a real runic inscription', () => {
    expect(byNumber('L2016:837')).toMatchObject({
      id: '805fc56d-0498-4da7-b177-07d173515bc3',
      raaNumber: 'Huddinge 24:1',
      name: 'Runristning',
      type: 'Runristning',
      assessment: 'Fornlämning',
      location: { lat: 59.234717, lng: 17.914611 },
      fornsokUrl: 'https://app.raa.se/open/fornsok/lamning/805fc56d-0498-4da7-b177-07d173515bc3',
    });
    expect(byNumber('L2016:837').shortDescription).toMatch(/^Runristning, i berghäll/);
  });

  it('separates own names from the type, whatever the order of the numbers', () => {
    expect(byNumber('L2017:9837')).toMatchObject({
      name: 'Vårdkasen',
      type: 'Vårdkase',
      raaNumber: 'Huddinge 221:1',
    });
    expect(byNumber('L2022:9173').raaNumber).toBeNull();
  });

  it('excludes merged and incomplete records', () => {
    expect(parseMonument(excluded.records[0]!)).toBeNull();
    expect(parseMonument({ field: { name: 'itemId', content: 'x/1' } })).toBeNull();
  });

  it('shortens at a word boundary and removes the standard disclaimer', () => {
    expect(shorten('Husgrund. T Beskrivningen är inte kvalitetssäkrad. Se bok.')).toBe('Husgrund.');
    expect(shorten('ett två tre fyra', 10)).toBe('ett två…');
    expect(shorten('kort')).toBe('kort');
  });

  it('fetches all pages of both views without duplicates', async () => {
    const urls = mockFetch((url) => {
      const page = url.includes('recordSchema=xml') ? monumentFixture.fields : monumentFixture.presentation;
      return { result: { ...page.result, totalHits: 793 } };
    });
    expect(await fetchMonuments('Huddinge')).toHaveLength(3);
    expect(urls.map((url) => /startRecord=(\d+)/.exec(url)![1]).sort()).toEqual(['1', '1', '501', '501']);
  });
});

describe('monument history', () => {
  it('reads typed descriptions from the real JSON-LD', () => {
    const descriptions = parseDescriptions(record);
    expect(descriptions[0]).toContain('Sverker lät göra bron');
    expect(descriptions).toContain('Berghäll, vid foten av bergshöjd. Åkerkant');
    expect(descriptions.join()).not.toContain('Ej skadad');
  });

  it('finds periods with their qualifier but not in other words', () => {
    expect(findTimePeriod(['Grav från äldre bronsåldern.'])).toBe('Äldre bronsålder');
    expect(findTimePeriod(['Torp från 1700-talet'])).toBe('1700-tal');
    expect(findTimePeriod(['Boplats, stenåldersboplats'])).toBeNull();
    expect(findTimePeriod([])).toBeNull();
  });

  it('reads photos with attribution over https', () => {
    const [image] = parseImages(photos.records[0]!);
    expect(image).toMatchObject({
      byline: 'Norrman, Jan',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      thumbnailUrl: expect.stringMatching(/^https:\/\/pub\.raa\.se\/.*\/miniatyr$/),
    });
    expect(parseImages({ 'pres:item': {} })).toEqual([]);
  });

  it('keeps the text when the photo search fails', async () => {
    const urls = mockFetch((url) => (url.includes('/ksamsok/api') ? { status: 500 } : record));
    const history = await fetchMonumentHistory(byNumber('L2016:837'));
    expect(history.images).toEqual([]);
    expect(history.descriptions).not.toHaveLength(0);
    expect(urls.every((url) => url.startsWith('https://'))).toBe(true);
  });
});

describe('monument stories', () => {
  it.each([
    ['Runristning', 'runsten'],
    ['Runsten', 'runsten'],
    ['Gravfält', 'gravfalt'],
    ['Fornborg', 'fornborg'],
    ['Stensättning', 'stensattning'],
    ['Hällristning', 'hallristning'],
    ['Boplats', 'boplats'],
    ['Milstolpe', 'milstolpe'],
    ['Vägmärke', 'milstolpe'],
    ['Skärvstenshög', 'skarvstenshog'],
    ['Hög', 'gravhog'],
    ['Röse', 'rose'],
    ['Röjningsröse', 'odling'],
    ['Husgrund, förhistorisk/medeltida', 'boplats'],
    ['Husgrund, historisk tid', 'husgrund'],
    ['Begravningsplats enstaka', 'begravningsplats'],
    ['Fornlämningsliknande bildning', 'liknande'],
    ['Något helt annat', 'lamning'],
  ])('maps %s to %s', (type, kind) => {
    expect(getMonumentStory(type).kind).toBe(kind);
  });

  it('has a specific story for nearly every real monument in Huddinge', () => {
    const generic = bundle.data.filter((m) => getMonumentStory(m.type).kind === 'lamning');
    expect(generic.length / bundle.data.length).toBeLessThan(0.03);
  });

  it('keeps the authentic text apart from the story', () => {
    const monument = byNumber('L2016:837');
    const history = {
      uri: monument.uri,
      descriptions: ['Full text.', 'Terräng.'],
      timePeriod: 'Vikingatid',
      images: [],
      sourceUrl: monument.fornsokUrl,
    };
    expect(buildMonumentCard(monument).authenticText).toBe(monument.shortDescription);
    expect(buildMonumentCard(monument, history)).toMatchObject({
      authenticText: 'Full text.\n\nTerräng.',
      timePeriod: 'Vikingatid',
      sourceUrl: monument.fornsokUrl,
    });
    expect(buildMonumentCard({ ...monument, shortDescription: '' }).authenticText).toContain('ingen beskrivning');
  });
});
