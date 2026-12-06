/* Pocket DAW — UI driver. Pure logic in src/engine.js. */
(function () {
  'use strict';
  const engine = window.DawEngine;
  const SAVE_KEY = 'daw-app:v1';
  const STEPS = engine.STEPS_PER_PATTERN;
  const SCHEDULE_AHEAD = 0.12;
  const TICK_MS = 25;

  const rulerEl = document.getElementById('ruler');
  const tracksEl = document.getElementById('tracks');
  const playBtn = document.getElementById('play-btn');
  const stepRead = document.getElementById('step-read');
  const loopRead = document.getElementById('loop-read');
  const bpmSlider = document.getElementById('bpm-slider');
  const bpmRead = document.getElementById('bpm-read');
  const metronomeBtn = document.getElementById('metronome-btn');
  const masterSlider = document.getElementById('master-slider');
  const masterRead = document.getElementById('master-read');

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return engine.seedSong();
      return engine.normalizeSong(JSON.parse(raw));
    } catch (_) {
      return engine.seedSong();
    }
  }

  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (_) { /* storage unavailable — carry on */ }
  }

  /* ---------- Audio ---------- */
  let audioCtx = null;
  let masterGain = null;
  let playing = false;
  let stepIndex = 0;
  let nextStepTime = 0;
  let loopStartTime = 0;
  let schedulerTimer = null;
  let activeStep = -1;

  function ensureAudio() {
    if (audioCtx) return audioCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = state.masterVol;
    masterGain.connect(audioCtx.destination);
    return audioCtx;
  }

  function scheduleNote(track, t) {
    const spec = engine.INSTRUMENT_SPECS[track.instrument] || engine.INSTRUMENT_SPECS.Bass;
    const dur = engine.stepDuration(state.bpm);
    const ctx = audioCtx;
    const osc = ctx.createOscillator();
    osc.type = spec.wave;
    osc.frequency.setValueAtTime(engine.noteFreq(track.note), t);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(spec.cutoff, t);
    const gain = ctx.createGain();
    const peak = track.volume * spec.gain;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t + spec.attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur + spec.release);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + dur + spec.release + 0.05);
  }

  function scheduleTick(t, accent) {
    const ctx = audioCtx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 2100 : 1500, t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(accent ? 0.2 : 0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  function scheduleStep(i, t) {
    if (state.metronome && i % engine.SNAP === 0) scheduleTick(t, i === 0);
    const audible = engine.audibleTracks(state.tracks);
    for (const track of audible) {
      if (track.steps[i]) scheduleNote(track, t);
    }
  }

  function schedulerTick() {
    if (!playing || !audioCtx) return;
    const horizon = audioCtx.currentTime + SCHEDULE_AHEAD;
    while (nextStepTime < horizon) {
      scheduleStep(stepIndex, nextStepTime);
      stepIndex = (stepIndex + 1) % STEPS;
      nextStepTime += engine.stepDuration(state.bpm);
    }
    updatePlayhead();
  }

  function updatePlayhead() {
    if (!playing || !audioCtx) return;
    const stepDur = engine.stepDuration(state.bpm);
    const idx = Math.floor((audioCtx.currentTime - loopStartTime) / stepDur) % STEPS;
    if (idx !== activeStep) {
      activeStep = idx;
      highlightStep(idx);
      stepRead.textContent = 'Step ' + (idx + 1) + '/' + STEPS;
    }
  }

  function startPlayback() {
    if (!ensureAudio()) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();
    playing = true;
    stepIndex = 0;
    nextStepTime = audioCtx.currentTime + 0.06;
    loopStartTime = audioCtx.currentTime;
    activeStep = -1;
    playBtn.classList.add('playing');
    playBtn.textContent = '■ Stop';
    schedulerTimer = setInterval(schedulerTick, TICK_MS);
  }

  function stopPlayback() {
    playing = false;
    clearInterval(schedulerTimer);
    schedulerTimer = null;
    playBtn.classList.remove('playing');
    playBtn.textContent = '▶ Play';
    resetHighlight();
  }

  function togglePlay() {
    if (playing) stopPlayback();
    else startPlayback();
  }

  /* ---------- Step highlight ---------- */
  let stepButtons = [];

  function highlightStep(i) {
    for (const row of stepButtons) {
      row.forEach((el, j) => el.classList.toggle('current', j === i));
    }
  }

  function resetHighlight() {
    activeStep = -1;
    for (const row of stepButtons) row.forEach((el) => el.classList.remove('current'));
    stepRead.textContent = 'Step —/' + STEPS;
  }

  /* ---------- Build DOM ---------- */
  function buildRuler() {
    rulerEl.innerHTML = '';
    for (let j = 0; j < STEPS; j++) {
      const s = document.createElement('span');
      s.textContent = j % engine.SNAP === 0 ? String(Math.floor(j / engine.SNAP) + 1) : '·';
      if (j % engine.SNAP === 0) s.classList.add('beat');
      rulerEl.appendChild(s);
    }
  }

  function buildTracks() {
    tracksEl.innerHTML = '';
    stepButtons = [];
    for (let i = 0; i < state.tracks.length; i++) {
      const t = state.tracks[i];

      const card = document.createElement('div');
      card.className = 'track' + (t.mute ? ' muted' : '');
      card.style.setProperty('--track-color', t.color);

      const head = document.createElement('div');
      head.className = 'track-head';

      const dot = document.createElement('span');
      dot.className = 'track-dot';
      dot.setAttribute('aria-hidden', 'true');

      const nameInput = document.createElement('input');
      nameInput.className = 'track-name';
      nameInput.type = 'text';
      nameInput.maxLength = 24;
      nameInput.value = t.name;
      nameInput.setAttribute('aria-label', 'Track ' + (i + 1) + ' name');
      nameInput.addEventListener('input', () => {
        state.tracks[i].name = nameInput.value.trim() || engine.INSTRUMENTS[i];
        persist();
      });

      const waveChip = document.createElement('span');
      waveChip.className = 'wave-chip';
      waveChip.textContent = t.instrument;
      waveChip.title = 'Instrument — ' + t.instrument + ' (' + engine.INSTRUMENT_SPECS[t.instrument].wave + ')';

      const muteBtn = document.createElement('button');
      muteBtn.className = 'ms-btn mute' + (t.mute ? ' on' : '');
      muteBtn.type = 'button';
      muteBtn.textContent = 'M';
      muteBtn.setAttribute('aria-pressed', String(t.mute));
      muteBtn.setAttribute('aria-label', 'Mute track ' + t.name);
      muteBtn.title = 'Mute';
      muteBtn.addEventListener('click', () => {
        state.tracks[i].mute = !state.tracks[i].mute;
        muteBtn.classList.toggle('on', state.tracks[i].mute);
        muteBtn.setAttribute('aria-pressed', String(state.tracks[i].mute));
        muteBtn.setAttribute('aria-label', (state.tracks[i].mute ? 'Unmute track ' : 'Mute track ') + state.tracks[i].name);
        card.classList.toggle('muted', state.tracks[i].mute);
        persist();
      });

      const soloBtn = document.createElement('button');
      soloBtn.className = 'ms-btn solo' + (t.solo ? ' on' : '');
      soloBtn.type = 'button';
      soloBtn.textContent = 'S';
      soloBtn.setAttribute('aria-pressed', String(t.solo));
      soloBtn.setAttribute('aria-label', 'Solo track ' + t.name);
      soloBtn.title = 'Solo';
      soloBtn.addEventListener('click', () => {
        state.tracks[i].solo = !state.tracks[i].solo;
        soloBtn.classList.toggle('on', state.tracks[i].solo);
        soloBtn.setAttribute('aria-pressed', String(state.tracks[i].solo));
        persist();
      });

      const noteSelect = document.createElement('select');
      noteSelect.className = 'note-select';
      noteSelect.setAttribute('aria-label', 'Track ' + (i + 1) + ' note');
      noteSelect.title = 'Track note';
      for (let n = engine.NOTE_START; n <= engine.NOTE_END; n++) {
        const opt = document.createElement('option');
        opt.value = String(n);
        opt.textContent = engine.midiToName(n);
        if (n === t.note) opt.selected = true;
        noteSelect.appendChild(opt);
      }
      noteSelect.addEventListener('change', () => {
        state.tracks[i].note = Number(noteSelect.value);
        persist();
      });

      const vol = document.createElement('div');
      vol.className = 'track-vol';

      const range = document.createElement('input');
      range.type = 'range';
      range.min = '0';
      range.max = '1';
      range.step = '0.01';
      range.value = String(t.volume);
      range.setAttribute('aria-label', 'Track ' + (i + 1) + ' volume');
      range.style.setProperty('--fill', Math.round(t.volume * 100) + '%');
      range.style.setProperty('--fill-color', t.color);

      const volRead = document.createElement('span');
      volRead.className = 'track-vol-read';
      volRead.textContent = Math.round(t.volume * 100) + '%';

      range.addEventListener('input', () => {
        state.tracks[i].volume = engine.clamp01(range.value);
        volRead.textContent = Math.round(state.tracks[i].volume * 100) + '%';
        range.style.setProperty('--fill', Math.round(state.tracks[i].volume * 100) + '%');
        persist();
      });

      vol.appendChild(range);
      vol.appendChild(volRead);

      head.appendChild(dot);
      head.appendChild(nameInput);
      head.appendChild(waveChip);
      head.appendChild(muteBtn);
      head.appendChild(soloBtn);
      head.appendChild(noteSelect);
      head.appendChild(vol);

      const stepsWrap = document.createElement('div');
      stepsWrap.className = 'track-steps';
      const stepEls = [];
      for (let j = 0; j < STEPS; j++) {
        const cell = document.createElement('button');
        const on = Boolean(t.steps[j]);
        cell.className = 'step' + (on ? ' on' : '') + (j % engine.SNAP === 0 ? ' beat' : '');
        cell.type = 'button';
        cell.setAttribute('aria-pressed', String(on));
        cell.setAttribute('aria-label', 'Track ' + (i + 1) + ' step ' + (j + 1) + (on ? ' (on)' : ' (off)'));
        cell.title = 'Step ' + (j + 1) + (j % engine.SNAP === 0 ? ' (beat ' + (Math.floor(j / engine.SNAP) + 1) + ')' : '');
        cell.addEventListener('click', () => {
          state.tracks[i].steps[j] = !state.tracks[i].steps[j];
          const nowOn = state.tracks[i].steps[j];
          cell.classList.toggle('on', nowOn);
          cell.setAttribute('aria-pressed', String(nowOn));
          cell.setAttribute('aria-label', 'Track ' + (i + 1) + ' step ' + (j + 1) + (nowOn ? ' (on)' : ' (off)'));
          persist();
        });
        stepsWrap.appendChild(cell);
        stepEls.push(cell);
      }

      card.appendChild(head);
      card.appendChild(stepsWrap);
      tracksEl.appendChild(card);
      stepButtons.push(stepEls);
    }
  }

  /* ---------- Transport UI ---------- */
  function updateFill(el, pct) {
    el.style.setProperty('--fill', Math.round(pct) + '%');
  }

  function bpmPct() {
    return ((state.bpm - engine.MIN_BPM) / (engine.MAX_BPM - engine.MIN_BPM)) * 100;
  }

  function refreshTransport() {
    bpmSlider.value = String(state.bpm);
    bpmRead.textContent = String(state.bpm);
    updateFill(bpmSlider, bpmPct());

    masterSlider.value = String(state.masterVol);
    masterRead.textContent = Math.round(state.masterVol * 100) + '%';
    updateFill(masterSlider, state.masterVol * 100);

    metronomeBtn.classList.toggle('on', state.metronome);
    metronomeBtn.setAttribute('aria-pressed', String(state.metronome));
    metronomeBtn.textContent = state.metronome ? '◦ Tick' : '— Tick';

    loopRead.textContent = engine.formatClock(engine.loopSeconds(state.bpm)) + ' loop';
  }

  bpmSlider.addEventListener('input', () => {
    state.bpm = engine.clampBpm(bpmSlider.value);
    bpmRead.textContent = String(state.bpm);
    updateFill(bpmSlider, bpmPct());
    loopRead.textContent = engine.formatClock(engine.loopSeconds(state.bpm)) + ' loop';
    persist();
  });

  masterSlider.addEventListener('input', () => {
    state.masterVol = engine.clamp01(masterSlider.value);
    masterRead.textContent = Math.round(state.masterVol * 100) + '%';
    updateFill(masterSlider, state.masterVol * 100);
    if (masterGain) masterGain.gain.value = state.masterVol;
    persist();
  });

  metronomeBtn.addEventListener('click', () => {
    state.metronome = !state.metronome;
    metronomeBtn.classList.toggle('on', state.metronome);
    metronomeBtn.setAttribute('aria-pressed', String(state.metronome));
    metronomeBtn.textContent = state.metronome ? '◦ Tick' : '— Tick';
    persist();
  });

  playBtn.addEventListener('click', togglePlay);

  document.addEventListener('keydown', (e) => {
    if (e.key !== ' ' && e.code !== 'Space') return;
    const target = e.target;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
    if (typing) return;
    e.preventDefault();
    togglePlay();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) {
      // Pause rather than keep firing while the tab is hidden
      stopPlayback();
    }
  });

  buildRuler();
  buildTracks();
  refreshTransport();
})();
