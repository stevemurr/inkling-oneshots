/* Tic-Tac-Forever — pure game logic (no DOM).
 * Classic tic-tac-toe rules, but every draw makes the game nastier:
 *   - the board grows (3x3 -> 9x9)
 *   - complication rules stack up: Cracked (blocked cells), Echo (mirrored placement), Rotation (board spins)
 */
(function (root) {
  'use strict';

  var WIN_LENGTH = 3;
  var MAX_SIZE = 9;

  /* ---------------- levels ---------------- */
  function levelParams(level) {
    level = Math.max(1, Math.floor(level || 1));
    var size = Math.min(3 + (level - 1), MAX_SIZE);
    var blocked = level >= 2 ? Math.min(2 * (level - 1), 14) : 0;
    var echo = level >= 3;
    var rotate = level >= 4;
    return {
      level: level, size: size, blocked: blocked,
      echo: echo, rotate: rotate, winLength: WIN_LENGTH,
    };
  }

  function complicationNames(level) {
    var names = [];
    if (level >= 2) names.push('Cracked');
    if (level >= 3) names.push('Echo');
    if (level >= 4) names.push('Rotation');
    return names;
  }

  function levelNotes(level) {
    var p = levelParams(level);
    var names = complicationNames(level);
    return {
      size: p.size, blocked: p.blocked, echo: p.echo, rotate: p.rotate,
      complicationNames: names,
      summary: names.length ? '+ ' + names.join(' + ') : 'Classic',
    };
  }

  /* ---------------- helpers ---------------- */
  function makeBoolGrid(n) {
    var g = [];
    for (var r = 0; r < n; r++) g.push(new Array(n).fill(false));
    return g;
  }

  function makeGrid(n) {
    var g = [];
    for (var r = 0; r < n; r++) g.push(new Array(n).fill(null));
    return g;
  }

  // 180-degree-symmetric blocked cells (both players face the same board)
  function generateBlocked(n, count, rng) {
    rng = rng || Math.random;
    var blocked = makeBoolGrid(n);
    var center = Math.floor(n / 2);
    var placed = 0, attempts = 0;
    while (placed < count && attempts < 500) {
      attempts++;
      var r = Math.floor(rng() * n), c = Math.floor(rng() * n);
      var mr = n - 1 - r, mc = n - 1 - c;
      if (r === center && c === center) continue; // keep the echo-fixed center open
      if (blocked[r][c] || blocked[mr][mc]) continue;
      blocked[r][c] = true; blocked[mr][mc] = true;
      placed += (r === mr && c === mc) ? 1 : 2;
    }
    return blocked;
  }

  function rotate90(grid, fill) {
    fill = fill === undefined ? null : fill;
    var n = grid.length;
    var out = [];
    for (var i = 0; i < n; i++) out.push(new Array(n).fill(fill));
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        out[c][n - 1 - r] = grid[r][c];
      }
    }
    return out;
  }

  /* ---------------- state ---------------- */
  function createGame(level, rng, overrides) {
    overrides = overrides || {};
    var params = levelParams(level);
    var size = overrides.size !== undefined ? overrides.size : params.size;
    var echo = overrides.echo !== undefined ? overrides.echo : params.echo;
    var rotate = overrides.rotate !== undefined ? overrides.rotate : params.rotate;
    var blockedCount = overrides.blocked !== undefined ? overrides.blocked : params.blocked;
    var grid = makeGrid(size);
    var blocked = generateBlocked(size, blockedCount, rng);
    return {
      level: level,
      size: size,
      winLength: params.winLength,
      echo: echo,
      rotate: rotate,
      grid: grid,
      blocked: blocked,
      turn: 'X',
      roundCount: 0,
      moves: [],
      status: 'playing',      // 'playing' | 'won' | 'draw'
      winner: null,
      winLine: null,
    };
  }

  function cloneState(s) {
    var grid = [], blocked = [], moves = [];
    for (var r = 0; r < s.grid.length; r++) {
      grid.push(s.grid[r].slice());
      blocked.push(s.blocked[r].slice());
    }
    for (var i = 0; i < s.moves.length; i++) {
      var m = s.moves[i];
      moves.push({ player: m.player, r: m.r, c: m.c,
        echo: m.echo ? { r: m.echo.r, c: m.echo.c } : null });
    }
    return {
      level: s.level, size: s.size, winLength: s.winLength,
      echo: s.echo, rotate: s.rotate,
      grid: grid, blocked: blocked,
      turn: s.turn, roundCount: s.roundCount,
      moves: moves, status: s.status, winner: s.winner, winLine: s.winLine,
    };
  }

  /* ---------------- rules ---------------- */
  function checkWin(state) {
    var n = state.size, len = state.winLength || WIN_LENGTH;
    var grid = state.grid;
    var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        var v = grid[r][c];
        if (!v) continue;
        for (var d = 0; d < dirs.length; d++) {
          var dr = dirs[d][0], dc = dirs[d][1];
          var run = [{ r: r, c: c }];
          for (var k = 1; k < len; k++) {
            var rr = r + dr * k, cc = c + dc * k;
            if (rr < 0 || rr >= n || cc < 0 || cc >= n) break;
            if (grid[rr][cc] !== v) break;
            run.push({ r: rr, c: cc });
          }
          if (run.length >= len) {
            return { winner: v, line: run.slice(0, len) };
          }
        }
      }
    }
    return null;
  }

  function legalMoves(state, player) {
    player = player || state.turn;
    var n = state.size, moves = [];
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (state.blocked[r][c] || state.grid[r][c]) continue;
        var mr = n - 1 - r, mc = n - 1 - c;
        if (state.echo && !(r === mr && c === mc)) {
          if (state.blocked[mr][mc] || state.grid[mr][mc]) continue;
        }
        moves.push({ r: r, c: c });
      }
    }
    return moves;
  }

  function applyEcho(state, player, r, c) {
    var n = state.size;
    var mr = n - 1 - r, mc = n - 1 - c;
    var echoed = null;
    if (state.echo && !(r === mr && c === mc)) {
      state.grid[mr][mc] = player;
      echoed = { r: mr, c: mc };
    }
    return echoed;
  }

  // Simulate placement on a scratch clone used only for win-checking (no rotation/status side effects)
  function simulate(state, m, player) {
    var grid = [];
    for (var r = 0; r < state.grid.length; r++) grid.push(state.grid[r].slice());
    grid[m.r][m.c] = player;
    var n = state.size;
    if (state.echo) {
      var mr = n - 1 - m.r, mc = n - 1 - m.c;
      if (!(m.r === mr && m.c === mc)) grid[mr][mc] = player;
    }
    return {
      level: state.level, size: state.size, winLength: state.winLength,
      echo: state.echo, rotate: state.rotate,
      grid: grid, blocked: state.blocked,
      turn: player, roundCount: state.roundCount,
      moves: state.moves, status: 'playing', winner: null, winLine: null,
    };
  }

  function makeMove(state, r, c) {
    if (state.status !== 'playing') return null;
    var player = state.turn;
    var n = state.size;
    if (r < 0 || r >= n || c < 0 || c >= n) return null;
    if (state.blocked[r][c] || state.grid[r][c]) return null;
    var mr = n - 1 - r, mc = n - 1 - c;
    var isCenter = (r === mr && c === mc);
    if (state.echo && !isCenter) {
      if (state.blocked[mr][mc] || state.grid[mr][mc]) return null;
    }

    var s = cloneState(state);
    s.grid[r][c] = player;
    var echoed = applyEcho(s, player, r, c);

    s.moves.push({ player: player, r: r, c: c, echo: echoed });

    var w = checkWin(s);
    if (w) {
      s.status = 'won';
      s.winner = player;
      s.winLine = w.line;
      return { state: s, win: w };
    }

    s.roundCount = state.roundCount + 1;
    if (s.rotate && s.roundCount >= 2) {
      s.grid = rotate90(s.grid);
      s.blocked = rotate90(s.blocked, false);
      s.roundCount = 0;
    }

    s.turn = player === 'X' ? 'O' : 'X';

    if (legalMoves(s, s.turn).length === 0) {
      s.status = 'draw';
    }
    return { state: s, win: null };
  }

  /* ---------------- AI ---------------- */
  function chooseMove(state, player, opts) {
    player = player || state.turn;
    opts = opts || {};
    var weakness = opts.weakness || 0;
    var rng = opts.rng || Math.random;
    if (state.status !== 'playing') return null;
    var moves = legalMoves(state, player);
    if (!moves.length) return null;

    // some of the time, just do something — keeps the computer beatable
    if (rng() < weakness) return moves[Math.floor(rng() * moves.length)];

    // 1. win immediately if possible
    for (var i = 0; i < moves.length; i++) {
      if (checkWin(simulate(state, moves[i], player))) return moves[i];
    }
    // 2. block the opponent's winning reply
    var enemy = player === 'X' ? 'O' : 'X';
    var enemyMoves = legalMoves(state, enemy);
    for (var j = 0; j < enemyMoves.length; j++) {
      var em = enemyMoves[j];
      if (checkWin(simulate(state, em, enemy))) {
        for (var k = 0; k < moves.length; k++) {
          if (moves[k].r === em.r && moves[k].c === em.c) return moves[k];
        }
        return moves[0]; // fallback: any legal move (better than losing on time)
      }
    }
    // 3. preference: near-center, with light randomness
    var center = (state.size - 1) / 2;
    var best = null, bestScore = -Infinity;
    for (var i2 = 0; i2 < moves.length; i2++) {
      var m = moves[i2];
      var dist = Math.abs(m.r - center) + Math.abs(m.c - center);
      // avoid stepping into a move where the enemy wins instantly? (already covered above)
      var score = -dist + Math.random() * 0.5;
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return best;
  }

  var Ttf = {
    WIN_LENGTH: WIN_LENGTH,
    MAX_SIZE: MAX_SIZE,
    levelParams: levelParams,
    complicationNames: complicationNames,
    levelNotes: levelNotes,
    createGame: createGame,
    makeMove: makeMove,
    legalMoves: legalMoves,
    checkWin: checkWin,
    rotate90: rotate90,
    generateBlocked: generateBlocked,
    chooseMove: chooseMove,
    simulate: simulate,
  };

  root.Ttf = Ttf;
  if (typeof module !== 'undefined' && module.exports) module.exports = Ttf;
})(typeof self !== 'undefined' ? self : globalThis);
