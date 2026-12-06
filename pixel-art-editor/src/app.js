/* Pixel Art Editor — UI driver. All state lives in-memory + localStorage. */
(function () {
  'use strict';

  const PALETTE = [
    '#000000', '#27272a', '#52525b', '#a1a1aa', '#e4e4e7', '#ffffff',
    '#f87171', '#ef4444', '#f97316', '#f59e0b', '#fbbf24', '#fde047',
    '#4ade80', '#22c55e', '#16a34a', '#2dd4bf', '#06b6d4', '#38bdf8',
    '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#ec4899', '#f43f5e',
  ];
  const CELL = 16;               // internal pixels per cell
  const EXPORT_SCALE = 32;       // export pixels per cell
  const SAVE_KEY = 'pixel-art-editor:v1';

  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const wrap = document.getElementById('canvas-wrap');
  const preview = document.getElementById('brush-preview');
  const hoverInfo = document.getElementById('hover-info');
  const paletteEl = document.getElementById('palette');
  const sizeSelect = document.getElementById('size-select');
  const brushButtons = document.querySelectorAll('#brush-buttons .seg');
  const modeButtons = document.querySelectorAll('#mode-buttons .seg');
  const gridToggle = document.getElementById('grid-toggle');
  const clearBtn = document.getElementById('clear-btn');
  const exportBtn = document.getElementById('export-btn');

  function blankGrid(n) {
    return Array.from({ length: n }, () => Array(n).fill(null));
  }

  let state = {
    size: 32,
    grid: blankGrid(32),
    color: PALETTE[0],
    brush: 1,
    mode: 'draw',          // 'draw' | 'fill' | 'erase'
    showGrid: true,
    undo: [],
  };

  // ---------- persistence ----------
  function loadSaved() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const obj = JSON.parse(raw);
      if (
        obj && Number.isInteger(obj.size) &&
        obj.size >= 8 && obj.size <= 64 &&
        Array.isArray(obj.grid) && obj.grid.length === obj.size &&
        obj.grid.every((row) => Array.isArray(row) && row.length === obj.size)
      ) {
        state.size = obj.size;
        state.grid = obj.grid.map((row) => row.slice());
      }
    } catch (_) {
      // corrupted or unavailable storage — start fresh
    }
  }

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ size: state.size, grid: state.grid }));
    } catch (_) {}
  }

  function saveSoon() {
    clearTimeout(saveSoon.t);
    saveSoon.t = setTimeout(save, 250);
  }

  function pushUndo() {
    state.undo.push(JSON.stringify(state.grid));
    if (state.undo.length > 40) state.undo.shift();
  }

  // ---------- rendering ----------
  function setCanvasSize() {
    canvas.width = state.size * CELL;
    canvas.height = state.size * CELL;
  }

  function render() {
    const n = state.size;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const v = state.grid[r][c];
        if (v == null) continue;
        ctx.fillStyle = v;
        ctx.fillRect(c * CELL, r * CELL, CELL, CELL);
      }
    }
    if (state.showGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        ctx.moveTo(i * CELL + 0.5, 0);
        ctx.lineTo(i * CELL + 0.5, canvas.height);
        ctx.moveTo(0, i * CELL + 0.5);
        ctx.lineTo(canvas.width, i * CELL + 0.5);
      }
      ctx.stroke();
    }
  }

  // ---------- brush / modes ----------
  function cellFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * state.size);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * state.size);
    if (x < 0 || y < 0 || x >= state.size || y >= state.size) return null;
    return { x, y };
  }

  function paintAt(x, y) {
    const n = state.size;
    const b = state.brush;
    const color = state.mode === 'erase' ? null : state.color;
    for (let i = 0; i < b; i++)
      for (let j = 0; j < b; j++) {
        const r = y + i, c = x + j;
        if (r < n && c < n) state.grid[r][c] = color;
      }
    saveSoon();
    render();
  }

  function floodFill(startCol, startRow) {
    const n = state.size;
    const target = state.grid[startRow][startCol];
    const color = state.mode === 'erase' ? null : state.color;
    if (target === color) return;
    const queue = [[startRow, startCol]];
    const seen = new Set([startRow * n + startCol]);
    let qi = 0;
    while (qi < queue.length) {
      const [r, c] = queue[qi++];
      state.grid[r][c] = color;
      if (r + 1 < n && !seen.has((r + 1) * n + c) && state.grid[r + 1][c] === target) {
        seen.add((r + 1) * n + c); queue.push([r + 1, c]);
      }
      if (r - 1 >= 0 && !seen.has((r - 1) * n + c) && state.grid[r - 1][c] === target) {
        seen.add((r - 1) * n + c); queue.push([r - 1, c]);
      }
      if (c + 1 < n && !seen.has(r * n + c + 1) && state.grid[r][c + 1] === target) {
        seen.add(r * n + c + 1); queue.push([r, c + 1]);
      }
      if (c - 1 >= 0 && !seen.has(r * n + c - 1) && state.grid[r][c - 1] === target) {
        seen.add(r * n + c - 1); queue.push([r, c - 1]);
      }
    }
    saveSoon();
    render();
  }

  function undo() {
    const prev = state.undo.pop();
    if (!prev) return;
    try {
      const grid = JSON.parse(prev);
      if (
        Array.isArray(grid) && grid.length === state.size &&
        grid.every((row) => Array.isArray(row) && row.length === state.size)
      ) {
        state.grid = grid;
        render();
        saveSoon();
      }
    } catch (_) {}
  }

  // ---------- UI sync ----------
  function syncPalette() {
    const swatches = paletteEl.children;
    for (let i = 0; i < swatches.length; i++) {
      swatches[i].classList.toggle('active', PALETTE[i] === state.color);
    }
  }
  function syncModes() {
    modeButtons.forEach((b) => {
      const active = b.dataset.mode === state.mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    brushButtons.forEach((b) => { b.disabled = (state.mode === 'fill'); });
    syncPalette();
  }
  function syncBrushes() {
    brushButtons.forEach((b) => {
      const active = Number(b.dataset.brush) === state.brush;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }
  function syncGridToggle() {
    gridToggle.textContent = state.showGrid ? 'Grid: on' : 'Grid: off';
    gridToggle.setAttribute('aria-pressed', String(state.showGrid));
    gridToggle.classList.toggle('active', state.showGrid);
  }

  function buildPalette() {
    PALETTE.forEach((hex, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch';
      b.style.background = hex;
      b.setAttribute('aria-label', 'Select color ' + hex);
      b.title = hex;
      b.addEventListener('click', () => {
        state.color = hex;
        // selecting a color switches away from eraser
        if (state.mode === 'erase') state.mode = 'draw';
        syncModes();
        syncBrushes();
      });
      paletteEl.appendChild(b);
    });
  }

  // ---------- preview + hover info ----------
  function updatePreview(e) {
    const cell = cellFromEvent(e);
    if (!cell) {
      preview.classList.add('hidden');
      hoverInfo.textContent = 'Hover the canvas to inspect a cell';
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const per = rect.width / state.size;
    preview.style.width = per * state.brush + 'px';
    preview.style.height = per * state.brush + 'px';
    preview.style.left = per * cell.x + 'px';
    preview.style.top = per * cell.y + 'px';
    preview.classList.remove('hidden');
    const modeLabel = state.mode === 'erase' ? 'erase'
      : state.mode === 'fill' ? 'fill'
      : 'draw';
    hoverInfo.textContent =
      'Cell ' + (cell.x + 1) + ',' + (cell.y + 1) + ' · ' + modeLabel +
      (state.mode === 'fill' ? '' : ' · ' + state.brush + '×' + state.brush);
  }

  // ---------- events ----------
  let drawing = false;

  canvas.addEventListener('pointerdown', (e) => {
    const cell = cellFromEvent(e);
    if (!cell) return;
    e.preventDefault();
    drawing = true;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    pushUndo();
    if (state.mode === 'fill') floodFill(cell.x, cell.y);
    else paintAt(cell.x, cell.y);
  });

  canvas.addEventListener('pointermove', (e) => {
    updatePreview(e);
    if (!drawing || state.mode === 'fill') return;
    const cell = cellFromEvent(e);
    if (cell) paintAt(cell.x, cell.y);
  });

  canvas.addEventListener('pointerup', () => { drawing = false; });
  canvas.addEventListener('pointercancel', () => { drawing = false; });
  canvas.addEventListener('pointerleave', () => { preview.classList.add('hidden'); });

  modeButtons.forEach((b) =>
    b.addEventListener('click', () => {
      state.mode = b.dataset.mode;
      syncModes();
    })
  );

  brushButtons.forEach((b) =>
    b.addEventListener('click', () => {
      state.brush = Number(b.dataset.brush);
      syncBrushes();
    })
  );

  sizeSelect.addEventListener('change', () => {
    const newSize = Number(sizeSelect.value);
    if (newSize === state.size) return;
    const ok = window.confirm(
      'Switch to ' + newSize + '×' + newSize + '?\n\nThe current drawing will be cleared (undo is reset).'
    );
    if (!ok) {
      sizeSelect.value = String(state.size);
      return;
    }
    state.size = newSize;
    state.grid = blankGrid(newSize);
    state.undo = [];
    setCanvasSize();
    render();
    saveSoon();
  });

  gridToggle.addEventListener('click', () => {
    state.showGrid = !state.showGrid;
    syncGridToggle();
    render();
  });

  clearBtn.addEventListener('click', () => {
    if (!window.confirm('Clear the whole canvas?')) return;
    pushUndo();
    state.grid = blankGrid(state.size);
    render();
    saveSoon();
  });

  exportBtn.addEventListener('click', () => {
    const off = document.createElement('canvas');
    off.width = state.size * EXPORT_SCALE;
    off.height = state.size * EXPORT_SCALE;
    const octx = off.getContext('2d');
    for (let r = 0; r < state.size; r++)
      for (let c = 0; c < state.size; c++) {
        const v = state.grid[r][c];
        if (v == null) continue;
        octx.fillStyle = v;
        octx.fillRect(c * EXPORT_SCALE, r * EXPORT_SCALE, EXPORT_SCALE, EXPORT_SCALE);
      }
    off.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'pixel-art-' + state.size + 'x' + state.size + '.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, 'image/png');
  });

  document.addEventListener('keydown', (e) => {
    const target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 'd') state.mode = 'draw';
    else if (k === 'e') state.mode = 'erase';
    else if (k === 'f') state.mode = 'fill';
    else if (k === 'g') state.showGrid = !state.showGrid;
    else if (k === '[' ) state.brush = Math.max(1, state.brush - 1);
    else if (k === ']') state.brush = Math.min(4, state.brush + 1);
    else return;
    e.preventDefault();
    syncModes();
    syncBrushes();
    syncGridToggle();
    render();
  });

  // undo button? (keyboard only — plus native undo support via ctrl-z)
  // ---------- init ----------
  loadSaved();
  setCanvasSize();
  sizeSelect.value = String(state.size);
  buildPalette();
  syncModes();
  syncBrushes();
  syncGridToggle();
  render();
})();
