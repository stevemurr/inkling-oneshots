/* DAW engine — pure logic (no DOM, no audio). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DawEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STEPS_PER_PATTERN = 16;
  const TRACK_COUNT = 4;
  const DEFAULT_BPM = 100;
  const MIN_BPM = 40;
  const MAX_BPM = 240;
  const SNAP = 4; // 16th notes per beat (4/4)
  const TRACK_COLORS = ['#38bdf8', '#f59e0b', '#4ade80', '#c084fc'];
  const INSTRUMENTS = ['Bass', 'Pad', 'Lead', 'Perc'];
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const NOTE_START = 36; // C2 — lowest bass reachable
  const NOTE_END = 84; // C6 — highest lead reachable
  const VALID_NOTE_START = 24; // C1 — accepted by validation
  const VALID_NOTE_END = 108; // C8
  const INSTRUMENT_SPECS = {
    Bass: { wave: 'triangle', attack: 0.010, peak: 1.0, release: 0.14, cutoff: 1200, gain: 0.90 },
    Pad: { wave: 'sine', attack: 0.10, peak: 0.9, release: 0.30, cutoff: 900, gain: 0.55 },
    Lead: { wave: 'sawtooth', attack: 0.006, peak: 0.9, release: 0.09, cutoff: 2600, gain: 0.55 },
    Perc: { wave: 'square', attack: 0.002, peak: 1.0, release: 0.045, cutoff: 4200, gain: 0.42 },
  };

  function clampBpm(bpm) {
    const n = Number(bpm);
    if (!Number.isFinite(n)) return DEFAULT_BPM;
    return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(n)));
  }

  function clamp01(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0.8;
    return Math.min(1, Math.max(0, n));
  }

  function midiToName(midi) {
    const m = Math.round(Number(midi));
    const octave = Math.floor(m / 12) - 1;
    return NOTE_NAMES[((m % 12) + 12) % 12] + octave;
  }

  // Accept sharps and flats, e.g. 'C4', 'F#3', 'Bb2'. Returns MIDI number or null.
  function nameToMidi(name) {
    if (!name || typeof name !== 'string') return null;
    const m = name.trim().match(/^([A-G])(#|b)?(-?\d+)$/i);
    if (!m) return null;
    const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
    let semitone;
    if (m[2] === '#') semitone = base + 1;
    else if (m[2] === 'b' || m[2] === 'B') semitone = base - 1;
    else semitone = base;
    const octave = Number(m[3]);
    return (octave + 1) * 12 + semitone;
  }

  function noteFreq(midi) {
    return 440 * Math.pow(2, (Number(midi) - 69) / 12);
  }

  // 16th-note duration in seconds at the given tempo
  function stepDuration(bpm) {
    return (60 / clampBpm(bpm)) / SNAP;
  }

  // One full loop (16 steps) in seconds
  function loopSeconds(bpm) {
    return STEPS_PER_PATTERN * stepDuration(bpm);
  }

  // "m:ss" clock for a number of seconds
  function formatClock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  function normalizeSteps(steps, fallback) {
    const fb = Array.isArray(fallback) ? fallback : [];
    return Array.from({ length: STEPS_PER_PATTERN }, (_, i) => Boolean(steps && steps[i] != null ? steps[i] : fb[i]));
  }

  function makeColor(color, fallback) {
    return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : (fallback || TRACK_COLORS[0]);
  }

  function makeTrack(input, index) {
    const i = index || 0;
    const s = input || {};
    const instrument = INSTRUMENTS.includes(s.instrument) ? s.instrument : INSTRUMENTS[i % INSTRUMENTS.length];
    const note = typeof s.note === 'number' && Number.isFinite(s.note) && s.note >= VALID_NOTE_START && s.note <= VALID_NOTE_END
      ? Math.round(s.note)
      : (instrument === 'Bass' ? 36 : instrument === 'Pad' ? 48 : instrument === 'Lead' ? 72 : 60);
    return {
      name: String(s.name || INSTRUMENTS[i % INSTRUMENTS.length]).trim().slice(0, 24) || INSTRUMENTS[i % INSTRUMENTS.length],
      color: makeColor(s.color, TRACK_COLORS[i % TRACK_COLORS.length]),
      instrument,
      volume: clamp01(s.volume),
      mute: Boolean(s.mute),
      solo: Boolean(s.solo),
      note,
      steps: normalizeSteps(s.steps, []),
    };
  }

  function validateTrack(t) {
    if (!t || typeof t !== 'object') return false;
    if (typeof t.name !== 'string' || !t.name.trim()) return false;
    if (typeof t.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(t.color)) return false;
    if (typeof t.volume !== 'number' || !Number.isFinite(t.volume) || t.volume < 0 || t.volume > 1) return false;
    if (typeof t.mute !== 'boolean' || typeof t.solo !== 'boolean') return false;
    if (typeof t.note !== 'number' || !Number.isInteger(t.note) || t.note < VALID_NOTE_START || t.note > VALID_NOTE_END) return false;
    if (!Array.isArray(t.steps) || t.steps.length !== STEPS_PER_PATTERN) return false;
    return t.steps.every((s) => typeof s === 'boolean');
  }

  // Tracks that actually sound: not muted and (no solo anywhere, or this one is solo)
  function audibleTracks(tracks) {
    const hasSolo = tracks.some((t) => t.solo);
    return tracks.filter((t) => !t.mute && (!hasSolo || t.solo));
  }

  function seedTracks() {
    return [
      makeTrack({ name: 'Bass', color: TRACK_COLORS[0], instrument: 'Bass', note: 36, volume: 0.85, steps: [true, false, false, true, false, false, true, false, true, false, false, false, false, true, false, false] }, 0),
      makeTrack({ name: 'Pad', color: TRACK_COLORS[1], instrument: 'Pad', note: 48, volume: 0.55, steps: [true, false, false, false, true, false, false, false, true, false, false, false, false, false, false, false] }, 1),
      makeTrack({ name: 'Lead', color: TRACK_COLORS[2], instrument: 'Lead', note: 72, volume: 0.60, steps: [false, true, false, false, true, false, false, true, false, false, true, false, false, false, false, false] }, 2),
      makeTrack({ name: 'Perc', color: TRACK_COLORS[3], instrument: 'Perc', note: 60, volume: 0.50, steps: [true, false, false, true, false, false, true, false, true, false, false, true, false, false, true, false] }, 3),
    ];
  }

  function seedSong() {
    return {
      bpm: DEFAULT_BPM,
      masterVol: 0.7,
      metronome: true,
      tracks: seedTracks(),
    };
  }

  // Safely normalize an arbitrary object (from localStorage) into a valid song
  function normalizeSong(input) {
    const seed = seedSong();
    const s = input && typeof input === 'object' ? input : {};
    const tracks = [];
    for (let i = 0; i < TRACK_COUNT; i++) {
      const raw = Array.isArray(s.tracks) ? s.tracks[i] : null;
      // A valid stored track is kept as-is (normalized); anything else falls back to the seed
      if (raw && validateTrack(raw)) {
        tracks.push({ ...raw, color: makeColor(raw.color, TRACK_COLORS[i]), note: Math.round(raw.note) });
      } else {
        tracks.push(seed.tracks[i]);
      }
    }
    return {
      bpm: clampBpm(s.bpm),
      masterVol: clamp01(s.masterVol !== undefined ? s.masterVol : 0.7),
      metronome: typeof s.metronome === 'boolean' ? s.metronome : true,
      tracks,
    };
  }

  return {
    STEPS_PER_PATTERN,
    TRACK_COUNT,
    DEFAULT_BPM,
    MIN_BPM,
    MAX_BPM,
    SNAP,
    TRACK_COLORS,
    INSTRUMENTS,
    NOTE_NAMES,
    NOTE_START,
    NOTE_END,
    VALID_NOTE_START,
    VALID_NOTE_END,
    INSTRUMENT_SPECS,
    clampBpm,
    clamp01,
    midiToName,
    nameToMidi,
    noteFreq,
    stepDuration,
    loopSeconds,
    formatClock,
    normalizeSteps,
    makeColor,
    makeTrack,
    validateTrack,
    audibleTracks,
    seedTracks,
    seedSong,
    normalizeSong,
  };
});
