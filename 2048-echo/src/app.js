/* 2048 Echo — UI driver. Rules live in src/engine.js (pure logic). */
(function () {
  'use strict';
  const engine = window.EchoEngine;
  const BEST_KEY = '2048-echo-best';
  const rng = Math.random;

  const boardEl = document.getElementById('board');
  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');
  const levelChip = document.getElementById('level-chip');
  const movesChip = document.getElementById('moves-chip');
  const rulesList = document.getElementById('rules-list');
  const toastEl = document.getElementById('toast');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayBody = document.getElementById('overlay-body');
  const overlayPrimary = document.getElementById('overlay-primary');
  const overlaySecondary = document.getElementById('overlay-secondary');
  const newGameBtn = document.getElementById('new-game');

  const cells = [];
  for (let r = 0; r < engine.SIZE; r++) {
    for (let c = 0; c < engine.SIZE; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.setAttribute('role', 'gridcell');
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      boardEl.appendChild(cell);
      cells.push(cell);
    }
  }

  let state;
  let best = Number(localStorage.getItem(BEST_KEY)) || 0;

  function reset() {
    state = engine.newState();
    engine.spawnTile(state, rng);
    engine.spawnTile(state, rng);
    hideOverlay();
  }

  function saveBest() {
    if (state.score > best) {
      best = state.score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (_) {}
    }
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(showToast.t);
    showToast.t = setTimeout(() => toastEl.classList.add('hidden'), 2000);
  }

  function hideOverlay() {
    overlay.classList.add('hidden');
  }

  function fmt(n) { return n.toLocaleString('en-US'); }

  function cellAt(r, c) { return cells[r * engine.SIZE + c]; }

  function render() {
    for (let r = 0; r < engine.SIZE; r++) {
      for (let c = 0; c < engine.SIZE; c++) {
        const cell = cellAt(r, c);
        const value = state.board[r][c];
        const frozen = state.frozen[r][c];
        cell.className = 'cell';
        if (frozen) {
          cell.classList.add('frozen');
          cell.textContent = '❄';
          cell.title = 'Frozen — blocked cell';
        } else if (value > 0) {
          cell.classList.add('has', engine.tileClass(value));
          cell.textContent = fmt(value);
          cell.title = 'Tile ' + value;
        } else {
          cell.textContent = '';
          cell.title = '';
        }
      }
    }

    scoreEl.textContent = fmt(state.score);
    bestEl.textContent = fmt(Math.max(best, state.score));
    levelChip.textContent = 'Level ' + state.level;
    movesChip.textContent = fmt(state.moves) + ' move' + (state.moves === 1 ? '' : 's');

    const rules = engine.activeRules(state.level);
    rulesList.innerHTML = '';
    if (state.level < 2) {
      const li = document.createElement('li');
      li.className = 'classic';
      li.innerHTML = '<span class="rule-name">Classic</span><span>Classic 2048 — no complications yet</span>';
      rulesList.appendChild(li);
    }
    for (const rule of rules) {
      const li = document.createElement('li');
      li.innerHTML = '<span class="rule-name">' + rule.name + '</span><span>' + rule.desc + '</span>';
      rulesList.appendChild(li);
    }
  }

  function doMove(dir) {
    if (state.gameOver) return;
    if (!overlay.classList.contains('hidden')) return; // block input while an overlay is open
    const { moved, merges } = engine.move(state, dir);
    if (!moved) return;

    state.moves++;
    state.sinceRotation++;

    // level-up detection (based on new score)
    const lv = engine.levelFor(state.score);
    if (lv > state.levelSeen) {
      state.levelSeen = lv;
      state.level = lv;
      const rule = engine.LEVELS.find((l) => l.level === lv);
      showToast('Level ' + lv + ' · ' + rule.name + ' unlocked');
      if (lv >= 4) {
        const frozenCount = engine.freezeRandom(state, 3, rng);
        showToast('Level ' + lv + ' · Frozen — ' + frozenCount + ' cell' + (frozenCount === 1 ? '' : 's') + ' blocked');
      }
    }

    // Echo: a move with merges spawns a ghost tile
    if (lv >= 2 && merges > 0) {
      engine.spawnTile(state, rng, rng() < 0.85 ? 2 : 4);
    }

    // Rotation: every ROTATE_EVERY moves the board spins
    if (lv >= 3 && state.sinceRotation >= engine.ROTATE_EVERY) {
      engine.rotate90(state);
      state.sinceRotation = 0;
      showToast('Board rotated 90° clockwise');
    }

    // classic spawn
    engine.spawnTile(state, rng);

    // win / game over
    if (!state.won && engine.hasWin(state)) {
      state.won = true;
      overlayTitle.textContent = 'You built a 2048!';
      overlayBody.textContent = 'Infinite mode — the complications keep stacking. Keep going, or start a fresh game.';
      overlayPrimary.textContent = 'Keep playing';
      overlaySecondary.textContent = 'New game';
      overlaySecondary.classList.remove('hidden');
      overlaySecondary.classList.add('ghost-btn');
      overlay.classList.remove('hidden');
    } else if (!engine.canMove(state)) {
      state.gameOver = true;
      overlayTitle.textContent = 'Game over';
      overlayBody.textContent = 'Score ' + fmt(state.score) + ' after ' + fmt(state.moves) + ' moves. ' + fmt(best) + ' is the best run so far.';
      overlayPrimary.textContent = 'New game';
      overlaySecondary.classList.add('hidden');
      overlay.classList.remove('hidden');
    }

    saveBest();
    render();
  }

  document.addEventListener('keydown', (e) => {
    const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
    const dir = map[e.key];
    if (dir) {
      e.preventDefault();
      doMove(dir);
    }
  });

  document.querySelectorAll('.arrow').forEach((btn) => {
    btn.addEventListener('click', () => doMove(btn.dataset.dir));
  });

  newGameBtn.addEventListener('click', () => {
    reset();
    showToast('New game');
    render();
  });

  overlayPrimary.addEventListener('click', () => {
    if (state.gameOver) {
      reset();
      render();
    } else {
      hideOverlay(); // keep playing
    }
  });
  overlaySecondary.addEventListener('click', () => {
    reset();
    render();
  });

  reset();
  render();
})();
