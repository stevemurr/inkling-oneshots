/* Text editor — UI driver. Pure markdown logic in src/engine.js. */
(function () {
  'use strict';
  const engine = window.MarkdownEngine;

  const SAVE_KEY = 'text-editor:v1';

  const textarea = document.getElementById('editor');
  const gutter = document.getElementById('gutter');
  const preview = document.getElementById('preview');
  const shell = document.querySelector('.editor-shell');
  const exportBtn = document.getElementById('export-btn');
  const modeButtons = document.querySelectorAll('.mode-group .seg');
  const toolbarButtons = document.querySelectorAll('.toolbar .tool');
  const statWords = document.getElementById('stat-words');
  const statChars = document.getElementById('stat-chars');
  const statReading = document.getElementById('stat-reading');
  const statSaved = document.getElementById('stat-saved');

  const SEED = [
    '# Welcome to the Text Editor',
    '',
    'A tiny local-first markdown editor. Write in the left pane and read the rendered version in the right — **autosaves** after you pause typing.',
    '',
    '## Try it',
    '',
    '- **Bold**, *italic*, ~~strike~~, `inline code`',
    '- Headings, blockquotes, bullet and numbered lists',
    '- Fenced code blocks and links like [example.com](https://example.com)',
    '',
    '> Press Ctrl/⌘+S to download your note as a .md file.',
    '',
    '## Example',
    '',
    '```js',
    "const hello = 'world';",
    "console.log(hello);",
    '```',
    '',
    'Everything stays in your browser — no account, no server.',
  ].join('\n');

  let state = {
    content: loadContent(),
    mode: 'split', // 'editor' | 'split' | 'preview'
  };

  function loadContent() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw != null && typeof raw === 'string' && raw.length > 0) return raw;
    } catch (_) {}
    return SEED;
  }

  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, state.content);
    } catch (_) {}
  }

  function setSaved(status) {
    statSaved.textContent = status;
    statSaved.classList.toggle('dirty', status !== 'Saved ✓' && status !== 'Exported ✓');
  }

  function updateStats() {
    const st = engine.stats(state.content);
    statWords.textContent = st.words + ' word' + (st.words === 1 ? '' : 's');
    statChars.textContent = st.chars + ' chars';
    statReading.textContent = st.readingTime + ' read';
  }

  function updateGutter() {
    const lines = state.content.split('\n').length;
    if (gutter.childElementCount !== lines) {
      gutter.innerHTML = '';
      for (let i = 1; i <= lines; i++) {
        const row = document.createElement('span');
        row.textContent = String(i);
        gutter.appendChild(row);
      }
    }
    syncGutterScroll();
  }

  function syncGutterScroll() {
    gutter.scrollTop = textarea.scrollTop;
  }

  function renderPreview() {
    state.content = textarea.value;
    preview.innerHTML = engine.renderMarkdown(state.content);
    updateStats();
    updateGutter();
  }

  function saveSoon() {
    setSaved('Editing…');
    clearTimeout(saveSoon.t);
    saveSoon.t = setTimeout(() => {
      persist();
      setSaved('Saved ✓');
    }, 450);
  }

  function exportMd() {
    state.content = textarea.value;
    const blob = new Blob([state.content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'note.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setSaved('Exported ✓');
  }

  // ---- selection helpers ----
  function selectionText() {
    return textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
  }

  function selectedLines() {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = textarea.value.slice(0, start);
    const lineStart = before.lastIndexOf('\n') + 1;
    const block = textarea.value.slice(lineStart, end);
    return { lineStart, end, block };
  }

  function afterChange() {
    state.content = textarea.value;
    renderPreview();
    saveSoon();
  }

  function wrapSelection(pre, post, placeholder) {
    const sel = selectionText();
    const value = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (sel) {
      textarea.value = value.slice(0, start) + pre + sel + post + value.slice(end);
      textarea.setSelectionRange(start + pre.length, start + pre.length + sel.length);
    } else {
      textarea.value = value.slice(0, start) + pre + placeholder + post + value.slice(end);
      textarea.setSelectionRange(start + pre.length, start + pre.length + placeholder.length);
    }
    textarea.focus();
    afterChange();
  }

  function insertLink() {
    const sel = selectionText();
    const url = window.prompt('Link URL:', 'https://');
    if (url == null) return;
    const label = sel || 'link';
    const value = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const wrapped = '[' + label + '](' + url + ')';
    textarea.value = value.slice(0, start) + wrapped + value.slice(end);
    textarea.setSelectionRange(start, start + wrapped.length);
    textarea.focus();
    afterChange();
  }

  /* Toggle block-level prefix on all selected lines.
   * prefix: string to add when missing (e.g. '# ')
   * detect(line): are this line already prefixed?
   * strip(line): remove the prefix */
  function blockToggle(spec) {
    const { lineStart, end, block } = selectedLines();
    const lines = block.split('\n');
    const allHave = lines.every((l) => l.trim() === '' || spec.detect(l));
    const mapped = lines.map((l) => {
      if (l.trim() === '') return l;
      if (allHave) return spec.strip(l);
      return spec.prefix + l.replace(/^\s*/, '');
    });
    const newBlock = mapped.join('\n');
    const value = textarea.value;
    textarea.value = value.slice(0, lineStart) + newBlock + value.slice(end);
    textarea.setSelectionRange(lineStart, lineStart + newBlock.length);
    textarea.focus();
    afterChange();
  }

  function blockOrdered() {
    const { lineStart, end, block } = selectedLines();
    const lines = block.split('\n');
    const allHave = lines.every((l) => l.trim() === '' || /^\s*\d+\./.test(l));
    let n = 1;
    const mapped = lines.map((l) => {
      if (l.trim() === '') return l;
      if (allHave) return l.replace(/^\s*\d+\.\s*/, '');
      return n++ + '. ' + l.replace(/^\s*/, '');
    });
    const newBlock = mapped.join('\n');
    const value = textarea.value;
    textarea.value = value.slice(0, lineStart) + newBlock + value.slice(end);
    textarea.setSelectionRange(lineStart, lineStart + newBlock.length);
    textarea.focus();
    afterChange();
  }

  function insertCodeBlock() {
    const sel = selectionText();
    const value = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const body = sel || 'code';
    const wrapped = '```\n' + body + '\n```';
    textarea.value = value.slice(0, start) + wrapped + value.slice(end);
    textarea.setSelectionRange(start + 4, start + 4 + body.length);
    textarea.focus();
    afterChange();
  }

  function insertHR() {
    const value = textarea.value;
    const start = textarea.selectionStart;
    const insert = '\n\n---\n\n';
    textarea.value = value.slice(0, start) + insert + value.slice(start);
    textarea.setSelectionRange(start + insert.length, start + insert.length);
    textarea.focus();
    afterChange();
  }

  function applyAction(action) {
    switch (action) {
      case 'bold': return wrapSelection('**', '**', 'bold');
      case 'italic': return wrapSelection('*', '*', 'italic');
      case 'strike': return wrapSelection('~~', '~~', 'strike');
      case 'code': return wrapSelection('`', '`', 'code');
      case 'link': return insertLink();
      case 'h1': return blockToggle({ prefix: '# ', detect: (l) => /^\s*#{1,3}\s/.test(l), strip: (l) => l.replace(/^\s*#{1,3}\s*/, '') });
      case 'h2': return blockToggle({ prefix: '## ', detect: (l) => /^\s*#{1,3}\s/.test(l), strip: (l) => l.replace(/^\s*#{1,3}\s*/, '') });
      case 'h3': return blockToggle({ prefix: '### ', detect: (l) => /^\s*#{1,3}\s/.test(l), strip: (l) => l.replace(/^\s*#{1,3}\s*/, '') });
      case 'quote': return blockToggle({ prefix: '> ', detect: (l) => /^\s*>/.test(l), strip: (l) => l.replace(/^\s*>\s*/, '') });
      case 'list': return blockToggle({ prefix: '- ', detect: (l) => /^\s*-/.test(l), strip: (l) => l.replace(/^\s*-\s*/, '') });
      case 'ordered': return blockOrdered();
      case 'codeblock': return insertCodeBlock();
      case 'hr': return insertHR();
      default: return;
    }
  }

  // ---- wiring ----
  textarea.addEventListener('input', () => {
    state.content = textarea.value;
    renderPreview();
    saveSoon();
  });

  textarea.addEventListener('scroll', syncGutterScroll);

  toolbarButtons.forEach((b) => {
    b.addEventListener('click', () => applyAction(b.dataset.action));
  });

  exportBtn.addEventListener('click', exportMd);

  modeButtons.forEach((b) => {
    b.addEventListener('click', () => {
      state.mode = b.dataset.mode;
      modeButtons.forEach((x) => {
        const active = x === b;
        x.classList.toggle('active', active);
        x.setAttribute('aria-pressed', String(active));
      });
      applyMode();
    });
  });

  function applyMode() {
    shell.classList.remove('mode-editor', 'mode-split', 'mode-preview');
    shell.classList.add('mode-' + state.mode);
    syncGutterScroll();
  }

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      exportMd();
      return;
    }
    if (mod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applyAction('bold');
    } else if (mod && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      applyAction('italic');
    } else if (mod && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      applyAction('link');
    }
  });

  // ---- init ----
  textarea.value = state.content;
  renderPreview();
  setSaved('Saved ✓');
  applyMode();
  textarea.focus();
})();
