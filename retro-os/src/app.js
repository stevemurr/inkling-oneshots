/* Inkling Retro OS — UI driver. Pure logic in src/engine.js. */
(function () {
  'use strict';
  const engine = window.RetroOs;
  const NOTES_KEY = 'retro-os:notes:v1';
  const BOOT_LINE_DELAY = 170;
  const MAX_NOTES_CHARS = 4000;

  /* ---------------- platform-aware shortcut label ---------------- */
  const IS_MAC = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
  const PALETTE_HINT = IS_MAC ? '⌘K' : 'Ctrl+K';
  const SHORTCUT_HINT = IS_MAC ? '⌘K palette' : 'Ctrl+K palette';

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
  const desktopEl = document.getElementById('desktop');
  const dockEl = document.getElementById('dock');
  const dropdownEl = document.getElementById('dropdown');
  const paletteEl = document.getElementById('palette-backdrop');
  const paletteInput = document.getElementById('palette-input');
  const paletteList = document.getElementById('palette-list');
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

  /* ---------------- dock ---------------- */
  function buildDock() {
    dockEl.innerHTML = '';
    for (const app of engine.APPS) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'dock-cell';
      cell.dataset.app = app.id;
      cell.setAttribute('aria-label', 'Open ' + app.title);
      cell.title = app.title;

      const glyph = document.createElement('span');
      glyph.className = 'dock-glyph';
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = app.icon;

      const label = document.createElement('span');
      label.className = 'dock-label';
      label.textContent = app.title;

      const dot = document.createElement('span');
      dot.className = 'dock-dot';
      dot.setAttribute('aria-hidden', 'true');

      cell.appendChild(glyph);
      cell.appendChild(label);
      cell.appendChild(dot);
      cell.addEventListener('click', () => onDockClick(app.id));
      dockEl.appendChild(cell);
    }
  }

  function renderDock() {
    for (const cell of dockEl.querySelectorAll('.dock-cell')) {
      const id = cell.dataset.app;
      const w = engine.windowById(state.windows, id);
      const running = !!w;
      const minimized = !!(w && w.minimized);
      const active = running && !minimized && state.activeId === id;
      cell.classList.toggle('running', running);
      cell.classList.toggle('active', active);
      cell.classList.toggle('minimized', minimized);
      cell.setAttribute('aria-pressed', String(active));
    }
  }

  function onDockClick(appId) {
    const w = engine.windowById(state.windows, appId);
    if (!w) { openApp(appId); return; }
    if (w.minimized) { restoreWindow(appId); return; }
    if (state.activeId === appId) { minimizeWindow(appId); return; }
    focusWindow(appId);
  }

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

    const minBtn = document.createElement('button');
    minBtn.className = 'window-btn minimize';
    minBtn.type = 'button';
    minBtn.textContent = '−';
    minBtn.title = 'Minimize';
    minBtn.setAttribute('aria-label', 'Minimize ' + win.title);

    const zoomBtn = document.createElement('button');
    zoomBtn.className = 'window-btn zoom';
    zoomBtn.type = 'button';
    zoomBtn.textContent = '□';
    zoomBtn.title = 'Zoom';
    zoomBtn.setAttribute('aria-label', 'Toggle zoom for ' + win.title);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'window-btn close';
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.title = 'Close';
    closeBtn.setAttribute('aria-label', 'Close ' + win.title);

    minBtn.addEventListener('click', (e) => { e.stopPropagation(); minimizeWindow(win.id); });
    zoomBtn.addEventListener('click', (e) => { e.stopPropagation(); zoomWindow(win.id); });
    closeBtn.addEventListener('click', (e) => { e.stopPropagation(); closeWindow(win.id); });

    btns.appendChild(minBtn);
    btns.appendChild(zoomBtn);
    btns.appendChild(closeBtn);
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
    renderDock();
  }

  function applyWindowStyles() {
    for (const w of state.windows) {
      const el = windowsRegistry.get(w.id);
      if (!el) continue;
      el.classList.toggle('active', state.activeId === w.id && !w.minimized);
      el.style.zIndex = String(w.z);
    }
  }

  function openApp(appId) {
    const existing = engine.windowById(state.windows, appId);
    if (existing) {
      if (existing.minimized) { restoreWindow(appId); return; }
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
      const remaining = state.windows.slice().filter((w) => !w.minimized).sort((a, b) => b.z - a.z)[0];
      if (remaining) {
        state.activeId = remaining.id;
        state.windows = engine.bringToFront(state.windows, remaining.id);
      }
    }
    applyWindowStyles();
    renderDock();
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

  function minimizeWindow(id) {
    const w = engine.windowById(state.windows, id);
    if (!w || w.minimized) return;
    w.minimized = true;
    const el = windowsRegistry.get(id);
    if (el) el.classList.add('minimized');
    if (state.activeId === id) {
      state.activeId = null;
      const next = state.windows.slice().filter((x) => !x.minimized).sort((a, b) => b.z - a.z)[0];
      if (next) {
        state.activeId = next.id;
        state.windows = engine.bringToFront(state.windows, next.id);
      }
    }
    applyWindowStyles();
    renderDock();
  }

  function restoreWindow(id) {
    const w = engine.windowById(state.windows, id);
    if (!w) return;
    w.minimized = false;
    const el = windowsRegistry.get(id);
    if (el) el.classList.remove('minimized');
    focusWindow(id);
  }

  function showAllWindows() {
    for (const w of state.windows) {
      if (w.minimized) {
        w.minimized = false;
        const el = windowsRegistry.get(w.id);
        if (el) el.classList.remove('minimized');
      }
    }
    const top = state.windows.slice().sort((a, b) => b.z - a.z)[0];
    if (top) focusWindow(top.id);
    else { applyWindowStyles(); renderDock(); }
  }

  /* ---------------- menu bar dropdowns -------------- */
  let openMenuName = null;

  function closeMenus() {
    if (!openMenuName) return;
    openMenuName = null;
    dropdownEl.hidden = true;
    dropdownEl.innerHTML = '';
    for (const t of document.querySelectorAll('.menu-trigger, .menu-brand')) {
      t.setAttribute('aria-expanded', 'false');
    }
  }

  function buildDropdown(name, trigger) {
    const defs = MENU_DEFS[name] || [];
    dropdownEl.innerHTML = '';
    dropdownEl.setAttribute('role', 'menu');
    dropdownEl.setAttribute('aria-label', 'Menu ' + name);

    for (const def of defs) {
      if (def.type === 'sep') {
        const sep = document.createElement('div');
        sep.className = 'dropdown-sep';
        dropdownEl.appendChild(sep);
        continue;
      }
      const item = def.href ? document.createElement('a') : document.createElement('button');
      item.className = 'dropdown-item';
      item.setAttribute('role', 'menuitem');
      if (def.href) { item.href = def.href; }
      else {
        item.type = 'button';
        item.addEventListener('click', () => { closeMenus(); def.run && def.run(); });
      }
      const label = document.createElement('span');
      label.textContent = def.label;
      item.appendChild(label);
      if (def.hint) {
        const hint = document.createElement('span');
        hint.className = 'dropdown-hint';
        hint.textContent = def.hint;
        item.appendChild(hint);
      }
      dropdownEl.appendChild(item);
    }

    dropdownEl.hidden = false;
    const rect = trigger.getBoundingClientRect();
    dropdownEl.style.left = '0px'; // settle before measuring
    const dropW = dropdownEl.offsetWidth;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - dropW - 8));
    dropdownEl.style.left = left + 'px';
    dropdownEl.style.top = (rect.bottom + 4) + 'px';
  }

  function openMenu(name, trigger) {
    openMenuName = name;
    buildDropdown(name, trigger);
    for (const t of document.querySelectorAll('.menu-trigger, .menu-brand')) {
      t.setAttribute('aria-expanded', String(t.dataset.menu === name));
    }
  }

  function toggleMenu(name, trigger) {
    if (openMenuName === name) closeMenus();
    else openMenu(name, trigger);
  }

  const MENU_DEFS = {
    about: [
      { id: 'about', label: 'About This OS', run: () => openApp('about') },
      { id: 'palette', label: 'Command Palette', hint: PALETTE_HINT, run: () => openPalette() },
      { id: 'all-demos', label: 'All Demos', hint: '↗', href: '../' },
      { type: 'sep' },
      { id: 'reload', label: 'Reload Desktop', run: () => location.reload() },
    ],
    window: [
      { id: 'zoom', label: 'Zoom Window', run: () => { if (state.activeId) zoomWindow(state.activeId); } },
      { id: 'minimize', label: 'Minimize Window', run: () => { if (state.activeId) minimizeWindow(state.activeId); } },
      { id: 'close', label: 'Close Window', run: () => { if (state.activeId) closeWindow(state.activeId); } },
      { type: 'sep' },
      { id: 'minimize-all', label: 'Minimize All Windows', run: () => { for (const w of state.windows.slice()) if (!w.minimized) minimizeWindow(w.id); } },
      { id: 'close-all', label: 'Close All Windows', run: () => { for (const w of state.windows.slice()) closeWindow(w.id); } },
    ],
    help: [
      { id: 'palette-help', label: 'Command Palette', hint: PALETTE_HINT, run: () => openPalette() },
      { id: 'about-help', label: 'About This OS', run: () => openApp('about') },
    ],
  };

  function initMenus() {
    for (const trigger of document.querySelectorAll('.menu-trigger, .menu-brand')) {
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMenu(trigger.dataset.menu, trigger);
      });
      trigger.addEventListener('mouseenter', () => {
        if (openMenuName && openMenuName !== trigger.dataset.menu) openMenu(trigger.dataset.menu, trigger);
      });
    }
    document.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.dropdown') && !e.target.closest('.menu-trigger') && !e.target.closest('.menu-brand')) closeMenus();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeMenus();
    });
  }

  /* ---------------- command palette -------------- */
  let paletteOpen = false;
  let paletteItems = [];
  let paletteIndex = 0;

  function paletteCommands() {
    return [
      { id: 'open-terminal', label: 'Open Terminal', tag: 'App', run: () => openApp('terminal') },
      { id: 'open-notes', label: 'Open Sticky Notes', tag: 'App', run: () => openApp('notes') },
      { id: 'open-about', label: 'Open About This OS', tag: 'App', run: () => openApp('about') },
      { id: 'show-all', label: 'Show All Windows', tag: 'Window', run: () => showAllWindows() },
      { id: 'zoom', label: 'Zoom Focused Window', tag: 'Window', run: () => { if (state.activeId) zoomWindow(state.activeId); } },
      { id: 'minimize', label: 'Minimize Focused Window', tag: 'Window', run: () => { if (state.activeId) minimizeWindow(state.activeId); } },
      { id: 'minimize-all', label: 'Minimize All Windows', tag: 'Window', run: () => { for (const w of state.windows.slice()) if (!w.minimized) minimizeWindow(w.id); } },
      { id: 'close-all', label: 'Close All Windows', tag: 'Window', run: () => { for (const w of state.windows.slice()) closeWindow(w.id); } },
      { id: 'reload', label: 'Reload Desktop', tag: 'System', run: () => location.reload() },
    ];
  }

  function filteredCommands() {
    const q = paletteInput.value.trim().toLowerCase();
    const all = paletteCommands();
    if (!q) return all;
    return all.filter((c) => c.label.toLowerCase().includes(q));
  }

  function highlightPalette() {
    const els = paletteList.querySelectorAll('.palette-item');
    els.forEach((el, i) => {
      const sel = i === paletteIndex;
      el.classList.toggle('selected', sel);
      el.setAttribute('aria-selected', String(sel));
      if (sel) el.scrollIntoView({ block: 'nearest' });
    });
  }

  function renderPalette() {
    const items = filteredCommands();
    paletteItems = items;
    if (paletteIndex >= items.length) paletteIndex = Math.max(0, items.length - 1);
    paletteList.innerHTML = '';
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'palette-empty';
      li.textContent = 'No commands match “' + paletteInput.value.trim() + '”';
      paletteList.appendChild(li);
      return;
    }
    items.forEach((cmd, i) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'palette-item' + (i === paletteIndex ? ' selected' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(i === paletteIndex));
      const label = document.createElement('span');
      label.textContent = cmd.label;
      const tag = document.createElement('span');
      tag.className = 'palette-tag';
      tag.textContent = cmd.tag;
      btn.appendChild(label);
      btn.appendChild(tag);
      btn.addEventListener('click', () => runPaletteCommand(cmd));
      btn.addEventListener('mousemove', () => {
        if (paletteIndex !== i) { paletteIndex = i; highlightPalette(); }
      });
      li.appendChild(btn);
      paletteList.appendChild(li);
    });
  }

  function runPaletteCommand(cmd) {
    closePalette();
    requestAnimationFrame(() => cmd.run());
  }

  function openPalette() {
    paletteOpen = true;
    paletteEl.hidden = false;
    paletteInput.value = '';
    paletteIndex = 0;
    renderPalette();
    paletteInput.focus();
  }

  function closePalette() {
    if (!paletteOpen) return;
    paletteOpen = false;
    paletteEl.hidden = true;
    paletteInput.blur();
  }

  function togglePalette() {
    if (paletteOpen) closePalette();
    else openPalette();
  }

  function initPalette() {
    const trigger = document.getElementById('palette-trigger');
    trigger.textContent = PALETTE_HINT;
    trigger.title = 'Open command palette (' + PALETTE_HINT + ')';
    trigger.setAttribute('aria-label', 'Open command palette (' + PALETTE_HINT + ')');
    trigger.addEventListener('click', (e) => { e.stopPropagation(); togglePalette(); });

    paletteEl.addEventListener('pointerdown', (e) => {
      if (e.target === paletteEl) closePalette();
    });

    paletteInput.addEventListener('input', () => {
      paletteIndex = 0;
      renderPalette();
    });

    paletteInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!paletteItems.length) return;
        paletteIndex = (paletteIndex + 1) % paletteItems.length;
        highlightPalette();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!paletteItems.length) return;
        paletteIndex = (paletteIndex - 1 + paletteItems.length) % paletteItems.length;
        highlightPalette();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const cmd = paletteItems[paletteIndex];
        if (cmd) runPaletteCommand(cmd);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closePalette();
      }
    });

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePalette();
      } else if (e.key === 'Escape') {
        closePalette();
      }
    });
  }

  /* ---------------- menu bar clock -------------- */
  function renderClock() {
    const d = new Date();
    const h12 = d.getHours() % 12 || 12;
    const ampm = d.getHours() < 12 ? 'AM' : 'PM';
    document.getElementById('clock-date').textContent =
      DAYS[d.getDay()] + ' ' + MONTHS[d.getMonth()] + ' ' + d.getDate();
    document.getElementById('clock-time').textContent =
      h12 + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + ampm;
  }

  /* ---------------- bodies -------------------- */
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

    printLine(history, 'Inkling Retro OS v1.1 — type "help" for commands.');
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
    if (result.open) openApp(result.open);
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
      if (raw == null) return '';
      return raw.trim() ? raw : ''; // ignore whitespace-only junk
    } catch (_) { return ''; }
  }

  function buildAboutBody(win) {
    const wrap = document.createElement('div');
    wrap.className = 'about';

    const ascii = [
      '╔═══════════════════════╗',
      '║   INKLING RETRO OS    ║',
      '║      one-shot v1.1    ║',
      '╚═══════════════════════╝',
    ].join('\n');

    const list = [
      ['Boot', 'in-page'],
      ['Shell', 'ksh-v2'],
      ['Memory', '640K (simulated)'],
      ['Storage', 'localStorage (notes)'],
      ['Keys', SHORTCUT_HINT],
      ['Built', clockStamp()],
    ];

    const kvRows = list.map((kv) =>
      '<div class="about-kv"><dt>' + escapeHtml(kv[0]) + '</dt><dd>' + escapeHtml(kv[1]) + '</dd></div>'
    ).join('');

    wrap.innerHTML =
      '<pre class="ascii">' + escapeHtml(ascii) + '</pre>' +
      '<h2>Inkling Retro OS</h2>' +
      '<p>A retro desktop that runs entirely in your browser — classic 80s Macintosh look, boot sequence, windowed apps, a centered dock, a command palette, a terminal and sticky notes. No server, no accounts.</p>' +
      '<dl class="about-kv">' + kvRows + '</dl>' +
      '<div class="about-back"><a href="../">← All demos</a></div>';
    return wrap;
  }

  /* ---------------- finder button -------------- */
  function initFinder() {
    const finderBtn = document.getElementById('finder-btn');
    if (finderBtn) finderBtn.addEventListener('click', () => showAllWindows());
  }

  /* ---------------- boot / init ---------------- */
  runBoot();
  buildIcons();
  buildDock();
  initMenus();
  initPalette();
  initFinder();
  renderClock();
  setInterval(renderClock, 1000);
  renderDock();

  document.addEventListener('visibilitychange', () => renderClock());

  // Deep link: opening the URL with #<app-id> boots straight into that app
  function initFromHash() {
    const h = (location.hash || '').replace(/^#/, '').trim().toLowerCase();
    if (!h) return;
    if (h === 'palette' || h === 'cmd' || h === 'launcher') { dismissBoot(); openPalette(); return; }
    const app = engine.APPS.find((a) => a.id === h);
    if (!app) return;
    dismissBoot();
    openApp(app.id);
    const tile = iconsEl.querySelector('.icon-tile[data-app="' + app.id + '"]');
    if (tile) selectIcon(tile);
  }
  initFromHash();
  // React to hash edits too (e.g. the address bar or a pasted link)
  window.addEventListener('hashchange', initFromHash);
})();
