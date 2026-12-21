# PowerPoint-guide: Huddinge Äventyrskarta

Allt ni behöver för att bygga presentationen: 13 slides med text att klistra in, bildtips, talmanus och ett provkört demomanus. Teknisk fördjupning finns i [TEKNISK_ARKITEKTUR_RAPPORT.md](TEKNISK_ARKITEKTUR_RAPPORT.md).

## Så använder ni guiden

1. Skapa 13 tomma slides och klistra in rubrik och punkter från varje avsnitt.
2. Lägg till bilden eller koden från *Visuellt tips*. Ta egna skärmbilder i demoläget, eller använd dem som finns i HTML-versionen av rapporten.
3. Klistra in talmanuset i anteckningsfältet, och skriv sedan om det med era egna ord.
4. Öva demot minst två gånger på telefonen ni ska använda.

**Tidsplan:** cirka 7 minuter slides, 90 sekunder demo och sedan frågor. Behöver ni korta, slå ihop slide 2 och 3 och hoppa över slide 7.

**Utseende:** använd appens egna färger så hänger allt ihop. Pergament `#F8EFD6`, skogsgrönt `#2F5D3A`, guld och mörkbrun text. En rubrik i äldre stil, till exempel *IM Fell English* som appen själv använder på kartan, och ett enkelt typsnitt för resten.

## Arbetsfördelning

| | Person A: upplevelsen | Person B: tekniken |
| --- | --- | --- |
| **Slides** | 1, 2, 3, 8, 9, 11 och demot | 4, 5, 6, 7, 10, 13 |
| **Ansvar** | Produkt, UX, 3D-karta, berättelser | Arkitektur, API:er, geodata, spelmotor, tester |
| **Under demot** | Styr telefonen | Berättar vad som händer |
| **Läs på extra** | Avsnitt B, C, F och G i rapporten | Avsnitt A, D, E och H i rapporten |

Båda bör kunna svara på varför ni valde WebView och three.js. Det är den mest troliga frågan.

---

## 13 färdiga slides

### Slide 1: Huddinge Äventyrskarta

**Talare:** Person A

**Slide-punkter**

- Utforska Huddinge som en levande skattkarta
- 769 riktiga fornlämningar att upptäcka
- iPhone och Android, direkt i Expo Go
- [Era namn]

**Visuellt tips:** en stor skärmbild där grönt 3D-landskap möter pergamentet. Låt den fylla halva sliden.

**Talmanus (cirka 20 s)**

> Hej! Vi har byggt Huddinge Äventyrskarta. Tänk er en gammal skattkarta över Huddinge, där skogen växer upp i 3D precis där ni har gått. På vägen hittar ni riktiga fornlämningar. Vi börjar med idén, sedan tekniken, och så visar vi appen på riktigt.

### Slide 2: Historien ligger gömd i skogen

**Talare:** Person A

**Slide-punkter**

- Fornborgar, gravfält och runor, ofta utan skylt
- Registertexterna är skrivna för arkeologer
- Barn behöver ett mål för promenaden
- **Vår idé:** gör utflykten till ett äventyr

**Visuellt tips:** två rutor bredvid varandra. Till vänster den torra originaltexten *"Fornborg, 70-80 m l (NNÖ-SSV) och 50 m br …"*, till höger appens rubrik *"En borg på berget"* från [`src/utils/monumentStory.ts` rad 69–79](../src/utils/monumentStory.ts#L69-L79).

**Talmanus (cirka 30 s)**

> I Huddinge finns 769 registrerade lämningar, men de flesta går rakt förbi dem. Informationen finns, men den är skriven av arkeologer för arkeologer. Samtidigt vet alla föräldrar att "ska vi gå en promenad?" sällan får jubel. Vi ville lösa båda sakerna på en gång, för barn, ungdomar och vuxna.

### Slide 3: Gå, upptäck, väx

**Talare:** Person A

**Slide-punkter**

- **Gå:** pergament blir 3D inom 80 meter
- **Upptäck:** var inom 50 meter och tryck på `?`
- **Väx:** XP, 10 titlar och 13 badges
- **Lär:** en berättelse om varje plats

**Visuellt tips:** rita loopen som en cirkel med fyra ikoner och pilar. Vill ni visa kod räcker de tre konstanterna i [`src/utils/mapVisibility.ts` rad 10–17](../src/utils/mapVisibility.ts#L10-L17).

**Talmanus (cirka 30 s)**

> Allt bygger på en enkel loop. Man går, och kartan runt en blir 3D. Man ser ett frågetecken och måste ta sig dit på riktigt, inom 50 meter. Då får man poäng, kanske en badge och en berättelse om platsen. Sedan syns nästa frågetecken, och man vill gå lite till.

### Slide 4: Varför en egen kartmotor?

**Talare:** Person B

**Slide-punkter**

- **Krav:** ska köras i vanliga Expo Go
- Mapbox och MapLibre kräver ett eget appbygge
- WebView finns i Expo Go och kan köra WebGL
- **Valet:** egen motor i three.js, helt medföljande

**Visuellt tips:** en tabell med tre rader (Mapbox/MapLibre, vanlig karta, vår motor) och två kolumner: *Expo Go?* och *3D och dimma?*. Kodreferens: [`src/components/FantasyMapView.tsx` rad 75–76](../src/components/FantasyMapView.tsx#L75-L76).

**Talmanus (cirka 40 s)**

> Det här var vårt viktigaste teknikval. Appen skulle gå att starta med en QR-kod i Expo Go. Men Expo Go har en fast uppsättning native-moduler, så de stora 3D-kartorna går inte att ladda där. En WebView finns däremot, och den kan rita 3D med WebGL. Därför skrev vi en egen motor i three.js. Hela motorn följer med appen, cirka 700 kilobyte, så kartan behöver ingen kartserver.

### Slide 5: Fyra lager med tydliga ansvar

**Talare:** Person B

**Slide-punkter**

- **Presentation:** karta, HUD, dagbok
- **Spel och sensorer:** GPS, steg, XP
- **Kartmotor:** three.js bakom en typad brygga
- **Data:** cache, API-klienter, reservdata

**Visuellt tips:** arkitekturdiagrammet från avsnitt 2 i rapporten. Vill ni visa bryggan passar de första raderna i [`src/types/mapBridge.ts` rad 68–72](../src/types/mapBridge.ts#L68-L72).

**Talmanus (cirka 35 s)**

> Koden är delad i fyra lager. Överst det man ser. Sedan spelets regler och telefonens sensorer. Kartmotorn är ett eget lager som bara ritar det den får, och längst ner hämtas data. Appen och kartan pratar med varandra genom meddelanden, och båda sidor delar samma typer. Tack vare uppdelningen kunde vi lägga till demoläget utan att röra spelreglerna.

### Slide 6: Öppna data är sällan perfekta

**Talare:** Person B

**Slide-punkter**

- **RAÄ:** tjänsten avstängd, samma data via K-samsök
- **Naturvårdsverket:** fel arealer, vi räknar själva
- **Overpass:** svarar 200 med en felsida
- **Nät borta:** cache och medföljande data tar över

**Visuellt tips:** fyra kort med källa, problem och lösning. Eller den här koden, som visar hela reservkedjan:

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

**Talmanus (cirka 40 s)**

> Vi använder fyra öppna datatjänster, och alla hade någon fälla. Riksantikvarieämbetets karttjänst var avstängd, men vi hittade samma register på ett annat ställe. Naturvårdsverket angav att Gömmaren är 2 546 hektar, fast ytan på kartan är 758, så vi räknar själva. Och Overpass kan säga att allt gick bra och ändå skicka en felsida. Därför kontrollerar vi alltid innehållet, och appen har alltid reservdata.

### Slide 7: Från svenska meter till GPS

**Talare:** Person B

**Slide-punkter**

- Myndigheter: SWEREF 99 TM, i meter
- GPS: WGS84, i grader
- Lantmäteriets formler, cirka 30 rader kod
- Kontrollerat mot PROJ i fem punkter

**Visuellt tips:** en pil från `664255, 6570263` till `59.2394° N, 17.8796° E`. Punkten finns i testet [`src/__tests__/coordinates.test.ts` rad 21–34](../src/__tests__/coordinates.test.ts#L21-L34), och koden i [`src/utils/coordinates.ts` rad 164–194](../src/utils/coordinates.ts#L164-L194).

**Talmanus (cirka 30 s)**

> Svenska myndigheter mäter i meter på en platt karta, medan GPS:en använder latitud och longitud på en rund jord. Blandar man ihop dem hamnar reservaten fel. Vi skrev omräkningen själva med Lantmäteriets formler och jämförde med PROJ, som är standardprogrammet för detta. Resultaten stämmer på sju decimaler.

### Slide 8: Pergament som blir skog

**Talare:** Person A

**Slide-punkter**

- En enda yta, inte två kartor
- Mask 0 = platt papper, mask 1 = 3D
- Dimman lagras som en textur på grafikkortet
- Leder och eldplatser syns alltid

**Visuellt tips:** före- och efterbild från demoläget. Under bilden, raderna som gör jobbet:

[`src/map/engine/shared.ts` rad 81–83](../src/map/engine/shared.ts#L81-L83)

```ts
float groundAt(vec2 p) {
  return revealMask(p) * uExag * (PLATEAU + texture2D(uHeight, landUv(p)).r);
}
```

**Talmanus (cirka 40 s)**

> Man kan tro att vi byter mellan två kartor, men det är en och samma yta. Varje punkt har ett värde mellan noll och ett. Där ingen har gått är det noll, och då blir höjden noll: platt papper. När man går dit ökar värdet och marken reser sig. Stigar, träd och eldar använder samma höjd, så allt följer med upp. Leder och eldplatser syns alltid, så att man kan planera sin tur.

### Slide 9: Väder i 3D och jämn rörelse

**Talare:** Person A

**Slide-punkter**

- SMHI:s 27 symboler blir 8 sorters 3D-väder
- Bara det som syns ritas, högst 140 fornlämningar
- Upplösningen sänks om telefonen inte hinner med
- 60 bilder/s i emulator, telefon återstår att mäta

**Visuellt tips:** tre skärmbilder i rad: regn, åska och snö. Kodreferenser: [`src/utils/weatherEffects.ts` rad 72–75](../src/utils/weatherEffects.ts#L72-L75) och [`src/map/engine/markers.ts` rad 119–127](../src/map/engine/markers.ts#L119-L127).

**Talmanus (cirka 35 s)**

> Vädret på kartan är det riktiga vädret från SMHI. Regnar det ute så regnar det i appen, och varje droppe har en plats i 3D-världen. För att det ska flyta ritar vi bara det som syns, och sänker upplösningen om telefonen inte hinner med. I emulatorn fick vi 60 bilder per sekund, men vi har inte mätt på en riktig telefon än.

### Slide 10: Ett spel som alltid räknar rätt

**Talare:** Person B

**Slide-punkter**

- Kartan är delad i rutor på 100 × 100 meter
- Huddinge har 14 036 rutor att utforska
- XP sparas aldrig, det räknas alltid ut
- Allt stannar i telefonen, utan konto

**Visuellt tips:** nivåkurvan som ett enkelt diagram (0, 150, 400, 750, 1 200 XP) bredvid koden:

[`src/utils/progression.ts` rad 80–83](../src/utils/progression.ts#L80-L83)

```ts
/** Total XP where a level starts: 0, 150, 400, 750, 1 200 … */
export function xpForLevel(level: number): number {
  return 50 * (level * level - 1);
}
```

**Talmanus (cirka 35 s)**

> Hur mäter man hur mycket av Huddinge någon har utforskat? Vi delade kartan i rutor på hundra meter och räknar vilka man har besökt. Samma funktion fungerar för hela kommunen och för varje reservat. Poängen sparas aldrig som en siffra. Vi sparar det man har gjort och räknar ut poängen varje gång, så den kan aldrig bli fel eller räknas dubbelt.

### Slide 11: Historia som barn vill läsa

**Talare:** Person A

**Slide-punkter**

- 21 egna berättelser, en för varje typ av plats
- *Vad är det här?* och *Visste du?*
- Riktiga foton med fotograf och licens
- Originaltexten finns kvar, ett tryck bort

**Visuellt tips:** skärmbild av fornborgens kort med berättelse och foto. Behåll raden med fotografens namn och licens. Kodreferens: [`src/utils/monumentStory.ts` rad 283–297](../src/utils/monumentStory.ts#L283-L297).

**Talmanus (cirka 30 s)**

> När man upptäcker en plats möts man av en berättelse, inte av registertext. Den förklarar vad en fornborg är och bjuder på något roligt att berätta vidare. Under den finns bilder från arkivet och den riktiga originaltexten. Vi håller isär dem med flit: berättelsen är vår, fakta om platsen är Riksantikvarieämbetets.

### Slide 12: Live-demo

**Talare:** Person A styr, Person B berättar

**Slide-punkter**

- Från pergament till 3D
- Åska, snö och regn
- En fornborg att upptäcka
- Dagbok och badges

**Visuellt tips:** visa bara rubriken och telefonens skärm bredvid. Ha en inspelad reservvideo på nästa, dolda slide.

**Talmanus (cirka 90 s)**

> Följ demomanuset längre ner. Person B börjar: "Skylten *DEMOLÄGE* visar att platsen är påhittad. Allt annat är samma regler som när man går i skogen."

### Slide 13: Testat, lärt och nästa steg

**Talare:** Person B, Person A avslutar

**Slide-punkter**

- 231 tester, helt utan nätverk
- Hela flödet kört i Expo Go på Android-emulator
- Inte testat på fysisk iPhone än
- **Nästa steg:** riktiga höjddata och test med barn

**Visuellt tips:** en skärmbild av terminalen med `231 passed`, och en checklista där iPhone-raden är tom. Kodreferens: [`src/__tests__/App.test.tsx` rad 259–278](../src/__tests__/App.test.tsx#L259-L278).

**Talmanus (cirka 35 s)**

> **B:** Vi har 231 automatiska tester som körs utan nät, mot inspelade svar från de riktiga tjänsterna. Ett av dem går samma väg som demot ni just såg. Hela flödet är kört på en Android-emulator, men inte på en fysisk iPhone, och det vill vi vara öppna med.
>
> **A:** Nästa steg är riktiga höjddata och att låta barn testa. Tack för att ni lyssnade! Vilken plats i Huddinge vill ni upptäcka först?

*Har ni hunnit testa på en iPhone eller Android-telefon innan? Uppdatera slide 9 och 13 och manuset.*

---

## Live-demo: 90 sekunder, steg för steg

Alla knappar nedan heter precis så i appen. Stegen är provkörda i Expo Go på en Android-emulator den 21 december 2026.

### Före scen

1. Starta servern på datorn och skanna QR-koden:

   ```bash
   npx expo start --tunnel --clear
   ```

   `--tunnel` behövs om telefonen och datorn är på olika nätverk, vilket är vanligt på skolnät. Första gången frågar Expo om `@expo/ngrok` får installeras. Svara ja.
2. Vänta tills kartan syns. Tryck på knappen **Demoläge** (tavlan till höger i panelen högst upp).
3. **Värm upp:** hoppa till **Fornborgen vid Ådran**, tryck på `?` och upptäck den. Då sparas originaltexten i telefonen. Den ligger kvar även efter nollställningen.
4. Öppna demopanelen igen, bläddra längst ner och tryck **Nollställ framsteg**. Bekräfta med **Nollställ**. Nu står det nivå 1 och 0 XP, och panelen stängs.
5. Välj **Snabb** ovanför styrspaken.
6. Tryck på **−** fyra gånger så att demot börjar med pergamentkartan. På små skärmar saknas knappen, nyp då i stället.
7. Stäng av notiser, höj ljusstyrkan och ladda telefonen. **Låt demoläget vara på.** Annars gäller telefonens riktiga plats.

> **Obs!** *Nollställ framsteg* raderar allt på telefonen, även det ni har gjort på riktigt.

### På scen

| Tid | Gör så här | Det här syns | Säg |
| --- | --- | --- | --- |
| 0:00 | Visa den utzoomade kartan. Panorera lite. | Pergament, streckade leder och små eldar | "Så här ser Huddinge ut innan man har varit någonstans. Leder och eldplatser syns alltid." |
| 0:10 | Dra styrspaken kort uppåt och släpp. | *Nytt naturreservat: Gömmaren*, badgen *Skogsvän* och nivå 2 | "Första steget i ett nytt reservat ger poäng direkt." |
| 0:18 | **Demoläge** → raden *Hoppa till* → svep till **Fornborgen vid Ådran**. | En liten grön ö i pergamentet, och två `?` | "Vi hoppar till en plats där ingen har varit." |
| 0:28 | Dra styrspaken rakt uppåt i 10 sekunder. | Efter cirka 3 sekunder växer marken. Stegen tickar förbi 100 | "Där vi går reser sig landskapet." |
| 0:40 | **Demoläge** → svep i *Väder på kartan* → **Åska**, sedan **Snö**, sist **Regn**. | Blixt, frost och regn över kartan | "Vädret kommer annars från SMHI. Nu väljer vi själva." |
| 0:52 | Tryck **Hoppa nära fornlämning**. | Kameran zoomar in. Två guldmärken pulserar | "Guld betyder att vi är nära nog." |
| 0:57 | Tryck på `?` **till höger om figuren**, sedan **Upptäck fornlämning! (+150 XP)**. | Firanden i rad: XP, *Första fyndet*, *Borgerövrare*, *Väderbiten*, *Skogsspanare* | "En fornborg! Och *Väderbiten*, för att vi hittade den i regn." |
| 1:05 | Bläddra i kortet. Tryck på **Originaltext från Riksantikvarieämbetet / K-samsök**. | *En borg på berget*, foton med licens och originaltexten | "Först för barnen, sedan för den som vill veta allt." |
| 1:18 | Stäng kortet. Öppna dagboken uppe till höger. | Nivå 3, cirka 665 XP, 4 av 13 badges | "Här samlas allt man har gjort." |
| 1:25 | Fliken **Reservat & eldplatser**. | 13 reservat med egna procent | "13 reservat, var och en med sin egen procent. Vem blir först till hundra?" |

### Tre saker som är lätta att missa

- **Gå inte från startpunkten och vänta på 3D.** Där är marken redan grön i 380 meters radie, så det tar nästan 40 sekunder i *Snabb* att nå pergamentet. Det korta draget och hoppet löser det.
- **Gå i minst 8 sekunder från fornborgen.** Hoppknappen väljer närmaste fornlämning som är *utom räckhåll*. Är ni för nära hoppar den någon annanstans. Efter 10 sekunder rakt uppåt landar den vid fornborgen.
- **Välj regnet sist.** Snö och åska ger också *Väderbiten*, men om *Live (SMHI)* är valt beror det på vädret ute.

### Om något går fel

| Problem | Gör så här |
| --- | --- |
| Tunneln fungerar inte | Dela internet från en telefon, anslut båda enheterna och kör `npm start` |
| Fel fornlämning | Det gör inget. Alla ger XP, *Första fyndet* och *Väderbiten*, men sällan foton |
| Inga foton | Nätet är nere. Säg att appen då visar sin egen sparade text |
| Styrspaken är borta | Den göms när ett kort eller demopanelen är öppen. Stäng det |
| Kartan är vriden | Tryck på kompassen uppe till höger |
| Appen svarar inte | Visa reservvideon. Spela in den i förväg med telefonens skärminspelning |

---

## Checklista dagen innan

- [ ] Demot kört två gånger på rätt telefon
- [ ] Reservvideo inspelad
- [ ] Skärmspegling eller kabel testad i salen
- [ ] Slide 9 och 13 uppdaterade med vad ni har testat
- [ ] Båda har läst [fuskbladet med frågor och svar](TEKNISK_ARKITEKTUR_RAPPORT.md#4-fuskblad-frågor-och-svar)
- [ ] Tiden mätt: slides, demo och frågor
