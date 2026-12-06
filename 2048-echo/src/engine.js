/* 2048 Echo — pure game logic (no DOM).
 * Classic 2048 physics with a stacking-complications twist:
 *   Level 1: classic 2048
 *   Level 2 (score ≥ 512):   Echo — after a move that merges tiles, a ghost tile appears
 *   Level 3 (score ≥ 2048):  Rotation — every 12 moves the whole board spins 90° clockwise
 *   Level 4 (score ≥ 8192):  Frozen — 3 random cells become permanently blocked
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EchoEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SIZE = 4;
  const LEVELS = [
    { level: 1, min: 0,     name: 'Classic',  desc: 'Classic 2048 — first to 2048 wins' },
    { level: 2, min: 512,   name: 'Echo',      desc: 'After a move that merges tiles, a ghost tile appears' },
    { level: 3, min: 2048,  name: 'Rotation',  desc: 'Every 12 moves the whole board spins 90° clockwise' },
    { level: 4, min: 8192,  name: 'Frozen',    desc: '3 random cells frozen in place (blocked)' },
  ];
  const ROTATE_EVERY = 12;
  const GROW_TARGET = 2048;

  function makeBoard() { return Array.from({ length: SIZE }, () => Array(SIZE).fill(0)); }
  function makeFrozen() { return Array.from({ length: SIZE }, () => Array(SIZE).fill(false)); }

  function clone(state) {
    return {
      board: state.board.map((r) => r.slice()),
      frozen: state.frozen.map((r) => r.slice()),
      score: state.score,
      moves: state.moves,
      sinceRotation: state.sinceRotation,
      level: state.level,
      levelSeen: state.levelSeen,
      gameOver: state.gameOver,
      won: state.won,
    };
  }

  function newState() {
    return {
      board: makeBoard(),
      frozen: makeFrozen(),
      score: 0,
      moves: 0,
      sinceRotation: 0,
      level: 1,
      levelSeen: 1,
      gameOver: false,
      won: false,
    };
  }

  function levelFor(score) {
    let lv = 1;
    for (const l of LEVELS) if (score >= l.min) lv = l.level;
    return lv;
  }

  function activeRules(level) {
    return LEVELS.filter((l) => l.level >= 2 && level >= l.level);
  }

  function tileClass(value) {
    const known = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];
    if (known.includes(value)) return 't-' + value;
    return 't-super';
  }

  function boardToString(board, frozen) {
    const lines = [];
    for (let r = 0; r < SIZE; r++) {
      const row = [];
      for (let c = 0; c < SIZE; c++) row.push(frozen[r][c] ? 'F' : String(board[r][c] || 0));
      lines.push(row.join(' '));
    }
    return lines.join('\n');
  }

  function emptyCells(state) {
    const cells = [];
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++)
        if (!state.frozen[r][c] && state.board[r][c] === 0) cells.push({ r, c });
    return cells;
  }

  function mergeSegment(vals) {
    const arr = vals.filter((v) => v > 0);
    const out = [];
    let scoreDelta = 0, merges = 0;
    for (let i = 0; i < arr.length; i++) {
      if (i + 1 < arr.length && arr[i] === arr[i + 1]) {
        const doubled = arr[i] * 2;
        out.push(doubled);
        scoreDelta += doubled;
        merges++;
        i++;
      } else {
        out.push(arr[i]);
      }
    }
    while (out.length < vals.length) out.push(0);
    return { out, scoreDelta, merges };
  }

  /* positions: sorted grid-axis coordinates of the cells in a line segment
     get: pos => current value, set: (pos, value) => void                       */
  function slideCells(positions, get, set, dir, deltaOut) {
    let i = 0;
    while (i < positions.length) {
      let j = i;
      while (j + 1 < positions.length && positions[j + 1] === positions[j] + 1) j++;
      // segment = positions[i..j]
      const segVals = [];
      for (let k = i; k <= j; k++) segVals.push(get(positions[k]));
      const rev = dir === 'right' || dir === 'down';
      const ordered = rev ? segVals.slice().reverse() : segVals;
      const { out, scoreDelta, merges } = mergeSegment(ordered);
      const final = rev ? out.slice().reverse() : out;
      for (let k = 0; k < segVals.length; k++) set(positions[i + k], final[k]);
      deltaOut.scoreDelta += scoreDelta;
      deltaOut.merges += merges;
      i = j + 1;
    }
  }

  function move(state, dir) {
    const before = state.board.map((r) => r.slice());
    const delta = { scoreDelta: 0, merges: 0 };
    if (dir === 'left' || dir === 'right') {
      for (let r = 0; r < SIZE; r++) {
        const positions = [];
        for (let c = 0; c < SIZE; c++) if (!state.frozen[r][c]) positions.push(c);
        if (!positions.length) continue;
        slideCells(
          positions,
          (c) => state.board[r][c],
          (c, v) => { state.board[r][c] = v; },
          dir,
          delta
        );
      }
    } else {
      for (let c = 0; c < SIZE; c++) {
        const positions = [];
        for (let r = 0; r < SIZE; r++) if (!state.frozen[r][c]) positions.push(r);
        if (!positions.length) continue;
        slideCells(
          positions,
          (r) => state.board[r][c],
          (r, v) => { state.board[r][c] = v; },
          dir,
          delta
        );
      }
    }
    const moved =
      delta.scoreDelta > 0 ||
      state.board.some((row, r) => row.some((v, c) => v !== before[r][c]));
    state.score += delta.scoreDelta;
    return { moved, scoreDelta: delta.scoreDelta, merges: delta.merges };
  }

  function spawnTile(state, rng, value) {
    const cells = emptyCells(state);
    if (!cells.length) return false;
    const pick = cells[Math.floor(rng() * cells.length)];
    state.board[pick.r][pick.c] = value != null ? value : (rng() < 0.9 ? 2 : 4);
    return true;
  }

  function rotate90(state) {
    const nb = makeBoard();
    const nf = makeFrozen();
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        nb[c][SIZE - 1 - r] = state.board[r][c];
        nf[c][SIZE - 1 - r] = state.frozen[r][c];
      }
    state.board = nb;
    state.frozen = nf;
  }

  function freezeRandom(state, n, rng) {
    const empty = emptyCells(state);
    const count = Math.min(n, empty.length);
    for (let i = 0; i < count; i++) {
      const idx = Math.floor(rng() * empty.length);
      const pick = empty.splice(idx, 1)[0];
      state.frozen[pick.r][pick.c] = true;
      state.board[pick.r][pick.c] = 0;
    }
    return count;
  }

  function canMove(state) {
    for (const dir of ['left', 'right', 'up', 'down']) {
      const sim = clone(state);
      const { moved } = move(sim, dir);
      if (moved) return true;
    }
    return false;
  }

  function maxTileValue(state) {
    let max = 0;
    for (const row of state.board) for (const v of row) if (v > max) max = v;
    return max;
  }

  return {
    SIZE,
    LEVELS,
    ROTATE_EVERY,
    GROW_TARGET,
    makeBoard,
    makeFrozen,
    newState,
    clone,
    levelFor,
    activeRules,
    tileClass,
    boardToString,
    emptyCells,
    move,
    mergeSegment,
    spawnTile,
    rotate90,
    freezeRandom,
    canMove,
    maxTileValue,
    hasWin: (state) => maxTileValue(state) >= GROW_TARGET,
  };
});
