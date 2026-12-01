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
- Online search of free MIDIs (BitMidi) with 15-second preview and one-click add to the library.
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

## Fase 4 — Microfono ✅
- Onset detection + noise-gate calibration, level meter, sensitivity and delay compensation.
- "One note at a time" mode (YIN pitch detection, most precise).
- "Chords" mode: **guided** detection while practising (the app knows the expected notes and checks them in the spectrum; octave confusions forgiven, wrong chords still count as errors); blind polyphonic detection in Free play (experimental).
- Accompaniment played by the app is ignored by the mic (headphones still recommended).
- Later: optional ML model (basic-pitch) for better blind chord detection.

## Fase 5 — Allenamento avanzato 🚧
- ✅ Metronome in practice (beats / subdivisions, follows the song's bars and tempo, pickup bars) with one-bar count-in; standalone metronome in Free play.
- ✅ Sustain pedal training: pedal lane coloured by result, "pedal down/up" cues, live foot-vs-song indicator, score in the summary, "legato pedal" exercise. When not practising it, the app does the pedal itself (app sound and piano via MIDI CC64).
- ✅ Dynamics (velocity) check with "louder/softer" feedback (MIDI cable).
- ✅ Recording in Free play (starts on first note, includes pedal): playback, rename, export to .mid, "practise it" turns a recording into a song.
- ⏳ Latency calibration helper.

## Fase 6 — Spartito
- Staff view (treble + bass) synchronized with playback (VexFlow / OpenSheetMusicDisplay).
- MusicXML import (MuseScore export): hands, fingering, measures.
- Fingering display; automatic fingering suggestions later.

## Fase 7 — Teoria ed ear training
- Note reading (treble/bass), intervals, scales, chords & inversions, key signatures, circle of fifths, rhythm reading.
- Ear training: notes, intervals, chord qualities, melodic dictation.
- Technique: scales and arpeggios with metronome.
- Random sight-reading generator calibrated on your level.

## Fase 8 — Percorso e progressi
- **Guided path** of lessons from beginner to intermediate, plus free exercises.
- **Spaced repetition** (SM-2 style) for theory cards and difficult bars.
- Stats: practice time, streaks, accuracy per song, **error heat-map per bar** with "practice the hard bars".
- Gamification: stars per song, streaks.
- Profiles; full **backup export/import** (JSON) to move between devices.
- PWA: installable, works offline.
