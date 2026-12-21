# Huddinge Äventyrskarta: teknisk arkitektur och kodgenomgång

Den här rapporten är skriven för er som ska förstå hela kodbasen och kunna svara på frågor om den. Läs avsnitt 1 och 2 först. Avsnitt 3 går igenom koden del för del, och avsnitt 4 är ett fuskblad med troliga frågor.

Syskondokumentet [POWERPOINT_GUIDE.md](POWERPOINT_GUIDE.md) innehåller 13 färdiga slides, talmanus och ett demomanus.

**Så läser du referenserna:** varje länk pekar på exakta rader i koden på den här branchen. Kodblocken är kopierade ordagrant. Kommentarerna i koden är på engelska, förklaringarna här på svenska.

## Innehåll

1. [Projektöversikt och arkitekturval](#1-projektöversikt-och-arkitekturval)
2. [Systemarkitektur och filkarta](#2-systemarkitektur-och-filkarta)
3. [Kodgenomgång](#3-kodgenomgång)
   - [A. Datakällor och koordinater](#a-datakällor-och-koordinater)
   - [B. Piratkartan som blir 3D](#b-piratkartan-som-blir-3d)
   - [C. 3D-vädret](#c-3d-vädret)
   - [D. Bryggan mellan React Native och kartan](#d-bryggan-mellan-react-native-och-kartan)
   - [E. GPS, steg, XP, badges och sparning](#e-gps-steg-xp-badges-och-sparning)
   - [F. Familjevänlig historia](#f-familjevänlig-historia)
   - [G. Demoläget](#g-demoläget)
   - [H. Testning och verifiering](#h-testning-och-verifiering)
4. [Fuskblad: frågor och svar](#4-fuskblad-frågor-och-svar)
5. [Ordlista](#5-ordlista)

---

## 1. Projektöversikt och arkitekturval

### Vad appen gör

Huddinge Äventyrskarta gör en vanlig promenad till ett äventyr. Hela kommunen börjar som en platt skattkarta på pergament. Där du går reser sig landskapet i 3D, med skog, sjöar och lägereldar. På vägen hittar du riktiga fornlämningar, och varje fynd ger poäng och en berättelse.

Allt på kartan bygger på öppna data:

| Innehåll | Antal | Källa |
| --- | ---: | --- |
| Fornlämningar | 769 | Riksantikvarieämbetet via K-samsök |
| Naturreservat | 13 | Naturvårdsregistret |
| Leder | 44 (38 + 6) | OpenStreetMap och Naturvårdsverket Friluftsliv |
| Sjöar | 52 | OpenStreetMap |
| Eldplatser | 108 | OpenStreetMap |
| Väder | prognos för cirka tio dygn | SMHI |

Kullarnas höjd är påhittad. Sjöar, reservat, leder och kommungräns är riktiga.

### Målgrupp

- **Barn** vill hitta nästa `?` och se figuren gå. Därför finns tydliga symboler, korta texter och direkt belöning.
- **Ungdomar** drivs av nivåer, titlar och badges.
- **Vuxna och familjer** får utflyktsmål, leder, eldplatser och den riktiga arkeologiska texten för den som vill läsa mer.

### Kärnloopen

```text
Gå ute  →  mark blir 3D  →  ett ? dyker upp  →  upptäck på plats (50 m)
   ↑                                                       ↓
   └──  nytt mål i dagboken  ←  nivå och badge  ←  XP + berättelse
```

### Det viktigaste teknikvalet: Expo Go + WebView + three.js

**Kravet:** appen ska kunna köras i vanliga Expo Go på både iPhone och Android, genom att skanna en QR-kod.

**Problemet:** Expo Go är en färdigbyggd app med en fast uppsättning native-moduler. Bibliotek som `@rnmapbox/maps` och MapLibre React Native har egen native-kod som måste kompileras in i appen. De kräver därför ett eget utvecklingsbygge (*development build*) och går inte att ladda i Expo Go.

**Lösningen:** `react-native-webview` ingår i Expo Go, och en WebView kan köra WebGL. Vi har därför skrivit en egen kartmotor i three.js som körs i en WebView och styrs med typade meddelanden.

| Alternativ | Fungerar i Expo Go? | 3D-terräng, dimma och väder? |
| --- | --- | --- |
| Mapbox / MapLibre Native | Nej, kräver eget bygge | Ja, men inte vår blandning av pergament och 3D utan egna shaders |
| `react-native-maps` | Ja | Nej, det är en vanlig karta |
| Leaflet i en WebView | Ja | Nej, platt karta med bildrutor från en server |
| **three.js i en WebView (vårt val)** | **Ja** | **Ja, vi bestämmer varje pixel** |

Priset är att vi själva har fått skriva kamera, gester, etiketter och prestandastyrning. Vinsten är full kontroll och samma kartkod på båda plattformarna.

**Motorn följer med appen.** `npm run build:map` packar three.js, typsnittet och all motorkod till en enda HTML-sida som sparas som JSON (cirka 700 kB). Ingenting laddas från en server eller ett CDN.

[`scripts/build-map-engine.ts` rad 29–35](../scripts/build-map-engine.ts#L29-L35)

```ts
  const script = result.outputFiles[0]!.text;
  const page = readFileSync(join(ROOT, 'src/map/engine/page.html'), 'utf8');
  // A function as replacement, because the script contains "$&" and the like.
  const html = page.replace('/*ENGINE*/', () => script);
  const output = join(ROOT, 'src/map/generated/mapEngine.json');
  writeFileSync(output, `${JSON.stringify({ sourceHash: hashEngineSources(ROOT), html })}\n`);
  console.log(`mapEngine.json: ${Math.round(html.length / 1024)} kB`);
```

Appen lägger sedan HTML-sidan direkt i WebViewen:

[`src/components/FantasyMapView.tsx` rad 75–76](../src/components/FantasyMapView.tsx#L75-L76)

```tsx
/** Constant, because a new object would make the WebView reload. */
const SOURCE = { html: mapEngine.html, baseUrl: 'about:blank' };
```

Två tester vaktar detta. Ett räknar om en kontrollsumma och säger till om någon ändrat motorn utan att bygga om den ([`src/__tests__/mapEngine.test.ts` rad 13–15](../src/__tests__/mapEngine.test.ts#L13-L15)). Ett annat kontrollerar att sidan inte laddar något från nätet ([`src/__tests__/mapEngine.test.ts` rad 17–20](../src/__tests__/mapEngine.test.ts#L17-L20)).

---

## 2. Systemarkitektur och filkarta

### Fyra lager

```mermaid
flowchart TB
  subgraph L1["1. Presentation"]
    App["App.tsx: kartskärmen"]
    UI["HUD, detaljkort, dagbok, firanden"]
    Demo["Demopanel och styrspak"]
  end
  subgraph L2["2. Spel och sensorer"]
    Sensors["useLocationTracking, usePedometer, useDemoMode"]
    Rules["progressState, progression, exploration"]
    Store["useGameProgress"]
  end
  subgraph L3["3. Kartmotor och brygga"]
    View["FantasyMapView (React Native)"]
    Bridge{{"mapBridge: typade JSON-meddelanden"}}
    Engine["src/map/engine: three.js i WebView"]
  end
  subgraph L4["4. Data"]
    Repo["dataRepository"]
    Cache["cache: TTL och reservdata"]
    Clients["En API-klient per källa"]
  end
  Phone[("AsyncStorage")]
  APIs(["SMHI · Naturvårdsverket · K-samsök · Overpass"])

  App --> UI
  App --> Demo
  App --> View
  App --> Sensors
  App --> Store
  Demo --> Sensors
  Store --> Rules
  Store <--> Phone
  View <--> Bridge
  Bridge <--> Engine
  App --> Repo
  Repo --> Cache
  Cache <--> Phone
  Cache --> Clients
  Clients --> APIs
```

Samma bild i ren text:

```text
┌──────────────────────────────────────────────────────────────────────┐
│ 1. PRESENTATION      App.tsx · HUD · detaljkort · dagbok · demopanel │
└───────┬──────────────────────────┬───────────────────────────┬───────┘
        │ position, XP             │ props / callbacks         │ data
┌───────▼───────────────┐  ┌───────▼───────────────┐  ┌────────▼────────┐
│ 2. SPEL & SENSORER    │  │ 3. KARTMOTOR          │  │ 4. DATA         │
│ GPS, steg, demoläge   │  │ FantasyMapView        │  │ dataRepository  │
│ XP, nivåer, badges    │  │   ⇅ mapBridge (JSON)  │  │ cache (TTL)     │
│ utforskningsrutnät    │  │ three.js i en WebView │  │ API-klienter    │
└───────┬───────────────┘  └───────────────────────┘  └───┬─────────┬───┘
        ▼                                                 ▼         ▼
   AsyncStorage (sparat spel)                    AsyncStorage   SMHI, NVV,
                                                 + reservdata   K-samsök, OSM
```

**Huvudregeln:** `App.tsx` kopplar ihop lagren, men innehåller inga spelregler och ingen API-kod. Kartan vet inget om GPS eller XP, den ritar bara det den får. Datalagret vet inget om skärmen. Därför kunde demoläget läggas till utan att spelreglerna ändrades.

### Filkarta

| Fil | Ansvar |
| --- | --- |
| **Presentation** | |
| `App.tsx` | Kartskärmen. Kopplar position, spel, data och karta till varandra |
| `src/components/HudOverlay.tsx` | Panelen högst upp: nivå, XP, steg, procent, väder, demoknapp |
| `src/components/PoiDetailSheet.tsx` | Kortet för en fornlämning, eldplats, led eller ett reservat |
| `src/components/MonumentDetails.tsx` | Berättelse, foton och utfällbar originaltext |
| `src/components/JournalModal.tsx` | Upptäcktsdagboken med tre flikar |
| `src/components/CelebrationToast.tsx` | Firanden med vibration |
| `src/components/DemoPanel.tsx`, `src/components/VirtualJoystick.tsx` | Demolägets panel och styrspak |
| **Spel och sensorer** | |
| `src/hooks/useLocationTracking.ts` | GPS och kompass, med reservplats och `override` |
| `src/hooks/usePedometer.ts` | Telefonens stegräknare |
| `src/hooks/useDemoMode.ts` | Påhittad position, steg och väder |
| `src/store/progressState.ts` | Det sparade spelet och reglerna, som rena funktioner |
| `src/store/useGameProgress.ts` | Kör reglerna, sparar och kopplar till React |
| `src/utils/exploration.ts` | Rutnätet bakom utforskningsprocenten |
| `src/utils/progression.ts` | XP, nivåer och badges |
| **Kartmotor och brygga** | |
| `src/components/FantasyMapView.tsx` | WebViewen och knapparna ovanpå |
| `src/types/mapBridge.ts` | Alla meddelandetyper, delas av båda sidor |
| `src/utils/mapProjection.ts` | WGS84 till meter i 3D-scenen, zoom till avstånd |
| `src/utils/mapVisibility.ts` | Vad som syns när: zoomgräns, dimma, räckvidd, urval |
| `src/utils/weatherEffects.ts` | Prognos till regn, snö, moln, dimma och ljus |
| `src/map/engine/main.ts` | Motorns start, meddelanden och bildloop |
| `src/map/engine/terrain.ts` | Marken: pergament och landskap i samma shader |
| `src/map/engine/revealMask.ts` | Dimman som en textur |
| `src/map/engine/markers.ts` | Fornlämningar och eldplatser |
| `src/map/engine/weather.ts` | Partiklar, moln, dimma och blixtar |
| `scripts/build-map-engine.ts` | Packar motorn till `src/map/generated/mapEngine.json` |
| **Data** | |
| `src/services/dataRepository.ts` | Enda vägen in till data |
| `src/services/cache.ts` | Färsk cache → API → gammal cache → medföljande data |
| `src/services/api/*.ts` | En klient per datakälla |
| `src/utils/coordinates.ts`, `src/utils/wkt.ts` | Avstånd, ytor, SWEREF 99 TM och WKT |
| `src/data/fallback/*.json` | Riktig data som följer med appen |

---

## 3. Kodgenomgång

### A. Datakällor och koordinater

#### Översikt: källorna och deras fällor

| Data | Adress | Vad som var svårt | Lösning |
| --- | --- | --- | --- |
| Väder | `opendata-download-metfcst.smhi.se` … `snow1g/version/1` | Nytt format. Moln i åttondelar. 9999 betyder att värdet saknas | Normaliseras i `smhi.ts` |
| Naturreservat | `geodata.naturvardsverket.se/naturvardsregistret/rest/v3` | Geometri i SWEREF 99 TM. Typfiltret ignoreras. Arealen är ofta 0 eller fel | Eget filter, egen projektion, egen arealberäkning |
| Leder | `geodata.naturvardsverket.se/friluftsliv/rest/v2` | Kan inte söka på plats. Högst 100 rader. Geometrin hör till delsträckor | Led-id:n letas upp i förväg med ett skript |
| Fornlämningar | `kulturarvsdata.se/ksamsok/api` | RAÄ:s egen WFS svarar att tjänsten är avstängd | `kmr_lamningar` i K-samsök, utan API-nyckel |
| Leder, sjöar, eldplatser | Overpass, tre servrar | Kräver `User-Agent`. Kan svara 200 med en HTML-felsida | Validerar svaret och går vidare till nästa server |

#### SMHI: från prognos till väderkategori

[`src/services/api/smhi.ts` rad 98–101](../src/services/api/smhi.ts#L98-L101)

```ts
export async function fetchForecast({ lat, lng }: LatLng): Promise<WeatherSnapshot[]> {
  const url = `${BASE_URL}/geotype/point/lon/${lng.toFixed(6)}/lat/${lat.toFixed(6)}/data.json`;
  return parseForecast(await fetchJson<SmhiResponse>(url));
}
```

**Vad den gör:** hämtar hela prognosen för en punkt. Observera ordningen `lon` före `lat`, som är lätt att vända på.

[`src/services/api/smhi.ts` rad 68–80](../src/services/api/smhi.ts#L68-L80)

```ts
    const temperature = read('air_temperature');
    const symbolCode = read('symbol_code');
    if (temperature === null || symbolCode === null) return [];
    return [
      {
        temperature,
        windSpeed: read('wind_speed') ?? 0,
        precipitationMm: read('precipitation_amount_mean') ?? 0,
        cloudCover: Math.min(1, (read('cloud_area_fraction') ?? 0) / 8),
        symbolCode,
        ...describeSymbol(symbolCode),
        forecastTime: time,
      },
```

**Varför så här:** SMHI anger molnighet i åttondelar (*oktas*), 0–8. Resten av appen vill ha 0–1, så värdet delas med 8 redan i klienten. Tidssteg utan temperatur eller symbol hoppas över. Hjälpfunktionen `read` gör 9999 till `null` ([`src/services/api/smhi.ts` rad 64–67](../src/services/api/smhi.ts#L64-L67)).

SMHI:s 27 symboler översätts till åtta väderkategorier i en tabell ([`src/services/api/smhi.ts` rad 25–53](../src/services/api/smhi.ts#L25-L53)). Det är de åtta som styr 3D-vädret i avsnitt C.

#### Naturvårdsverket: när API:et inte håller vad det lovar

[`src/services/api/naturvardsverket.ts` rad 112–118](../src/services/api/naturvardsverket.ts#L112-L118)

```ts
export async function fetchNatureReserves(municipalityCode: string): Promise<NatureReserve[]> {
  const areas = await fetchJson<NvrArea[]>(
    `${NVR_URL}/omrade/nolinks?kommun=${municipalityCode}&limit=500`,
  );
  const reserves = areas.filter(
    (area) => area.skyddstyp === 'Naturreservat' && area.beslutsstatus === 'Gällande',
  );
```

**Varför filtret ligger i appen:** registret tar emot kommunkoden 0126 men ignorerar filtret på skyddstyp. Vi får därför alla skyddade områden i kommunen och sorterar själva fram gällande naturreservat.

[`src/services/api/naturvardsverket.ts` rad 90–91](../src/services/api/naturvardsverket.ts#L90-L91)

```ts
  const computedArea = exact.reduce((sum, polygon) => sum + polygonAreaHa(polygon), 0);
  const areaHa = Math.round(computedArea * 10) / 10;
```

**Varför vi räknar ut arealen själva:** fältet `areaHa` är 0 för de flesta reservat, och 2 546 ha för Gömmaren vars geometri är 758 ha. Fynden finns dokumenterade överst i filen ([`src/services/api/naturvardsverket.ts` rad 6–16](../src/services/api/naturvardsverket.ts#L6-L16)).

Friluftsliv v2 kan inte söka på plats alls. Skriptet `npm run discover-friluftsliv` gick igenom 3 617 leder och hittade sex med geometri i Huddinge. Deras id:n ligger som en konstant ([`src/constants/huddinge.ts` rad 23–28](../src/constants/huddinge.ts#L23-L28)), och appen hämtar just de lederna direkt.

#### SWEREF 99 TM till WGS84

Svenska myndigheter anger ofta positioner i **SWEREF 99 TM**: meter österut och norrut på en platt projektion av Sverige. GPS och 3D-kartan använder **WGS84**: latitud och longitud i grader. Geometrin kommer dessutom som text (WKT), till exempel `POLYGON((664255 6570263, …))`.

Först läses texten. Ett reguljärt uttryck gör om WKT till JSON, och varje punkt projiceras om:

[`src/utils/wkt.ts` rad 8–20](../src/utils/wkt.ts#L8-L20)

```ts
function parseCoordinates(wkt: string): Nested[] {
  // "((1 2, 3 4))" -> [[[1,2],[3,4]]]; ordinates beyond x and y (Z/M) are dropped.
  const json = wkt
    .slice(wkt.indexOf('('))
    .replace(/(-?\d[\d.eE+-]*)\s+(-?\d[\d.eE+-]*)(?:\s+-?\d[\d.eE+-]*)*/g, '[$1,$2]')
    .replace(/\(/g, '[')
    .replace(/\)/g, ']');
  const project = (node: Nested): Nested =>
    typeof node[0] === 'number'
      ? sweref99tmToWgs84(node[0], node[1] as number)
      : (node as Nested[]).map(project);
  return (JSON.parse(json) as Nested[]).map(project);
}
```

Själva matematiken är Lantmäteriets formler för Gauss konforma projektion:

[`src/utils/coordinates.ts` rad 164–181](../src/utils/coordinates.ts#L164-L181)

```ts
export function sweref99tmToWgs84(easting: number, northing: number): Position {
  const e2 = GRS80_F * (2 - GRS80_F);
  const n = GRS80_F / (2 - GRS80_F);
  const aRoof = (GRS80_A / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const d1 = n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96 - n ** 4 / 360;
  const d2 = n ** 2 / 48 + n ** 3 / 15 - (437 * n ** 4) / 1440;
  const d3 = (17 * n ** 3) / 480 - (37 * n ** 4) / 840;
  const d4 = (4397 * n ** 4) / 161280;

  const xi = northing / (TM_K0 * aRoof);
  const eta = (easting - TM_FALSE_EASTING) / (TM_K0 * aRoof);
  let xiPrim = xi;
  let etaPrim = eta;
  [d1, d2, d3, d4].forEach((d, i) => {
    const k = 2 * (i + 1);
    xiPrim -= d * Math.sin(k * xi) * Math.cosh(k * eta);
    etaPrim -= d * Math.cos(k * xi) * Math.sinh(k * eta);
  });
```

**Vad den gör, steg för steg:**

1. Tar bort projektionens förskjutning (500 000 m) och skala (0,9996). Det ger `xi` och `eta`.
2. Korrigerar med fyra serietermer (`d1`–`d4`), eftersom jorden är tillplattad.
3. Räknar om till latitud och longitud och lägger till medelmeridianen 15° ([`src/utils/coordinates.ts` rad 183–193](../src/utils/coordinates.ts#L183-L193)).

**Varför egen kod i stället för ett bibliotek:** vi behöver bara en enda projektion, så cirka 30 rader räcker. Testet jämför med PROJ, standardprogrammet för projektioner, i fem referenspunkter spridda över landet med sju decimalers noggrannhet ([`src/__tests__/coordinates.test.ts` rad 21–34](../src/__tests__/coordinates.test.ts#L21-L34)).

#### RAÄ: avstängd tjänst, öppen väg

RAÄ:s egen WFS svarar *"Service WFS is disabled"* ([`src/services/api/raa.ts` rad 4–12](../src/services/api/raa.ts#L4-L12)). Samma register finns i K-samsök, RAÄ:s öppna API:

[`src/services/api/raa.ts` rad 123–130](../src/services/api/raa.ts#L123-L130)

```ts
export async function fetchMonuments(municipalityName: string): Promise<Monument[]> {
  const query = `itemType="Kulturlämning" and serviceName=kmr_lamningar and municipalityName="${municipalityName}"`;
  const [records, presentations] = await Promise.all([
    searchAll<KsamsokFieldRecord>({ query, recordSchema: 'xml', fields: FIELDS }),
    searchAll<KsamsokPresentationRecord>({ query, recordSchema: 'presentation' }),
  ]);
  return parseMonuments(records, presentations);
}
```

**Vad den gör:** gör samma sökning i två format samtidigt och parar ihop dem på URI. Det ena ger nummer, bedömning och position, det andra beskrivningen.

**Varför två format:** standardformatet JSON-LD är över 4 MB per 500 poster. Två kompakta svar är betydligt snällare mot en telefon. Återkallade och sammanslagna poster sorteras bort ([`src/services/api/raa.ts` rad 40–44](../src/services/api/raa.ts#L40-L44)), och kvar blir 769 fornlämningar.

K-samsök gör dessutom om XML till JSON på ett sätt där en lista med ett enda element blir ett objekt. En liten funktion löser det överallt:

[`src/services/api/ksamsokClient.ts` rad 11–14](../src/services/api/ksamsokClient.ts#L11-L14)

```ts
export function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}
```

Fullständig text och foton hämtas först när ett kort öppnas:

[`src/services/api/ksamsok.ts` rad 115–120](../src/services/api/ksamsok.ts#L115-L120)

```ts
  const [record, images] = await Promise.all([
    fetchJson<JsonLdRecord>(`${KSAMSOK_ORIGIN}/raa/lamning/${monument.id}`),
    // Photos are a bonus; the text is still useful without them.
    monument.raaNumber ? fetchImages(monument.raaNumber).catch(() => []) : [],
  ]);
  const descriptions = parseDescriptions(record);
```

Om fotosökningen misslyckas blir listan tom i stället för att hela kortet går sönder. API:et kräver ingen nyckel i dag. Skulle det ändras räcker det att sätta en miljövariabel ([`src/services/api/ksamsokClient.ts` rad 42–48](../src/services/api/ksamsokClient.ts#L42-L48)).

#### Overpass: tre servrar och ett ärligt svar

[`src/services/api/overpass.ts` rad 130–146](../src/services/api/overpass.ts#L130-L146)

```ts
    for (const endpoint of ENDPOINTS) {
      try {
        const items = parse(
          await fetchJson<OverpassResponse>(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `data=${encodeURIComponent(query)}`,
            timeoutMs: options.timeoutMs ?? SERVER_TIMEOUT_MS,
          }),
        );
        if (items.length > 0) return items;
        errors.push(`${new URL(endpoint).host} ${options.emptyMessage}`);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    throw new Error(errors.join('; '));
```

**Vad den gör:** provar servrarna i tur och ordning tills en ger ett användbart svar. Ett tomt svar räknas som ett fel. Frågorna körs en i taget, eftersom de öppna servrarna bara tillåter ett par samtidiga anrop per användare ([`src/services/api/overpass.ts` rad 148–150](../src/services/api/overpass.ts#L148-L150)).

Overpass-servrar kan svara `200 OK` och ändå skicka en felsida i HTML. Därför litar vi aldrig på statuskoden:

[`src/services/api/http.ts` rad 51–55](../src/services/api/http.ts#L51-L55)

```ts
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${new URL(url).host} svarade inte med giltig JSON`);
  }
```

Samma fil sätter den `User-Agent` som Overpass kräver ([`src/services/api/http.ts` rad 3–5](../src/services/api/http.ts#L3-L5)).

**Varför OpenStreetMap?** Naturvårdsverkets sex leder i Huddinge är korta och ligger längst i söder, och där finns inga eldplatser alls. OSM fyller på med 38 leder (Huddingeleden, Sörmlandsleden, Gömmarrundan), 52 sjöar och 108 eldplatser. `osmGeometry.ts` fogar ihop ledernas delar ([`src/services/api/osmGeometry.ts` rad 82–107](../src/services/api/osmGeometry.ts#L82-L107)) och stänger stränder som klippts av vid kartkanten ([`src/services/api/osmGeometry.ts` rad 186–193](../src/services/api/osmGeometry.ts#L186-L193)).

#### Cachen: appen har alltid något att visa

[`src/services/cache.ts` rad 67–77](../src/services/cache.ts#L67-L77)

```ts
  try {
    const data = await fetcher();
    const fetchedAt = Date.now();
    await writeCache(key, data, fetchedAt);
    return toResult({ data, fetchedAt }, 'live');
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : String(cause);
    if (cached) return { ...toResult(cached, 'cache'), error };
    if (fallback) return { ...fallback, source: 'fallback', error };
    throw cause;
  }
```

Ordningen är **färsk cache → API → gammal cache → medföljande data**. Hur länge data räknas som färsk beror på hur ofta den ändras ([`src/services/dataRepository.ts` rad 37–46](../src/services/dataRepository.ts#L37-L46)): väder 30 minuter, eldplatser ett dygn, fornlämningar en vecka, sjöar 60 dygn.

En detalj som gör stor skillnad är att ett tomt svar behandlas som ett fel, så att det inte kan radera bra data:

[`src/services/dataRepository.ts` rad 85–89](../src/services/dataRepository.ts#L85-L89)

```ts
    fetcher: async () => {
      const data = await fetcher();
      if (data.length === 0) throw new Error('Tomt svar från tjänsten');
      return data;
    },
```

Kartan väntar aldrig på nätet. Den medföljande datan visas direkt och byts ut om nyare data kommer ([`src/hooks/useMapData.ts` rad 44–56](../src/hooks/useMapData.ts#L44-L56)).

---

### B. Piratkartan som blir 3D

#### Grundidén: en mask och en multiplikation

Det finns inte två kartor som byts mot varandra. Allt är **en och samma 3D-yta**. Varje punkt har ett maskvärde: 0 betyder outforskad och 1 betyder utforskad. Höjden multipliceras med masken:

[`src/map/engine/shared.ts` rad 77–83](../src/map/engine/shared.ts#L77-L83)

```ts
/** 0 on parchment, 1 on fully revealed land. */
float revealMask(vec2 p) { return smoothstep(0.0, ${REVEAL_BAND_M.toFixed(1)}, revealDepth(p)); }

const float PLATEAU = ${PLATEAU_M.toFixed(1)};
float groundAt(vec2 p) {
  return revealMask(p) * uExag * (PLATEAU + texture2D(uHeight, landUv(p)).r);
}
```

- **Mask 0:** höjden blir 0, alltså platt papper.
- **Mask 1:** full höjd, med platå och kullar.
- **Däremellan:** marken reser sig mjukt över en 26 meter bred kant.

Terräng, stigar, träd och markörer anropar samma `groundAt()`. Därför sitter allt fast i marken medan den växer upp.

Färgen blandas på samma sätt. Shadern ritar pergament där masken är låg och landskap där den är hög:

[`src/map/engine/terrain.ts` rad 235–237](../src/map/engine/terrain.ts#L235-L237)

```ts
  if (mask > 0.0) {
    color = mix(color, landscape(p, land, height, mask, facet), smoothstep(0.02, 0.45, mask));
  }
```

#### Dimman är en textur

Varje besökt plats blir en cirkel med 80 meters radie. Att testa hundratals cirklar för varje pixel vore för långsamt. Därför ritas de en gång till en textur, som grafikkortet sedan kan slå upp i:

[`src/map/engine/revealMask.ts` rad 64–73](../src/map/engine/revealMask.ts#L64-L73)

```ts
    for (let y = Math.max(0, Math.floor(cy) - reach); y <= Math.min(HEIGHT - 1, cy + reach); y++) {
      for (let x = Math.max(0, Math.floor(cx) - reach); x <= Math.min(WIDTH - 1, cx + reach); x++) {
        const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) * METERS_PER_PIXEL;
        const noise = (sampleNoise(x / 90, y / 90, 1) - 0.5) * 2 * wobble;
        const depth = circle.radiusMeters - distance + noise;
        const value = Math.max(0, Math.min(255, (0.5 + depth / (REVEAL_RANGE_M * 2)) * 255));
        const i = (y * WIDTH + x) * 2 + 1;
        if (value > this.data[i]!) this.data[i] = value;
      }
    }
```

**Vad som är smart här:** texturen lagrar *avståndet till kanten*, inte bara av eller på. Då blir kanten mjuk på alla zoomnivåer. Lite brus gör att cirklarna inte ser mekaniska ut.

Texturen har två kanaler: läget före och efter den senaste upptäckten. När de blandas under 1,6 sekunder växer landet utåt ([`src/map/engine/revealMask.ts` rad 76–79](../src/map/engine/revealMask.ts#L76-L79)). Skogen planteras bara där masken är hög ([`src/map/engine/scatter.ts` rad 68–79](../src/map/engine/scatter.ts#L68-L79)).

#### Reglerna för vad som syns

Tre tal styr hela upplevelsen:

[`src/utils/mapVisibility.ts` rad 10–17](../src/utils/mapVisibility.ts#L10-L17)

```ts
/** Monuments are hidden until the user has zoomed in at least this far. */
export const POI_MIN_ZOOM = 14.2;

/** Land within this distance of a visited place turns into 3D. */
export const FOG_REVEAL_RADIUS_M = 80;

/** How close the player must be to discover a monument. */
export const DISCOVERY_RANGE_M = 50;
```

[`src/utils/mapVisibility.ts` rad 64–72](../src/utils/mapVisibility.ts#L64-L72)

```ts
export function monumentStyle(options: {
  zoom: number;
  discovered: boolean;
  inRange: boolean;
}): MonumentStyle {
  if (!shouldShowDetailedPois(options.zoom)) return 'hidden';
  if (options.discovered) return 'landmark';
  return options.inRange ? 'question_in_range' : 'question';
}
```

| | Utforskad mark | Outforskad mark |
| --- | --- | --- |
| Leder | Sandiga stigar i terrängen | Streckat bläck |
| Eldplatser | Brinnande lägereldar i 3D | Emblem med en låga |
| Fornlämningar, zoom från 14,2 | `?` eller 3D-landmärke | Samma |
| Fornlämningar, utzoomat | Dolda | Dolda |

**Leder och eldplatser döljs aldrig**, eftersom de behövs för att planera en utflykt. Funktionerna `trailStyle` och `firepitStyle` har inte ens ett värde för "dold" ([`src/utils/mapVisibility.ts` rad 47–61](../src/utils/mapVisibility.ts#L47-L61)). I motorn står det uttryckligen:

[`src/map/engine/markers.ts` rad 104–116](../src/map/engine/markers.ts#L104-L116)

```ts
  /** Firepits are never culled by zoom or fog; that is a rule of the map. */
  private refreshFirepits(): void {
    [this.emblems, this.campfires, this.fireGlow].forEach((field) => field.clear());
    for (const { x, z, lit, source } of this.firepits) {
      if (lit) {
        this.campfires.push(x, z, 5, hash(x, z) * 6);
        this.fireGlow.push(x, z, 1, -0.38);
      } else {
        this.emblems.push(x, z, 1, source.id ? -0.5 : 0);
      }
    }
    [this.emblems, this.campfires, this.fireGlow].forEach((field) => field.commit());
  }
```

En upptäckt fornlämning blir ett av sju 3D-landmärken: runsten, stenkrets, hög, borg, hus, läger eller röse ([`src/utils/mapWorld.ts` rad 7–28](../src/utils/mapWorld.ts#L7-L28)).

#### Så hålls 769 fornlämningar flytande

**1. Rita bara det som syns.** Under zoom 14,2 ritas inga fornlämningar. Annars väljs de som ligger i kamerans synfält, och högst de 140 närmaste:

[`src/map/engine/markers.ts` rad 119–127](../src/map/engine/markers.ts#L119-L127)

```ts
  refresh(rig: CameraRig): void {
    const { zoom } = rig.view;
    this.shown = shouldShowDetailedPois(zoom)
      ? cullToViewport(this.monuments, rig.viewport(), {
          margin: rig.distance * 0.06,
          limit: MAX_MONUMENTS,
          focus: rig.view,
        })
      : [];
```

Synfältet är en fyrhörning på marken. Funktionen `cullToViewport` testar varje punkt mot dess kanter:

[`src/utils/mapVisibility.ts` rad 113–118](../src/utils/mapVisibility.ts#L113-L118)

```ts
): T[] {
  const { margin = 0, limit = Infinity, focus } = options;
  const visible = items.filter((item) => isInViewport(item, viewport, margin));
  if (visible.length <= limit) return visible;
  if (focus) visible.sort((a, b) => sceneDistance(a, focus) - sceneDistance(b, focus));
  return visible.slice(0, limit);
```

**2. Instansiering.** Alla granar är ett enda objekt som grafikkortet ritar på många platser i ett anrop ([`src/map/engine/props.ts` rad 1–4](../src/map/engine/props.ts#L1-L4)).

**3. Marken följer kameran.** Terrängen är ett rutnät på 200 × 200 celler som flyttar sig med kameran och blir grövre när man zoomar ut ([`src/map/engine/terrain.ts` rad 290–296](../src/map/engine/terrain.ts#L290-L296)).

**4. Upplösningen anpassas till telefonen.** Om bildfrekvensen sjunker under 42 bilder per sekund ritas kartan med färre pixlar:

[`src/map/engine/main.ts` rad 276–289](../src/map/engine/main.ts#L276-L289)

```ts
  private adaptQuality(dt: number): void {
    // Longer gaps are pauses, not slow frames.
    if (dt <= 0 || dt > 1) return;
    this.measured += dt;
    this.frames++;
    if (this.measured < 1.5) return;
    const fps = this.frames / this.measured;
    if (fps < MIN_FPS && this.pixelRatio > MIN_PIXEL_RATIO) {
      const step = fps < MIN_FPS / 2 ? 0.6 : 0.8;
      this.pixelRatio = Math.max(MIN_PIXEL_RATIO, this.pixelRatio * step);
      this.resize();
    }
    this.frames = this.measured = 0;
  }
```

**5. Batteriet sparas.** Bildfrekvensen halveras när ingen rört kartan på fyra sekunder ([`src/map/engine/main.ts` rad 262–273](../src/map/engine/main.ts#L262-L273)), och ritningen pausas helt i bakgrunden ([`src/components/FantasyMapView.tsx` rad 150–156](../src/components/FantasyMapView.tsx#L150-L156)).

> **Säg det ärligt:** 60 bilder per sekund är uppmätt i en Android-emulator som använde datorns grafikkort. Vi har inte mätt på en fysisk telefon. Det är därför den automatiska upplösningen finns.

#### Projektionen i 3D-scenen

Scenen räknas i meter från Huddinges mitt, med x österut och z söderut:

[`src/utils/mapProjection.ts` rad 32–37](../src/utils/mapProjection.ts#L32-L37)

```ts
export function toScene({ lat, lng }: LatLng): ScenePoint {
  return {
    x: (lng - HUDDINGE_CENTER.lng) * METERS_PER_DEGREE_LNG,
    z: (HUDDINGE_CENTER.lat - lat) * METERS_PER_DEGREE_LAT,
  };
}
```

Över en karta som är 24 km bred är felet under 0,2 % jämfört med storcirkelavstånd ([`src/utils/mapProjection.ts` rad 5–9](../src/utils/mapProjection.ts#L5-L9)).

**Appen och motorn kompilerar samma filer.** `mapProjection.ts` och `mapVisibility.ts` används både i React Native och i WebViewen ([`scripts/engineHash.ts` rad 5–11](../scripts/engineHash.ts#L5-L11)). Enhetstesterna kontrollerar alltså exakt de regler som körs på kartan.

---

### C. 3D-vädret

Vädret går genom fyra steg, och varje steg känner bara till nästa:

```text
SMHI-symbol 1–27  →  8 kategorier  →  WeatherEffects (tal 0–1)  →  partiklar, moln, ljus
     smhi.ts           smhi.ts           weatherEffects.ts            engine/weather.ts
```

#### Från kategori till tal

Motorn känner inte till SMHI. Den får bara styrkor mellan 0 och 1. Så här ser åska ut:

[`src/utils/weatherEffects.ts` rad 72–75](../src/utils/weatherEffects.ts#L72-L75)

```ts
  thunder: {
    rain: 0.9, snow: 0, clouds: 1, cloudDarkness: 1, fog: 0.2, motes: 0,
    sun: 0.24, sunColor: COOL, ambient: 0.54, ambientColor: [0.64, 0.7, 0.95],
  },
```

Prognosens mätvärden finjusterar resultatet, så att duggregn och skyfall ser olika ut:

[`src/utils/weatherEffects.ts` rad 84–95](../src/utils/weatherEffects.ts#L84-L95)

```ts
  const extra = clamp01(weather.precipitationMm / 4) * 0.25;
  if (effects.rain > 0) effects.rain = clamp01(effects.rain + extra);
  if (effects.snow > 0) effects.snow = clamp01(effects.snow + extra);
  if (weather.category === 'partly_cloudy') {
    effects.clouds = clamp01(Math.max(0.4, weather.cloudCover));
  }
  return {
    ...effects,
    frost: weather.category === 'snow' ? 1 : weather.temperature <= -2 ? 0.45 : 0,
    lightning: weather.category === 'thunder',
    wind: Math.min(25, Math.max(0.5, weather.windSpeed)),
  };
```

| Väder | Det här syns på kartan |
| --- | --- |
| Klart | Gyllene sol och svävande ljuspartiklar |
| Halvklart, mulet | Fler och mörkare 3D-moln, molnskuggor på marken |
| Dimma | Tre lager dis |
| Regn, skyfall | Lutande regnstreck, ringar på marken, dovare färger |
| Snö | Virvlande flingor, frost på mark och träd |
| Åska | Skyfall, svarta moln och dubbla blixtar |

#### Partiklar som ligger i världen

Regn, snö och ljuspartiklar är tre fält med 1 500, 1 300 och 130 partiklar ([`src/map/engine/weather.ts` rad 225–228](../src/map/engine/weather.ts#L225-L228)). De är inte ett filter ovanpå skärmen. Varje partikel har en plats i världen och räknas ut på grafikkortet, så regnet rör sig rätt när man panorerar och lutar kartan ([`src/map/engine/weather.ts` rad 33–37](../src/map/engine/weather.ts#L33-L37)).

Väderbyten tonas mjukt: varje bildruta flyttar alla värden en bit mot målet ([`src/map/engine/weather.ts` rad 267–277](../src/map/engine/weather.ts#L267-L277)).

#### Blixtar som inte strobar

[`src/map/engine/weather.ts` rad 306–312](../src/map/engine/weather.ts#L306-L312)

```ts
  private updateLightning(dt: number, rig: CameraRig): void {
    this.flash *= Math.exp(-dt * 4.5);
    if (this.target?.lightning) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) {
        this.flash = this.echo ? 0.45 : 0.75;
        this.nextFlash = this.echo ? 5 + Math.random() * 5 : 0.4;
```

**Vad den gör:** en stark blixt, ett svagare eko efter 0,4 sekunder och sedan 5–10 sekunders paus. Ljuset klingar av mjukt.

**Varför:** snabba ljusblixtar kan vara farliga för personer med ljuskänslig epilepsi. Barn är en del av målgruppen, så blixten är medvetet långsam.

---

### D. Bryggan mellan React Native och kartan

WebViewen är i praktiken en egen liten webbsida. Den delar inget minne med appen, så allt går som JSON-text via `postMessage`. För att det ska vara säkert importerar **båda sidor samma typfil**, `mapBridge.ts`. Ändrar man innehållet i ett meddelande visar typkontrollen var den andra sidan också måste ändras.

#### Från appen till kartan

[`src/types/mapBridge.ts` rad 68–72](../src/types/mapBridge.ts#L68-L72)

```ts
export type RNToMapMessage =
  | { type: 'INIT_WORLD'; world: MapWorld }
  | { type: 'UPDATE_PLAYER'; player: PlayerState | null }
  | { type: 'UPDATE_DISCOVERED'; circles: RevealedCircle[]; discoveredMonumentIds: string[] }
  | { type: 'UPDATE_WEATHER'; weather: WeatherSnapshot; effects: WeatherEffects }
```

| Meddelande | När det skickas |
| --- | --- |
| `INIT_WORLD` | En gång, och igen om kartdatan ändras |
| `UPDATE_PLAYER` | När spelaren rör sig |
| `UPDATE_DISCOVERED` | Ny mark eller ny upptäckt |
| `UPDATE_WEATHER` | Nytt väder, med färdiga effekter |
| `FOCUS_LOCATION` | Flytta kameran: flyga, hoppa eller följa mjukt |
| `SET_TILT_MODE`, `ZOOM_BY`, `RESET_NORTH` | Knapparna till höger |
| `SET_PAUSED` | Appen går till bakgrunden |

Typerna för resten finns i [`src/types/mapBridge.ts` rad 73–90](../src/types/mapBridge.ts#L73-L90).

#### Från kartan till appen

[`src/types/mapBridge.ts` rad 105–115](../src/types/mapBridge.ts#L105-L115)

```ts
export type MapToRNMessage =
  /** The engine can receive messages. */
  | { type: 'MAP_READY' }
  /** `INIT_WORLD` has been built and the first frame is on screen. */
  | { type: 'WORLD_READY'; buildMs: number }
  /** `at` is the ground under the finger. `distanceMeters` is measured from the player; null without a position. */
  | { type: 'POI_TAPPED'; id: string; kind: PoiKind; at: LatLng; distanceMeters: number | null }
  | { type: 'MAP_TAPPED'; lat: number; lng: number }
  | ({ type: 'CAMERA_CHANGED' } & CameraState)
  /** Something failed inside the WebView, for example WebGL being unavailable. */
  | { type: 'MAP_ERROR'; message: string };
```

#### Avsändaren: en effekt per meddelande

[`src/components/FantasyMapView.tsx` rad 108–119](../src/components/FantasyMapView.tsx#L108-L119)

```tsx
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
```

**Varför uppdelat:** varje `useEffect` lyssnar bara på sina egna värden. När spelaren tar ett steg skickas några få tal, inte hela världen med 769 fornlämningar.

`connection` räknar hur många gånger motorn har startat. Telefonen kan döda en WebView i bakgrunden för att spara minne. När sidan laddas om ökar räknaren, alla effekter körs igen och kartan får tillbaka sitt läge ([`src/components/FantasyMapView.tsx` rad 95–99](../src/components/FantasyMapView.tsx#L95-L99)).

#### Mottagaren litar inte på något

[`src/types/mapBridge.ts` rad 138–146](../src/types/mapBridge.ts#L138-L146)

```ts
function parse<T extends { type: string }>(raw: unknown, types: readonly string[]): T | null {
  if (typeof raw !== 'string') return null;
  try {
    const message = JSON.parse(raw) as T | null;
    return message && types.includes(message.type) ? message : null;
  } catch {
    return null;
  }
}
```

Trasig JSON och okända meddelanden blir `null` i stället för en krasch. I motorn finns en plattformsskillnad att känna till:

[`src/map/engine/main.ts` rad 367–375](../src/map/engine/main.ts#L367-L375)

```ts
  const listen = (event: Event): void => {
    const message = parseRNMessage((event as MessageEvent).data);
    if (message) engine.receive(message);
  };
  // iOS dispatches messages on window and Android on document.
  window.addEventListener('message', listen);
  document.addEventListener('message', listen);
  Object.assign(window, { mapDebug: () => engine.debug() });
  send({ type: 'MAP_READY' });
```

iOS skickar meddelandet till `window` och Android till `document`, så motorn lyssnar på båda. `MAP_READY` säger till appen att den kan börja skicka.

#### Ett tryck på kartan, från finger till kort

1. Motorn räknar ut vad som ligger under fingret och skickar `POI_TAPPED` med id, typ, plats och avstånd ([`src/map/engine/main.ts` rad 225–237](../src/map/engine/main.ts#L225-L237)).
2. `FantasyMapView` tolkar meddelandet och anropar `onPoiTapped` ([`src/components/FantasyMapView.tsx` rad 173–186](../src/components/FantasyMapView.tsx#L173-L186)).
3. `App.tsx` väljer platsen, och kortet öppnas ([`App.tsx` rad 150–155](../App.tsx#L150-L155)).

Kameran rapporteras högst cirka åtta gånger i sekunden, och bara om något har ändrats ([`src/map/engine/main.ts` rad 321–339](../src/map/engine/main.ts#L321-L339)).

---

### E. GPS, steg, XP, badges och sparning

#### Positionen

[`src/hooks/useLocationTracking.ts` rad 104–114](../src/hooks/useLocationTracking.ts#L104-L114)

```ts
    Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        distanceInterval: 4,
        timeInterval: 1500,
        // GPS is enough; without this Android asks about Google's network positioning.
        mayShowUserSettingsDialog: false,
      },
      onPosition,
      onError,
    ).then(keep, onError);
```

**Vad den gör:** lyssnar på GPS:en med hög noggrannhet, var fjärde meter. Hooken ger *alltid* en position att visa: den riktiga om telefonen är i Huddinge, annars en startpunkt vid Gömmaren. Fältet `status` förklarar varför, så att en banner kan berätta det för användaren.

En position som är osäkrare än 100 meter får statusen `imprecise` ([`src/hooks/useLocationTracking.ts` rad 133–141](../src/hooks/useLocationTracking.ts#L133-L141)). Den visas, men låser inte upp någon mark. Bara `active` räknas som att gå:

[`App.tsx` rad 113–117](../App.tsx#L113-L117)

```tsx
  const { lat, lng } = player;
  const isWalking = status === 'active' || (status === 'simulated' && demo.hasMoved);
  useEffect(() => {
    if (isLoaded && isWalking) actions.visitPlace({ lat, lng }, { boundary, reserves, firepits });
  }, [isLoaded, isWalking, lat, lng, actions, boundary, reserves, firepits]);
```

#### Stegräknaren

[`src/hooks/usePedometer.ts` rad 34–40](../src/hooks/usePedometer.ts#L34-L40)

```ts
      subscription = Pedometer.watchStepCount(({ steps }) => {
        // The sensor reports steps since the subscription started. A lower
        // number means that it has started over.
        const added = steps >= last ? steps - last : steps;
        last = steps;
        if (added > 0) callback.current(added);
      });
```

**Varför uträkningen behövs:** sensorn rapporterar *totalt antal steg sedan start*, men spelet vill ha *nya steg*. Vi tar skillnaden. Om talet sjunker har sensorn börjat om, och då räknas hela det nya talet. Steg räknas när appen är öppen.

#### Dimman: högst en cirkel var 25:e meter

[`src/utils/exploration.ts` rad 114–117](../src/utils/exploration.ts#L114-L117)

```ts
export function isNewPlace(point: LatLng, places: readonly Position[]): boolean {
  const position = toScene(point);
  return places.every((place) => sceneDistance(position, positionToScene(place)) >= MIN_CIRCLE_SPACING_M);
}
```

Utan regeln skulle den sparade listan växa för varje GPS-punkt. Nu sparas en plats bara om den är minst 25 meter från alla tidigare. Går man samma stig hundra gånger blir listan inte längre.

#### Utforskningsprocenten

Cirklar överlappar varandra, så det går inte att lägga ihop deras ytor. Kartan är därför indelad i ett fast rutnät med **100 × 100 meter stora rutor**. En ruta är utforskad när spelaren varit inom 80 meter från dess mitt.

[`src/utils/exploration.ts` rad 97–108](../src/utils/exploration.ts#L97-L108)

```ts
export function countExplored(polygons: PolygonRings[], places: readonly Position[]): number {
  const area = cellsOf(polygons);
  let count = 0;
  for (const cell of exploredCells(places)) if (area.has(cell)) count++;
  return count;
}

/** Explored share of an area, from 0 to 1. */
export function explorationShare(polygons: PolygonRings[], places: readonly Position[]): number {
  const total = cellsOf(polygons).size;
  return total === 0 ? 0 : countExplored(polygons, places) / total;
}
```

**Varför det är elegant:** samma funktion ger procenten för hela Huddinge och för varje naturreservat. Skicka bara in en annan yta. Huddinge har 14 036 rutor, så badgen för 1 % kräver 141 av dem. Orlången har 1 743 rutor.

#### XP räknas alltid ut, sparas aldrig

[`src/utils/progression.ts` rad 55–65](../src/utils/progression.ts#L55-L65)

```ts
export function calculateXp(done: Achievements, badgeIds: readonly string[]): XpBreakdown {
  const parts = {
    monuments: done.monuments.reduce((sum, { type }) => sum + monumentXp(type), 0),
    steps: Math.floor(done.totalSteps / STEPS_PER_REWARD) * XP.steps,
    cells: done.cells * XP.cell,
    reserves: done.reserves * XP.reserve,
    firepits: done.firepits * XP.firepit,
    badges: BADGES.reduce((sum, badge) => sum + (badgeIds.includes(badge.id) ? badge.xp : 0), 0),
  };
  return { ...parts, total: Object.values(parts).reduce((sum, xp) => sum + xp, 0) };
}
```

| Händelse | XP |
| --- | ---: |
| Fornlämning | 100 |
| Runsten eller fornborg | 150 |
| Ny ruta i Huddinge | 10 |
| Nytt naturreservat | 150 |
| Ny eldplats | 50 |
| 100 steg | 5 |
| Badge | 50–200 |

**Varför inte spara summan?** Om XP sparades separat kunde den hamna i otakt med det man faktiskt gjort, eller räknas två gånger. Nu är händelserna den enda sanningen, och XP är en ren funktion av dem.

#### Nivåkurvan

[`src/utils/progression.ts` rad 94–103](../src/utils/progression.ts#L94-L103)

```ts
export function getLevel(xp: number): LevelInfo {
  const level = Math.floor(Math.sqrt(Math.max(0, xp) / 50 + 1));
  const start = xpForLevel(level);
  return {
    level,
    title: LEVEL_TITLES[Math.min(level, LEVEL_TITLES.length) - 1]!,
    currentXp: xp - start,
    neededXp: xpForLevel(level + 1) - start,
  };
}
```

Nivå *n* börjar vid **50 · (n² − 1) XP**. Koden löser ut *n* ur formeln, så det behövs ingen tabell eller loop.

| Nivå | Titel | Börjar vid |
| ---: | --- | ---: |
| 1 | Nyfiken Vandrare | 0 |
| 2 | Stigfinnare | 150 |
| 3 | Skogsspanare | 400 |
| 4 | Runläsare | 750 |
| 5 | Lägereldsväktare | 1 200 |
| 6 | Fornforskare | 1 750 |
| 7 | Naturväktare | 2 400 |
| 8 | Sagoäventyrare | 3 150 |
| 9 | Huddinges Hjälte | 4 000 |
| 10 | Legendarisk Kartritare | 4 950 |

Kvadraten gör att de första nivåerna går snabbt och de senare tar längre tid. Titlarna finns i [`src/utils/progression.ts` rad 67–78](../src/utils/progression.ts#L67-L78).

#### Badges som data

[`src/utils/progression.ts` rad 171–175](../src/utils/progression.ts#L171-L175)

```ts
  {
    id: 'vaderbiten', name: 'Väderbiten', description: 'Upptäck en fornlämning i regn eller snö',
    icon: 'weather-pouring', xp: 100, target: 1,
    value: (done) => done.monuments.filter(({ weather }) => WET_WEATHER.includes(weather)).length,
  },
```

En badge är ett objekt med ett mål och en funktion som räknar hur långt man kommit. Då kan samma lista både dela ut badgen och rita förloppet i dagboken. Alla 13 badges finns i [`src/utils/progression.ts` rad 122–176](../src/utils/progression.ts#L122-L176).

**Väderbiten** kräver att man upptäcker en fornlämning i regn, skyfall, åska eller snö. Vädret sparas tillsammans med fyndet, så badgen kan alltid räknas om.

#### Flödet när något händer

[`src/store/useGameProgress.ts` rad 89–101](../src/store/useGameProgress.ts#L89-L101)

```ts
  const apply = (action: (progress: GameProgress, now: Date) => GameProgress, saveDelay = 0): boolean => {
    // An action before the saved game is read would be overwritten by it.
    if (!snapshot.isLoaded) return false;
    const now = new Date();
    const before = snapshot.progress;
    const changed = action(before, now);
    if (changed === before) return false;
    const progress = awardBadges(changed, boundary, now);
    set({ progress, celebrations: queue(celebrate(before, progress, boundary)) });
    if (saveDelay === 0) void save();
    else saveTimer ??= setTimeout(() => void save(), saveDelay);
    return true;
  };
```

Varje handling går samma väg: **kör regeln → dela ut badges → jämför före och efter → köa firanden → spara**. Reglerna i `progressState.ts` är rena funktioner som returnerar ett nytt tillstånd. Därför är de lätta att testa.

Firandet visas med en vibration, som är starkare för fynd, badges och nivåer:

[`src/components/CelebrationToast.tsx` rad 23–31](../src/components/CelebrationToast.tsx#L23-L31)

```tsx
function buzz(kind: CelebrationKind): void {
  if (kind === 'land') return;
  const feedback =
    kind === 'monument' || kind === 'badge' || kind === 'level'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  // Some phones and tablets cannot vibrate.
  feedback.catch(() => {});
}
```

#### Sparning

Spelet sparas som JSON i `AsyncStorage` på telefonen. Upptäckter sparas direkt, steg högst var tredje sekund, och allt sparas när appen lämnas ([`src/store/useGameProgress.ts` rad 178–187](../src/store/useGameProgress.ts#L178-L187)).

Ett genomtänkt specialfall är när det sparade spelet *inte går att läsa*. Då slutar appen att spara, så att ett tillfälligt läsfel inte skriver över månader av framsteg ([`src/store/useGameProgress.ts` rad 113–124](../src/store/useGameProgress.ts#L113-L124)).

---

### F. Familjevänlig historia

En text i Riksantikvarieämbetets register är skriven av arkeologer för arkeologer. Så här börjar texten om fornborgen i demot:

> *"Fornborg, 70-80 m l (NNÖ-SSV) och 50 m br. Fornborgen som ligger på ett högt och ganska klippigt och söndersprängt bergskrön, har i S och V en ganska raserad mur …"*

Det är värdefullt, men inte för en åttaåring. Vi skriver därför en egen introduktion till varje *typ* av fornlämning:

[`src/utils/monumentStory.ts` rad 69–79](../src/utils/monumentStory.ts#L69-L79)

```ts
  [
    /fornborg/,
    {
      kind: 'fornborg',
      emoji: '🏰',
      title: 'En borg på berget',
      whatIsThis:
        'En fornborg är en plats högt uppe på ett berg med murar av sten. De flesta byggdes under järnåldern, långt innan det fanns slott med torn och tinnar.',
      funFact: 'Branta klippor fick ofta fungera som mur. Då behövde man bara bygga där det var lätt att klättra upp!',
    },
  ],
```

**Vad den gör:** typen matchas mot 21 mönster i ordning, med de mest specifika först. Varje typ får rubrik, förklaring och en rolig fakta. Okända typer får en allmän text ([`src/utils/monumentStory.ts` rad 276–280](../src/utils/monumentStory.ts#L276-L280)).

Berättelsen och originaltexten hålls isär:

[`src/utils/monumentStory.ts` rad 283–297](../src/utils/monumentStory.ts#L283-L297)

```ts
export function buildMonumentCard(
  monument: Pick<Monument, 'type' | 'shortDescription' | 'fornsokUrl'>,
  history?: MonumentHistory | null,
): MonumentCard {
  return {
    story: getMonumentStory(monument.type),
    authenticText:
      history?.descriptions.join('\n\n') ||
      monument.shortDescription ||
      'Riksantikvarieämbetet har ingen beskrivning av den här lämningen.',
    timePeriod: history?.timePeriod ?? null,
    sourceLabel: 'Källa: Riksantikvarieämbetet, Fornsök',
    sourceUrl: monument.fornsokUrl,
  };
}
```

**Varför det är viktigt:** vi hittar inte på fakta om en enskild plats. Berättelsen handlar om typen i allmänhet, och allt om just den här platsen kommer från RAÄ med källa. Inga texter skapas av AI när appen körs.

Kortet visar allt i läsordning: berättelse, *Visste du?*, tidsperiod, foton och sist en utfällbar originaltext:

[`src/components/MonumentDetails.tsx` rad 83–100](../src/components/MonumentDetails.tsx#L83-L100)

```tsx
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          onPress={() => setIsExpanded((current) => !current)}
          style={styles.expander}
        >
          <Text style={[styles.strong, styles.expanderText]}>Originaltext från Riksantikvarieämbetet / K-samsök</Text>
          <MaterialCommunityIcons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={24} color={COLORS.ink} />
        </Pressable>
        {isExpanded && (
          <>
            {result?.source === 'fallback' && (
              <Text style={styles.muted}>Arkivet svarar inte just nu. Här är den korta texten som följer med appen.</Text>
            )}
            <Text style={styles.body} selectable>
              {authenticText}
            </Text>
          </>
```

- **Tidsperioden** hittas i texten med ett reguljärt uttryck som förstår å, ä och ö ([`src/services/api/ksamsok.ts` rad 44–49](../src/services/api/ksamsok.ts#L44-L49)).
- **Foton** visas alltid med fotograf och licens, till exempel CC BY 4.0 ([`src/components/MonumentDetails.tsx` rad 14–25](../src/components/MonumentDetails.tsx#L14-L25)).
- **Utan nät** visas den korta texten som följer med appen, och kortet säger det.

De flesta fornlämningar saknar foton. Fornborgen vid Ådran (Huddinge 73:1) har fyra och passar därför bäst i demot.

---

### G. Demoläget

Ingen kan gå runt i Huddinge under en presentation. Demoläget **ersätter sensorerna, inte spelet**: det hittar på position, steg och väder, och allt därefter är samma kod som i skogen.

```text
GPS ───────────┐
               ├──► player ──► samma regler ──► karta, XP, badges
Demoläge ──────┘
 (override)
```

#### Positionen byts vid källan

[`App.tsx` rad 63–67](../App.tsx#L63-L67)

```tsx
  const tracking = useLocationTracking({
    fallback: START_POSITION,
    isInPlayArea: isPlayable,
    override: demo.player,
  });
```

[`src/hooks/useLocationTracking.ts` rad 131–132](../src/hooks/useLocationTracking.ts#L131-L132)

```ts
  return useMemo(() => {
    if (override) return { player: override, source: 'simulated', status: 'simulated', requestPermission };
```

Det här är *dependency injection* i liten skala. Hooken får en position utifrån, och finns den så vinner den över GPS:en. Resten av appen kan inte se skillnad, förutom att statusen är `simulated` och skylten *DEMOLÄGE* visas.

#### Stegen räknas som riktiga

[`src/store/useGameProgress.ts` rad 127–130](../src/store/useGameProgress.ts#L127-L130)

```ts
      /** Steps from the pedometer since the last call. */
      addSteps: countSteps,
      /** Steps from demo mode. They count exactly like real ones. */
      addSimulatedSteps: countSteps,
```

Båda namnen pekar på samma funktion. Det finns alltså ingen särskild demoregel som skulle kunna ge fel resultat.

#### Styrspaken

[`src/utils/demoMovement.ts` rad 43–47](../src/utils/demoMovement.ts#L43-L47)

```ts
export function walk(from: LatLng, stick: StickVector, { speed, seconds, bearing }: WalkOptions): PlayerState {
  const heading = normalizeBearing(bearing + (Math.atan2(stick.x, stick.y) * 180) / Math.PI);
  const meters = WALK_SPEED_MPS[speed] * Math.min(1, Math.hypot(stick.x, stick.y)) * seconds;
  return { ...pointInDirection(from, heading, meters), heading };
}
```

**Vad den gör:** gör om tummens läge till en kompassriktning och en sträcka. `bearing` är kartans vridning, så uppåt på spaken är alltid uppåt på skärmen. Farten är 1,5 m/s i *Gå* och 8 m/s i *Snabb*.

[`src/hooks/useDemoMode.ts` rad 120–136](../src/hooks/useDemoMode.ts#L120-L136)

```ts
    const timer = setInterval(() => {
      const now = Date.now();
      const seconds = Math.min(MAX_TICK_S, (now - last) / 1000);
      last = now;
      const from = position.current;
      if (!from) return;
      const wanted = walk(from, stick.current, { speed, seconds, bearing: camera.current?.bearing ?? 0 });
      // Along the border the player slides instead of stopping.
      const next = { ...clampToAreas(wanted, playArea), heading: wanted.heading };
      place(next);
      setHasMoved(true);

      strideRest.current += haversineDistance(from, next);
      const steps = Math.floor(strideRest.current / STEP_LENGTH_M);
      if (steps === 0) return;
      strideRest.current -= steps * STEP_LENGTH_M;
      actions.addSimulatedSteps(steps);
```

Tio gånger i sekunden flyttas spelaren. Sträckan görs om till steg, ett per 0,75 meter, och resten sparas till nästa gång så att inget försvinner i avrundningen. `clampToAreas` håller spelaren inom Huddinge.

#### Hoppa nära fornlämning

Knappen letar upp den närmaste oupptäckta fornlämningen som är *utom räckhåll* och ställer spelaren 22 meter bort, på land ([`src/hooks/useDemoMode.ts` rad 158–165](../src/hooks/useDemoMode.ts#L158-L165)). Det är inom gränsen på 50 meter, så märket lyser direkt.

#### Vädret

[`App.tsx` rad 105–106](../App.tsx#L105-L106)

```tsx
  const realWeather = weather && weather.source !== 'fallback' ? weather.data.category : null;
  const gameWeather = (demo.isActive && demo.weather) || realWeather;
```

Väder som väljs i demoläget räknas i spelet, så *Väderbiten* går att visa. Provar man ett väder *utanför* demoläget syns det bara på kartan. Annars vore badgen lätt att fuska till sig.

#### Nollställ

[`src/hooks/useDemoMode.ts` rad 167–175](../src/hooks/useDemoMode.ts#L167-L175)

```ts
  const reset = useCallback(async () => {
    steer({ x: 0, y: 0 });
    strideRest.current = 0;
    place({ ...START_POSITION, heading: null });
    setHasMoved(false);
    setWeather(null);
    focus(START_POSITION, JUMP_ZOOM);
    await actions.resetProgress();
  }, [actions, focus, place, steer]);
```

Startpunkten räknas inte som besökt förrän spelaren har rört sig (`hasMoved`). Därför börjar en presentation på noll XP.

---

### H. Testning och verifiering

#### Enhetstester: 231 av 231 godkända

| Område | Testfiler | Antal |
| --- | --- | ---: |
| Data och API:er | `monuments`, `repository`, `weatherAndFirepits`, `osmGeometry`, `naturvardsverket` | 79 |
| Geometri och karta | `coordinates`, `mapVisibility`, `mapProjection`, `mapEngine`, `weatherEffects` | 50 |
| Spelregler | `progression`, `useGameProgress`, `exploration` | 42 |
| Skärmar | `App`, `panels` | 31 |
| Demoläge | `useDemoMode`, `demoPanel` | 29 |
| **Summa** | **17 filer** | **231** |

- **Testerna rör aldrig nätet.** API-svaren är inspelade från de riktiga tjänsterna, och ett anrop som inte är förberett misslyckas direkt ([`jest.setup.ts` rad 22](../jest.setup.ts#L22)).
- **Hela appen testas ihop.** Det här testet går samma väg som er demo:

[`src/__tests__/App.test.tsx` rad 259–278](../src/__tests__/App.test.tsx#L259-L278)

```tsx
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
```

#### Övriga kontroller

| Kontroll | Resultat 2026-12-21 |
| --- | --- |
| `npm run typecheck` (strikt TypeScript) | Inga fel |
| `npm test` | 231 av 231 |
| `npx expo-doctor` | 20 av 20 |
| `npx expo export` för Android och iOS | Båda byggs |
| Expo Go i Android-emulator | Alla steg i demomanuset i PowerPoint-guiden har körts, med riktiga svar från SMHI och K-samsök |

#### Det här är inte testat

Säg det rakt ut om någon frågar. Det ger mer förtroende än att låtsas.

- **iPhone.** För iOS har vi kontrollerat att appen byggs och att den delade koden klarar enhetstesterna. Den har inte körts på en fysisk iPhone.
- **Fysisk Android-telefon.** Allt är kört i en emulator.
- **Riktiga sensorer.** Stegräknare, kompass och vibration finns inte på riktigt i en emulator. Logiken är enhetstestad.
- **`--tunnel`.** Emulatorn använde en lokal anslutning.

Provkör därför på era egna telefoner före presentationen, och stryk punkterna ovan när ni har gjort det.

---

## 4. Fuskblad: frågor och svar

**1. Varför använde ni inte Mapbox eller MapLibre?**
De har egen native-kod som måste kompileras in i appen, och Expo Go har en fast uppsättning native-moduler. En WebView med WebGL finns däremot redan där. Vi fick dessutom full kontroll över blandningen av pergament och 3D, som hade krävt egna shaders ändå.

**2. Varför inte `expo-gl` i stället för en WebView?**
Det hade gått att rita med. Men motorn använder också webbläsarens 2D-canvas för att rita texturer, HTML för skarpa namnskyltar och pekhändelser för gester. I en WebView får vi allt det färdigt och kan felsöka motorn som en vanlig webbsida. Priset är att allt måste skickas som meddelanden.

**3. Vad händer utan internet?**
Kartmotorn, typsnittet och all kartdata följer med appen. Varje källa går från färsk cache till API, till gammal cache och till medföljande data. Utan nät saknas nytt väder, foton och de långa originaltexterna. I Expo Go behöver telefonen nå datorn för att ladda själva appkoden, så det är först när appen är laddad som den klarar sig utan nät.

**4. Hur hanterar ni olika koordinatsystem?**
Allt blir WGS84 innan det lämnar API-lagret. Naturvårdsverkets data är i SWEREF 99 TM och räknas om med Lantmäteriets formler. Vi har jämfört med PROJ i fem punkter. I 3D-scenen använder vi meter från Huddinges mitt, med ett fel under 0,2 %.

**5. Vilket API var svårast?**
RAÄ:s WFS var avstängd, så vi hittade samma register i K-samsök. Naturvårdsverket ignorerar vissa filter och har fel arealer. Overpass kan svara 200 med en felsida i HTML. Lärdomen är att alltid validera innehållet, inte bara statuskoden.

**6. Hur får ni 769 fornlämningar att flyta?**
Vi ritar bara det som syns. Under zoom 14,2 ritas inga alls, därefter högst 140 i synfältet. Lika objekt ritas med instansiering, och upplösningen sänks om telefonen inte hinner med. Vi har mätt 60 bilder per sekund i en emulator med datorns grafikkort, men inte på en fysisk telefon.

**7. Vad händer med användarens position?**
Den stannar i telefonen. Det finns inget konto och ingen server. Till och med vädret hämtas för en fast punkt i Huddinge, inte för användarens plats ([`src/services/dataRepository.ts` rad 188–194](../src/services/dataRepository.ts#L188-L194)). Det som går ut är vanliga anrop till öppna API:er. När ett kort öppnas ser K-samsök vilken fornlämning som efterfrågas.

**8. Går det att fuska?**
Ja, demoläget är byggt för att visa allt utan att gå. Spelet är för en person och sparas lokalt, så det finns ingen topplista att fuska på. Med en topplista skulle vi behöva en server som kontrollerar händelserna.

**9. Kan appen utökas till fler kommuner?**
Ja, men det kräver arbete. Kommunkod, namn, gränsruta och led-id:n ligger samlade i `src/constants/huddinge.ts`, och skript hämtar ny reservdata. Några saker är skrivna för just Huddinge, till exempel OSM-frågan efter leder. För hela Sverige skulle kartan behöva delas upp i rutor som laddas vid behov, eftersom allt skickas till motorn på en gång i dag.

**10. Hur vet ni att koden fungerar?**
231 enhetstester körs utan nät mot inspelade svar från de riktiga API:erna. De testar samma synlighetsregler som körs i kartmotorn. Vi har också kört hela flödet i Expo Go på en Android-emulator. Det vi inte har testat är en fysisk iPhone.

**11. Vad skulle ni göra annorlunda eller härnäst?**
Först tester på fysiska telefoner och med riktiga barn. Sedan riktiga höjddata från Lantmäteriet i stället för påhittade kullar, och stegräkning när appen är stängd.

---

## 5. Ordlista

| Ord | Betydelse |
| --- | --- |
| **AsyncStorage** | Enkel nyckel–värde-lagring på telefonen |
| **Culling** | Att välja bort det som inte syns innan man ritar |
| **Fog of war** | Spelterm för okänd mark som är dold tills man varit där |
| **Fornborg** | Förhistorisk borg på ett berg, ofta med stenmur |
| **Hook** | React-funktion som ger en komponent tillstånd eller data |
| **Instansiering** | Att rita samma modell på många platser i ett enda anrop |
| **K-samsök** | Riksantikvarieämbetets öppna API för kulturarvsdata |
| **Overpass** | Söktjänst för OpenStreetMap |
| **Ren funktion** | Ger alltid samma svar för samma indata och ändrar inget annat |
| **Shader** | Litet program som körs på grafikkortet för varje punkt eller pixel |
| **SWEREF 99 TM** | Sveriges officiella kartprojektion, i meter |
| **TTL** | *Time to live*, hur länge cachad data räknas som färsk |
| **WebView** | En webbsida inuti en app |
| **WGS84** | Latitud och longitud, det som GPS använder |
| **WKT** | *Well-known text*, geometri skriven som text |
