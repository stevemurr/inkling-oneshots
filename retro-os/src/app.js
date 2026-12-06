/* Inkling Retro OS — UI driver. Pure logic in src/engine.js. */
(function () {
  'use strict';
  const engine = window.RetroOs;
  const NOTES_KEY = 'retro-os:notes:v1';
  const BOOT_LINE_DELAY = 170;
  const MAX_NOTES_CHARS = 4000;

  /* ---------------- state ---------------- */
  const state = {
    windows: [],                   // open windows
    activeId: null,                // focused window id
    fs: engine.defaultFs(),
    termInputHistory: [],
    termHistoryIndex: -1,
    bootDone: false,
  };

  /* ---------------- elements ---------------- */
  const bootEl = document.getElementById('boot');
  const bootLinesEl = document.getElementById('boot-lines');
  const iconsEl = document.getElementById('icons');
  const windowsEl = document.getElementById('windows');
  const menuAppsEl = document.getElementById('menu-apps');
  const desktopEl = document.getElementById('desktop');
  const windowsRegistry = new Map();

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ---------------- helpers ---------------- */
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function clockStamp() {
    const d = new Date();
    const h12 = d.getHours() % 12 || 12;
    const ampm = d.getHours() < 12 ? 'AM' : 'PM';
    const date = DAYS[d.getDay()] + ' ' + MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
    const time = h12 + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + ampm;
    return date + ' · ' + time;
  }

  /* ---------------- boot ---------------- */
  const bootTimers = [];
  function runBoot() {
    engine.BOOT_LINES.forEach((line, i) => {
      bootTimers.push(setTimeout(() => {
        if (state.bootDone) return;
        bootLinesEl.textContent += (bootLinesEl.textContent ? '\n' : '') + line;
      }, BOOT_LINE_DELAY * (i + 1)));
    });
    bootTimers.push(setTimeout(dismissBoot, BOOT_LINE_DELAY * (engine.BOOT_LINES.length + 1) + 700));

    bootEl.addEventListener('click', dismissBoot);
    document.addEventListener('keydown', skipBoot);
  }

  function skipBoot() {
    if (state.bootDone) return;
    dismissBoot();
  }

  function dismissBoot() {
    if (state.bootDone) return;
    state.bootDone = true;
    bootTimers.forEach(clearTimeout);
    bootTimers.length = 0;
    bootEl.classList.add('boot-hidden');
    setTimeout(() => { if (bootEl.parentNode) bootEl.remove(); }, 500);
  }

  /* ---------------- desktop icons ---------------- */
  function buildIcons() {
    for (const app of engine.APPS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'icon-tile';
      btn.dataset.app = app.id;
      btn.setAttribute('aria-label', 'Open ' + app.title);
      btn.innerHTML = '<span class="icon-glyph" aria-hidden="true">' + app.icon + '</span><span class="icon-name">' + app.title + '</span>';
      btn.addEventListener('click', () => { selectIcon(btn); openApp(app.id); });
      iconsEl.appendChild(btn);
    }
  }

  function selectIcon(btn) {
    iconsEl.querySelectorAll('.icon-tile').forEach((el) => el.classList.remove('selected'));
    if (btn) btn.classList.add('selected');
  }

  desktopEl.addEventListener('pointerdown', (e) => {
    if (e.target === desktopEl || e.target === windowsEl || e.target === iconsEl) selectIcon(null);
  });

  /* ---------------- windows ---------------- */
  function createWindowDom(win) {
    const rect = clampWindowSize(win);
    const card = document.createElement('section');
    card.className = 'window';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', win.title);
    card.style.left = rect.x + 'px';
    card.style.top = rect.y + 'px';
    card.style.width = rect.w + 'px';
    card.style.height = rect.h + 'px';

    const titlebar = document.createElement('header');
    titlebar.className = 'window-titlebar';
    titlebar.setAttribute('aria-label', win.title + ' — drag to move');

    const icon = document.createElement('span');
    icon.className = 'window-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = win.icon;

    const title = document.createElement('span');
    title.className = 'window-title';
    title.textContent = win.title;

    const btns = document.createElement('span');
    btns.className = 'window-btns';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'window-btn close';
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.title = 'Close';
    closeBtn.setAttribute('aria-label', 'Close ' + win.title);

    const zoomBtn = document.createElement('button');
    zoomBtn.className = 'window-btn zoom';
    zoomBtn.type = 'button';
    zoomBtn.textContent = '□';
    zoomBtn.title = 'Zoom';
    zoomBtn.setAttribute('aria-label', 'Toggle zoom for ' + win.title);

    closeBtn.addEventListener('click', (e) => { e.stopPropagation(); closeWindow(win.id); });
    zoomBtn.addEventListener('click', (e) => { e.stopPropagation(); zoomWindow(win.id); });

    btns.appendChild(closeBtn);
    btns.appendChild(zoomBtn);
    titlebar.appendChild(icon);
    titlebar.appendChild(title);
    titlebar.appendChild(btns);

    const body = document.createElement('div');
    body.className = 'window-body';
    body.appendChild(buildBody(win));

    card.appendChild(titlebar);
    card.appendChild(body);
    windowsEl.appendChild(card);
    windowsRegistry.set(win.id, card);

    card.addEventListener('pointerdown', () => focusWindow(win.id));
    enableDrag(card, titlebar, win);

    if (win.appId === 'terminal') {
      const input = card.querySelector('.term-input input');
      if (input) input.focus({ preventScroll: true });
    }

    return card;
  }

  function clampWindowSize(win) {
    const deskW = desktopEl.clientWidth;
    const deskH = desktopEl.clientHeight;
    const w = Math.min(win.width, deskW - 20);
    const h = Math.min(win.height, deskH - 20);
    return {
      x: Math.min(win.x, Math.max(0, deskW - w - 10)),
      y: Math.min(win.y, Math.max(0, deskH - h - 10)),
      w, h,
    };
  }

  function enableDrag(card, titlebar, win) {
    titlebar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('.window-btn')) return;
      e.preventDefault();
      if (win.maximized && win.prev) {
        win.maximized = false;
        card.style.left = win.prev.x + 'px';
        card.style.top = win.prev.y + 'px';
        card.style.width = win.prev.w + 'px';
        card.style.height = win.prev.h + 'px';
      }
      const startX = e.clientX;
      const startY = e.clientY;
      const startLeft = card.offsetLeft;
      const startTop = card.offsetTop;

      const onMove = (ev) => {
        const maxX = Math.max(0, desktopEl.clientWidth - 80);
        const maxY = Math.max(0, desktopEl.clientHeight - 40);
        const newX = Math.min(Math.max(0, startLeft + ev.clientX - startX), maxX);
        const newY = Math.min(Math.max(0, startTop + ev.clientY - startY), maxY);
        card.style.left = newX + 'px';
        card.style.top = newY + 'px';
        win.x = newX;
        win.y = newY;
        win.maximized = false;
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function focusWindow(id) {
    state.activeId = id;
    state.windows = engine.bringToFront(state.windows, id);
    applyWindowStyles();
    renderTaskbar();
  }

  function applyWindowStyles() {
    for (const w of state.windows) {
      const el = windowsRegistry.get(w.id);
      if (!el) continue;
      el.classList.toggle('active', state.activeId === w.id);
      el.style.zIndex = String(w.z);
    }
  }

  function openApp(appId) {
    const existing = engine.windowById(state.windows, appId);
    if (existing) {
      focusWindow(appId);
      return;
    }
    const win = engine.freshWindow(appId, state.windows.length);
    const maxZ = state.windows.reduce((m, w) => Math.max(m, w.z), 0);
    win.z = maxZ + 1;
    state.windows = state.windows.concat([win]);
    createWindowDom(win);
    focusWindow(win.id);
  }

  function closeWindow(id) {
    const el = windowsRegistry.get(id);
    state.windows = state.windows.filter((w) => w.id !== id);
    if (el) el.remove();
    windowsRegistry.delete(id);
    if (state.activeId === id) {
      state.activeId = null;
      const remaining = state.windows.slice().sort((a, b) => b.z - a.z)[0];
      if (remaining) {
        state.activeId = remaining.id;
        state.windows = engine.bringToFront(state.windows, remaining.id);
      }
    }
    applyWindowStyles();
    renderTaskbar();
  }

  function zoomWindow(id) {
    const w = engine.windowById(state.windows, id);
    if (!w) return;
    const el = windowsRegistry.get(id);
    if (!el) return;
    if (!w.maximized) {
      // save bounds → fill desktop
      w.prev = { x: w.x, y: w.y, w: parseInt(el.style.width, 10) || w.width, h: parseInt(el.style.height, 10) || w.height };
      w.maximized = true;
      el.style.left = '10px';
      el.style.top = '10px';
      el.style.width = Math.max(0, desktopEl.clientWidth - 20) + 'px';
      el.style.height = Math.max(0, desktopEl.clientHeight - 20) + 'px';
    } else {
      w.maximized = false;
      const pw = desktopEl.clientWidth;
      const ph = desktopEl.clientHeight;
      const x = Math.min(w.prev.x, Math.max(0, pw - w.prev.w - 10));
      const y = Math.min(w.prev.y, Math.max(0, ph - w.prev.h - 10));
      w.x = x; w.y = y;
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.width = w.prev.w + 'px';
      el.style.height = w.prev.h + 'px';
    }
    applyWindowStyles();
  }

  /* ---------------- menu bar (running apps) ---------------- */
  function renderTaskbar() {
    menuAppsEl.innerHTML = '';
    for (const w of state.windows) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-app' + (state.activeId === w.id ? ' active' : '');
      btn.setAttribute('aria-pressed', String(state.activeId === w.id));
      btn.title = 'Focus ' + w.title;

      const glyph = document.createElement('span');
      glyph.className = 'menu-app-icon';
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = w.icon;

      const label = document.createElement('span');
      label.className = 'menu-app-title';
      label.textContent = w.title;

      btn.appendChild(glyph);
      btn.appendChild(label);
      btn.addEventListener('click', () => focusWindow(w.id));
      menuAppsEl.appendChild(btn);
    }
  }

  /* ---------------- clock ---------------- */
  function renderClock() {
    const d = new Date();
    const h12 = d.getHours() % 12 || 12;
    const ampm = d.getHours() < 12 ? 'AM' : 'PM';
    document.getElementById('clock-date').textContent =
      DAYS[d.getDay()] + ' ' + MONTHS[d.getMonth()] + ' ' + d.getDate();
    document.getElementById('clock-time').textContent =
      h12 + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + ampm;
  }

  /* ---------------- bodies ---------------- */
  function buildBody(win) {
    if (win.appId === 'terminal') return buildTerminalBody(win);
    if (win.appId === 'notes') return buildNotesBody(win);
    if (win.appId === 'about') return buildAboutBody(win);
    return document.createElement('div');
  }

  function buildTerminalBody(win) {
    const wrap = document.createElement('div');
    wrap.className = 'terminal';

    const history = document.createElement('div');
    history.className = 'term-history';
    history.setAttribute('role', 'log');
    history.setAttribute('aria-live', 'polite');
    history.setAttribute('aria-label', 'Terminal history');

    const form = document.createElement('form');
    form.className = 'term-input';
    form.setAttribute('autocomplete', 'off');

    const prompt = document.createElement('span');
    prompt.className = 'term-prompt';
    prompt.textContent = 'guest@retro:~$';

    const input = document.createElement('input');
    input.type = 'text';
    input.setAttribute('aria-label', 'Type a command');
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = 'type "help" and press Enter';

    form.appendChild(prompt);
    form.appendChild(input);

    history.addEventListener('click', () => input.focus());

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runTerminalCommand(input.value, history);
      input.value = '';
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!state.termInputHistory.length) return;
        if (state.termHistoryIndex < 0) state.termHistoryIndex = state.termInputHistory.length;
        if (state.termHistoryIndex > 0) {
          state.termHistoryIndex--;
          input.value = state.termInputHistory[state.termHistoryIndex];
        } else {
          input.value = state.termInputHistory[0];
          state.termHistoryIndex = 0;
        }
        setCaretEnd(input);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (state.termHistoryIndex < 0 || !state.termInputHistory.length) return;
        state.termHistoryIndex++;
        if (state.termHistoryIndex >= state.termInputHistory.length) {
          input.value = '';
          state.termHistoryIndex = -1;
        } else {
          input.value = state.termInputHistory[state.termHistoryIndex];
        }
        setCaretEnd(input);
      }
    });

    printLine(history, 'Inkling Retro OS v1.0 — type "help" for commands.');
    printLine(history, '');

    wrap.appendChild(history);
    wrap.appendChild(form);
    return wrap;
  }

  function setCaretEnd(input) {
    const len = input.value.length;
    try { input.setSelectionRange(len, len); } catch (_) {}
  }

  function printLine(history, text, cls) {
    const div = document.createElement('div');
    div.className = 'term-line' + (cls ? ' ' + cls : '');
    div.textContent = text;
    history.appendChild(div);
    history.scrollTop = history.scrollHeight;
  }

  function runTerminalCommand(raw, history) {
    const line = raw.trim();
    if (!line) return;

    printLine(history, 'guest@retro:~$ ' + line, 'echo');

    state.termInputHistory.push(line);
    state.termHistoryIndex = -1;

    const result = engine.executeCommand(state.fs, line, { friendly: clockStamp() });

    if (result.clear) history.innerHTML = '';

    const cls = result.error ? 'err' : '';
    for (const outLine of result.output) printLine(history, outLine, cls);

    if (result.close) closeWindow('terminal');
  }

  function buildNotesBody(win) {
    const wrap = document.createElement('div');
    wrap.className = 'notes';

    const ta = document.createElement('textarea');
    ta.className = 'notes-input';
    ta.setAttribute('aria-label', 'Notes content');
    ta.placeholder = 'Jot something down…';
    ta.maxLength = MAX_NOTES_CHARS;
    ta.value = loadNotes();

    const status = document.createElement('div');
    status.className = 'notes-status';
    status.textContent = ta.value.trim() ? 'Saved' : 'Empty';

    let saveTimer = null;
    ta.addEventListener('input', () => {
      status.textContent = 'Saving…';
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        try { localStorage.setItem(NOTES_KEY, ta.value); } catch (_) {}
        status.textContent = 'Saved ✓';
      }, 400);
    });

    wrap.appendChild(ta);
    wrap.appendChild(status);
    return wrap;
  }

  function loadNotes() {
    try {
      const raw = localStorage.getItem(NOTES_KEY);
      return raw == null ? '' : raw;
    } catch (_) { return ''; }
  }

  function buildAboutBody(win) {
    const wrap = document.createElement('div');
    wrap.className = 'about';

    const ascii = [
      '╔═══════════════════════╗',
      '║   INKLING RETRO OS    ║',
      '║      one-shot v1.0    ║',
      '╚═══════════════════════╝',
    ].join('\n');

    const list = [
      ['Boot', 'in-page'],
      ['Shell', 'ksh-v2'],
      ['Memory', '640K (simulated)'],
      ['Storage', 'localStorage (notes)'],
      ['Built', clockStamp()],
    ];

    const kvRows = list.map((kv) =>
      '<div class="about-kv"><dt>' + escapeHtml(kv[0]) + '</dt><dd>' + escapeHtml(kv[1]) + '</dd></div>'
    ).join('');

    wrap.innerHTML =
      '<pre class="ascii">' + escapeHtml(ascii) + '</pre>' +
      '<h2>Inkling Retro OS</h2>' +
      '<p>A retro desktop that runs entirely in your browser — 80s Macintosh look, boot sequence, draggable windows, a tiny terminal and sticky notes. No server, no accounts.</p>' +
      '<dl class="about-kv">' + kvRows + '</dl>' +
      '<div class="about-back"><a href="../">← All demos</a></div>';
    return wrap;
  }

  /* ---------------- boot / init ---------------- */
  runBoot();
  buildIcons();
  renderClock();
  setInterval(renderClock, 1000);

  document.addEventListener('visibilitychange', () => renderClock());

  // Deep link: opening the URL with #<app-id> boots straight into that app
  function initFromHash() {
    const h = (location.hash || '').replace(/^#/, '').trim().toLowerCase();
    if (!h) return;
    const app = engine.APPS.find((a) => a.id === h);
    if (!app) return;
    dismissBoot();
    openApp(app.id);
    const tile = iconsEl.querySelector('.icon-tile[data-app="' + app.id + '"]');
    if (tile) selectIcon(tile);
  }
  initFromHash();
})();
