# Huddinge Äventyrskarta

En äventyrskarta över Huddinge kommun för iOS och Android, byggd med Expo Go och TypeScript. Appen visar fornlämningar, naturreservat, leder, eldplatser och väder från öppna svenska datakällor.

Outforskad mark är en platt skattkarta på pergament. Där spelaren har varit reser sig landskapet i 3D med skog, sjöar och lägereldar. Vädret på kartan är det riktiga vädret från SMHI. Man får poäng för att gå, utforska och upptäcka, och allt samlas i en upptäcktsdagbok.

## Kör appen

1. Installera [Expo Go](https://expo.dev/go) (SDK 58) på telefonen, från App Store eller Google Play.
2. Kör på datorn:

   ```bash
   npm install
   npx expo start --tunnel --clear
   ```

   Första gången frågar Expo om `@expo/ngrok` får installeras. Svara ja.
3. Skanna QR-koden: med kameran på iPhone, inne i Expo Go på Android.

`--tunnel` gör att telefonen och datorn kan vara på olika nätverk, till exempel i en skola. På samma nätverk räcker `npm start`, som är snabbare.

## Visa appen med demoläget

I demoläget går det att visa allt utan att gå ut. Det påverkar bara position, steg och väder. Spelets regler är desamma som i skogen.

**En minut framför klassen**

| Tid | Gör så här | Det här syns |
| --- | --- | --- |
| Före | Tryck på tavlan till höger i panelen högst upp. Välj *Nollställ framsteg* längst ner och bekräfta. | Nivå 1, 0 XP och skattkartan |
| 0:00 | Välj *Snabb* och dra i styrspaken. | Pergamentet blir ett landskap i 3D, och stegen räknas |
| 0:15 | Öppna demopanelen, svep i väderraden till *Regn* och välj sedan *Hoppa nära fornlämning*. | Regnet faller, och ett gyllene `?` lyser bredvid spelaren |
| 0:25 | Tryck på `?` och sedan på *Upptäck fornlämning!* | XP, badgen *Väderbiten* och platsens historia från K-samsök |
| 0:40 | Stäng kortet. Prova *Snö* och *Åska* i demopanelen. | Hela kartan byter väder |
| 0:50 | Öppna dagboken uppe till höger. | Badges, fornlämningar och reservat |

**Bra att veta**

- Skylten *DEMOLÄGE* syns så länge positionen är påhittad, och säger till om även vädret är det.
- *Tryck på kartan för att teleportera* flyttar spelaren dit man trycker. Leder och reservatsskyltar räknas då som mark. Utanför Huddinge hamnar man på kommungränsen.
- Styrspaken göms medan ett kort eller demopanelen är öppen.
- Det som görs i demoläget sparas som vanligt. *Nollställ framsteg* raderar allt, även det som gjorts på riktigt.
- Stäng av demoläget med reglaget i panelen. Då gäller telefonens GPS och SMHI:s väder igen.

## Kommandon

| Kommando | Vad det gör |
| --- | --- |
| `npm start` | Startar utvecklingsservern |
| `npm test` | Kör enhetstesterna, helt utan nätverk |
| `npm run typecheck` | Kontrollerar typerna |
| `npx expo-doctor` | Kontrollerar att paketen passar ihop med Expo |
| `npm run build:map` | Bygger om kartmotorn, se nedan |
| `npm run fetch-fallback` | Hämtar ny medföljande data från källorna |
| `npm run discover-friluftsliv` | Letar upp vilka leder som finns i Huddinge |

## Så hänger koden ihop

```
App.tsx                      Kartskärmen
src/components/*             Karta, HUD, detaljkort, dagbok och firanden
src/map/engine/*             Kartmotorn (three.js) som körs i en WebView
src/map/generated/*          Den färdigbyggda motorn, ändras inte för hand
src/types/mapBridge          Meddelandena mellan appen och kartmotorn
src/hooks/useMapData         Visar medföljande data direkt och byter till ny
src/hooks/useLocationTracking GPS och kompass, med reservplats och plats för demoläge
src/hooks/usePedometer       Telefonens stegräknare
src/hooks/useDemoMode        Påhittad position, steg och väder i demoläget
src/hooks/useBackButton      Bakåtknappen på Android
src/store/progressState      Det sparade spelet och reglerna som ändrar det
src/store/useGameProgress    Sparar spelet i telefonen och kopplar det till React
src/services/dataRepository  Enda vägen in till data för skärmarna
src/services/cache           Färsk cache → API → gammal cache → medföljande data
src/services/api/*           En klient per datakälla
src/data/fallback/*          Riktig data som följer med appen
src/utils/mapProjection      WGS84 till meter i 3D-scenen, zoomnivåer
src/utils/mapVisibility      Reglerna för vad som syns när
src/utils/exploration        Rutnätet som räknar ut hur mycket som är utforskat
src/utils/demoMovement       Styrspakens rörelse och val av fornlämning i demoläget
src/utils/progression        XP, nivåer och badges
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
| `topInset`, `bottomInset`, `bottomLeftInset` | Plats som appens egna paneler tar |
| `onPoiTapped`, `onMapTapped`, `onCameraChanged`, `onReady` | Vad användaren gör |

Kameran följer med spelaren så länge hen är nära mitten av bilden. Den som panorerar bort får titta i fred, och följer igen med knappen *Visa var jag är*.

## Spelet

Allt sparas i telefonen, utan konto eller server. XP sparas aldrig, utan räknas ut från det som gjorts. Därför stämmer summan alltid med sina delar.

| Händelse | XP |
| --- | --- |
| Upptäcka en fornlämning, inom 50 m | 100, runsten och fornborg 150 |
| Ny ruta på kartan i Huddinge | 10 |
| Besöka ett nytt naturreservat | 150 |
| Besöka en ny eldplats, inom 50 m | 50 |
| 100 steg | 5 |
| Låsa upp en av 13 badges | 50–200 |

- **Nivåer:** nivå *n* börjar vid 50 · (n² − 1) XP. Det finns tio titlar, och den sista behålls sedan.
- **Utforskat:** kartan är indelad i rutor på 100 m. En ruta är utforskad när spelaren varit inom 80 m från dess mitt. Samma regel ger procenten för hela Huddinge och för varje reservat. Reservatet Tornberget ligger utanför kommungränsen och räknas bara för sig.
- **Platser:** en ny plats sparas när den är minst 25 m från alla tidigare. Startområdet visas i 3D men ger varken procent eller XP.
- **Väderbiten:** kräver riktigt väder. Väder som valts i demoläget räknas också. Förhandsvisat väder utanför demoläget och den medföljande prognosen räknas inte.
- **Utanför Huddinge, eller utan GPS:** kartan visar en startpunkt vid Gömmaren. Fornlämningen där går att upptäcka, men marken räknas inte som besökt.

Demoläget använder samma vägar som telefonens sensorer: `useLocationTracking({ override })` ersätter GPS:en, och `actions.addSimulatedSteps(antal)` lägger till steg. Startpunkten räknas inte som besökt förrän spelaren har flyttat sig, så att en visning kan börja på noll.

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
