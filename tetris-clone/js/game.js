/* Tetris — rendering, input and game loop.
 * Classic script — runs in the browser with <script src="js/engine.js"> first. */
(function () {
  'use strict';

  const Engine = window.TetrisEngine;
  if (!Engine) {
    console.error('TetrisEngine missing — make sure js/engine.js loads first.');
    return;
  }

  const COLS = Engine.COLS;
  const ROWS = Engine.ROWS;
  const CELL = 30;
  const CANVAS_W = COLS * CELL;
  const CANVAS_H = ROWS * CELL;
  const MAX_SAMPLE = 100; // clamp per-frame delta to avoid huge jumps after tab switches

  const COLORS = {
    I: '#22d3ee',
    O: '#facc15',
    T: '#c084fc',
    S: '#4ade80',
    Z: '#fb7185',
    J: '#60a5fa',
    L: '#fb923c',
  };

  const CLEAR_FLASH_MS = 230;

  // ---------- DOM ----------
  const canvas = document.getElementById('boardCanvas');
  const ctx = canvas.getContext('2d');
  const holdCanvas = document.getElementById('holdCanvas');
  const holdCtx = holdCanvas.getContext('2d');
  const nextSlots = document.getElementById('nextSlots');
  const scoreEl = document.getElementById('scoreVal');
  const linesEl = document.getElementById('linesVal');
  const levelEl = document.getElementById('levelVal');
  const highEl = document.getElementById('highVal');
  const toast = document.getElementById('clearToast');
  const finalStats = document.getElementById('finalStats');
  const recordBadge = document.getElementById('newRecordBadge');
  const menuOverlay = document.getElementById('menuOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const overOverlay = document.getElementById('overOverlay');

  // ---------- DPR-aware canvas sizing ----------
  function fitCanvas(cv, context) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.getAttribute('width');
    const h = cv.getAttribute('height');
    cv.width = w * dpr;
    cv.height = h * dpr;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  fitCanvas(canvas, ctx);
  fitCanvas(holdCanvas, holdCtx);

  const nextCanvases = Array.from(document.querySelectorAll('.next-canvas'));
  const nextCtxs = nextCanvases.map((cv) => cv.getContext('2d'));
  nextCanvases.forEach((cv, i) => fitCanvas(cv, nextCtxs[i]));

  // ---------- state ----------
  let state;
  let ui = 'menu'; // menu | playing | paused | over
  let high = Number(localStorage.getItem('tetris-high') || 0) || 0;
  let dropTimer = 0;
  let displayScore = 0;
  let clearTimer = 0;

  const hold = {
    left: { held: false, time: 0, nextAt: 0 },
    right: { held: false, time: 0, nextAt: 0 },
    down: { held: false, time: 0, nextAt: 0 },
  };

  function cellGradient(context, type, y0, y1) {
    const base = COLORS[type] || '#94a3b8';
    const g = context.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, lighten(base, 0.35));
    g.addColorStop(0.5, base);
    g.addColorStop(1, darken(base, 0.3));
    return g;
  }

  function lighten(hex, amount) {
    const { r, g, b } = hexToRgb(hex);
    const t = Math.round(255 * amount);
    return `rgb(${Math.min(255, r + t)}, ${Math.min(255, g + t)}, ${Math.min(255, b + t)})`;
  }

  function darken(hex, amount) {
    const { r, g, b } = hexToRgb(hex);
    const t = Math.round(255 * amount);
    return `rgb(${Math.max(0, r - t)}, ${Math.max(0, g - t)}, ${Math.max(0, b - t)})`;
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  // ---------- geometry ----------
  function drawCell(context, x, y, type, cell, scale = 1) {
    const px = x * cell * scale;
    const py = y * cell * scale;
    const s = cell * scale - 2 * scale;
    const base = COLORS[type] || '#94a3b8';
    context.fillStyle = cellGradient(context, type, py, py + cell * scale);
    roundedRect(context, px + 1 * scale, py + 1 * scale, s, s, 5 * scale);
    context.fill();
    context.strokeStyle = darken(base, 0.45);
    context.lineWidth = Math.max(1, scale);
    context.stroke();
    // top highlight
    context.fillStyle = 'rgba(255,255,255,0.28)';
    context.fillRect(px + 3 * scale, py + 3 * scale, s - 6 * scale, Math.max(2, 3 * scale));
  }

  function roundedRect(context, x, y, w, h, r) {
    context.beginPath();
    if (typeof context.roundRect === 'function') {
      context.roundRect(x, y, w, h, r);
      return;
    }
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawPieceOn(context, matrix, atX, atY, type, cell, scale, ghost) {
    for (let my = 0; my < matrix.length; my++) {
      for (let mx = 0; mx < matrix[0].length; mx++) {
        if (!matrix[my][mx]) continue;
        const by = atY + my;
        const bx = atX + mx;
        if (by < 0) continue;
        if (ghost) {
          const base = COLORS[type] || '#94a3b8';
          const px = bx * cell * scale;
          const py = by * cell * scale;
          context.save();
          context.globalAlpha = 0.16;
          context.fillStyle = base;
          roundedRect(context, px + 1.5 * scale, py + 1.5 * scale, cell * scale - 3 * scale, cell * scale - 3 * scale, 5 * scale);
          context.fill();
          context.globalAlpha = 0.4;
          context.strokeStyle = base;
          context.lineWidth = 1.5 * scale;
          context.stroke();
          context.restore();
        } else {
          drawCell(context, bx, by, type, cell, scale);
        }
      }
    }
  }

  function drawMiniPiece(context, type, w, h) {
    context.clearRect(0, 0, w, h);
    if (!type) return;
    const matrix = Engine.SHAPE_MATRICES[type];
    const rows = matrix.length;
    const cols = matrix[0].length;
    const cell = Math.min((w - 8) / cols, (h - 8) / rows);
    const ox = Math.floor((w - cols * cell) / 2);
    const oy = Math.floor((h - rows * cell) / 2);

    // re-draw using local mini-cell to avoid global gradient context mismatch
    for (let my = 0; my < rows; my++) {
      for (let mx = 0; mx < cols; mx++) {
        if (!matrix[my][mx]) continue;
        const px = ox + mx * cell;
        const py = oy + my * cell;
        const base = COLORS[type] || '#94a3b8';
        const g = context.createLinearGradient(0, py, 0, py + cell);
        g.addColorStop(0, lighten(base, 0.35));
        g.addColorStop(0.5, base);
        g.addColorStop(1, darken(base, 0.3));
        context.fillStyle = g;
        roundedRect(context, px + 1, py + 1, cell - 2, cell - 2, Math.max(3, cell * 0.18));
        context.fill();
        context.strokeStyle = darken(base, 0.45);
        context.lineWidth = 1;
        context.stroke();
      }
    }
  }

  // ---------- rendering ----------
  function drawBoard(now) {
    ctx.save();
    // background
    ctx.fillStyle = '#0b1020';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // subtle grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < COLS; x++) {
      ctx.moveTo(x * CELL + 0.5, 0);
      ctx.lineTo(x * CELL + 0.5, CANVAS_H);
    }
    for (let y = 1; y < ROWS; y++) {
      ctx.moveTo(0, y * CELL + 0.5);
      ctx.lineTo(CANVAS_W, y * CELL + 0.5);
    }
    ctx.stroke();

    // placed cells
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const cell = state.board[y][x];
        if (!cell) continue;
        drawCell(ctx, x, y, cell, CELL, 1);
      }
    }

    // pending-clear flash
    if (state.pendingClearRows) {
      const t = now / 36;
      const pulse = 0.32 + 0.2 * Math.sin(t);
      ctx.fillStyle = `rgba(255,255,255,${pulse})`;
      for (const row of state.pendingClearRows) {
        ctx.fillRect(0, row * CELL, CANVAS_W, CELL);
      }
    }

    // ghost + current piece
    if (state.current && !state.pendingClearRows && ui !== 'over') {
      const p = state.current;
      const ghost = Engine.ghostRow(state);
      if (ghost !== null && ghost !== p.y) {
        drawPieceOn(ctx, p.matrix, p.x, ghost, p.type, CELL, 1, true);
      }
      ctx.save();
      ctx.shadowColor = COLORS[p.type] || '#fff';
      ctx.shadowBlur = 14;
      drawPieceOn(ctx, p.matrix, p.x, p.y, p.type, CELL, 1, false);
      ctx.restore();
    }

    ctx.restore();
  }

  function drawSidePanels() {
    drawMiniPiece(holdCtx, state.hold, holdCanvas.width / getDeviceScale(), holdCanvas.height / getDeviceScale());

    nextCanvases.forEach((cv, i) => {
      const type = state.queue[i];
      drawMiniPiece(nextCtxs[i], type, cv.width / getDeviceScale(), cv.height / getDeviceScale());
    });
  }

  function getDeviceScale() {
    return Math.min(2, window.devicePixelRatio || 1);
  }

  // ---------- HUD ----------
  function updateHUD() {
    const shown = Math.round(displayScore);
    if (scoreEl.textContent !== String(shown)) scoreEl.textContent = shown;
    if (linesEl.textContent !== String(state.lines)) linesEl.textContent = state.lines;
    if (levelEl.textContent !== String(state.level)) levelEl.textContent = state.level;
    if (highEl.textContent !== String(high)) highEl.textContent = high;
  }

  function showClearToast(info) {
    const labels = ['', 'Single', 'Double', 'Triple', 'TETRIS!'];
    let text = `${labels[info.count] || info.count + ' lines'}  +${info.points}`;
    if (info.leveledUp) text += `  ▲ Level ${state.level}`;
    toast.textContent = text;
    toast.classList.remove('show');
    void toast.offsetWidth;
    toast.classList.add('show');
  }

  // ---------- lifecycle ----------
  function hideOverlays() {
    menuOverlay.hidden = true;
    pauseOverlay.hidden = true;
    overOverlay.hidden = true;
  }

  function startGame() {
    state = Engine.createGame();
    ui = 'playing';
    dropTimer = 0;
    clearTimer = 0;
    displayScore = 0;
    resetKeys();
    hideOverlays();
    updateHighDisplay();
  }

  function enterGameOver() {
    if (ui !== 'playing') return;
    ui = 'over';
    resetKeys();
    const isRecord = state.score > high;
    if (isRecord) {
      high = state.score;
      try { localStorage.setItem('tetris-high', String(high)); } catch (_) { /* storage unavailable */ }
    }
    finalStats.textContent = `Score ${state.score} · Lines ${state.lines} · Level ${state.level}`;
    recordBadge.hidden = !isRecord;
    overOverlay.hidden = false;
  }

  function resetKeys() {
    for (const key of Object.keys(hold)) hold[key].held = false;
  }

  function updateHighDisplay() {
    highEl.textContent = high;
  }

  function pauseGame() {
    if (ui !== 'playing') return;
    ui = 'paused';
    resetKeys();
    pauseOverlay.hidden = false;
  }

  function resumeFromPause() {
    if (ui !== 'paused') return;
    ui = 'playing';
    resetKeys();
    pauseOverlay.hidden = true;
  }

  function showMenu() {
    ui = 'menu';
    resetKeys();
    menuOverlay.hidden = false;
    pauseOverlay.hidden = true;
    overOverlay.hidden = true;
  }

  // ---------- input ----------
  function currentInputAllowed() {
    return ui === 'playing' && state.status === 'playing' && !state.pendingClearRows;
  }

  function doMove(dx) {
    if (!currentInputAllowed()) return;
    Engine.movePiece(state, dx, 0);
  }

  function doSoftDrop() {
    if (!currentInputAllowed()) return;
    const moved = Engine.softDrop(state);
    if (!moved) {
      const info = Engine.lockCurrentPiece(state);
      if (info && info.pending) clearTimer = CLEAR_FLASH_MS;
    }
  }

  function doRotateCW() {
    if (!currentInputAllowed()) return;
    Engine.rotatePiece(state, 1);
  }

  function doRotateCCW() {
    if (!currentInputAllowed()) return;
    Engine.rotatePiece(state, -1);
  }

  function doHardDrop() {
    if (!currentInputAllowed()) return;
    Engine.hardDrop(state);
    if (state.pendingClearRows) clearTimer = CLEAR_FLASH_MS;
  }

  function doHold() {
    if (!currentInputAllowed()) return;
    Engine.holdCurrentPiece(state);
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Enter') {
      if (ui === 'menu' || ui === 'over') startGame();
      else if (ui === 'paused') resumeFromPause();
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (ui === 'playing') pauseGame();
      else if (ui === 'paused') resumeFromPause();
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'ArrowDown' || e.code === 'ArrowUp' || e.code === 'Space' || e.code === 'KeyX' || e.code === 'KeyZ' || e.code === 'KeyC') {
      e.preventDefault();
    }
    if (ui !== 'playing' || state.status !== 'playing') return;
    if (e.repeat) return;

    switch (e.code) {
      case 'ArrowLeft':
        doMove(-1);
        startHold('left');
        break;
      case 'ArrowRight':
        doMove(1);
        startHold('right');
        break;
      case 'ArrowDown':
        doSoftDrop();
        startHold('down');
        break;
      case 'ArrowUp':
      case 'KeyX':
        doRotateCW();
        break;
      case 'KeyZ':
        doRotateCCW();
        break;
      case 'Space':
        doHardDrop();
        break;
      case 'KeyC':
        doHold();
        break;
    }
  }

  function startHold(dir) {
    hold[dir].held = true;
    hold[dir].time = 0;
    hold[dir].nextAt = dir === 'down' ? 110 : 160;
  }

  function onKeyUp(e) {
    if (e.code === 'ArrowLeft') hold.left.held = false;
    else if (e.code === 'ArrowRight') hold.right.held = false;
    else if (e.code === 'ArrowDown') hold.down.held = false;
  }

  function tickAutoRepeat(dt) {
    for (const dir of ['left', 'right', 'down']) {
      const st = hold[dir];
      if (!st.held) continue;
      st.time += dt;
      const period = dir === 'down' ? 42 : 56;
      if (st.time >= st.nextAt) {
        st.time = 0;
        st.nextAt = period;
        if (dir === 'down') doSoftDrop();
        else doMove(dir === 'left' ? -1 : 1);
      }
    }
  }

  // Touch buttons
  const touchButtons = Array.from(document.querySelectorAll('.touch-btn'));
  function bindTouch(btn, action) {
    const down = (e) => {
      e.preventDefault();
      action('down');
    };
    const up = (e) => {
      e.preventDefault();
      action('up');
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
  }

  const actions = {
    left: (phase) => (phase === 'down' ? (doMove(-1), startHold('left')) : (hold.left.held = false)),
    right: (phase) => (phase === 'down' ? (doMove(1), startHold('right')) : (hold.right.held = false)),
    down: (phase) => (phase === 'down' ? (doSoftDrop(), startHold('down')) : (hold.down.held = false)),
    rotateCW: (phase) => phase === 'down' && doRotateCW(),
    rotateCCW: (phase) => phase === 'down' && doRotateCCW(),
    hold: (phase) => phase === 'down' && doHold(),
    hardDrop: (phase) => phase === 'down' && doHardDrop(),
  };

  touchButtons.forEach((btn) => {
    const action = actions[btn.dataset.action];
    if (action) bindTouch(btn, action);
  });

  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);

  // Pause when the tab is hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ui === 'playing') pauseGame();
  });

  // ---------- wiring buttons ----------
  document.getElementById('startBtn').addEventListener('click', startGame);
  document.getElementById('resumeBtn').addEventListener('click', resumeFromPause);
  document.getElementById('restartPauseBtn').addEventListener('click', startGame);
  document.getElementById('restartBtn').addEventListener('click', startGame);
  document.getElementById('menuBtn').addEventListener('click', () => { showMenu(); });

  // ---------- loop ----------
  let lastTs = 0;

  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dt = ts - lastTs;
    lastTs = ts;
    if (dt > MAX_SAMPLE) dt = MAX_SAMPLE;

    if (ui === 'playing') {
      if (state.status === 'over') {
        enterGameOver();
      } else {
        tickAutoRepeat(dt);
        if (state.pendingClearRows) {
          clearTimer -= dt;
          if (clearTimer <= 0) {
            const info = Engine.finishClear(state);
            if (info && info.count > 0) showClearToast(info);
          }
        } else {
          dropTimer += dt;
          const interval = Engine.dropIntervalMs(state.level);
          let guard = 0;
          while (dropTimer >= interval && guard < 60) {
            dropTimer -= interval;
            guard += 1;
            if (!Engine.movePiece(state, 0, 1)) {
              const info = Engine.lockCurrentPiece(state);
              if (info && info.pending) clearTimer = CLEAR_FLASH_MS;
              break;
            }
          }
          if (guard >= 60) dropTimer = 0;
        }
      }
    }

    // score easing
    displayScore += (state.score - displayScore) * Math.min(1, dt / 80);
    if (Math.abs(state.score - displayScore) < 1) displayScore = state.score;

    drawBoard(ts);
    drawSidePanels();
    updateHUD();
  }

  // init
  state = Engine.createGame();
  ui = 'menu';
  menuOverlay.hidden = false;
  updateHighDisplay();
  requestAnimationFrame(frame);
})();
