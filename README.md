# Huddinge Äventyrskarta

En äventyrskarta över Huddinge kommun för iOS och Android, byggd med Expo Go och TypeScript. Appen visar fornlämningar, naturreservat, leder, eldplatser och väder från öppna svenska datakällor.

Just nu finns grunden: datalagret och en statusskärm. Kartan kommer i nästa steg.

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
| `npm run fetch-fallback` | Hämtar ny medföljande data från källorna |
| `npm run discover-friluftsliv` | Letar upp vilka leder som finns i Huddinge |

## Så hänger koden ihop

```
App.tsx                      Statusskärm
src/services/dataRepository  Enda vägen in till data för skärmarna
src/services/cache           Färsk cache → API → gammal cache → medföljande data
src/services/api/*           En klient per datakälla
src/data/fallback/*          Riktig data som följer med appen
src/utils/*                  Koordinater, WKT och berättelser om fornlämningar
src/constants/huddinge       Gränser, led-id:n och platser att hoppa till
src/types/geo                Gemensamma typer
```

All geometri är WGS84. Punkter skrivs `{ lat, lng }`, linjer och ytor `[lng, lat]` som i GeoJSON.

## Datakällor

| Data | Källa | Bra att veta |
| --- | --- | --- |
| Väder | SMHI, SNOW1gv1 | Molnighet anges i åttondelar |
| Naturreservat | Naturvårdsregistret v3 | SWEREF 99 TM. Arealen räknas ut från geometrin eftersom registrets värde ofta är fel eller 0 |
| Leder | Naturvårdsverket Friluftsliv v2 | SWEREF 99 TM. Kan inte söka på plats, så led-id:n är framtagna i förväg |
| Fornlämningar | Riksantikvarieämbetet via K-samsök | RAÄ:s egen WFS är avstängd |
| Texter och bilder | K-samsök | Ingen nyckel behövs i dag. Skulle det ändras: sätt `EXPO_PUBLIC_KSAMSOK_API_KEY` |
| Eldplatser | OpenStreetMap via Overpass | © OpenStreetMaps bidragsgivare, [ODbL](https://www.openstreetmap.org/copyright). Naturvårdsverket har inga eldplatser i Huddinge |

Fotografens namn och licens följer med varje bild och ska visas tillsammans med den.
