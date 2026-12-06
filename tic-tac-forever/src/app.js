/* Tic-Tac-Forever — UI driver.
 * Renders state from src/game.js (pure logic) onto the page.
 * Everything visual lives here; rules live in Ttf.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'tic-tac-forever.save';

  var MARKS = {
    X: '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M22 22 L78 78 M78 22 L22 78" stroke="currentColor" stroke-width="13" stroke-linecap="round" fill="none"/></svg>',
    O: '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="33" stroke="currentColor" stroke-width="13" fill="none"/></svg>'
  };

  /* ---------- persistence ---------- */
  function loadSave() {
    var d = { level: 1, bestLevel: 1, wins: { X: 0, O: 0 }, draws: 0, mode: 'pv' };
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          d.level = Math.max(1, parsed.level || 1);
          d.bestLevel = Math.max(1, parsed.bestLevel || parsed.level || 1);
          if (parsed.wins && typeof parsed.wins === 'object') {
            d.wins.X = parsed.wins.X || 0;
            d.wins.O = parsed.wins.O || 0;
          }
          d.draws = parsed.draws || 0;
          d.mode = parsed.mode === 'vc' ? 'vc' : 'pv';
        }
      }
    } catch (e) { /* corrupted storage — start fresh */ }
    return d;
  }
  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (e) { /* storage full/blocked */ }
  }

  var store = loadSave();
  var state = Ttf.createGame(store.level);
  var aiTimer = null;

  /* ---------- DOM refs ---------- */
  var boardEl = document.getElementById('board');
  var outcomeEl = document.getElementById('outcome');
  var levelChip = document.getElementById('level-chip');
  var turnChip = document.getElementById('turn-chip');
  var sizeChip = document.getElementById('size-chip');
  var ruleList = document.getElementById('rule-list');
  var historyEl = document.getElementById('history');
  var statBest = document.getElementById('stat-best');
  var statX = document.getElementById('stat-x');
  var statO = document.getElementById('stat-o');
  var statDraws = document.getElementById('stat-draws');
  var segButtons = document.querySelectorAll('.seg');

  /* ---------- helpers ---------- */
  function echoMirror(r, c) {
    return { r: state.size - 1 - r, c: state.size - 1 - c };
  }

  function currentLegalMoves() {
    if (state.status !== 'playing') return [];
    return Ttf.legalMoves(state, state.turn);
  }

  function cellLegality() {
    var legal = currentLegalMoves();
    var set = {};
    for (var i = 0; i < legal.length; i++) set[legal[i].r + ',' + legal[i].c] = true;
    return set;
  }

  /* ---------- rendering ---------- */
  function render() {
    renderStage();
    renderBoard();
    renderRules();
    renderHistory();
    renderStats();
    renderOutcome();
  }

  function renderStage() {
    var notes = Ttf.levelNotes(state.level);
    var complications = notes.complicationNames.length
      ? notes.complicationNames.join(' · ')
      : 'No complications';
    levelChip.textContent = 'Level ' + state.level + ' · ' + complications;
    sizeChip.textContent = state.size + '×' + state.size + ' board';

    turnChip.classList.remove('x', 'o', 'over');
    if (state.status === 'playing') {
      turnChip.classList.add(state.turn.toLowerCase());
      turnChip.textContent = state.turn + ' to move' +
        (store.mode === 'vc' && state.turn === 'O' ? ' (computer)' : '');
    } else if (state.status === 'won') {
      turnChip.classList.add('over');
      turnChip.textContent = state.winner + ' wins';
    } else {
      turnChip.classList.add('over');
      turnChip.textContent = 'Draw';
    }

    segButtons.forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.mode === store.mode));
    });
  }

  function renderBoard() {
    var legal = cellLegality();
    boardEl.style.setProperty('--size', state.size);
    boardEl.innerHTML = '';
    var n = state.size;
    var winSet = {};
    if (state.winLine) {
      state.winLine.forEach(function (p) { winSet[p.r + ',' + p.c] = true; });
    }
    var lockedMirrors = {};
    // cells excluded due to a blocked/occupied echo mirror
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (state.blocked[r][c] || state.grid[r][c]) continue;
        if (!legal[r + ',' + c]) {
          lockedMirrors[r + ',' + c] = true;
        }
      }
    }

    for (var rr = 0; rr < n; rr++) {
      for (var cc = 0; cc < n; cc++) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cell';
        btn.dataset.r = rr; btn.dataset.c = cc;
        btn.setAttribute('role', 'gridcell');

        var val = state.grid[rr][cc];
        var blocked = state.blocked[rr][cc];

        if (blocked) {
          btn.classList.add('blocked');
          btn.tabIndex = -1;
          btn.disabled = true;
          btn.setAttribute('aria-label', 'Row ' + (rr + 1) + ' column ' + (cc + 1) + ' — blocked');
          btn.title = 'Blocked';
        } else if (val) {
          var mark = document.createElement('span');
          mark.className = 'mark ' + (val === 'X' ? 'x' : 'o');
          mark.innerHTML = MARKS[val];
          btn.appendChild(mark);
          btn.classList.add(val === 'X' ? 'x' : 'o');
          if (winSet[rr + ',' + cc]) btn.classList.add('win-line');
          btn.disabled = true;
          btn.setAttribute('aria-label', 'Row ' + (rr + 1) + ' column ' + (cc + 1) + ' — ' + val);
        } else {
          var playable = state.status === 'playing' && !!legal[rr + ',' + cc];
          var isLockedEcho = !!lockedMirrors[rr + ',' + cc];
          btn.disabled = !playable;
          if (isLockedEcho) {
            btn.classList.add('echo-locked');
            btn.title = 'Mirror cell is occupied or blocked';
          }
          btn.setAttribute('aria-label', 'Row ' + (rr + 1) + ' column ' + (cc + 1) + ' — empty');
        }
        boardEl.appendChild(btn);
      }
    }
  }

  function renderRules() {
    var notes = Ttf.levelNotes(state.level);
    var html = '';
    if (notes.complicationNames.length === 0) {
      html += '<li class="none">Plain tic-tac-toe. Board is 3×3.</li>';
      html += '<li class="none">On a draw: the board grows and complications appear.</li>';
    }
    if (notes.blocked > 0) {
      html += '<li><strong>Cracked</strong> — ' + notes.blocked + ' blocked cells (mirrored across the board) cannot be played.</li>';
    }
    if (notes.echo) {
      html += '<li><strong>Echo</strong> — your mark is also placed on the cell mirrored across the board center. If that cell is blocked or taken, the move is illegal.</li>';
    }
    if (notes.rotate) {
      html += '<li><strong>Rotation</strong> — after both players have moved, the board rotates 90° clockwise (pieces and blocked cells included).</li>';
    }
    if (notes.size > 3) {
      html += '<li><strong>Size</strong> — the board is ' + notes.size + '×' + notes.size + ' (level ' + state.level + ').</li>';
    }
    ruleList.innerHTML = html;
  }

  function renderHistory() {
    if (!state.moves.length) {
      historyEl.innerHTML = '<div class="history-empty">No moves yet.</div>';
      return;
    }
    var html = '';
    for (var i = 0; i < state.moves.length; i++) {
      var m = state.moves[i];
      var cell = '(' + (m.r + 1) + ',' + (m.c + 1) + ')';
      if (m.echo) cell += ' + (' + (m.echo.r + 1) + ',' + (m.echo.c + 1) + ')';
      var who = m.player === 'X' ? 'who-x' : 'who-o';
      html += '<div class="history-row"><span class="num">' + (i + 1) + '.</span><span class="' + who + '">' + m.player + '</span><span class="where">' + cell + '</span></div>';
    }
    historyEl.innerHTML = html;
    historyEl.scrollTop = historyEl.scrollHeight;
  }

  function renderStats() {
    statBest.textContent = store.bestLevel;
    statX.textContent = store.wins.X;
    statO.textContent = store.wins.O;
    statDraws.textContent = store.draws;
  }

  function renderOutcome() {
    outcomeEl.classList.add('hidden');
    outcomeEl.innerHTML = '';
    if (state.status === 'won') {
      var w = state.winner;
      var cls = w === 'X' ? 'winner-x' : 'winner-o';
      outcomeEl.innerHTML =
        '<div class="outcome-card">' +
          '<h3 class="' + cls + '">' + w + ' wins</h3>' +
          '<p>Level ' + state.level + ' — ' + state.size + '×' + state.size + ' — clean sweep.</p>' +
          '<div class="outcome-actions">' +
            '<button class="btn primary" data-action="again">Play again</button>' +
            '<button class="btn" data-action="level1">Back to level 1</button>' +
          '</div>' +
        '</div>';
      outcomeEl.classList.remove('hidden');
    } else if (state.status === 'draw') {
      var next = state.level + 1;
      var nextNotes = Ttf.levelNotes(next);
      var changes = [];
      if (nextNotes.size > state.size) changes.push('board grows to ' + nextNotes.size + '×' + nextNotes.size);
      if (nextNotes.blocked > Ttf.levelNotes(state.level).blocked) changes.push(nextNotes.blocked + ' blocked cells');
      if (!state.echo && nextNotes.echo) changes.push('Echo');
      if (!state.rotate && nextNotes.rotate) changes.push('Rotation');
      outcomeEl.innerHTML =
        '<div class="outcome-card">' +
          '<h3>Draw</h3>' +
          '<p>No one could win on this board — so the rules get weirder.</p>' +
          '<p class="rule-change">Level ' + next + ': ' + changes.join(', ') + '</p>' +
          '<div class="outcome-actions">' +
            '<button class="btn primary" data-action="advance">Enter level ' + next + '</button>' +
            '<button class="btn" data-action="again">Replay level ' + state.level + '</button>' +
          '</div>' +
        '</div>';
      outcomeEl.classList.remove('hidden');
    }
  }

  /* ---------- hover ghost ---------- */
  var ghostCells = [];

  function clearGhosts() {
    for (var i = 0; i < ghostCells.length; i++) {
      var g = ghostCells[i].querySelector('.ghost');
      if (g) g.remove();
    }
    ghostCells = [];
  }

  function showGhost(primary) {
    var player = state.turn;
    var legal = cellLegality();
    var key = primary.dataset.r + ',' + primary.dataset.c;
    if (!legal[key]) return;
    appendGhost(primary, player);
    if (state.echo) {
      var m = echoMirror(+primary.dataset.r, +primary.dataset.c);
      var mirrorBtn = boardEl.querySelector('.cell[data-r="' + m.r + '"][data-c="' + m.c + '"]');
      if (mirrorBtn && !(m.r === +primary.dataset.r && m.c === +primary.dataset.c)) {
        appendGhost(mirrorBtn, player);
      }
    }
  }

  function appendGhost(btn, player) {
    if (btn.querySelector('.ghost')) return;
    var ghost = document.createElement('span');
    ghost.className = 'ghost ' + (player === 'X' ? 'x' : 'o');
    ghost.innerHTML = '<span class="mark ' + (player === 'X' ? 'x' : 'o') + '">' + MARKS[player] + '</span>';
    btn.appendChild(ghost);
    ghostCells.push(btn);
  }

  /* ---------- move flow ---------- */
  function applyMove(r, c) {
    if (state.status !== 'playing') return;
    var result = Ttf.makeMove(state, r, c);
    if (!result) return;
    state = result.state;

    if (state.status === 'won') {
      store.wins[state.winner] = (store.wins[state.winner] || 0) + 1;
    } else if (state.status === 'draw') {
      store.draws = (store.draws || 0) + 1;
      store.bestLevel = Math.max(store.bestLevel, state.level + 1);
    }
    persist();

    render();
    maybeScheduleComputer();
  }

  function startGame(level) {
    clearTimeout(aiTimer);
    aiTimer = null;
    store.level = level;
    store.bestLevel = Math.max(store.bestLevel, level);
    persist();
    state = Ttf.createGame(level);
    render();
    maybeScheduleComputer();
  }

  function maybeScheduleComputer() {
    if (store.mode !== 'vc' || state.status !== 'playing' || state.turn !== 'O') return;
    if (aiTimer) return; // already pending
    aiTimer = setTimeout(function () {
      aiTimer = null;
      var m = Ttf.chooseMove(state, 'O', { weakness: state.level <= 2 ? 0.42 : 0.34 });
      if (m) applyMove(m.r, m.c);
    }, 480);
  }

  function playAgain() {
    startGame(state.level);
  }

  /* ---------- events ---------- */
  boardEl.addEventListener('click', function (e) {
    var cell = e.target.closest('.cell');
    if (!cell || cell.disabled) return;
    if (store.mode === 'vc' && state.turn === 'O') return; // wait for the computer
    applyMove(+cell.dataset.r, +cell.dataset.c);
  });

  var ghostTarget = null;

  function clearGhostState() {
    ghostTarget = null;
    clearGhosts();
  }

  boardEl.addEventListener('mouseover', function (e) {
    var cell = e.target.closest('.cell');
    if (!cell || cell.disabled) {
      clearGhostState();
      return;
    }
    if (cell === ghostTarget) return;
    ghostTarget = cell;
    clearGhosts();
    showGhost(cell);
  });

  boardEl.addEventListener('mouseleave', clearGhostState);

  outcomeEl.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var action = btn.dataset.action;
    if (action === 'advance') startGame(state.level + 1);
    else if (action === 'again') playAgain();
    else if (action === 'level1') startGame(1);
  });

  document.getElementById('btn-new').addEventListener('click', function () {
    startGame(state.level);
  });
  document.getElementById('btn-level1').addEventListener('click', function () {
    startGame(1);
  });
  document.getElementById('btn-reset-stats').addEventListener('click', function () {
    var ok = confirm('Reset all progress, stats, and stats? This cannot be undone.');
    if (!ok) return;
    store = { level: 1, bestLevel: 1, wins: { X: 0, O: 0 }, draws: 0, mode: store.mode };
    persist();
    startGame(1);
  });

  segButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      store.mode = b.dataset.mode === 'vc' ? 'vc' : 'pv';
      persist();
      render();
      maybeScheduleComputer();
    });
  });

  /* ---------- init ---------- */
  store.bestLevel = Math.max(store.bestLevel, store.level);
  persist();
  render();
  maybeScheduleComputer();
})();
