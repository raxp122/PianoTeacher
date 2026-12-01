# PianoTeacher

A web app to learn to play the piano, with MIDI cable support (and microphone, coming).

**Live:** published on GitHub Pages from `main`.

## Features (so far)
- Connect your digital piano via USB-MIDI (Chrome / Edge on Mac, Windows, Android; Web MIDI is not available on iOS).
- No cable? **Microphone mode**: single notes and chords (guided detection while practising).
- Free play: real-time note, interval and chord recognition.
- Song library (public-domain pieces + exercises) and MIDI import with automatic hand separation.
- Practice modes: **wait** (stops until you play the right notes), **rhythm** (scored timing), **listen**.
- Hands separately (other hand played by the app or muted), speed control, adaptive tempo, A-B loop on bars, error heat-map per bar.
- No piano? Play with the computer keyboard (`A W S E D F T G Y H U J K`, `Z`/`X` octave, space = pedal) or tap the on-screen keys.

See [ROADMAP.md](ROADMAP.md) for what's next.

## Development
```bash
npm install
npm run dev
npm test
```
