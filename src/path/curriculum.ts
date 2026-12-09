import type { DoneEvent } from './events';

type T = { it: string; en: string };

export type Step =
  | { id: string; kind: 'song'; songId: string; hands: 'both' | 'L' | 'R'; mode: 'wait' | 'rhythm'; minSpeed?: number; minAcc: number; pedal?: number; speed?: number; reps?: number }
  | { id: string; kind: 'reading'; clefMode: 'treble' | 'bass' | 'both'; ledger: number; accidentals: boolean; anyOctave: boolean; minAcc: number }
  | { id: string; kind: 'theory'; what: 'intervals' | 'chords'; mode: 'recognize' | 'play' | 'ear'; all: boolean; inversions: boolean; minAcc: number }
  | { id: string; kind: 'keys'; all: boolean; minor: boolean; minAcc: number }
  | { id: string; kind: 'rhythm'; level: number; minAcc: number }
  | { id: string; kind: 'dictation'; level: number; minAcc: number }
  | { id: string; kind: 'sight'; level: number; hands: 'R' | 'L' | 'B'; mode: 'wait' | 'rhythm'; minAcc: number };

export interface Lesson { id: string; title: T; text: T; steps: Step[] }
export interface Unit { id: string; title: T; lessons: Lesson[] }

/** Song steps must be passed `reps` times (default 2); `speed` is where they start. */
const song = (id: string, songId: string, hands: 'both' | 'L' | 'R', mode: 'wait' | 'rhythm', minAcc: number, extra: { minSpeed?: number; pedal?: number; speed?: number; reps?: number } = {}): Step =>
  ({ id, kind: 'song', songId, hands, mode, minAcc, reps: 2, ...extra });

/** How many successful runs a step needs. */
export const stepReps = (s: Step) => (s.kind === 'song' ? s.reps ?? 2 : 1);
const reading = (id: string, clefMode: 'treble' | 'bass' | 'both', ledger: number, anyOctave: boolean, minAcc: number, accidentals = false): Step =>
  ({ id, kind: 'reading', clefMode, ledger, accidentals, anyOctave, minAcc });
const theory = (id: string, what: 'intervals' | 'chords', mode: 'recognize' | 'play' | 'ear', minAcc: number, all = false, inversions = false): Step =>
  ({ id, kind: 'theory', what, mode, all, inversions, minAcc });

export const CURRICULUM: Unit[] = [
  {
    id: 'u1',
    title: { it: 'Primi passi', en: 'First steps' },
    lessons: [
      {
        id: 'l1',
        title: { it: 'Le cinque dita in Do', en: 'Five fingers in C' },
        text: {
          it: 'Il Do è il tasto bianco subito a sinistra del gruppo di due tasti neri. Appoggia il pollice destro sul Do centrale e un dito per tasto fino al Sol: 1 2 3 4 5. La mano sinistra fa lo stesso un\'ottava sotto, partendo dal mignolo. Una mano alla volta, piano: la velocità non conta.',
          en: 'C is the white key just left of each group of two black keys. Put your right thumb on middle C and one finger per key up to G: 1 2 3 4 5. The left hand does the same an octave lower, starting with the little finger. One hand at a time, slowly: speed does not matter.',
        },
        steps: [song('l1a', 'ex-five-finger-c', 'R', 'wait', 0.8, { speed: 0.6, reps: 3 }), song('l1b', 'ex-five-finger-c', 'L', 'wait', 0.8, { speed: 0.6, reps: 3 })],
      },
      {
        id: 'l1t',
        title: { it: 'Mani a turno', en: 'Taking turns' },
        text: {
          it: 'Prima di suonare con due mani insieme, abituati a passare da una all\'altra: qui una mano suona mentre l\'altra riposa sui tasti, pronta.',
          en: 'Before playing with both hands together, get used to switching: here one hand plays while the other rests on the keys, ready.',
        },
        steps: [song('l1ta', 'ex-hands-turns', 'both', 'wait', 0.8, { speed: 0.7, reps: 3 })],
      },
      {
        id: 'l1m',
        title: { it: 'Le mani allo specchio', en: 'Mirror hands' },
        text: {
          it: 'Il primo vero "insieme": entrambi i pollici sul Do e le mani si allontanano e si riavvicinano. Le due mani usano sempre lo stesso numero di dito, è il modo più naturale per iniziare.',
          en: 'The first real "together": both thumbs on C, the hands move apart and back. Both hands always use the same finger number: the most natural way to start.',
        },
        steps: [song('l1ma', 'ex-mirror', 'both', 'wait', 0.8, { speed: 0.6, reps: 3 })],
      },
      {
        id: 'l1s',
        title: { it: 'Insieme, nella stessa direzione', en: 'Together, same direction' },
        text: {
          it: 'Ora le mani vanno nella stessa direzione, ma con dita diverse (la destra sale con 1 2 3, la sinistra con 5 4 3): è più difficile, per questo si parte con note lunghe e lentamente.',
          en: 'Now the hands move the same way but with different fingers (right goes up with 1 2 3, left with 5 4 3): it is harder, so we start with long notes, slowly.',
        },
        steps: [song('l1sa', 'ex-together-steps', 'both', 'wait', 0.8, { speed: 0.6, reps: 3 }), song('l1c', 'ex-five-finger-c', 'both', 'wait', 0.8, { speed: 0.6, reps: 3 })],
      },
      {
        id: 'l2',
        title: { it: 'Le note in chiave di violino', en: 'Treble clef notes' },
        text: {
          it: 'Le righe del pentagramma in chiave di violino sono Mi Sol Si Re Fa (dal basso); gli spazi Fa La Do Mi. Per iniziare conta solo il nome: puoi suonarle in qualsiasi ottava.',
          en: 'The treble-clef lines are E G B D F (bottom up); the spaces F A C E. To begin, only the name counts: play them in any octave.',
        },
        steps: [reading('l2a', 'treble', 0, true, 0.7), reading('l2b', 'treble', 0, true, 0.85)],
      },
      {
        id: 'l3h',
        title: { it: 'Nota lunga e melodia', en: 'Hold and play' },
        text: {
          it: 'La sinistra suona una nota e la tiene per tutta la battuta, mentre la destra fa la melodia. Concentrati sulla destra: la sinistra cambia solo all\'inizio della battuta.',
          en: 'The left hand plays one note and holds it for the whole bar while the right plays the melody. Focus on the right: the left only changes at the start of the bar.',
        },
        steps: [song('l3ha', 'ex-hold-and-play', 'R', 'wait', 0.85, { speed: 0.7 }), song('l3hb', 'ex-hold-and-play', 'both', 'wait', 0.8, { speed: 0.6, reps: 3 })],
      },
      {
        id: 'l3',
        title: { it: 'La prima melodia', en: 'The first melody' },
        text: {
          it: 'L\'Inno alla gioia usa solo cinque note: la mano non deve mai spostarsi. Prima la destra da sola, poi la sinistra (note lunghe), infine insieme. In modalità Attesa il brano aspetta te.',
          en: 'Ode to Joy uses only five notes: your hand never has to move. First the right hand alone, then the left (long notes), then together. In Wait mode the song waits for you.',
        },
        steps: [song('l3a', 'ode-to-joy', 'R', 'wait', 0.85, { speed: 0.7 }), song('l3b', 'ode-to-joy', 'L', 'wait', 0.85, { speed: 0.7 }), song('l3c', 'ode-to-joy', 'both', 'wait', 0.8, { speed: 0.6, reps: 3 })],
      },
      {
        id: 'l3t',
        title: { it: 'Twinkle facile', en: 'Easy Twinkle' },
        text: {
          it: 'La melodia di Twinkle con una sola nota lunga alla sinistra per battuta. Quando riesci bene, alza un po\' la velocità.',
          en: 'The Twinkle melody with just one long left-hand note per bar. Once it goes well, raise the speed a little.',
        },
        steps: [song('l3ta', 'twinkle-easy', 'R', 'wait', 0.85, { speed: 0.7 }), song('l3tb', 'twinkle-easy', 'both', 'wait', 0.8, { speed: 0.6, reps: 3 }), song('l3tc', 'twinkle-easy', 'both', 'wait', 0.85, { minSpeed: 0.8 })],
      },
      {
        id: 'l4w',
        title: { it: 'Twinkle a due mani', en: 'Twinkle with both hands' },
        text: {
          it: 'Ora la sinistra cambia nota a metà battuta. Studiala prima da sola finché è sicura, poi insieme molto lentamente.',
          en: 'Now the left hand changes note halfway through the bar. Learn it alone until it feels safe, then together very slowly.',
        },
        steps: [song('l4d', 'twinkle', 'L', 'wait', 0.85, { speed: 0.6 }), song('l4b', 'twinkle', 'both', 'wait', 0.85, { speed: 0.5, reps: 3 }), song('l4f', 'twinkle', 'both', 'wait', 0.85, { minSpeed: 0.8 })],
      },
      {
        id: 'l4',
        title: { it: 'Andare a tempo', en: 'Keeping time' },
        text: {
          it: 'In modalità Ritmo il brano non si ferma: conta anche quando suoni. Accendi il metronomo e ascolta il conteggio prima di partire. Va bene iniziare lenti.',
          en: 'In Rhythm mode the song does not stop: when you play matters too. Turn on the metronome and listen to the count-in. Starting slow is fine.',
        },
        steps: [song('l4e', 'twinkle-easy', 'R', 'rhythm', 0.75, { speed: 0.6 }), song('l4a', 'twinkle', 'R', 'rhythm', 0.75, { speed: 0.6 }), song('l4c', 'twinkle', 'both', 'rhythm', 0.75, { speed: 0.6, reps: 3 })],
      },
    ],
  },
  {
    id: 'u2',
    title: { it: 'Leggere e ascoltare', en: 'Reading and listening' },
    lessons: [
      {
        id: 'l5',
        title: { it: 'La chiave di basso', en: 'The bass clef' },
        text: {
          it: 'In chiave di basso le righe sono Sol Si Re Fa La e gli spazi La Do Mi Sol. È la chiave della mano sinistra.',
          en: 'In the bass clef the lines are G B D F A and the spaces A C E G. It is the left hand\'s clef.',
        },
        steps: [reading('l5a', 'bass', 0, true, 0.7), reading('l5b', 'bass', 1, true, 0.8)],
      },
      {
        id: 'l6',
        title: { it: 'L\'ottava giusta', en: 'The right octave' },
        text: {
          it: 'Ora conta anche l\'ottava: il Do centrale è sulla prima linea addizionale sotto il pentagramma di violino (e sopra quello di basso).',
          en: 'Now the octave counts too: middle C sits on the first ledger line below the treble staff (and above the bass staff).',
        },
        steps: [reading('l6a', 'treble', 1, false, 0.8), reading('l6b', 'both', 1, false, 0.75)],
      },
      {
        id: 'l7',
        title: { it: 'Gli intervalli', en: 'Intervals' },
        text: {
          it: 'Un intervallo è la distanza fra due note. Seconde e terze sono vicine (riga-spazio, riga-riga), quarte e quinte più ampie; l\'ottava ha lo stesso nome.',
          en: 'An interval is the distance between two notes. Seconds and thirds are close (line-space, line-line), fourths and fifths wider; the octave has the same name.',
        },
        steps: [theory('l7a', 'intervals', 'recognize', 0.7), theory('l7b', 'intervals', 'play', 0.7), theory('l7c', 'intervals', 'ear', 0.6), { id: 'l7d', kind: 'dictation', level: 2, minAcc: 0.6 }],
      },
      {
        id: 'l8',
        title: { it: 'Canone', en: 'A round' },
        text: {
          it: 'Fra Martino ha crome (note veloci) nella seconda metà. Prima in Attesa per imparare le note, poi a tempo.',
          en: 'Frère Jacques has quavers (fast notes) in its second half. First in Wait mode to learn the notes, then in time.',
        },
        steps: [song('l8a', 'fra-martino', 'both', 'wait', 0.85), song('l8b', 'fra-martino', 'both', 'rhythm', 0.8)],
      },
    ],
  },
  {
    id: 'u3',
    title: { it: 'Accordi e pedale', en: 'Chords and pedal' },
    lessons: [
      {
        id: 'l9',
        title: { it: 'Accordi maggiori e minori', en: 'Major and minor chords' },
        text: {
          it: 'Una triade è fatta di tre note a distanza di terza: fondamentale, terza, quinta. Maggiore = terza maggiore + terza minore; minore = il contrario.',
          en: 'A triad is three notes a third apart: root, third, fifth. Major = major third + minor third; minor = the other way round.',
        },
        steps: [theory('l9a', 'chords', 'recognize', 0.7), theory('l9b', 'chords', 'play', 0.7), theory('l9c', 'chords', 'ear', 0.7)],
      },
      {
        id: 'l10',
        title: { it: 'Il pedale legato', en: 'Legato pedal' },
        text: {
          it: 'Suona l\'accordo e solo DOPO abbassa il pedale. Al cambio di accordo alza il pedale mentre suoni il nuovo e riabbassalo subito: così i suoni si legano senza impastarsi.',
          en: 'Play the chord and only THEN press the pedal. On the chord change lift the pedal as you play the new one and press it again right away: sounds connect without blurring.',
        },
        steps: [song('l10a', 'ex-legato-pedal', 'both', 'wait', 0.8, { pedal: 0.7 }), song('l10b', 'pop-progression', 'both', 'wait', 0.85, { pedal: 0.7 })],
      },
      {
        id: 'l11',
        title: { it: 'Il giro pop', en: 'The pop progression' },
        text: {
          it: 'Do – La minore – Fa – Sol: il giro di migliaia di canzoni. Prova a suonarlo a tempo, con la sinistra sulle fondamentali.',
          en: 'C – A minor – F – G: the progression behind thousands of songs. Play it in time, left hand on the roots.',
        },
        steps: [song('l11a', 'pop-progression', 'both', 'rhythm', 0.8), theory('l11b', 'chords', 'recognize', 0.75, false, true)],
      },
    ],
  },
  {
    id: 'u4',
    title: { it: 'Primo repertorio', en: 'First repertoire' },
    lessons: [
      {
        id: 'l12',
        title: { it: 'La scala di Do', en: 'The C major scale' },
        text: {
          it: 'Nella scala la mano destra passa il pollice sotto dopo il Mi (dita 1-2-3, poi 1-2-3-4-5). Lavora lenta e pulita: la velocità arriva da sola.',
          en: 'In the scale the right thumb passes under after E (fingers 1-2-3, then 1-2-3-4-5). Work slowly and cleanly: speed comes by itself.',
        },
        steps: [song('l12a', 'ex-scale-c', 'R', 'wait', 0.9), song('l12b', 'ex-scale-c', 'both', 'wait', 0.9), song('l12c', 'ex-scale-c', 'both', 'rhythm', 0.85, { minSpeed: 0.8 })],
      },
      {
        id: 'l13',
        title: { it: 'Minuetto in Sol', en: 'Minuet in G' },
        text: {
          it: 'In 3/4: tre battiti per battuta, il primo più forte. Studia le mani separate, usa il loop sulle battute difficili.',
          en: 'In 3/4: three beats per bar, the first stronger. Practise hands separately and loop the hard bars.',
        },
        steps: [song('l13a', 'minuet-g', 'R', 'wait', 0.85), song('l13b', 'minuet-g', 'L', 'wait', 0.85), song('l13c', 'minuet-g', 'both', 'wait', 0.85)],
      },
      {
        id: 'l14',
        title: { it: 'Per Elisa e Bach', en: 'Für Elise and Bach' },
        text: {
          it: 'Per Elisa alterna velocemente le mani; il Preludio in Do vuole arpeggi regolari e il pedale a ogni battuta.',
          en: 'Für Elise passes quickly between the hands; the Prelude in C wants even arpeggios and the pedal on every bar.',
        },
        steps: [song('l14a', 'fur-elise', 'both', 'wait', 0.85), song('l14b', 'prelude-c', 'both', 'wait', 0.85, { pedal: 0.7 }), theory('l14c', 'intervals', 'recognize', 0.75, true)],
      },
    ],
  },
];

const tech = (type: string, root: number, sub = 1, bpm = 70) => `tech:${type}:${root}:1:${sub}:${bpm}`;

CURRICULUM.push({
  id: 'u5',
  title: { it: 'Tecnica e lettura', en: 'Technique and reading' },
  lessons: [
    {
      id: 'l15',
      title: { it: 'Scale e arpeggi', en: 'Scales and arpeggios' },
      text: {
        it: 'Le scale sono la palestra delle dita. Sol maggiore ha un ♯ (Fa♯) e la stessa diteggiatura di Do; l\'arpeggio salta le note della scala e usa 1-2-3 / 1-2-3-5. Prima lenti in Attesa, poi a tempo col metronomo.',
        en: 'Scales are the fingers\' gym. G major has one ♯ (F♯) and the same fingering as C; the arpeggio skips scale notes and uses 1-2-3 / 1-2-3-5. Slowly in Wait mode first, then in time with the metronome.',
      },
      steps: [
        song('l15a', tech('major', 7), 'both', 'wait', 0.85),
        song('l15b', tech('arp-major', 0), 'both', 'wait', 0.85),
        song('l15c', tech('major', 7, 2, 70), 'both', 'rhythm', 0.8),
      ],
    },
    {
      id: 'l16',
      title: { it: 'Le armature di chiave', en: 'Key signatures' },
      text: {
        it: 'L\'armatura dice quali note sono sempre alterate. Con i diesis la tonalità maggiore è un semitono sopra l\'ultimo ♯; con i bemolle è il penultimo ♭. Esplora il circolo delle quinte, poi fai il quiz.',
        en: 'The key signature says which notes are always altered. With sharps the major key is a semitone above the last ♯; with flats it is the second-to-last ♭. Explore the circle of fifths, then take the quiz.',
      },
      steps: [
        { id: 'l16a', kind: 'keys', all: false, minor: false, minAcc: 0.8 },
        { id: 'l16b', kind: 'keys', all: false, minor: true, minAcc: 0.7 },
      ],
    },
    {
      id: 'l17',
      title: { it: 'Leggere il ritmo', en: 'Reading rhythm' },
      text: {
        it: 'Conta sempre i tempi della battuta: "uno, due, tre, quattro". Le crome si contano "uno-e, due-e". Batti il ritmo prima con la mano su un tasto, senza pensare alle note.',
        en: 'Always count the beats of the bar: "one, two, three, four". Eighths are counted "one-and, two-and". Tap the rhythm on a key first, without thinking about notes.',
      },
      steps: [
        { id: 'l17a', kind: 'rhythm', level: 1, minAcc: 0.9 },
        { id: 'l17b', kind: 'rhythm', level: 2, minAcc: 0.85 },
        { id: 'l17c', kind: 'rhythm', level: 3, minAcc: 0.8 },
      ],
    },
    {
      id: 'l18',
      title: { it: 'Prima vista', en: 'Sight-reading' },
      text: {
        it: 'Prima di suonare guarda tonalità, tempo e la nota più alta e più bassa. Poi vai avanti senza fermarti sugli errori: a prima vista conta la continuità. Ogni volta la melodia è nuova.',
        en: 'Before playing, check the key, the time signature and the highest and lowest notes. Then keep going without stopping on mistakes: in sight-reading continuity matters. The melody is new every time.',
      },
      steps: [
        { id: 'l18a', kind: 'sight', level: 1, hands: 'R', mode: 'wait', minAcc: 0.85 },
        { id: 'l18b', kind: 'sight', level: 2, hands: 'B', mode: 'wait', minAcc: 0.8 },
        { id: 'l18c', kind: 'sight', level: 2, hands: 'R', mode: 'rhythm', minAcc: 0.75 },
      ],
    },
  ],
});

export function allSteps(): Step[] {
  return CURRICULUM.flatMap((u) => u.lessons.flatMap((l) => l.steps));
}

/** Does a completed activity satisfy this step? Harder settings also count. */
export function satisfies(step: Step, e: DoneEvent): boolean {
  if (e.accuracy < step.minAcc) return false;
  if (step.kind === 'song' && e.kind === 'song') {
    if (e.songId !== step.songId || e.hands !== step.hands) return false;
    if (step.mode === 'rhythm' && e.mode !== 'rhythm') return false;
    if (step.minSpeed && e.speed < step.minSpeed - 1e-6) return false;
    if (step.pedal !== undefined && (e.pedal === null || e.pedal < step.pedal)) return false;
    return true;
  }
  if (step.kind === 'reading' && e.kind === 'reading') {
    if (e.clefMode !== step.clefMode && e.clefMode !== 'both') return false;
    if (e.ledger < step.ledger) return false;
    if (step.accidentals && !e.accidentals) return false;
    if (!step.anyOctave && e.anyOctave) return false;
    return true;
  }
  if (step.kind === 'keys' && e.kind === 'keys') return (!step.all || e.all) && (!step.minor || e.minor);
  if (step.kind === 'rhythm' && e.kind === 'rhythm') return e.level >= step.level;
  if (step.kind === 'dictation' && e.kind === 'dictation') return e.level >= step.level;
  if (step.kind === 'sight' && e.kind === 'sight') {
    const handsOk = step.hands === e.hands || e.hands === 'B';
    return e.level >= step.level && handsOk && (step.mode === 'wait' || e.mode === 'rhythm');
  }
  if (step.kind === 'theory' && e.kind === 'theory') {
    if (e.what !== step.what || e.mode !== step.mode) return false;
    if (step.all && !e.all) return false;
    if (step.inversions && !e.inversions) return false;
    return true;
  }
  return false;
}
