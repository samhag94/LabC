import { HUDDINGE_BBOX } from '../constants/huddinge';
import {
  describeReserve,
  fetchNatureReserves,
  fetchTrails,
  parseReserve,
  parseTrail,
} from '../services/api/naturvardsverket';
import { isInBBox, isPointInPolygons, positionToLatLng } from '../utils/coordinates';
import trailFixture from './fixtures/friluftsliv.json';
import nvr from './fixtures/nvr.json';
import { mockFetch } from './mockFetch';

const gomsta = nvr.areas.find((area) => area.namn === 'Gömsta äng')!;

describe('Naturvårdsregistret', () => {
  it('parses a real reserve to WGS84', () => {
    const reserve = parseReserve(gomsta, nvr.wkt, nvr.purposes);
    expect(reserve).toMatchObject({
      id: '2000018',
      name: 'Gömsta äng',
      municipalities: ['Huddinge'],
      manager: 'Huddinge kommun',
      url: 'https://skyddadnatur.naturvardsverket.se/?nvrid=2000018',
    });
    // The register says 3.64 ha for this reserve.
    expect(reserve.areaHa).toBeCloseTo(3.6, 1);
    expect(isPointInPolygons(reserve.center, reserve.polygons)).toBe(true);
    expect(reserve.polygons.flat(2).every((p) => isInBBox(positionToLatLng(p), HUDDINGE_BBOX))).toBe(true);
    const ring = reserve.polygons[0]![0]!;
    expect(ring[0]).toEqual(ring.at(-1));
  });

  it('describes a reserve in Swedish', () => {
    expect(
      describeReserve('Testskogen', 12.4, [
        { namn: 'Bevara biologisk mångfald', beskrivning: 'Bevara biologisk mångfald' },
        { namn: 'Vårda och bevara värdefulla naturmiljöer', beskrivning: 'Skogsmiljöer' },
      ]),
    ).toBe(
      'Testskogen är ett naturreservat på cirka 12 hektar. Syftet är att bevara biologisk mångfald och vårda och bevara värdefulla naturmiljöer. Utpekade värden: skogsmiljöer.',
    );
    expect(describeReserve('Ängen', 3.6, [])).toBe('Ängen är ett naturreservat på cirka 3,6 hektar.');
  });

  it('keeps only nature reserves and survives missing purposes', async () => {
    mockFetch((url) => {
      if (url.includes('/omrade/nolinks')) return nvr.areas;
      if (url.endsWith('/wkt')) return nvr.wkt;
      return { status: 500 };
    });
    const reserves = await fetchNatureReserves('0126');
    expect(nvr.areas.map((area) => area.skyddstyp)).toContain('Djur- och växtskyddsområde');
    expect(reserves.map((reserve) => reserve.name)).toEqual(['Gömsta äng']);
  });

  it('fails as a whole if a geometry is missing, so that no reserve vanishes silently', async () => {
    mockFetch((url) => (url.includes('/omrade/nolinks') ? nvr.areas : { status: 500 }));
    await expect(fetchNatureReserves('0126')).rejects.toThrow('HTTP 500');
  });
});

describe('Friluftsliv', () => {
  it('combines the sections of a real trail', () => {
    const trail = parseTrail(trailFixture.trail, trailFixture.wkts, HUDDINGE_BBOX)!;
    expect(trail).toMatchObject({ id: '584461', name: 'Sörmlandsleden, Skeppnan', marking: 'Orange' });
    expect(trail.lines).toHaveLength(2);
    expect(trail.lengthMeters).toBeGreaterThan(1000);
    expect(trail.lengthMeters).toBeLessThan(1500);
  });

  it('drops trails outside the box and sections without geometry', () => {
    const elsewhere = { west: 11, south: 55, east: 12, north: 56 };
    expect(parseTrail(trailFixture.trail, trailFixture.wkts, elsewhere)).toBeNull();
    expect(parseTrail(trailFixture.trail, [''], HUDDINGE_BBOX)).toBeNull();
  });

  it('names a trail without a name by its marking', () => {
    const unnamed = { ...trailFixture.trail, ledNamn: null, ledmarkering: 'Blå och orange' };
    expect(parseTrail(unnamed, trailFixture.wkts, HUDDINGE_BBOX)!.name).toBe('Led med markering: blå och orange');
  });

  it('asks for geometry by section id and skips withdrawn trails', async () => {
    const urls = mockFetch((url) => {
      if (url.includes('did=1')) return [];
      if (url.includes('/led/1/')) return [];
      if (url.includes('/nolinks')) return [trailFixture.trail];
      if (url.includes('Led_ledstracka')) return trailFixture.sections;
      return trailFixture.wkts[0]!;
    });
    const trails = await fetchTrails([584461, 1], HUDDINGE_BBOX);
    expect(trails.map((trail) => trail.id)).toEqual(['584461']);
    expect(urls.filter((url) => url.endsWith('/wkt'))).toEqual(
      trailFixture.sections.map((s) => expect.stringContaining(`/led/${s.ledstrackadid}/wkt`)),
    );
  });
});
