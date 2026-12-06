/* Inkling OS — pure logic (no DOM). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.InklingOs = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* 14 demos, ordered the way the hub lists them. `src` is relative to modern-os/. */
  const APPS = [
    { id: 'tic-tac-forever', title: 'Tic-Tac-Forever', icon: '✕', category: 'Game', src: '../tic-tac-forever/', w: 660, h: 620, keywords: 'game tic tac toe draw full', accent: ['#38bdf8', '#818cf8'] },
    { id: 'tetris-clone', title: 'Tetris — Neon Clone', icon: '▦', category: 'Game', src: '../tetris-clone/', w: 620, h: 700, keywords: 'game blocks neon falling piece hold next', accent: ['#c084fc', '#818cf8'] },
    { id: 'video-editor', title: 'CineForge', icon: '🎬', category: 'Video', src: '../video-editor/', w: 1040, h: 700, keywords: 'video editor cineforge timeline react export', accent: ['#f472b6', '#c084fc'] },
    { id: 'notion-clone', title: 'Notion Clone', icon: '📝', category: 'Productivity', src: '../notion-clone/', w: 1000, h: 690, keywords: 'notion notes docs workspace blocks markdown react', accent: ['#a5b4fc', '#38bdf8'] },
    { id: 'comfy-clone', title: 'Comfy Clone', icon: '⧉', category: 'AI-style', src: '../comfy-clone/', w: 1060, h: 720, keywords: 'comfy nodes pipeline ai image react flow', accent: ['#2dd4bf', '#38bdf8'] },
    { id: '2048-echo', title: '2048 Echo', icon: '🔢', category: 'Game', src: '../2048-echo/', w: 580, h: 700, keywords: 'game tile number echo frozen rotate puzzle', accent: ['#fbbf24', '#f97316'] },
    { id: 'pixel-art-editor', title: 'Pixel Art Editor', icon: '🎨', category: 'Creative', src: '../pixel-art-editor/', w: 860, h: 640, keywords: 'pixel art canvas draw fill erase export', accent: ['#fb923c', '#f472b6'] },
    { id: 'habit-tracker', title: 'Habit Tracker', icon: '📅', category: 'Utility', src: '../habit-tracker/', w: 840, h: 630, keywords: 'habit streak heatmap list localStorage', accent: ['#34d399', '#2dd4bf'] },
    { id: 'generative-gallery', title: 'Generative Gallery', icon: '✨', category: 'Generative', src: '../generative-gallery/', w: 880, h: 650, keywords: 'generative art flow fields noise bauhaus seed', accent: ['#818cf8', '#c084fc'] },
    { id: 'calendar-app', title: 'Calendar', icon: '📆', category: 'Utility', src: '../calendar-app/', w: 840, h: 640, keywords: 'calendar month events agenda localStorage', accent: ['#38bdf8', '#34d399'] },
    { id: 'mail-app', title: 'Mail', icon: '✉️', category: 'Communication', src: '../mail-app/', w: 910, h: 650, keywords: 'mail inbox compose star read sent', accent: ['#60a5fa', '#38bdf8'] },
    { id: 'text-editor', title: 'Text Editor', icon: '✒️', category: 'Writing', src: '../text-editor/', w: 880, h: 650, keywords: 'markdown writing editor preview export', accent: ['#94a3b8', '#818cf8'] },
    { id: 'daw-app', title: 'Pocket DAW', icon: '🎧', category: 'Music', src: '../daw-app/', w: 920, h: 660, keywords: 'daw music sequencer drum audio synth', accent: ['#f472b6', '#fbbf24'] },
    { id: 'retro-os', title: 'Inkling Retro OS', icon: '🖥️', category: 'Retro', src: '../retro-os/', w: 940, h: 690, keywords: 'retro 80s desktop apple terminal notes', accent: ['#c084fc', '#f472b6'] },
  ];

  /* System windows (inline content, not iframes). */
  const ABOUT = {
    id: 'about',
    title: 'About This OS',
    icon: 'ℹ️',
    category: 'OS',
    system: true,
    w: 480,
    h: 560,
    accent: ['#38bdf8', '#c084fc'],
    keywords: 'about system info shortcuts readme',
  };
  const FILES = {
    id: 'files',
    title: 'File Browser',
    icon: '📁',
    category: 'OS',
    system: true,
    w: 780,
    h: 560,
    accent: ['#38bdf8', '#34d399'],
    keywords: 'files file browser finder browse repo shell namespace',
  };
  const BROWSER = {
    id: 'browser',
    title: 'Browser',
    icon: '🌐',
    category: 'OS',
    system: true,
    w: 960,
    h: 640,
    accent: ['#38bdf8', '#818cf8'],
    keywords: 'browser web url internet globe network',
  };
  const TERMINAL = {
    id: 'terminal',
    title: 'Terminal',
    icon: '⌨️',
    category: 'OS',
    system: true,
    w: 720,
    h: 520,
    accent: ['#94a3b8', '#38bdf8'],
    keywords: 'terminal shell commands cli wanix',
  };

  /* Real repo files, shown by the File Browser (text sources only). */
  const ROOT_FILES = [
    { name: 'README.md', path: 'README.md', src: '../README.md' },
    { name: 'index.html', path: 'index.html', src: '../index.html' },
    { name: '.nojekyll', path: '.nojekyll', src: '../.nojekyll' },
  ];
  const MODERN_OS_FILES = [
    { name: 'index.html', path: 'modern-os/index.html', src: './index.html' },
    { name: 'style.css', path: 'modern-os/style.css', src: './style.css' },
  ];
  const MODERN_OS_SRC_FILES = [
    { name: 'app.js', path: 'modern-os/src/app.js', src: './src/app.js' },
    { name: 'engine.js', path: 'modern-os/src/engine.js', src: './src/engine.js' },
  ];
  const DEMO_FILE_SOURCES = {
    '2048-echo': ['index.html', 'src/app.js', 'src/engine.js', 'style.css'],
    'calendar-app': ['index.html', 'src/app.js', 'src/engine.js', 'style.css'],
    'comfy-clone': ['index.html'],
    'daw-app': ['index.html', 'src/app.js', 'src/engine.js', 'style.css'],
    'generative-gallery': ['index.html', 'src/app.js', 'src/engine.js', 'style.css'],
    'habit-tracker': ['index.html', 'src/app.js', 'style.css'],
    'mail-app': ['index.html', 'src/app.js', 'src/engine.js', 'style.css'],
    'notion-clone': ['index.html'],
    'pixel-art-editor': ['index.html', 'src/app.js', 'style.css'],
    'retro-os': ['index.html', 'src/app.js', 'src/engine.js', 'style.css'],
    'tetris-clone': ['index.html', 'css/styles.css', 'js/engine.js', 'js/game.js'],
    'text-editor': ['index.html', 'src/app.js', 'src/engine.js', 'style.css'],
    'tic-tac-forever': ['index.html', 'src/app.js', 'src/game.js', 'style.css'],
    'video-editor': ['index.html'],
  };

  function getApp(id) {
    if (id === ABOUT.id) return Object.assign({}, ABOUT);
    if (id === FILES.id) return Object.assign({}, FILES);
    if (id === TERMINAL.id) return Object.assign({}, TERMINAL);
    if (id === BROWSER.id) return Object.assign({}, BROWSER);
    const found = APPS.find((a) => a.id === id);
    return found ? Object.assign({}, found) : null;
  }

  function allApps() {
    return APPS.concat([FILES, TERMINAL, BROWSER, ABOUT]);
  }

  /* Dock order: system apps first, then the demos. */
  function dockApps() {
    return [FILES, TERMINAL, BROWSER].concat(APPS);
  }

  function demoFolderApp(folderId) {
    return APPS.find((a) => a.id === folderId) || null;
  }

  /* --- palette filtering --- */
  function filterApps(query) {
    const q = String(query || '').trim().toLowerCase();
    const base = allApps();
    if (!q) return base.slice();
    const scored = [];
    for (const app of base) {
      const title = app.title.toLowerCase();
      const cat = app.category.toLowerCase();
      const kw = (app.keywords || '').toLowerCase();
      let score = -1;
      if (title.indexOf(q) === 0) score = 0;
      else if (title.indexOf(q) !== -1) score = 1;
      else if (kw.split(' ').some((w) => w.indexOf(q) === 0)) score = 2;
      else if (kw.indexOf(q) !== -1) score = 3;
      else if (cat.indexOf(q) !== -1) score = 4;
      if (score !== -1) scored.push({ app: app, score: score });
    }
    scored.sort((a, b) => a.score - b.score || a.app.title.localeCompare(b.app.title));
    return scored.map((s) => s.app);
  }

  /* --- geometry --- */
  const MIN_WINDOW_W = 320;
  const MIN_WINDOW_H = 260;

  function windowInitialRect(app, index, maxW, maxH) {
    const scale = Math.min(1.35, (maxW * 0.86) / app.w, (maxH * 0.84) / app.h);
    const width = Math.max(MIN_WINDOW_W, Math.min(Math.round(app.w * scale), maxW - 16));
    const height = Math.max(MIN_WINDOW_H, Math.min(Math.round(app.h * scale), maxH - 16));
    const stepX = 32;
    const stepY = 22;
    const offsetX = (index % 4) * stepX;
    const offsetY = (index % 4) * stepY;
    const x = Math.round((maxW - width) / 2 + offsetX);
    const y = Math.round((maxH - height) / 2 + offsetY);
    return {
      x: Math.max(8, Math.min(x, Math.max(8, maxW - width - 8))),
      y: Math.max(8, Math.min(y, Math.max(8, maxH - height - 8))),
      width: width,
      height: height,
    };
  }

  /* --- clock --- */
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function clockParts(d) {
    const dt = d instanceof Date ? d : new Date(d);
    const h24 = dt.getHours();
    const ampm = h24 < 12 ? 'AM' : 'PM';
    const h12 = h24 % 12 || 12;
    const date = DAYS[dt.getDay()] + ' ' + MONTHS[dt.getMonth()] + ' ' + dt.getDate();
    const time = h12 + ':' + String(dt.getMinutes()).padStart(2, '0') + ' ' + ampm;
    return { date: date, time: time, weekday: DAYS[dt.getDay()], monthName: MONTHS[dt.getMonth()] };
  }

  function isMacPlatform(platform) {
    return /Mac|iP(hone|ad|od)/.test(platform || '');
  }

  function parseHash(hash) {
    if (!hash) return null;
    const id = String(hash).replace(/^#/, '').split('/')[0];
    return id ? id : null;
  }

  /* Escape text for safe innerHTML interpolation. */
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  /* --- repo file tree (for the File Browser) --- */
  function repoTree() {
    const rootChildren = ROOT_FILES.map((f) => ({ name: f.name, type: 'file', src: f.src, path: f.path }));
    rootChildren.push({
      name: 'modern-os',
      type: 'dir',
      children: MODERN_OS_FILES.map((f) => ({ name: f.name, type: 'file', src: f.src, path: f.path })).concat([
        {
          name: 'src',
          type: 'dir',
          children: MODERN_OS_SRC_FILES.map((f) => ({ name: f.name, type: 'file', src: f.src, path: f.path })),
        },
      ]),
    });
    const demoOrder = APPS.map((a) => a.id);
    for (const id of demoOrder) {
      const files = DEMO_FILE_SOURCES[id];
      if (!files) continue;
      rootChildren.push({
        name: id,
        type: 'app',
        app: id,
        children: files.map((f) => ({
          name: f.split('/').pop(),
          type: 'file',
          src: '../' + id + '/' + f,
          path: id + '/' + f,
        })),
      });
    }
    return rootChildren;
  }

  return {
    APPS: APPS,
    ABOUT: ABOUT,
    FILES: FILES,
    TERMINAL: TERMINAL,
    BROWSER: BROWSER,
    ALL_SYSTEM: [ABOUT, FILES, TERMINAL, BROWSER],
    ROOT_FILES: ROOT_FILES,
    MODERN_OS_FILES: MODERN_OS_FILES,
    MODERN_OS_SRC_FILES: MODERN_OS_SRC_FILES,
    DEMO_FILE_SOURCES: DEMO_FILE_SOURCES,
    DAYS: DAYS,
    MONTHS: MONTHS,
    getApp: getApp,
    allApps: allApps,
    dockApps: dockApps,
    demoFolderApp: demoFolderApp,
    filterApps: filterApps,
    windowInitialRect: windowInitialRect,
    clockParts: clockParts,
    isMacPlatform: isMacPlatform,
    parseHash: parseHash,
    escapeHtml: escapeHtml,
    repoTree: repoTree,
  };
});
