/* Tetris game engine — pure logic, no DOM.
 * Works in the browser (window.TetrisEngine) and in Node (module.exports)
 * so the same code paths are exercised by unit tests. */
(function (global) {
  'use strict';

  const COLS = 10;
  const ROWS = 20;
  const QUEUE_LENGTH = 5;

  const PIECES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

  const SHAPE_MATRICES = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    O: [[1, 1], [1, 1]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
  };

  // Points awarded for clearing n lines, before multiplying by level.
  const SCORES = [0, 100, 300, 500, 800];

  function createEmptyBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  }

  function rotateMatrix(matrix, dir) {
    const rows = matrix.length;
    const cols = matrix[0].length;
    const newM = Array.from({ length: cols }, () => Array(rows).fill(0));
    if (dir > 0) {
      // clockwise
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++)
          newM[x][rows - 1 - y] = matrix[y][x];
    } else {
      // counterclockwise
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++)
          newM[cols - 1 - x][y] = matrix[y][x];
    }
    return newM;
  }

  function collides(board, matrix, x, y) {
    for (let my = 0; my < matrix.length; my++) {
      for (let mx = 0; mx < matrix[0].length; mx++) {
        if (!matrix[my][mx]) continue;
        const by = y + my;
        const bx = x + mx;
        if (bx < 0 || bx >= COLS || by >= ROWS) return true;
        if (by >= 0 && board[by][bx]) return true;
      }
    }
    return false;
  }

  function createPiece(type) {
    const matrix = SHAPE_MATRICES[type].map((row) => [...row]);
    const w = matrix[0].length;
    return { type, matrix, x: Math.floor((COLS - w) / 2), y: 0 };
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function nextBag(state) {
    state.bag = [...PIECES];
    for (let i = state.bag.length - 1; i > 0; i--) {
      const j = Math.floor(state.rng() * (i + 1));
      const tmp = state.bag[i];
      state.bag[i] = state.bag[j];
      state.bag[j] = tmp;
    }
  }

  function drawPieceType(state) {
    if (!state.bag || state.bag.length === 0) nextBag(state);
    return state.bag.pop();
  }

  function spawnFromQueue(state) {
    while (state.queue.length < QUEUE_LENGTH) state.queue.push(drawPieceType(state));
    const type = state.queue.shift();
    while (state.queue.length < QUEUE_LENGTH) state.queue.push(drawPieceType(state));
    state.current = createPiece(type);
    state.holdUsed = false;
    if (collides(state.board, state.current.matrix, state.current.x, state.current.y)) {
      state.status = 'over';
    }
    return state.current;
  }

  function createGame(options = {}) {
    const state = {
      rng: options.rng || Math.random,
      board: createEmptyBoard(),
      bag: [],
      queue: [],
      current: null,
      hold: null,
      holdUsed: false,
      score: 0,
      lines: 0,
      level: 1,
      status: 'playing',
      pendingClearRows: null,
      lastClear: null,
    };
    spawnFromQueue(state);
    return state;
  }

  function movePiece(state, dx, dy) {
    const p = state.current;
    if (!p || state.status !== 'playing' || state.pendingClearRows) return false;
    if (!collides(state.board, p.matrix, p.x + dx, p.y + dy)) {
      p.x += dx;
      p.y += dy;
      return true;
    }
    return false;
  }

  const KICK_CW = [[0, 0], [1, 0], [-1, 0], [0, -1], [0, 1], [2, 0], [-2, 0], [1, 1], [-1, 1], [0, -2]];
  const KICK_CCW = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0], [-1, 1], [1, 1], [0, -2]];

  function rotatePiece(state, dir) {
    const p = state.current;
    if (!p || state.status !== 'playing' || state.pendingClearRows) return false;
    const newMatrix = rotateMatrix(p.matrix, dir);
    const kicks = dir > 0 ? KICK_CW : KICK_CCW;
    for (const [dx, dy] of kicks) {
      if (!collides(state.board, newMatrix, p.x + dx, p.y + dy)) {
        p.matrix = newMatrix;
        p.x += dx;
        p.y += dy;
        return true;
      }
    }
    return false;
  }

  // Manual soft drop — awards 1 point per cell moved.
  function softDrop(state) {
    const p = state.current;
    if (!p || state.status !== 'playing' || state.pendingClearRows) return false;
    if (!collides(state.board, p.matrix, p.x, p.y + 1)) {
      p.y += 1;
      state.score += 1;
      return true;
    }
    return false;
  }

  function ghostRow(state) {
    const p = state.current;
    if (!p) return null;
    let y = p.y;
    while (!collides(state.board, p.matrix, p.x, y + 1)) y += 1;
    return y;
  }

  function holdCurrentPiece(state) {
    if (state.status !== 'playing' || state.pendingClearRows) return false;
    const p = state.current;
    if (!p) return false;
    if (state.holdUsed) return false;
    const currentType = p.type;
    const heldType = state.hold;
    state.hold = currentType;
    if (heldType) {
      state.current = createPiece(heldType);
      if (collides(state.board, state.current.matrix, state.current.x, state.current.y)) {
        state.status = 'over';
      }
    } else {
      spawnFromQueue(state);
    }
    state.holdUsed = true;
    return true;
  }

  function lockCurrentPiece(state) {
    const p = state.current;
    if (!p) return { pending: false, count: 0, rows: [] };
    for (let my = 0; my < p.matrix.length; my++) {
      for (let mx = 0; mx < p.matrix[0].length; mx++) {
        if (!p.matrix[my][mx]) continue;
        const by = p.y + my;
        const bx = p.x + mx;
        if (by < 0 || bx < 0 || bx >= COLS) continue; // cell above the visible area is lost
        state.board[by][bx] = p.type;
      }
    }
    state.current = null;

    const fullRows = [];
    for (let y = 0; y < ROWS; y++) {
      if (state.board[y].every((cell) => cell !== 0)) fullRows.push(y);
    }

    if (fullRows.length > 0) {
      state.pendingClearRows = fullRows;
      state.lastClear = { count: fullRows.length, rows: fullRows.slice() };
      return { pending: true, count: fullRows.length, rows: fullRows.slice() };
    }

    completeLock(state);
    return { pending: false, count: 0, rows: [] };
  }

  function completeLock(state) {
    spawnFromQueue(state);
  }

  function hardDrop(state) {
    const p = state.current;
    if (!p || state.status !== 'playing' || state.pendingClearRows) return 0;
    let dist = 0;
    while (!collides(state.board, p.matrix, p.x, p.y + 1)) {
      p.y += 1;
      dist += 1;
    }
    state.score += dist * 2;
    lockCurrentPiece(state);
    return dist;
  }

  function finishClear(state) {
    const rows = state.pendingClearRows || [];
    if (rows.length === 0) {
      completeLock(state);
      return { count: 0, points: 0, leveledUp: false };
    }
    const count = rows.length;
    const prevLevel = state.level;
    const topRows = Array.from({ length: count }, () => Array(COLS).fill(0));
    const kept = state.board.filter((_, y) => !rows.includes(y));
    state.board = [...topRows, ...kept];
    state.lines += count;
    state.level = Math.floor(state.lines / 10) + 1;
    const points = (SCORES[count] || 0) * prevLevel;
    state.score += points;
    state.pendingClearRows = null;
    state.lastClear = null;
    spawnFromQueue(state);
    return { count, points, leveledUp: state.level > prevLevel };
  }

  function dropIntervalMs(level) {
    const speed = 800 * Math.pow(0.85, Math.max(0, level - 1));
    return Math.max(70, Math.round(speed));
  }

  const api = {
    COLS,
    ROWS,
    QUEUE_LENGTH,
    PIECES,
    SHAPE_MATRICES,
    SCORES,
    createEmptyBoard,
    rotateMatrix,
    collides,
    createPiece,
    mulberry32,
    createGame,
    spawnFromQueue,
    movePiece,
    rotatePiece,
    softDrop,
    hardDrop,
    ghostRow,
    holdCurrentPiece,
    lockCurrentPiece,
    finishClear,
    dropIntervalMs,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.TetrisEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
