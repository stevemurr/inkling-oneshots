/* Generative Gallery — UI driver.
 * All art logic lives in src/engine.js (pure, testable). The same seed
 * always produces the same image: no AI, no network.
 */
(function () {
  'use strict';
  const engine = window.GalleryEngine;

  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const seedInput = document.getElementById('seed-input');
  const randomizeBtn = document.getElementById('randomize-btn');
  const downloadBtn = document.getElementById('download-btn');
  const seedChip = document.getElementById('seed-chip');
  const modeChip = document.getElementById('mode-chip');
  const modeButtons = document.querySelectorAll('#mode-buttons .seg');
  const paletteButtons = document.getElementById('palette-buttons');

  const state = {
    seed: defaultSeed(),
    mode: 'flow',
    palette: 'ocean',
  };

  function defaultSeed() {
    const adjectives = ['windy', 'amber', 'quiet', 'bold', 'soft', 'glass', 'vivid', 'ember'];
    const nouns = ['spiral', 'lantern', 'dune', 'aurora', 'harbor', 'prism', 'foxglove', 'tide'];
    return adjectives[Math.floor(Math.random() * adjectives.length)] + '-' + nouns[Math.floor(Math.random() * nouns.length)];
  }

  function palette() {
    return engine.PALETTES[state.palette] || engine.PALETTES.ocean;
  }

  function render() {
    const seed = state.seed.trim() || 'untitled';
    const rand = engine.rngFor(seed);
    const noise = engine.makeValueNoise(engine.rngFor(seed + ':noise'));
    const pal = palette();

    if (state.mode === 'flow') engine.drawFlowField(ctx, noise, pal, rand);
    else if (state.mode === 'landscape') engine.drawLandscape(ctx, noise, pal);
    else engine.drawBauhaus(ctx, rand, pal);

    seedChip.textContent = seed;
    modeChip.textContent = engine.MODES[state.mode].label;
  }

  function buildPaletteButtons() {
    paletteButtons.innerHTML = '';
    Object.keys(engine.PALETTES).forEach((key) => {
      const pal = engine.PALETTES[key];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'palette-btn';
      b.setAttribute('aria-pressed', String(key === state.palette));
      b.innerHTML =
        '<span class="swatch-strip" style="background:linear-gradient(90deg,' + pal.stops.join(',') + ');"></span>' +
        '<span class="palette-name">' + pal.label + '</span>';
      b.addEventListener('click', () => {
        state.palette = key;
        syncPaletteButtons();
        render();
      });
      paletteButtons.appendChild(b);
    });
  }

  function syncPaletteButtons() {
    Array.from(paletteButtons.children).forEach((b, i) => {
      const key = Object.keys(engine.PALETTES)[i];
      const active = key === state.palette;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }

  function syncModeButtons() {
    modeButtons.forEach((b) => {
      const active = b.dataset.mode === state.mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }

  // ---------- events ----------
  modeButtons.forEach((b) =>
    b.addEventListener('click', () => {
      state.mode = b.dataset.mode;
      syncModeButtons();
      render();
    })
  );

  let seedDebounce = null;
  seedInput.addEventListener('input', () => {
    clearTimeout(seedDebounce);
    seedDebounce = setTimeout(() => {
      state.seed = seedInput.value;
      render();
    }, 160);
  });
  seedInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      state.seed = seedInput.value;
      render();
    }
  });

  randomizeBtn.addEventListener('click', () => {
    const words = ['bloom', 'drift', 'echo', 'flare', 'glow', 'haven', 'iris', 'jade', 'leaf', 'nova', 'pulse', 'ridge', 'sparrow', 'cinder', 'mist'];
    const sounds = 'abcdefghjkmnpqrstuvwxyz';
    const sound = sounds[Math.floor(Math.random() * sounds.length)] + sounds[Math.floor(Math.random() * sounds.length)] + sounds[Math.floor(Math.random() * sounds.length)];
    state.seed = words[Math.floor(Math.random() * words.length)] + '-' + sound;
    seedInput.value = state.seed;
    render();
  });

  downloadBtn.addEventListener('click', () => {
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'generative-' + (state.seed || 'untitled').replace(/[^a-z0-9-]+/gi, '-') + '.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, 'image/png');
  });

  // ---------- init ----------
  seedInput.value = state.seed;
  buildPaletteButtons();
  syncPaletteButtons();
  syncModeButtons();
  render();
})();
