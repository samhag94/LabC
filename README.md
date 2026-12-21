# Huddinge Äventyrskarta

En äventyrskarta över Huddinge kommun för iOS och Android, byggd med Expo Go och TypeScript. Appen visar fornlämningar, naturreservat, leder, eldplatser och väder från öppna svenska datakällor.

Outforskad mark är en platt skattkarta på pergament. Där spelaren har varit reser sig landskapet i 3D med skog, sjöar och lägereldar. Vädret på kartan är det riktiga vädret från SMHI.

## Kör appen

1. Installera [Expo Go](https://expo.dev/go) (SDK 58) på telefonen.
2. Kör `npm install` och sedan `npm start`.
3. Skanna QR-koden med kameran (iOS) eller i Expo Go (Android). Telefonen och datorn ska vara på samma nätverk; annars fungerar `npx expo start --tunnel`.

## Kommandon

| Kommando | Vad det gör |
| --- | --- |
| `npm start` | Startar utvecklingsservern |
| `npm test` | Kör enhetstesterna, helt utan nätverk |
| `npm run typecheck` | Kontrollerar typerna |
| `npm run build:map` | Bygger om kartmotorn, se nedan |
| `npm run fetch-fallback` | Hämtar ny medföljande data från källorna |
| `npm run discover-friluftsliv` | Letar upp vilka leder som finns i Huddinge |

## Så hänger koden ihop

```
App.tsx                      Kartskärmen
src/components/*             Karta, knappar, väderruta och kort
src/map/engine/*             Kartmotorn (three.js) som körs i en WebView
src/map/generated/*          Den färdigbyggda motorn, ändras inte för hand
src/types/mapBridge          Meddelandena mellan appen och kartmotorn
src/hooks/useMapData         Visar medföljande data direkt och byter till ny
src/services/dataRepository  Enda vägen in till data för skärmarna
src/services/cache           Färsk cache → API → gammal cache → medföljande data
src/services/api/*           En klient per datakälla
src/data/fallback/*          Riktig data som följer med appen
src/utils/mapProjection      WGS84 till meter i 3D-scenen, zoomnivåer
src/utils/mapVisibility      Reglerna för vad som syns när
src/utils/weatherEffects     Prognos till ljus, moln, regn och snö
src/utils/*                  Koordinater, WKT och berättelser om fornlämningar
src/constants/huddinge       Gränser, led-id:n och platser att hoppa till
src/types/geo                Gemensamma typer
```

All geometri är WGS84. Punkter skrivs `{ lat, lng }`, linjer och ytor `[lng, lat]` som i GeoJSON.

## Kartan

Kartan ritas med three.js i en WebView, eftersom det fungerar i Expo Go på både iOS och Android. three.js, typsnittet och all kod ligger i `src/map/generated/mapEngine.json` och följer med appen, så kartan fungerar utan nät. Kör `npm run build:map` när något i `src/map/engine` eller filerna den använder har ändrats. Ett test säger till om det glömts bort.

Appen och motorn delar samma TypeScript-filer för projektion och synlighet. Reglerna som testerna kontrollerar är alltså de som körs på kartan:

| Vad | Utforskad mark | Outforskad mark |
| --- | --- | --- |
| Leder | Stigar som följer terrängen | Streckat bläck |
| Eldplatser | Brinnande lägereldar i 3D | Emblem med en låga |
| Fornlämningar, inzoomat | `?`, eller landmärke i 3D när de är upptäckta | Samma |
| Fornlämningar, utzoomat | Visas inte | Visas inte |

Mark inom 80 m från en besökt plats blir utforskad. En fornlämning kan upptäckas inom 50 m och får då en gyllene ljuspelare. Fornlämningar visas från zoomnivå 14,2. Kullarna är påhittade, men sjöar, reservat, leder och kommungräns är riktiga.

`<FantasyMapView />` styrs helt av sina props:

| Prop | Innehåll |
| --- | --- |
| `world` | Allt som ritas, från `buildMapWorld()` |
| `player` | Position och riktning, eller `null` |
| `revealed` | Cirklar med utforskad mark |
| `discoveredMonumentIds` | Upptäckta fornlämningar |
| `weather`, `weatherOverride` | Riktigt väder och ett som kan ersätta det |
| `onPoiTapped`, `onMapTapped`, `onCameraChanged`, `onReady` | Vad användaren gör |

## Datakällor

| Data | Källa | Bra att veta |
| --- | --- | --- |
| Väder | SMHI, SNOW1gv1 | Molnighet anges i åttondelar |
| Naturreservat | Naturvårdsregistret v3 | SWEREF 99 TM. Arealen räknas ut från geometrin eftersom registrets värde ofta är fel eller 0 |
| Leder | OpenStreetMap via Overpass | Huddingeleden, Sörmlandsleden, Gömmarrundan med flera |
| Leder | Naturvårdsverket Friluftsliv v2 | Några korta leder i söder. SWEREF 99 TM. Kan inte söka på plats, så led-id:n är framtagna i förväg |
| Fornlämningar | Riksantikvarieämbetet via K-samsök | RAÄ:s egen WFS är avstängd |
| Texter och bilder | K-samsök | Ingen nyckel behövs i dag. Skulle det ändras: sätt `EXPO_PUBLIC_KSAMSOK_API_KEY` |
| Sjöar, kommungräns | OpenStreetMap via Overpass | Stränder som fortsätter utanför kartan stängs längs kartkanten |
| Eldplatser | OpenStreetMap via Overpass | © OpenStreetMaps bidragsgivare, [ODbL](https://www.openstreetmap.org/copyright). Naturvårdsverket har inga eldplatser i Huddinge |

Fotografens namn och licens följer med varje bild och ska visas tillsammans med den.
