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
  function dockClearance() {
    const rect = desktopEl.getBoundingClientRect();
    const dockRect = dockEl.getBoundingClientRect();
    return Math.max(0, Math.round(rect.bottom - dockRect.top) + 8);
  }
  function desktopSize() {
    return { w: desktopEl.clientWidth, h: Math.max(140, desktopEl.clientHeight - dockClearance()) };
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
    for (const app of engine.dockApps()) {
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
      el.style.width = desktopEl.clientWidth + 'px';
      el.style.height = desktopSize().h + 'px';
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
      '<div><h2>Inkling OS</h2><p class="about-ver">Version 1.0 · Browser desktop</p></div></div>' +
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
      '<div class="about-apps"><span class="about-apps-count">' + engine.APPS.length + ' demos + Files, Terminal &amp; Browser</span><span class="about-apps-note">' + engine.APPS.map(a => a.title).join(' · ') + '</span></div>' +
      '<footer class="about-foot"><a href="../" class="about-link">← All demos</a><span class="about-src-note">Built with HTML, CSS &amp; JS</span></footer>';
    return wrap;
  }

  /* ---------------- system windows: File Browser & Terminal ---------------- */
  let wanixLoadPromise = null;
  function loadWanix() {
    if (wanixLoadPromise) return wanixLoadPromise;
    wanixLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.type = 'module';
      s.src = 'vendor/wanix.min.js';
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Could not load vendor/wanix.min.js'));
      document.head.appendChild(s);
    });
    return wanixLoadPromise;
  }

  function fileIcon(node) {
    const name = node.name || '';
    if (/\.(html?|htm)$/i.test(name)) return '🌐';
    if (/\.(css|scss)$/i.test(name)) return '🎨';
    if (/\.(js|mjs|cjs)$/i.test(name)) return '📜';
    if (/\.(md|markdown)$/i.test(name)) return '📝';
    if (/\.(wasm|bin)$/i.test(name)) return '⚙️';
    if (/\.(json|ya?ml|toml|ini)$/i.test(name)) return '⚙️';
    if (/\.(txt|log|csv)$/i.test(name)) return '📄';
    return '📄';
  }

  function renderMarkdown(src) {
    const lines = String(src).split(/\r?\n/);
    const html = [];
    let i = 0;
    const mdInline = (text) => {
      let t = engine.escapeHtml(text);
      t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
      t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
      t = t.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
      return t;
    };
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      if (/^```/.test(trimmed)) {
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
        i++;
        html.push('<pre class="files-md-code"><code>' + engine.escapeHtml(buf.join('\n')) + '</code></pre>');
        continue;
      }
      const h = trimmed.match(/^(#{1,4})\s+(.*)$/);
      if (h) {
        const lvl = h[1].length;
        html.push('<h' + lvl + ' class="files-md-h' + lvl + '">' + mdInline(h[2]) + '</h' + lvl + '>');
        i++;
        continue;
      }
      if (/^\|/.test(trimmed)) {
        const buf = [];
        while (i < lines.length && /^\|/.test(lines[i].trim())) { buf.push(lines[i].trim()); i++; }
        html.push('<pre class="files-md-table"><code>' + engine.escapeHtml(buf.join('\n')) + '</code></pre>');
        continue;
      }
      if (/^[-*]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) { items.push('<li>' + mdInline(lines[i].trim().replace(/^[-*]\s+/, '')) + '</li>'); i++; }
        html.push('<ul class="files-md-ul">' + items.join('') + '</ul>');
        continue;
      }
      if (/^\d+\.\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) { items.push('<li>' + mdInline(lines[i].trim().replace(/^\d+\.\s+/, '')) + '</li>'); i++; }
        html.push('<ol class="files-md-ol">' + items.join('') + '</ol>');
        continue;
      }
      if (trimmed === '') { i++; continue; }
      const buf = [trimmed];
      i++;
      while (i < lines.length) {
        const t = lines[i].trim();
        if (t === '' || /^(#{1,4})\s/.test(t) || /^\|/.test(t) || /^[-*]\s+/.test(t) || /^\d+\.\s+/.test(t) || /^```/.test(t)) break;
        buf.push(t);
        i++;
      }
      html.push('<p class="files-md-p">' + mdInline(buf.join(' ')) + '</p>');
    }
    return html.join('');
  }

  function buildFilesBody() {
    const wrap = document.createElement('div');
    wrap.className = 'files-body';

    const toolbar = document.createElement('div');
    toolbar.className = 'files-toolbar';
    const toolbarTitle = document.createElement('span');
    toolbarTitle.className = 'files-toolbar-title';
    toolbarTitle.textContent = 'repo';
    const toolbarHint = document.createElement('span');
    toolbarHint.className = 'files-toolbar-hint';
    toolbarHint.textContent = 'click a file to preview · ▶ runs the app';
    toolbar.appendChild(toolbarTitle);
    toolbar.appendChild(toolbarHint);

    const treeEl = document.createElement('div');
    treeEl.className = 'files-tree';
    treeEl.setAttribute('role', 'tree');
    treeEl.setAttribute('aria-label', 'Repository files');

    const preview = document.createElement('div');
    preview.className = 'files-preview';
    preview.innerHTML = '<div class="files-preview-empty"><span aria-hidden="true">📁</span><p>Select a file to preview it</p></div>';

    function setSelected(node) {
      treeEl.querySelectorAll('.files-row.selected').forEach((el) => el.classList.remove('selected'));
      if (node && node.el) node.el.classList.add('selected');
    }

    async function showFile(node) {
      setSelected(node);
      preview.innerHTML = '<div class="files-preview-loading">Loading ' + engine.escapeHtml(node.path) + '…</div>';
      try {
        const res = await fetch(node.src, { cache: 'no-cache' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const text = await res.text();
        const isMd = /\.(md|markdown)$/i.test(node.name);
        preview.innerHTML =
          '<div class="files-preview-head"><span class="files-preview-path">' + engine.escapeHtml(node.path) + '</span></div>';
        const bodyEl = document.createElement('div');
        bodyEl.className = 'files-preview-body';
        if (isMd) {
          bodyEl.classList.add('files-preview-md');
          bodyEl.innerHTML = renderMarkdown(text);
        } else {
          const pre = document.createElement('pre');
          pre.textContent = text;
          bodyEl.appendChild(pre);
        }
        preview.appendChild(bodyEl);
      } catch (err) {
        preview.innerHTML =
          '<div class="files-preview-head"><span class="files-preview-path">' + engine.escapeHtml(node.path) + '</span></div>' +
          '<div class="files-preview-error">Could not load file — ' + engine.escapeHtml(err && err.message ? err.message : String(err)) + '</div>';
      }
    }

    function buildFileRow(node) {
      const row = document.createElement('div');
      row.className = 'files-row files-file';
      row.setAttribute('role', 'treeitem');
      row.title = node.path;
      row.innerHTML = '<span class="files-row-icon" aria-hidden="true">' + fileIcon(node) + '</span><span class="files-row-name">' + engine.escapeHtml(node.name) + '</span>';
      row.addEventListener('click', () => showFile(node));
      node.el = row;
      return row;
    }

    function buildTreeNode(node, depth) {
      const frag = document.createElement('div');
      frag.className = 'files-node';

      if (node.type === 'file') {
        frag.appendChild(buildFileRow(node));
        return frag;
      }

      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'files-row files-folder' + (node.type === 'app' ? ' files-app-folder' : '');
      row.setAttribute('role', 'treeitem');
      row.setAttribute('aria-expanded', 'false');
      row.title = node.name;

      const chevron = document.createElement('span');
      chevron.className = 'files-chevron';
      chevron.textContent = '▸';
      chevron.setAttribute('aria-hidden', 'true');

      const icon = document.createElement('span');
      icon.className = 'files-row-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = node.type === 'app'
        ? ((engine.getApp(node.app) || {}).icon || '📦')
        : '📁';

      const name = document.createElement('span');
      name.className = 'files-row-name';
      name.textContent = node.name;

      row.appendChild(chevron);
      row.appendChild(icon);
      row.appendChild(name);

      if (node.type === 'app') {
        const openBtn = document.createElement('span');
        openBtn.className = 'files-app-open';
        openBtn.textContent = '▶';
        openBtn.title = 'Open ' + (engine.getApp(node.app) || {}).title + ' app';
        openBtn.setAttribute('role', 'button');
        openBtn.setAttribute('tabindex', '-1');
        openBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openApp(node.app);
        });
        row.appendChild(openBtn);
      }

      const childrenEl = document.createElement('div');
      childrenEl.className = 'files-children';
      childrenEl.style.display = 'none';
      if (node.children) {
        for (const child of node.children) {
          childrenEl.appendChild(buildTreeNode(child, depth + 1));
        }
      }

      row.addEventListener('click', () => {
        const expanded = row.getAttribute('aria-expanded') === 'true';
        row.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        childrenEl.style.display = expanded ? 'none' : 'block';
        chevron.textContent = expanded ? '▸' : '▾';
        row.classList.toggle('expanded', !expanded);
      });

      frag.appendChild(row);
      frag.appendChild(childrenEl);
      return frag;
    }

    for (const node of engine.repoTree()) {
      treeEl.appendChild(buildTreeNode(node, 0));
    }

    const main = document.createElement('div');
    main.className = 'files-main';
    main.appendChild(treeEl);
    main.appendChild(preview);

    wrap.appendChild(toolbar);
    wrap.appendChild(main);
    return wrap;
  }

  function buildTerminalBody() {
    const wrap = document.createElement('div');
    wrap.className = 'term-body';

    function mountShell(rootSrc, opts) {
      wrap.innerHTML = '';
      const status = document.createElement('div');
      status.className = 'term-loading';
      status.textContent = opts && opts.note ? opts.note : 'Booting shell…';
      wrap.appendChild(status);

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (status.parentNode) status.remove();
        if (note && !note.parentNode) wrap.appendChild(note);
      };
      const fail = () => {
        if (settled) return;
        settled = true;
        if (opts && opts.onError) opts.onError();
      };

      const note = document.createElement('div');
      note.className = 'term-note';
      note.textContent = 'Shell ready — relative paths only; file writes aren’t supported by this shell runtime.';

      const ns = document.createElement('wanix-namespace');
      ns.setAttribute('id', 'shell-ns');

      const bindRoot = document.createElement('wanix-bind');
      bindRoot.setAttribute('dst', '.');
      bindRoot.setAttribute('src', rootSrc);

      const bindTask = document.createElement('wanix-bind');
      bindTask.setAttribute('dst', 'task');
      bindTask.setAttribute('src', '#task');

      const bindTerm = document.createElement('wanix-bind');
      bindTerm.setAttribute('dst', 'term');
      bindTerm.setAttribute('src', '#term');

      const bindWeb = document.createElement('wanix-bind');
      bindWeb.setAttribute('dst', 'web');
      bindWeb.setAttribute('src', '#web');

      const bindJs = document.createElement('wanix-bind');
      bindJs.setAttribute('dst', 'js');
      bindJs.setAttribute('src', '#js');

      const bindShell = document.createElement('wanix-bind');
      bindShell.setAttribute('dst', 'rc.wasm');
      bindShell.setAttribute('type', 'file');
      bindShell.setAttribute('src', 'vendor/rc.wasm');

      const task = document.createElement('wanix-task');
      task.setAttribute('id', 'shell');
      task.setAttribute('cmd', 'rc.wasm');
      task.setAttribute('term', '');
      task.setAttribute('start', '');

      const term = document.createElement('wanix-term');
      term.setAttribute('path', '#task/shell/term');
      term.setAttribute('font-size', '13');

      ns.appendChild(bindRoot);
      ns.appendChild(bindTask);
      ns.appendChild(bindTerm);
      ns.appendChild(bindWeb);
      ns.appendChild(bindJs);
      ns.appendChild(bindShell);
      ns.appendChild(task);
      ns.appendChild(term);
      wrap.appendChild(ns);

      ns.addEventListener('ready', finish, { once: true });
      ns.addEventListener('error', fail, { once: true });
      // Watchdog: if the shell never comes up, fall back so the user is not stuck.
      setTimeout(fail, 16000);
    }

    loadWanix().then(() => {
      mountShell('#web/opfs', { note: 'Booting shell…', onError: () => {
        mountShell('#ramfs/new', { note: 'OPFS unavailable — using in-memory shell…' });
      } });
    }).catch((err) => {
      wrap.innerHTML = '';
      const errEl = document.createElement('div');
      errEl.className = 'term-error';
      errEl.textContent = 'Terminal unavailable: ' + (err && err.message ? err.message : String(err));
      wrap.appendChild(errEl);
    });

    return wrap;
  }

  /* ---------------- system windows: Browser ---------------- */
  function buildBrowserBody() {
    const wrap = document.createElement('div');
    wrap.className = 'browser-body';

    const HOME = '../';
    const icons = {
      back: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true"><path d="M10 3 L5 8 L10 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      forward: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true"><path d="M6 3 L11 8 L6 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      reload: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true"><path d="M13 8 A5 5 0 1 1 8 3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M13 1.5 L13 4.5 L10 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      home: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true"><path d="M2 7 L8 2 L14 7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 6.5 V13 H11.5 V6.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      external: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><path d="M8 2 H13 V7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 2 L7 8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 10 V12.5 A1.5 1.5 0 0 1 10.5 14 H3.5 A1.5 1.5 0 0 1 2 12.5 V5.5 A1.5 1.5 0 0 1 3.5 4 H6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    };

    const toolbar = document.createElement('div');
    toolbar.className = 'browser-toolbar';

    function navButton(icon, label, title) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'browser-nav-btn';
      btn.innerHTML = icons[icon];
      btn.setAttribute('aria-label', title || label);
      btn.setAttribute('title', title || label);
      return btn;
    }

    const backBtn = navButton('back', 'Back', 'Back');
    const forwardBtn = navButton('forward', 'Forward', 'Forward');
    const reloadBtn = navButton('reload', 'Reload', 'Reload');
    const homeBtn = navButton('home', 'Home — all demos', 'Home — all demos');
    const openBtn = navButton('external', 'Open in new tab', 'Open in new tab');

    const address = document.createElement('input');
    address.className = 'browser-address-input';
    address.type = 'text';
    address.placeholder = 'Search or enter a URL';
    address.spellcheck = false;
    address.autocomplete = 'off';
    address.setAttribute('aria-label', 'Address bar');
    address.value = HOME;

    const addressWrap = document.createElement('div');
    addressWrap.className = 'browser-address';
    addressWrap.appendChild(address);

    toolbar.appendChild(backBtn);
    toolbar.appendChild(forwardBtn);
    toolbar.appendChild(reloadBtn);
    toolbar.appendChild(homeBtn);
    toolbar.appendChild(addressWrap);
    toolbar.appendChild(openBtn);

    const frame = document.createElement('iframe');
    frame.className = 'browser-frame';
    frame.setAttribute('title', 'Web browser');
    frame.setAttribute('loading', 'eager');

    const status = document.createElement('div');
    status.className = 'browser-status';
    status.textContent = 'Ready';

    wrap.appendChild(toolbar);
    wrap.appendChild(frame);
    wrap.appendChild(status);

    const urls = [HOME];
    let historyIndex = 0;

    function currentUrl() {
      return urls[historyIndex];
    }
    function syncChrome(url, opts) {
      address.value = url;
      backBtn.disabled = historyIndex <= 0;
      forwardBtn.disabled = historyIndex >= urls.length - 1;
      status.textContent = (opts && opts.status) || 'Ready';
    }
    // Full navigation: push the URL into our own history stack and load it.
    function navigate(url, opts) {
      const resolved = String(url || '').trim();
      if (!resolved) return;
      if (!(opts && opts.reload) && resolved === currentUrl()) {
        // Same URL — reload the frame only.
        syncChrome(resolved, { status: 'Loading…' });
        frame.src = resolved;
        return;
      }
      urls.splice(historyIndex + 1);
      urls.push(resolved);
      historyIndex = urls.length - 1;
      syncChrome(resolved, { status: 'Loading…' });
      frame.src = resolved;
    }
    function loadUrl(url, opts) {
      const trimmed = String(url || '').trim();
      if (!trimmed) return;
      syncChrome(trimmed, { status: 'Loading…' });
      frame.src = trimmed;
    }
    function goBack() {
      if (historyIndex <= 0) return;
      historyIndex -= 1;
      loadUrl(urls[historyIndex]);
    }
    function goForward() {
      if (historyIndex >= urls.length - 1) return;
      historyIndex += 1;
      loadUrl(urls[historyIndex]);
    }
    function reloadFrame() {
      loadUrl(currentUrl());
    }
    function navigateHome() {
      navigate(HOME, { reload: true });
    }
    function normalizeInput(input) {
      const s = String(input || '').trim();
      if (!s) return null;
      if (s === '../' || s === './' || s === '/') return HOME;
      if (/^[a-z][a-z0-9+.-]{0,31}:/i.test(s)) return s;   // has a scheme
      if (/^(https?:)?\/\//i.test(s)) return /^https?:/i.test(s) ? s : 'https:' + s;
      if (/\s/.test(s) || s.indexOf('.') === -1) return 'https://www.google.com/search?q=' + encodeURIComponent(s);
      return 'https://' + s;
    }
    function openInNewTab() {
      const url = currentUrl();
      if (!url) return;
      const target = (url === HOME) ? url : (url.indexOf('://') === -1 ? new URL(url, location.href).href : url);
      window.open(target, '_blank', 'noopener');
    }
    frame.addEventListener('load', () => {
      status.textContent = 'Ready';
    });
    frame.addEventListener('error', () => {
      status.textContent = 'Couldn’t load — open it in a new tab';
    });

    backBtn.addEventListener('click', goBack);
    forwardBtn.addEventListener('click', goForward);
    reloadBtn.addEventListener('click', reloadFrame);
    homeBtn.addEventListener('click', navigateHome);
    openBtn.addEventListener('click', openInNewTab);
    address.addEventListener('focus', () => address.select());
    address.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const target = normalizeInput(address.value);
        if (target) navigate(target);
        address.blur();
      } else if (e.key === 'Escape') {
        address.blur();
      }
    });

    syncChrome(HOME, { status: 'Ready' });
    frame.src = HOME;
    return wrap;
  }

  function buildSystemBody(app) {
    if (app.id === 'files') return buildFilesBody();
    if (app.id === 'terminal') return buildTerminalBody();
    if (app.id === 'browser') return buildBrowserBody();
    return buildAboutBody();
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
      body.appendChild(buildSystemBody(app));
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
