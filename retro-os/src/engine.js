/* Retro OS engine — pure logic (no DOM). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RetroOs = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const APPS = [
    { id: 'terminal', title: 'Terminal', icon: '⌨️', width: 560, height: 400 },
    { id: 'notes', title: 'Sticky Notes', icon: '📝', width: 360, height: 320 },
    { id: 'about', title: 'About This OS', icon: 'ℹ️', width: 380, height: 530 },
  ];

  const BOOT_LINES = [
    'INKLING BIOS v2.1.0',
    '',
    'Memory test ............ 640K OK',
    'Bus detection ........... OK',
    'Loading display driver .. OK',
    'Mounting /home/guest .... OK',
    '',
    'READY',
  ];

  const DEFAULT_FILES = {
    'readme.txt': 'Welcome to Inkling Retro OS.\n\nThis is a one-shot desktop built entirely in your browser. Try the Terminal app and type "help".',
    'about.txt': 'Inkling Retro OS v1.1\nA local-first desktop UI, built one-shot-by-one-shot.\nNo server, no accounts — everything lives in this page.',
    'todo.txt': '[ ] Learn the desktop keyboard shortcuts\n[ ] Type "neofetch" in the terminal\n[x] Ship a retro OS in a browser',
  };

  function getApp(id) {
    const found = APPS.find((a) => a.id === id);
    return found ? Object.assign({}, found) : null;
  }

  function defaultFs() {
    return Object.assign({}, DEFAULT_FILES);
  }

  function parseCommand(line) {
    if (!line || typeof line !== 'string') return { cmd: '', args: [] };
    const trimmed = line.trim();
    if (!trimmed) return { cmd: '', args: [] };
    const space = trimmed.indexOf(' ');
    if (space === -1) return { cmd: trimmed.toLowerCase(), args: [] };
    let cmd = trimmed.slice(0, space).toLowerCase();
    let rest = trimmed.slice(space + 1).trim();
    // echo keeps the rest of the line as a single argument
    if (cmd === 'echo') return { cmd, args: [rest] };
    // strip leading/trailing quotes from arguments
    const args = rest.split(/\s+/).filter(Boolean).map((a) => {
      if (a.length >= 2 && ((a[0] === '"' && a[a.length - 1] === '"') || (a[0] === "'" && a[a.length - 1] === "'"))) {
        return a.slice(1, -1);
      }
      return a;
    });
    return { cmd, args };
  }

  function commandHelp() {
    return [
      'Available commands:',
      '  help            show this list',
      '  ls              list files',
      '  cat <file>      print a file',
      '  echo <text>     print text',
      '  pwd             print the current path',
      '  date            print the current date and time',
      '  whoami          print the current user',
      '  neofetch        print system info',
      '  clear           clear the screen',
      '  exit            close the terminal',
      '  open <app>      open an app (terminal, notes, about)',
    ];
  }

  function neofetchLines(clock) {
    return [
      '       .----.',
      '      / ▛▚▞▚ \\',
      '     | █▀▀▀▀█▌',
      '      \\▒▒▒▒/ ▁',
      '       `----\'',
      '',
      'guest@retro-os',
      '--------------',
      'OS:     Inkling Retro OS',
      'Kernel: 1.0-oneshot',
      'Shell:  ksh-v2',
      'Memory: 640K (simulated)',
      'Date:   ' + (clock && clock.friendly ? clock.friendly : 'n/a'),
    ];
  }

  function executeCommand(fs, line, clock) {
    const { cmd, args } = parseCommand(line);
    if (!cmd) return { output: [] };

    switch (cmd) {
      case 'help':
        return { output: commandHelp() };

      case 'ls': {
        const files = Object.keys(fs);
        return { output: files.length ? files : ['(empty)'] };
      }

      case 'cat': {
        if (!args.length) return { output: ['cat: missing file operand'], error: true };
        const name = args[0].replace(/^\.?\//, '');
        if (!fs[name]) return { output: ['cat: ' + args[0] + ': No such file or directory'], error: true };
        return { output: fs[name].split('\n') };
      }

      case 'echo':
        return { output: [args.join(' ') || ''] };

      case 'pwd':
        return { output: ['/home/guest'] };

      case 'date':
        return { output: [clock && clock.friendly ? clock.friendly : 'n/a'] };

      case 'whoami':
        return { output: ['guest'] };

      case 'neofetch':
        return { output: neofetchLines(clock) };

      case 'clear':
        return { output: [], clear: true };

      case 'exit':
        return { output: [], close: true };

      case 'open': {
        const target = (args[0] || '').toLowerCase();
        const apps = APPS.map((a) => a.id).join(', ');
        if (!target) return { output: ['open: missing app — try: ' + apps], error: true };
        const app = APPS.find((a) => a.id === target || a.id.indexOf(target) === 0);
        if (!app) return { output: ['open: unknown app "' + target + '" (try: ' + apps + ')'], error: true };
        return { output: ['Opening ' + app.title + '…'], open: app.id };
      }

      default:
        return { output: ['sh: unknown command: "' + cmd + '" (try \'help\')'], error: true };
    }
  }

  // --- window management (pure) ---

  function bringToFront(windows, id) {
    const maxZ = Math.max.apply(null, windows.map((w) => w.z).concat([0]));
    return windows.map((w) => (w.id === id ? Object.assign({}, w, { z: maxZ + 1 }) : w));
  }

  function toggleMinimize(windows, id) {
    return windows.map((w) =>
      w.id === id ? Object.assign({}, w, { minimized: !w.minimized }) : w
    );
  }

  // Deterministic cascade position for the n-th window opened this session.
  // Starts right of the desktop icon column (icons span x:20..~102) so an
  // opened window never covers the icons.
  function nextOpenPos(openCount) {
    const offset = (openCount % 5) * 26;
    return { x: 116 + offset, y: 30 + offset };
  }

  function windowById(windows, id) {
    return windows.find((w) => w.id === id) || null;
  }

  function freshWindow(appId, openCount) {
    const app = getApp(appId);
    if (!app) return null;
    const pos = nextOpenPos(openCount);
    return {
      id: appId,
      appId,
      title: app.title,
      icon: app.icon,
      x: pos.x,
      y: pos.y,
      z: openCount + 1,
      minimized: false,
      width: app.width,
      height: app.height,
    };
  }

  return {
    APPS,
    BOOT_LINES,
    DEFAULT_FILES,
    getApp,
    defaultFs,
    parseCommand,
    commandHelp,
    neofetchLines,
    executeCommand,
    bringToFront,
    toggleMinimize,
    nextOpenPos,
    windowById,
    freshWindow,
  };
});
