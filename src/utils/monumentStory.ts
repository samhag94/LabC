/**
 * Family-friendly Swedish introductions to monument types.
 *
 * The texts describe the *type* in general and are written for this app. What
 * is known about one specific monument always comes from RAÄ and is kept apart
 * from the story, together with a link to the source.
 */
import type { Monument, MonumentHistory } from '../types/geo';

/** A general introduction to a kind of monument. */
export interface MonumentStory {
  /** Stable key, usable for choosing icons and 3D models. */
  kind: string;
  /** Emoji for lists and simple markers. */
  emoji: string;
  /** Child-friendly heading. */
  title: string;
  /** Answers "Vad är detta?". */
  whatIsThis: string;
  funFact: string;
}

/** Everything a monument card needs: story first, authentic text on demand. */
export interface MonumentCard {
  story: MonumentStory;
  /** Unedited RAÄ text, or the short description until history is loaded. */
  authenticText: string;
  timePeriod: string | null;
  sourceLabel: string;
  sourceUrl: string;
}

/** Matched in order against the lower-case type; specific kinds come first. */
const STORIES: [pattern: RegExp, story: MonumentStory][] = [
  [
    /fornlämningsliknande/,
    {
      kind: 'liknande',
      emoji: '❓',
      title: 'Ser gammalt ut – men är det det?',
      whatIsThis:
        'Den här platsen liknar en fornlämning, men arkeologer tror att den är något annat, till exempel något som naturen själv har format.',
      funFact: 'Inlandsisen flyttade enorma stenblock. Ibland hamnade de så att det ser ut som om någon byggt med dem!',
    },
  ],
  [
    /run(sten|ristning|inskrift)/,
    {
      kind: 'runsten',
      emoji: '🪨',
      title: 'Ett meddelande från vikingatiden',
      whatIsThis:
        'Här har någon huggit in runor i sten. Runor var vikingarnas bokstäver, och oftast ristades de för att minnas en släkting eller berätta att man byggt en bro.',
      funFact: 'Många runstenar var målade i starka färger, så de syntes på långt håll!',
    },
  ],
  [
    /hällristning|hällmålning|skålgrop/,
    {
      kind: 'hallristning',
      emoji: '🌀',
      title: 'Bilder huggna i berget',
      whatIsThis:
        'En hällristning är en bild eller en liten grop som människor knackat in i berget. De flesta i våra trakter är från bronsåldern, för ungefär 3 000 år sedan.',
      funFact:
        'De vanligaste ristningarna är små runda skålgropar. Ingen vet säkert vad de användes till – vad tror du?',
    },
  ],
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
  [
    /gravfält|grav- och boplats/,
    {
      kind: 'gravfalt',
      emoji: '⚱️',
      title: 'En kyrkogård från forntiden',
      whatIsThis:
        'På ett gravfält ligger många gamla gravar nära varandra. Ofta hörde det till en gård där samma släkt bodde i många generationer.',
      funFact: 'Små kullar och ringar av sten i gräset kan vara gravar från järnåldern. Titta, men flytta inga stenar!',
    },
  ],
  [
    /begravningsplats/,
    {
      kind: 'begravningsplats',
      emoji: '🕊️',
      title: 'En stilla plats att minnas',
      whatIsThis: 'Här har människor blivit begravda. Gå gärna försiktigt och visa hänsyn.',
      funFact: 'Alla begravdes inte vid kyrkan. Ibland fick en särskild plats i naturen bli begravningsplats.',
    },
  ],
  [
    /stensättning|flatmarksgrav|stenkrets/,
    {
      kind: 'stensattning',
      emoji: '⭕',
      title: 'En grav av stenar',
      whatIsThis:
        'En stensättning är en låg grav täckt av stenar, ofta i form av en cirkel. Sådana gravar byggdes under både bronsåldern och järnåldern.',
      funFact: 'Stensättningar kan vara svåra att upptäcka. Leta efter stenar som ligger ovanligt ordnat!',
    },
  ],
  [
    /skärvstenshög/,
    {
      kind: 'skarvstenshog',
      emoji: '🔥',
      title: 'Bronsålderns sophög',
      whatIsThis:
        'En skärvstenshög består av stenar som spruckit av eld. Man värmde stenar för att laga mat och kastade dem i en hög när de gått sönder.',
      funFact: 'I sådana högar hittar arkeologer ibland krukskärvor och djurben – ledtrådar till vad folk åt!',
    },
  ],
  [
    /^röse/,
    {
      kind: 'rose',
      emoji: '⛰️',
      title: 'Ett jätteröse av sten',
      whatIsThis:
        'Ett röse är en stor hög av stenar som lagts över en grav. Många byggdes under bronsåldern, gärna högt uppe med fin utsikt.',
      funFact: 'Där det nu är skog kan det ha varit hav! Många rösen låg så att de syntes från båtar.',
    },
  ],
  [
    /^hög$|storhög/,
    {
      kind: 'gravhog',
      emoji: '🟢',
      title: 'En hemlighetsfull kulle',
      whatIsThis:
        'Den här kullen är byggd av människor. Under en gravhög finns ofta en grav från järnåldern.',
      funFact: 'Ju större hög, desto viktigare person – det tror i alla fall många arkeologer.',
    },
  ],
  [
    /fyndplats/,
    {
      kind: 'fyndplats',
      emoji: '🔎',
      title: 'Här hittades något gammalt',
      whatIsThis:
        'På en fyndplats har någon hittat ett föremål från förr, till exempel ett verktyg av sten. Föremålet finns oftast inte kvar på platsen.',
      funFact: 'Hittar du själv något som verkar uråldrigt? Låt det ligga, ta en bild och berätta för ett museum!',
    },
  ],
  [
    /boplats|^härd|husgrund, förhistorisk/,
    {
      kind: 'boplats',
      emoji: '🏕️',
      title: 'Här bodde människor i forntiden',
      whatIsThis:
        'På en boplats har människor bott, lagat mat och tillverkat verktyg för mycket länge sedan. Det mesta som är kvar ligger gömt i marken.',
      funFact:
        'Under stenåldern var Huddinge en skärgård med öar. Boplatser som låg vid stranden ligger nu mitt i skogen!',
    },
  ],
  [
    /milstolpe|milsten|vägmärke/,
    {
      kind: 'milstolpe',
      emoji: '🪧',
      title: 'Forna tiders vägskylt',
      whatIsThis:
        'Vägmärken och milstolpar visade resande hur långt de hade kommit, på den tiden man åkte med häst och vagn.',
      funFact: 'En gammal svensk mil var längre än dagens: nästan 10,7 kilometer!',
    },
  ],
  [
    /gränsmärke/,
    {
      kind: 'gransmarke',
      emoji: '📍',
      title: 'Hit men inte längre',
      whatIsThis:
        'Ett gränsmärke visar var en gård, by eller socken slutade och nästa började. Ofta är det en sten eller ett litet röse.',
      funFact: 'Innan alla hade kartor var stenarna i skogen kartan!',
    },
  ],
  [
    /stridsvärn|skåre|värn|skans|militär/,
    {
      kind: 'varn',
      emoji: '🛡️',
      title: 'Ett gömställe för försvar',
      whatIsThis:
        'Här finns spår efter försvar eller jakt: diken, murar eller gropar där man kunde ta skydd och hålla utkik.',
      funFact: 'Under första världskriget byggdes en lång försvarslinje söder om Stockholm. Den kallas Korvlinjen!',
    },
  ],
  [
    /bytomt|gårdstomt|lägenhetsbebyggelse|husgrund|slott/,
    {
      kind: 'husgrund',
      emoji: '🏚️',
      title: 'Spår av ett gammalt hem',
      whatIsThis:
        'Här har det funnits hus. Idag syns kanske bara en stengrund, en källargrop eller resterna av en spis.',
      funFact: 'Leta efter syrener, krusbär och äppelträd i skogen – de avslöjar ofta en trädgård från förr!',
    },
  ],
  [
    /färdväg|^bro$|hamn/,
    {
      kind: 'fardvag',
      emoji: '🛤️',
      title: 'En väg från förr',
      whatIsThis:
        'Det här är en gammal väg eller plats där man tog sig fram. Fötter, hästar och vagnar har slitit ner spår som fortfarande syns.',
      funFact: 'Djupa rännor bredvid varandra kallas hålvägar. När ett spår blev för lerigt gick man bara bredvid!',
    },
  ],
  [
    /kolning|smide|industri|kvarn|brott|täkt|gruv|dammvall/,
    {
      kind: 'arbetsplats',
      emoji: '⚒️',
      title: 'En arbetsplats från förr',
      whatIsThis:
        'Här har människor arbetat, till exempel med att göra träkol, bryta sten, smida eller mala mjöl.',
      funFact: 'En kolmila fick inte börja brinna på riktigt, så kolaren vaktade den dygnet runt i flera veckor!',
    },
  ],
  [
    /åker|röjningsröse|hägnad|terrassering|skogsbruk/,
    {
      kind: 'odling',
      emoji: '🌾',
      title: 'Bondens spår i marken',
      whatIsThis: 'Här odlade människor förr i tiden. Stenar plockades bort från åkern och lades i högar eller rader.',
      funFact: 'Varenda sten i högen har någon burit dit för hand eller dragit med hjälp av djur!',
    },
  ],
  [
    /fartyg|båt/,
    {
      kind: 'vrak',
      emoji: '⛵',
      title: 'En båt från förr',
      whatIsThis: 'Här finns eller fanns resterna av en båt eller ett fartyg.',
      funFact: 'Östersjöns vatten är ovanligt snällt mot gamla träbåtar, eftersom skeppsmasken inte trivs i det.',
    },
  ],
  [
    /offerkast|tradition|källa|vårdkas|minnesmärke/,
    {
      kind: 'sagen',
      emoji: '✨',
      title: 'En plats med en berättelse',
      whatIsThis:
        'Den här platsen är speciell för att människor har berättat om den, samlats här eller velat minnas något.',
      funFact: 'Vid ett offerkast la man en sten eller kvist när man gick förbi, för att få tur på resan!',
    },
  ],
];

const DEFAULT_STORY: MonumentStory = {
  kind: 'lamning',
  emoji: '🗺️',
  title: 'Ett spår från förr',
  whatIsThis:
    'Här har arkeologer hittat spår av människor som levde före oss. Ibland syns det tydligt, ibland måste man leta.',
  funFact: 'I Sverige finns hundratusentals registrerade lämningar – kanske finns det en nära där du bor!',
};

/** Finds the story for a Swedish monument type; always returns something. */
export function getMonumentStory(type: string): MonumentStory {
  const normalized = type.trim().toLowerCase();
  return STORIES.find(([pattern]) => pattern.test(normalized))?.[1] ?? DEFAULT_STORY;
}

/** Combines the general story with the authentic text about one monument. */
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
