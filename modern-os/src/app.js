/* Inkling OS — UI driver. Pure logic lives in src/engine.js. */
(function () {
  'use strict';

  const engine = window.InklingOs;
  const IS_MAC = engine.isMacPlatform(navigator.platform || navigator.userAgent || '');
  const MOD_KEY = IS_MAC ? '⌘' : 'Ctrl+';
  const BOOT_MS = 1200;

  /* ---------------- state ---------------- */
  const windows = new Map(); // appId -> window record
  let zCounter = 10;
  let openCount = 0;
  let focusedId = null;
  let bootDismissed = false;
  const paletteState = { open: false, query: '', items: [], activeIndex: 0 };

  /* ---------------- elements ---------------- */
  const bootEl = document.getElementById('boot');
  const desktopEl = document.getElementById('desktop');
  const windowsEl = document.getElementById('windows');
  const dockEl = document.getElementById('dock');
  const hintEl = document.getElementById('desktop-hint');
  const brandBtn = document.getElementById('brand-btn');
  const menuAppEl = document.getElementById('menu-app');
  const clockDateEl = document.getElementById('clock-date');
  const clockTimeEl = document.getElementById('clock-time');
  const launchpadBtn = document.getElementById('launchpad-btn');
  const desktopBtn = document.getElementById('desktop-btn');
  const kbdHints = document.querySelectorAll('.kbd-hint');
  const paletteBackdrop = document.getElementById('palette-backdrop');
  const paletteInput = document.getElementById('palette-input');
  const paletteListEl = document.getElementById('palette-list');

  /* ---------------- helpers ---------------- */
  function clampX(x, w, maxW) {
    return Math.max(-(w - 96), Math.min(x, maxW - 80));
  }
  function clampY(y, maxH) {
    return Math.max(0, Math.min(y, Math.max(0, maxH - 40)));
  }
  function desktopSize() {
    return { w: desktopEl.clientWidth, h: desktopEl.clientHeight };
  }
  function currentTopmost() {
    let top = null;
    for (const w of windows.values()) {
      if (w.minimized) continue;
      if (!top || w.z > top.z) top = w;
    }
    return top;
  }

  /* ---------------- hash deep links ---------------- */
  function syncHash() {
    const top = currentTopmost();
    const target = top ? '#' + top.appId : '#';
    if (location.hash !== target) {
      history.replaceState(null, '', target);
    }
  }

  /* ---------------- boot ---------------- */
  function dismissBoot() {
    if (bootDismissed) return;
    bootDismissed = true;
    bootEl.classList.add('boot-hidden');
    setTimeout(() => {
      if (bootEl.parentNode) bootEl.parentNode.removeChild(bootEl);
    }, 520);
    updateHint();
  }
  if (bootEl) {
    const bootTimer = setTimeout(dismissBoot, BOOT_MS);
    bootEl.addEventListener('pointerdown', () => { clearTimeout(bootTimer); dismissBoot(); });
    document.addEventListener('keydown', () => {
      if (bootDismissed) return;
      clearTimeout(bootTimer);
      dismissBoot();
    }, { once: true });
  }

  /* ---------------- clock ---------------- */
  function tickClock() {
    const parts = engine.clockParts(new Date());
    clockDateEl.textContent = parts.date;
    clockTimeEl.textContent = parts.time;
  }
  tickClock();
  setInterval(tickClock, 1000);

  /* ---------------- hint tile ---------------- */
  function updateHint() {
    const anyVisible = [...windows.values()].some((w) => !w.minimized);
    hintEl.classList.toggle('hidden', anyVisible);
  }

  /* ---------------- dock ---------------- */
  const dockDots = new Map(); // appId -> dot element

  function buildDock() {
    for (const app of engine.APPS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dock-app';
      btn.dataset.app = app.id;
      btn.title = app.title + ' — ' + app.category;
      btn.setAttribute('aria-label', 'Open ' + app.title);
      btn.style.setProperty('--a1', app.accent[0]);
      btn.style.setProperty('--a2', app.accent[1]);
      btn.innerHTML = '<span class="dock-glyph" aria-hidden="true">' + engine.escapeHtml(app.icon) + '</span><span class="dock-dot" hidden></span>';
      btn.addEventListener('click', () => onDockClick(app.id));
      dockEl.appendChild(btn);
      dockDots.set(app.id, btn.querySelector('.dock-dot'));
    }
  }

  function onDockClick(appId) {
    const w = windows.get(appId);
    if (!w) { openApp(appId); return; }
    if (w.minimized) { restoreWindow(w); focusWindow(w); syncHash(); return; }
    if (w.appId === focusedId) { minimizeWindow(w); return; }
    focusWindow(w);
  }

  function refreshDockDots() {
    for (const [appId, dot] of dockDots) {
      dot.hidden = !windows.get(appId);
    }
  }

  /* macOS-style magnification */
  let dockRaf = null;
  function onDockMove(e) {
    if (dockRaf) return;
    dockRaf = requestAnimationFrame(() => {
      dockRaf = null;
      const items = dockEl.querySelectorAll('.dock-app');
      for (const item of items) {
        const rect = item.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const dist = Math.abs(e.clientX - cx);
        const scale = 1 + 0.42 * Math.max(0, 1 - dist / 130);
        item.style.transform = 'scale(' + scale.toFixed(3) + ')';
      }
    });
  }
  function onDockLeave() {
    for (const item of dockEl.querySelectorAll('.dock-app')) {
      item.style.transform = '';
    }
  }
  dockEl.addEventListener('pointermove', onDockMove);
  dockEl.addEventListener('pointerleave', onDockLeave);

  /* ---------------- windows ---------------- */
  function applyRect(record) {
    const el = record.el;
    if (record.maximized) {
      el.classList.add('maximized');
      el.style.left = '0px';
      el.style.top = '0px';
      el.style.width = '100%';
      el.style.height = '100%';
      return;
    }
    el.classList.remove('maximized');
    el.style.left = record.x + 'px';
    el.style.top = record.y + 'px';
    el.style.width = record.width + 'px';
    el.style.height = record.height + 'px';
  }

  function applyRectAnimated(record) {
    record.el.classList.add('animating');
    applyRect(record);
    setTimeout(() => record.el.classList.remove('animating'), 260);
  }

  function buildAboutBody() {
    const wrap = document.createElement('div');
    wrap.className = 'about-body';
    wrap.innerHTML =
      '<div class="about-mark-row"><span class="about-mark" aria-hidden="true"><svg viewBox="0 0 48 48"><use href="#os-mark"/></svg></span>' +
      '<div><h2>Inkling OS</h2><p class="about-ver">Version 1.0 · One-shot desktop</p></div></div>' +
      '<p class="about-desc">Every demo in this repo runs as an app inside this desktop — no servers, no accounts, everything local, everything instant.</p>' +
      '<div class="about-grid">' +
      '<div class="about-card"><h3>Shortcuts</h3>' +
      '<ul class="about-list">' +
      '<li><kbd>' + MOD_KEY + 'K</kbd><span>Launchpad / command palette</span></li>' +
      '<li><kbd>Esc</kbd><span>Close the palette</span></li>' +
      '</ul></div>' +
      '<div class="about-card"><h3>Windows</h3>' +
      '<ul class="about-list">' +
      '<li><span class="about-tip">Drag the title bar to move</span></li>' +
      '<li><span class="about-tip">Double-click the bar to zoom</span></li>' +
      '<li><span class="about-tip">Pull the corner to resize</span></li>' +
      '<li><span class="about-tip">Green zooms · gold minimizes · red closes</span></li>' +
      '</ul></div>' +
      '</div>' +
      '<div class="about-apps"><span class="about-apps-count">14 apps</span><span class="about-apps-note">Tic-Tac-Forever · Tetris · CineForge · Notion · Comfy · 2048 Echo · Pixel Art · Habit Tracker · Generative Gallery · Calendar · Mail · Text Editor · Pocket DAW · Retro OS</span></div>' +
      '<footer class="about-foot"><a href="../" class="about-link">← All demos</a><span class="about-src-note">Built with HTML, CSS &amp; JS</span></footer>';
    return wrap;
  }

  function createWindow(appId) {
    const app = engine.getApp(appId);
    if (!app) return null;

    const { w: maxW, h: maxH } = desktopSize();
    const rect = engine.windowInitialRect(app, openCount, maxW, maxH);
    openCount += 1;

    const el = document.createElement('div');
    el.className = 'window';
    el.dataset.id = appId;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', app.title);

    const header = document.createElement('header');
    header.className = 'window-header';

    const lights = document.createElement('div');
    lights.className = 'window-lights';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tl tl-close';
    closeBtn.setAttribute('aria-label', 'Close window');
    closeBtn.innerHTML = '<span aria-hidden="true">×</span>';
    const minBtn = document.createElement('button');
    minBtn.type = 'button';
    minBtn.className = 'tl tl-min';
    minBtn.setAttribute('aria-label', 'Minimize window');
    minBtn.innerHTML = '<span aria-hidden="true">–</span>';
    const maxBtn = document.createElement('button');
    maxBtn.type = 'button';
    maxBtn.className = 'tl tl-max';
    maxBtn.setAttribute('aria-label', 'Zoom window');
    maxBtn.innerHTML = '<span aria-hidden="true">+</span>';
    lights.appendChild(closeBtn);
    lights.appendChild(minBtn);
    lights.appendChild(maxBtn);

    const icon = document.createElement('span');
    icon.className = 'window-icon';
    icon.style.setProperty('--a1', app.accent[0]);
    icon.style.setProperty('--a2', app.accent[1]);
    icon.textContent = app.icon;
    icon.setAttribute('aria-hidden', 'true');

    const title = document.createElement('span');
    title.className = 'window-title';
    title.textContent = app.title;

    header.appendChild(lights);
    header.appendChild(icon);
    header.appendChild(title);

    const body = document.createElement('div');
    body.className = 'window-body';
    let frameEl = null;
    if (app.system) {
      body.appendChild(buildAboutBody());
    } else {
      frameEl = document.createElement('iframe');
      frameEl.className = 'app-frame';
      frameEl.setAttribute('loading', 'eager');
      frameEl.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen');
      frameEl.setAttribute('title', app.title);
      frameEl.addEventListener('load', () => injectHotkeys(frameEl));
      frameEl.src = app.src;
      body.appendChild(frameEl);
    }

    const resize = document.createElement('span');
    resize.className = 'window-resize';
    resize.setAttribute('role', 'separator');
    resize.setAttribute('aria-label', 'Resize window');
    resize.innerHTML = '<svg viewBox="0 0 14 14" width="13" height="13" aria-hidden="true"><path d="M2 12L12 2M6 12L12 6M10 12L12 10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

    el.appendChild(header);
    el.appendChild(body);
    el.appendChild(resize);

    const record = {
      appId: appId,
      app: app,
      el: el,
      frame: frameEl,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      minimized: false,
      maximized: false,
      prevRect: null,
      z: ++zCounter,
    };
    windows.set(appId, record);

    applyRect(record);
    windowsEl.appendChild(el);

    closeBtn.addEventListener('click', () => closeWindow(appId));
    minBtn.addEventListener('click', () => minimizeWindow(record));
    maxBtn.addEventListener('click', () => toggleMaximize(record));

    attachDrag(header, record);
    attachResize(resize, record);

    el.addEventListener('pointerdown', () => {
      if (!record.minimized) focusWindow(record);
    });
    el.addEventListener('dblclick', (e) => {
      if (e.target.closest('.window-lights') || e.target.closest('.window-resize')) return;
      toggleMaximize(record);
    });

    record.el.style.zIndex = String(record.z);

    return record;
  }

  function openApp(appId) {
    const existing = windows.get(appId);
    if (existing) {
      if (existing.minimized) {
        existing.minimized = false;
        existing.el.classList.remove('minimized');
      }
      focusWindow(existing);
      updateHint();
      refreshDockDots();
      syncHash();
      return;
    }
    const record = createWindow(appId);
    if (!record) return;
    focusWindow(record);
    updateHint();
    refreshDockDots();
    syncHash();
  }

  function closeWindow(appId) {
    const record = windows.get(appId);
    if (!record) return;
    windows.delete(appId);
    if (focusedId === appId) focusedId = null;

    let removed = false;
    const removeEl = () => {
      if (removed) return;
      removed = true;
      if (record.el.parentNode) record.el.parentNode.removeChild(record.el);
    };
    record.el.classList.add('window-closing');
    record.el.addEventListener('transitionend', removeEl, { once: true });
    setTimeout(removeEl, 320);

    const top = currentTopmost();
    if (top) {
      focusWindow(top);
    } else {
      menuAppEl.textContent = 'Desktop';
      document.querySelectorAll('.window.window-focused').forEach((el) => el.classList.remove('window-focused'));
    }
    updateHint();
    refreshDockDots();
    syncHash();
  }

  function minimizeWindow(record) {
    record.minimized = true;
    record.el.classList.add('minimized');
    if (focusedId === record.appId) focusedId = null;
    const top = currentTopmost();
    if (top) {
      focusWindow(top);
    } else {
      menuAppEl.textContent = 'Desktop';
      document.querySelectorAll('.window.window-focused').forEach((el) => el.classList.remove('window-focused'));
    }
    updateHint();
    refreshDockDots();
    syncHash();
  }

  function restoreWindow(record) {
    record.minimized = false;
    record.el.classList.remove('minimized');
    updateHint();
    refreshDockDots();
    syncHash();
  }

  function focusWindow(record) {
    if (!record || record.minimized) return;
    // Keep z values bounded so the dock (z: 40) and menubar (z: 7000) stay on top
    if (zCounter > 5000) {
      let z = 10;
      for (const w of windows.values()) {
        z += 1;
        w.z = z;
        w.el.style.zIndex = String(w.z);
      }
      zCounter = z;
    }
    zCounter += 1;
    record.z = zCounter;
    focusedId = record.appId;
    record.el.classList.add('window-focused');
    for (const w of windows.values()) {
      if (w.appId !== record.appId) w.el.classList.remove('window-focused');
    }
    record.el.style.zIndex = String(record.z);
    menuAppEl.textContent = record.app.title;
    syncHash();
  }

  function toggleMaximize(record) {
    if (record.maximized) {
      record.maximized = false;
      const prev = record.prevRect || { x: 48, y: 24, width: 700, height: 520 };
      record.x = prev.x;
      record.y = prev.y;
      record.width = prev.width;
      record.height = prev.height;
      record.prevRect = null;
    } else {
      record.prevRect = { x: record.x, y: record.y, width: record.width, height: record.height };
      record.maximized = true;
    }
    applyRectAnimated(record);
    focusWindow(record);
    syncHash();
  }

  function showDesktop() {
    const anyVisible = [...windows.values()].some((w) => !w.minimized);
    if (anyVisible) {
      for (const w of [...windows.values()]) {
        if (!w.minimized) {
          w.minimized = true;
          w.el.classList.add('minimized');
        }
      }
      focusedId = null;
      menuAppEl.textContent = 'Desktop';
      document.querySelectorAll('.window.window-focused').forEach((el) => el.classList.remove('window-focused'));
      updateHint();
      refreshDockDots();
      syncHash();
    } else {
      const list = [...windows.values()];
      for (const w of list) {
        if (w.minimized) restoreWindow(w);
      }
      if (list.length) {
        list.sort((a, b) => b.z - a.z);
        focusWindow(list[0]);
      }
    }
  }

  /* ---------------- drag & resize ---------------- */
  function attachDrag(header, record) {
    header.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.window-lights')) return;
      if (record.maximized) return;
      focusWindow(record);
      e.preventDefault();
      header.setPointerCapture(e.pointerId);
      const startMx = e.clientX;
      const startMy = e.clientY;
      const startX = record.x;
      const startY = record.y;
      header.style.cursor = 'grabbing';
      const onMove = (ev) => {
        const dx = ev.clientX - startMx;
        const dy = ev.clientY - startMy;
        const { w: maxW, h: maxH } = desktopSize();
        record.x = clampX(startX + dx, record.width, maxW);
        record.y = clampY(startY + dy, maxH);
        applyRect(record);
      };
      const onUp = () => {
        header.style.cursor = '';
        header.removeEventListener('pointermove', onMove);
        header.removeEventListener('pointerup', onUp);
        header.removeEventListener('pointercancel', onUp);
      };
      header.addEventListener('pointermove', onMove);
      header.addEventListener('pointerup', onUp);
      header.addEventListener('pointercancel', onUp);
    });
  }

  function attachResize(grip, record) {
    grip.addEventListener('pointerdown', (e) => {
      if (record.maximized) return;
      focusWindow(record);
      e.preventDefault();
      e.stopPropagation();
      grip.setPointerCapture(e.pointerId);
      const startMx = e.clientX;
      const startMy = e.clientY;
      const startW = record.width;
      const startH = record.height;
      const onMove = (ev) => {
        const dx = ev.clientX - startMx;
        const dy = ev.clientY - startMy;
        const { w: maxW, h: maxH } = desktopSize();
        const maxWidth = Math.max(280, maxW - record.x - 8);
        const maxHeight = Math.max(240, maxH - record.y - 8);
        record.width = Math.max(280, Math.min(startW + dx, maxWidth));
        record.height = Math.max(240, Math.min(startH + dy, maxHeight));
        applyRect(record);
      };
      const onUp = () => {
        grip.removeEventListener('pointermove', onMove);
        grip.removeEventListener('pointerup', onUp);
        grip.removeEventListener('pointercancel', onUp);
      };
      grip.addEventListener('pointermove', onMove);
      grip.addEventListener('pointerup', onUp);
      grip.addEventListener('pointercancel', onUp);
    });
  }

  /* ---------------- palette ---------------- */
  let paletteCloseTimer = null;

  function renderPalette() {
    paletteListEl.innerHTML = '';
    if (!paletteState.items.length) {
      const li = document.createElement('li');
      li.className = 'palette-empty';
      li.textContent = 'No apps match “' + paletteState.query + '”';
      paletteListEl.appendChild(li);
      paletteState.activeIndex = -1;
      return;
    }
    paletteState.activeIndex = Math.max(0, Math.min(paletteState.activeIndex, paletteState.items.length - 1));
    paletteState.items.forEach((app, i) => {
      const li = document.createElement('li');
      li.className = 'palette-item' + (i === paletteState.activeIndex ? ' active' : '');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'palette-item-btn';
      const tile = document.createElement('span');
      tile.className = 'palette-tile';
      tile.style.setProperty('--a1', app.accent[0]);
      tile.style.setProperty('--a2', app.accent[1]);
      tile.setAttribute('aria-hidden', 'true');
      tile.textContent = app.icon;
      const text = document.createElement('span');
      text.className = 'palette-text';
      const name = document.createElement('span');
      name.className = 'palette-name';
      name.textContent = app.title;
      const cat = document.createElement('span');
      cat.className = 'palette-cat';
      cat.textContent = app.category;
      text.appendChild(name);
      text.appendChild(cat);
      btn.appendChild(tile);
      btn.appendChild(text);
      if (app.system) {
        const hint = document.createElement('span');
        hint.className = 'palette-hint';
        hint.textContent = 'Built-in';
        btn.appendChild(hint);
      }
      btn.addEventListener('click', () => openPaletteResult(app.id));
      btn.addEventListener('pointerenter', () => {
        paletteState.activeIndex = i;
        syncPaletteActive();
      });
      li.appendChild(btn);
      paletteListEl.appendChild(li);
    });
    syncPaletteActive();
  }

  function syncPaletteActive() {
    const items = paletteListEl.querySelectorAll('.palette-item');
    items.forEach((el, i) => {
      el.classList.toggle('active', i === paletteState.activeIndex);
    });
    const activeEl = paletteListEl.querySelector('.palette-item.active');
    if (activeEl && activeEl.scrollIntoView) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }

  function openPaletteResult(appId) {
    closePalette();
    openApp(appId);
  }

  function openPalette() {
    if (paletteState.open) return;
    if (paletteCloseTimer) { clearTimeout(paletteCloseTimer); paletteCloseTimer = null; }
    paletteState.open = true;
    paletteBackdrop.hidden = false;
    requestAnimationFrame(() => paletteBackdrop.classList.add('open'));
    paletteInput.value = '';
    paletteState.query = '';
    paletteState.activeIndex = 0;
    applyPaletteFilter();
    setTimeout(() => paletteInput.focus(), 30);
  }

  function closePalette() {
    if (!paletteState.open) return;
    paletteState.open = false;
    paletteBackdrop.classList.remove('open');
    paletteInput.blur();
    paletteCloseTimer = setTimeout(() => {
      paletteBackdrop.hidden = true;
      paletteCloseTimer = null;
    }, 200);
  }

  function applyPaletteFilter() {
    paletteState.items = engine.filterApps(paletteState.query);
    paletteState.activeIndex = 0;
    renderPalette();
  }

  paletteInput.addEventListener('input', () => {
    paletteState.query = paletteInput.value;
    applyPaletteFilter();
  });
  paletteInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!paletteState.items.length) return;
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      paletteState.activeIndex = (paletteState.activeIndex + dir + paletteState.items.length) % paletteState.items.length;
      syncPaletteActive();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const app = paletteState.items[paletteState.activeIndex];
      if (app) openPaletteResult(app.id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
    }
  });
  paletteBackdrop.addEventListener('pointerdown', (e) => {
    if (e.target === paletteBackdrop) closePalette();
  });

  /* ---------------- hotkeys ---------------- */
  function injectHotkeys(frame) {
    if (!frame || frame.dataset.hotkeyInjected === '1') return;
    try {
      const doc = frame.contentWindow && frame.contentWindow.document;
      if (!doc || !doc.documentElement) return;
      frame.dataset.hotkeyInjected = '1';
      doc.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase();
        if ((e.metaKey || e.ctrlKey) && k === 'k') {
          e.preventDefault();
          e.stopPropagation();
          openPalette();
        }
      }, true);
    } catch (_) { /* same-origin; never break a demo because of the OS */ }
  }

  document.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === 'k') {
      e.preventDefault();
      openPalette();
      return;
    }
    if (e.key === 'Escape' && paletteState.open) {
      closePalette();
    }
  });

  /* ---------------- menubar ---------------- */
  brandBtn.addEventListener('click', () => openApp('about'));
  launchpadBtn.addEventListener('click', openPalette);
  desktopBtn.addEventListener('click', showDesktop);
  kbdHints.forEach(el => { el.textContent = MOD_KEY + 'K'; });

  /* ---------------- init ---------------- */
  function handleResize() {
    const { w: maxW, h: maxH } = desktopSize();
    for (const w of windows.values()) {
      if (w.maximized) { applyRect(w); continue; }
      w.width = Math.min(w.width, maxW);
      w.height = Math.min(w.height, maxH);
      w.x = Math.min(w.x, Math.max(0, maxW - 80));
      w.y = Math.min(w.y, Math.max(0, maxH - 40));
      applyRect(w);
    }
  }
  window.addEventListener('resize', handleResize);

  buildDock();
  refreshDockDots();
  updateHint();

  // Deep link: open #<app-id> after the desktop is up, and react to later hash changes
  function deepLink(force) {
    const id = engine.parseHash(location.hash);
    if (id && engine.getApp(id) && (force || !windows.get(id))) {
      openApp(id);
    }
  }
  setTimeout(() => deepLink(false), 50);
  window.addEventListener('hashchange', () => deepLink(true));
})();
