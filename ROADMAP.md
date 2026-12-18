# Roadmap

Each phase ships as small PRs, each one usable and deployed to GitHub Pages.
✅ = done · 🚧 = in progress · ⏳ = planned

## Fase 0 — Fondamenta ✅
- Vite + React + TypeScript, test (Vitest), CI on PRs, deploy to GitHub Pages on `main`.
- Settings persisted in the browser, IT/EN, Do-Re-Mi / C-D-E, light/dark theme, accent colors.

## Fase 1 — Input ✅
- Web MIDI (Chrome/Edge/Android): notes, velocity, sustain pedal (CC64), hot-plug.
- MIDI OUT to the piano (the Yamaha P-70 can play accompaniment / demo).
- On-screen 88-key keyboard (mouse + multi-touch), computer keyboard as fallback piano.
- Built-in synth (no downloads), sustain-aware.
- **Free play**: names notes, intervals, chords and inversions in real time.

## Fase 2 — Brani e player ✅
- Song model, built-in public-domain library (Beethoven, Bach, Mozart, Petzold, folk, exercises).
- MIDI import (drag & drop), saved in the browser (IndexedDB).
- **Automatic hand separation** (by track/channel, else by pitch clustering) with manual override.
- Falling notes view, bar lines, colors per hand, playback with speed control.

## Fase 3 — Allenamento base ✅
- **Wait mode**: stops until you play the right notes. Chords: together (with tolerance) or one at a time.
- **Rhythm mode**: song runs at tempo, scoring on timing. Toggle: stop on error / keep going.
- **Listen mode**: the app plays, you watch.
- Hands: both / left / right; the other hand auto-played or muted.
- Speed slider + **adaptive tempo** (up when clean, down when struggling).
- **A-B loop** on bars.
- End-of-run summary.

## Fase 4 — Microfono ⏸️ (paused: hidden in the app, MIDI only)
- Not reliable enough on a real piano; switched off via `src/features.ts`. Code and benchmark kept for a possible future attempt.
- Pure, testable analyser (`src/audio/micAnalyzer.ts`) fed by an AudioWorklet (contiguous audio).
- Onsets: spectral flux with noise-aware log compression + adaptive threshold (finds notes while others ring).
- Two analyses per attack on windows starting at the onset (~85 ms fast answer, ~170 ms for low notes and the second hand); what was ringing before and the room-noise spectrum are subtracted.
- Guided detection while practising: notes judged on their own partials, only the smooth part of each note is removed (spectral smoothness), local-peak checks against neighbour leakage, odd/even partial check against octave errors, and an additive envelope model to find notes hidden in other notes' partials (octaves C3+C4, twelfths, doublings in chords).
- "One note at a time" mode uses the same spectral pipeline (robust with pedal); free-play blind detection with hidden-octave check (experimental).
- Analysis delay measured per note and compensated automatically; live "heard" indicator in the player.
- Synthetic-piano benchmark (`npm run bench`) with regression thresholds in CI.

## Fase 5 — Allenamento avanzato 🚧
- ✅ Metronome in practice (beats / subdivisions, follows the song's bars and tempo, pickup bars) with one-bar count-in; standalone metronome in Free play.
- ✅ Sustain pedal training: pedal lane coloured by result, "pedal down/up" cues, live foot-vs-song indicator, score in the summary, "legato pedal" exercise. When not practising it, the app does the pedal itself (app sound and piano via MIDI CC64).
- ✅ Dynamics (velocity) check with "louder/softer" feedback (MIDI cable).
- ✅ Recording in Free play (starts on first note, includes pedal): playback, rename, export to .mid, "practise it" turns a recording into a song.
- ✅ Latency calibration: tap-along test (any key on each click, median delay) in Settings → Devices; the value compensates note/pedal timing in the player and in rhythm reading.

## Editor MIDI ✅
- Piano-roll editor: mouse editing (add, move, resize, delete, undo/redo), hands, grid/length, BPM and time signature, zoom, playback, step input from the piano/computer keyboard, save to library (re-editable), export .mid. Any uploaded MIDI can be opened to simplify it; built-in songs open as a copy.

## Fase 6 — Spartito 🚧
- ✅ Sheet view in the player: scrolling grand staff against a fixed playhead (proportional spacing, note shapes by duration, accidentals spelled by melodic direction, ledger lines, chords, fingering, pedal marks, hit/miss colours). Toggle with the falling-notes view. (Simplified: no beams or rests.)
- ✅ MusicXML import (.musicxml / .xml / compressed .mxl — MuseScore export): hands from the two staves, measures, time signature, tempo, chords, ties, fingering, pedal marks.
- ✅ Fingering display (falling notes + sheet) and **automatic fingering suggestions** for notes without one (dynamic programming over finger spans, thumb passing, black keys, chord shapes); score fingering is kept. Toggle in the player options.

## Fase 7 — Teoria ed ear training 🚧
- ✅ Note reading (treble/bass/both, ledger lines, accidentals) with spaced repetition and per-note progress.
- ✅ Intervals and chords (triads, inversions): recognise on the staff, play on the keyboard, or by ear; correct spelling, spaced repetition.
- ✅ Key signatures & circle of fifths: interactive circle (major/relative minor, signature on the staff, hear the chord, practise the scale) and a recognition quiz (treble/bass, up to 7 accidentals, minor keys) with spaced repetition.
- ✅ Rhythm reading: generated 4/4 rhythms (4 levels: up to sixteenths, dots, syncopation, rests) on a rhythm staff with beams; tap after a count-in (any key or on-screen pad), timing feedback per note, early/late tendency, extra taps.
- ✅ Ear training: intervals and chord qualities by ear; **melodic dictation** (5 levels: single note after the reference chord → 6-note melodies in major and minor keys; play it back on the piano, 3 tries, replay, show answer, first-note hint, any octave or exact) — also a guided-path step.
- ✅ Technique: scales (major, natural/harmonic/melodic minor, chromatic) and arpeggios in all 12 keys, 1–2 octaves, quarters/eighths, any BPM — generated as practice songs with metronome, count-in and key-aware suggested fingering; stats and stars per exercise.
- ✅ Sight-reading generator: 5 levels (five-finger C → 4 accidentals, minor keys, 3/4, dotted rhythms, broken-chord left hand), hands R/L/both, 4 or 8 bars; melodies follow a bar harmony (I-IV-V) and end on the tonic; open in sheet view + wait mode, *New melody* in the player.

## Fase 8 — Percorso e progressi
- ✅ **Guided path**: 24 lessons in 5 units (gradual two-hand start: taking turns, mirror hands, hold-and-play, easy Twinkle; steps unlock in order and songs must be passed 2–3 times) (+ technique and reading: scales/arpeggios, key signatures, rhythm reading, sight-reading) (first steps, reading & listening, chords & pedal, first repertoire). Each lesson has a short explanation and steps (a song with given hands/mode/speed/pedal or an exercise with given options, with a target score). *Start* opens the activity pre-configured; steps tick automatically whenever the goal is reached.
- ✅ **Spaced repetition**: theory/reading cards (Leitner boxes); **difficult passages** — after each full run the bars with mistakes (grouped by 2) go into a *Review* list in the library; a review loops the passage and needs 3 clean passes (≥90%), then it comes back after 1, 3, 7, 14, 30 days, a slip (<70%) sends it back to tomorrow, and after the last step it is learned.
- ✅ Progress page: practice time (counted from notes played, pauses excluded), day streak and best, last-two-weeks chart, exercise mastery, per-song runs/time/best.
- ✅ Stars per song (70/85/95%) on the library cards. (Error heat-map per bar + "practice these" already in the player.)
- ✅ Full **backup export/import** (JSON: settings, progress, uploaded songs, recordings).
- ✅ Profiles: each with its own songs, recordings, progress, path and settings (namespaced storage + one IndexedDB per profile); switch, create, rename, delete from the avatar menu; backup exports the active profile.
- ✅ PWA: installable (Chrome: install icon in the address bar; iPad: Share → Add to Home Screen), works offline after the first visit.

---

# Roadmap 2 — what competitors have and we don't (Dec 2026)

Compared with Simply Piano, Skoove, flowkey, Playground Sessions, Piano Marvel, Synthesia, Yousician/Pianote and Melodics.
What PianoTeacher already does as well or better: wait/rhythm modes with hand split and auto other hand, A-B loop and adaptive tempo,
MIDI/MusicXML import + editor, falling notes and sheet, automatic fingering, **hand-span adaptation** (nobody else has it),
pedal training, theory/ear/rhythm/sight-reading generators, guided path, spaced review, offline and free.
The gaps below are ordered by value for an adult beginner with a digital piano over USB MIDI.

## Fase 9 — Brani alla tua portata ✅ (priority: high)
*Competitors: flowkey and Simply Piano offer each song in several arrangements (easy → pro). We import any MIDI, but the hard ones end up "for later".*
- ✅ **Automatic arranger** (player options → *Easier version*, and a suggestion in the summary under 70%): *melody only* (top line of the right hand), *melody + bass* and *melody + chords* (one triad per bar or half bar, fitted by pitch-class weights with the bass as a hint, left hand kept below the melody), *simplified* (two notes per hand per chord, no octave doublings or grace notes, pedal kept). Saved as a new song in Learning; the original is unchanged.
- ✅ **Arranger by level** (player options → *Arrange at level* 1–5; replaces the four fixed versions): the melody comes from the track that looks like the tune (name such as voice/lead/melody, register, one note at a time; gaps such as intros filled from the top of the right hand), otherwise from the top of the right hand without stray low notes; the harmony from the whole original. 1: melody on an eighth grid, held to the next note, centred on the keyboard, root once per bar · 2: root at each chord change · 3: sixteenth grid, root + fifth · 4: full melody, broken chord per beat (1-5-8-5, octave only if your reach allows), pedal · 5: plus a second voice on strong beats and broken chords in eighths. Works upwards too: a bare-melody MIDI gets an accompaniment. Always built from the original; under 70% the summary offers a lower level, at 95% the next one, then the original. The difficulty estimate now counts hand independence only when the quieter hand strikes between the other's notes (a held bass under a melody is easy).
- (planned, partly done) More arranger options: from any song, generate easier versions — *melody only*, *melody + root notes*, *melody + block chords*, *simplified original* (thin chords to what the hand can reach, drop inner voices and ornaments, octave doublings, fast repeated notes; quantise awkward rhythms). Each version is a normal song (re-editable in the editor).
- ✅ **Difficulty estimate** (level dots on the library cards, "Difficulty n/5" with the hardest bars in the player options — tap one to loop it): per bar from attacks per second, notes per chord, hand span, leaps, black keys and hand independence; the song's level is the average of its hardest quarter of bars. Was planned as: per song (notes/second, hand span, polyphony, leaps, accidentals, hand independence) shown as level 1–5 on the card, and "which bars make it hard".
- ✅ Suggested next level: at 95% on an arranged version the summary proposes the next one (melody → melody + bass → melody + chords → simplified → original).

## Fase 10 — Il tuo allenamento di oggi ✅ (priority: high)
*Competitors: Simply Piano "workouts", Skoove/Yousician daily plans, Melodics daily goals.*
- ✅ **Today's practice** (card at the top of the library → page with 10/20/30 min): warm-up scale in the key of the song you're learning (Krumhansl key finding), passages due for review (looped), the current song (last played in *Learning*, else the next guided-path step), dictation and sight-reading for longer sessions; a bar at the top shows the activity, its timer and *Next*; minutes played today vs. the goal. Was planned as: **Daily session** generator (10 / 20 / 30 min): warm-up (scale or five-finger pattern in the song's key) → passages due for review → current song (with the right hands/speed) → 1 short theory/ear exercise. One "Start" button, automatic hand-over between activities, recap at the end.
- ✅ **Daily goal**: the minutes of *Today's practice* are the daily goal, recorded per day (changing it doesn't rewrite the past). **Week view** (Monday–Sunday rings, filled with the share of the goal) on the Today page and in Progress.
- ✅ **Milestones** (Progress → Milestones, plus a small "New milestone!" toast anywhere in the app): songs finished, two-handed songs, 3-star songs, songs on the *Learned* shelf, days in a row, goal days, hours, notes, reviews completed — a few tiers each, no points. Progress made before this update is counted silently, not announced all at once.
- ⏳ Gentle reminders: a web app can't notify on a schedule without a push server (or the unsupported Notification Triggers API), so this waits for the native wrapper (Fase 16).

## Fase 11 — Coach dopo ogni esecuzione ✅ (priority: high)
*Competitors: Skoove/Simply Piano "AI feedback", Piano Marvel per-note scoring, Synthesia per-hand grades.*
- ✅ **Coach in the summary** (up to 3 tips, each with a one-tap fix: loop the bar, that hand alone, slower): where the song waited for you the longest, mistakes mostly from one hand, hands not starting together, a hand constantly late/early, bars you rush or drag, uneven timing, long notes released too early, left hand covering the melody. The engine now records the take (each note's time, release, velocity and timing, waits, wrong notes). Was planned as: **Specific tips** from the run instead of only %: "left hand is late by ~80 ms", "you rush bars 5–6", "uneven quavers", "notes cut short (no legato)", "too loud in the left hand", "pedal changed late". Rule-based on data the engine already has (timing, durations, velocity, pedal) per hand and per bar.
- ✅ **Take vs original** (summary → *Compare with the original*): piano roll with the score outlined and your notes filled — green on time, amber early/late with an arrow, red outline missed, × wrong key — width = how long you held the key, tap a note for its timing and hold; rhythm runs can be replayed (original / your version). Colours checked for colour-blind separation, with shapes as second cue. Was planned as: take vs original: each run recorded; piano-roll overlay of what you played over the score (early/late, short/long, wrong), replay your take or the original.
- ✅ Per-song **progress curve**: accuracy of every full run (last 60) in the summary with hover details (date, speed, mode) and as a sparkline in Progress. Was planned as: per-song progress curve (accuracy and speed over the days).

## Fase 12 — Spartito vero 🚧 (priority: medium-high)
*Competitors: flowkey and Piano Marvel show real engraved notation synced to playback.*
- Engraved score for MusicXML/MIDI (OpenSheetMusicDisplay or VexFlow): beams, rests, ties, dynamics, page or horizontal scroll, cursor that follows you in wait/rhythm mode, coloured hits/misses.
- Tap a bar on the score to loop it; print / export PDF and MusicXML.
- ✅ Step 1: "Sheet music" page (player options → Open score). OpenSheetMusicDisplay loaded on demand; original MusicXML when imported, otherwise generated from the notes (sixteenth grid, two staves, rests, ties, beat-aware splits, estimated key). Zoom, print / PDF, MusicXML export.
- ✅ Step 2: third player view "Sheet music" (view button cycles falling notes → scrolling staff → engraved score). Cursor follows the song in every mode, the page scrolls to the current line, played notes turn green (late: amber, missed: red), tap a bar to jump there, double-tap to loop it (looped bars are shaded). Keyboard strip below.
- Next: dynamics/articulation from MusicXML in the generated score, page-turn mode for tablets.

## Fase 13 — Accordi e accompagnamento 🚧 (priority: medium)
*Competitors: Simply Piano and Skoove have whole "chords" courses and play-along with a band; Playground Sessions does pop accompaniment.*
- ✅ **Play along with an mp3** (Library → load an mp3/m4a/wav/ogg): the app analyses the recording on the device (beats and tempo by onset autocorrelation + dynamic programming, bars from where chords change, key, major/minor chords from a harmonic-suppressed chromagram smoothed with Viterbi), then writes both hands from the chords at 5 levels (from "chord held + root" to "arpeggio + octave bass with pedal"). In the player the recording plays along at the lesson's speed (pitch kept), pauses while wait mode waits, follows loops and seeks; a chip shows the chord now → next. Limits: major/minor triads only (no 7ths, sus, inversions in the name), one tempo per song (a beat grid that follows small drifts), very quiet or chord-less passages get no chord.
  - ✅ **Arranged like a pianist, not a loop**: quieter sections play sparser and softer, louder ones fuller (octaves, accents), velocity follows the recording; the right hand takes the band's off-beat pushes; a triplet / 12/8 feel is detected (also when the tempo is first heard 1.5× too fast) and broken chords go in triplets; the bass walks into the next chord at the end of each 4-bar phrase and follows the recording's inversions (C/E); a phrase that comes back is voiced higher or broken the other way; the top note moves by step; a chord that lasts several bars moves inside (bar 2: sus4 → 3 on major, 9 → 1 on minor; bar 3: add9), from level 2; the right hand sits lower in quiet sections and higher when the song opens up. Songs imported before are re-analysed automatically.
  - ⏳ next: 7th chords, chord symbols on the engraved score, melody from the recording (needs a pitch model).
- **Chord symbols** detected on any song (per bar) and shown above the notes.
- **Lead-sheet mode**: right hand plays the melody, left hand plays the chord with a chosen pattern (block, broken, alberti, pop 1-5-8); exercises for the main progressions (I–V–vi–IV, ii–V–I, 12-bar blues) in all keys.
- **Backing track**: drums/bass from the song's chords and tempo while you play (app sound or piano via MIDI).
- Chord course added to the guided path.

## Fase 14 — Lettura e orecchio, livello successivo ⏳ (priority: medium)
*Competitors: Piano Marvel's standardised sight-reading test (SASR); EarMaster-style ear courses.*
- **Sight-reading test** with a numeric level (increasing difficulty until accuracy drops; repeatable monthly, history chart).
- Ear training: **rhythm dictation**, chord **progressions** by ear (I–IV–V–vi), **play by ear** (the app plays a known melody, you find it), sing-back free.
- Note reading against the clock (games) and key-signature drills from the circle of fifths.

## Fase 15 — Tecnica e creatività ⏳ (priority: medium-low)
*Competitors: Pianote/Playground video lessons on posture and technique; Melodics/Yousician fun modes.*
- Short illustrated lessons: posture, hand shape, wrist, thumb-under, pedal technique, practising slowly (added to the path).
- Generated **finger exercises** (Hanon/Czerny-style patterns in every key, hands separate/together, adaptive tempo).
- **Improvisation** over a backing: scale/blues notes highlighted on the keyboard, "call and response" with the app.

## Fase 16 — Piattaforma ⏳ (priority: when needed)
- **iPad/iPhone**: Safari has no Web MIDI, which is why competitors are native apps → native wrapper (Capacitor) with the same code, or a recommended Web MIDI browser.
- **Sync across devices** (optional account or a file in your cloud drive), share a recording or progress report with a teacher.
- ✅ **Original recording under any score** (Player → Options → Original recording): link an mp3 to an imported MIDI/MusicXML. The app lines the score up with it by itself: first where the score's bass line and harmony, beat by beat, best match the recording's bass and treble chroma (start and tempo), then every score beat is placed on the recording's onsets by dynamic programming, so a band without a click track that speeds up or slows down is followed. Alignment can be nudged by a beat or by 0.05 s; the recording follows speed, wait mode and loops like the mp3 play-along.
- **Import from audio** (mp3 → notes with an on-device transcription model) — research.
- Microphone for acoustic pianos (paused, see Fase 4).
- Accessibility: full keyboard navigation, high-contrast and colour-blind-safe palettes.

## Fase 17 — Il piano come strumento dell'app 🚧 (priority: high, cheap)
*What the Yamaha P-70 can do over MIDI and nobody uses in a learning app. From the owner's manual: it receives on all 16 channels at once (multi-timbral, "ALL" receive mode), switches voice on program change (per channel, without changing the panel voice), and has Local Control on/off. Its own voices: grand pianos, electric pianos, harpsichord, vibraphone, organs, strings, bass (exact program numbers to be checked with the voice test below). No drums and no General MIDI set, so drums stay in the app.*
- ✅ **Voices from the app** (Settings → Piano sounds, and in the player options): the app's parts (accompaniment, other hand, listen mode) play on MIDI channel 2 with a chosen piano voice (program change, GM numbers) and their own volume (CC7); sustain follows on both channels; "Try the voices" buttons play an arpeggio with each voice; *same as panel* keeps channel 1 as before.
- ⏳ **Voice map**: the app plays a phrase with each program number on the piano, you confirm which voice it is; saved per output device. Also checks whether the piano answers volume (CC7) and reverb (CC91).
- **Sound picker**: choose the piano's voice from the app for the song and for the accompaniment, e.g. Bach on harpsichord, accompaniment hand on strings or bass, a duet "teacher" part on vibraphone. Volume balance per part (CC7), so the app's hand is softer than yours.
- **Mini band through the piano's speakers**: backing track (Fase 13) split over channels — bass on the Bass voice, pad on Strings/Organ — plus drums from the app.
- ✅ **App in the middle (Local Control off)** (Settings → "App between keys and sound"; the player options choose what you hear): the app sends CC122 off, echoes your keys and pedal back to the piano on channel 1, and restores Local Control when switched off, on output change and on page exit. Done so far:
  - ✅ *right notes only*: wrong notes are not sounded (the chord just played can be re-struck);
  - ✅ *easy play*: any key sounds the note or chord the song needs now, at the velocity you press, and the lesson counts it as played (wait mode: the step being waited for; rhythm mode: the nearest pending step).
  - ⏳ still to do with it: *split and layer* of your own playing (left hand bass, right hand piano; piano + strings);
  - *transpose*, *octave doubling*, *one-finger chords* and an *arpeggiator* for accompaniment practice;
  - if the piano ignores CC122 (doubled notes) the settings explain how to switch Local Control off from the panel.
- **Piano as a remote**: the sustain pedal as a page-turn / loop control (e.g. pedal held 2 s = restart the passage), alongside the existing key gestures.
- When no piano output is connected: a better app sound (sampled grand piano, a few other instruments) so the same features work with headphones on the tablet.

### Order of work
1. Fase 17 voice test + sound picker (small, uses the piano you already have) → 2. Fase 9 (arranger + difficulty) → 3. ✅ Fase 10 (daily session, goal, milestones) → 4. ✅ Fase 17 "app in the middle" modes (split/layer, transpose, arpeggiator still open) → 5. Fase 11 (coach + take vs original) → 6. Fase 12 (engraved score) → 7. Fase 13 → 8. Fase 14 → 9. Fase 15 → Fase 16 on demand.
