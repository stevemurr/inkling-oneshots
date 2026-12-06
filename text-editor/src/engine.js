/* Text editor — pure markdown engine (no DOM).
 * Renders a safe, self-contained subset of markdown to HTML. All text is
 * HTML-escaped first; only http(s)/mailto/relative-path links survive.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MarkdownEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sanitizeUrl(url) {
    const u = String(url).trim();
    if (/^(https?:|mailto:)/i.test(u)) return u;
    if (u.startsWith('/') && !u.startsWith('//')) return u;
    return null;
  }

  function inlineFormat(text) {
    let s = escapeHtml(text);
    const protectedCodes = [];
    s = s.replace(/`([^`\n]+)`/g, (m, code) => {
      protectedCodes.push('<code>' + code + '</code>');
      return '\x01' + (protectedCodes.length - 1) + '\x02';
    });
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, label, url) => {
      const safe = sanitizeUrl(url);
      if (safe == null) return label;
      return '<a href="' + safe + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/\x01(\d+)\x02/g, (m, idx) => protectedCodes[Number(idx)] || '');
    return s;
  }

  function renderMarkdown(src) {
    const lines = String(src == null ? '' : src).split(/\r\n|\r|\n/);
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // fenced code block
      if (/^\s*```/.test(line)) {
        const fence = line.match(/^\s*```([\w+-]*)/);
        const lang = fence ? fence[1] : '';
        const buf = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) {
          buf.push(lines[i]);
          i++;
        }
        i++; // skip closing fence
        const langClass = lang ? ' class="language-' + escapeHtml(lang) + '"' : '';
        blocks.push('<pre><code' + langClass + '>' + escapeHtml(buf.join('\n')) + '</code></pre>');
        continue;
      }

      if (/^\s*$/.test(line)) { i++; continue; }

      const heading = line.match(/^(#{1,3})\s+(.*)$/);
      if (heading) {
        const level = heading[1].length;
        blocks.push('<h' + level + '>' + inlineFormat(heading[2]) + '</h' + level + '>');
        i++;
        continue;
      }

      if (/^\s*---\s*$/.test(line)) { blocks.push('<hr>'); i++; continue; }

      // blockquote
      if (/^\s*>/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        blocks.push('<blockquote>' + inlineFormat(buf.join(' ')) + '</blockquote>');
        continue;
      }

      // unordered list
      if (/^\s*[-*]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
          i++;
        }
        blocks.push('<ul>' + items.map((it) => '<li>' + inlineFormat(it) + '</li>').join('') + '</ul>');
        continue;
      }

      // ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
          i++;
        }
        blocks.push('<ol>' + items.map((it) => '<li>' + inlineFormat(it) + '</li>').join('') + '</ol>');
        continue;
      }

      // paragraph
      const buf = [line];
      i++;
      while (i < lines.length) {
        const l = lines[i];
        if (/^\s*$/.test(l)) break;
        if (/^\s*```/.test(l)) break;
        if (/^(#{1,3})\s+/.test(l)) break;
        if (/^\s*>/.test(l)) break;
        if (/^\s*[-*]\s+/.test(l)) break;
        if (/^\s*\d+\.\s+/.test(l)) break;
        if (/^\s*---\s*$/.test(l)) break;
        buf.push(l);
        i++;
      }
      blocks.push('<p>' + inlineFormat(buf.join(' ')) + '</p>');
    }

    return blocks.join('\n');
  }

  function stats(src) {
    const text = String(src == null ? '' : src);
    const words = (text.match(/[\w][\w'’-]*/g) || []).length;
    const chars = text.length;
    const readingMinutes = words / 200;
    return {
      words,
      chars,
      readingTime: readingMinutes < 1 ? '< 1 min' : Math.round(readingMinutes) + ' min',
    };
  }

  return { renderMarkdown, stats, escapeHtml, sanitizeUrl, inlineFormat };
});
