/* Mail app — UI driver. Pure logic in src/engine.js. */
(function () {
  'use strict';
  const engine = window.MailEngine;
  const SAVE_KEY = 'mail-app:v1';

  const AVATAR_COLORS = ['#38bdf8', '#4ade80', '#f59e0b', '#a855f7', '#f43f5e', '#2dd4bf', '#facc15', '#fb7185'];

  const listEl = document.getElementById('message-list');
  const listEmpty = document.getElementById('list-empty');
  const readEmpty = document.getElementById('read-empty');
  const readBody = document.getElementById('read-body');
  const readAvatar = document.getElementById('read-avatar');
  const readSubject = document.getElementById('read-subject');
  const readMeta = document.getElementById('read-meta');
  const readBodyText = document.getElementById('read-body-text');
  const starBtn = document.getElementById('star-btn');
  const readBtn = document.getElementById('read-btn');
  const deleteBtn = document.getElementById('delete-btn');
  const searchInput = document.getElementById('search');
  const composeBtn = document.getElementById('compose-btn');
  const modal = document.getElementById('compose-modal');
  const composeTo = document.getElementById('compose-to');
  const composeSubject = document.getElementById('compose-subject');
  const composeBody = document.getElementById('compose-body');
  const composeCancel = document.getElementById('compose-cancel');
  const composeSend = document.getElementById('compose-send');
  const tabBtns = Array.from(document.querySelectorAll('.tab'));
  const badgeEls = {
    inbox: document.getElementById('badge-inbox'),
    starred: document.getElementById('badge-starred'),
    sent: document.getElementById('badge-sent'),
  };

  function offsetDate(n) {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return engine.dateStr(d);
  }

  function seedMessages() {
    const seeds = [
      ['Alice Chen', null, 'MVP is live 🎉', 'The one-shot site is deployed and serving. Every demo loads without any build step — nice.', 0, '14:20', false, false, 'inbox'],
      ['Bob Martinez', null, 'Sprint retro notes', 'Let’s look at velocity and try to cut one ceremony. The new board format looks good.', 0, '09:15', true, false, 'inbox'],
      ['Priya Patel', null, 'Quarterly planning draft', 'Attached is the draft we should walk through next session. Flag any section that feels off.', -1, '16:44', false, false, 'inbox'],
      ['Dana Whitaker', null, 'Onboarding checklist', 'Here’s the checklist for the new heron team — sign-in, repo access, and two trainings.', -2, '11:05', true, true, 'inbox'],
      ['Team Sync', null, 'Design review agenda', 'Agenda: hero mock, badge styling, and the hub card grid. 30 minutes, bring opinions.', -4, '10:30', true, false, 'inbox'],
      ['Me', 'Priya Patel', 'Kickoff notes', 'Summary of the kickoff: goals, owners, and the demo cadence. You have the link to the shared doc.', -1, '09:45', true, false, 'sent'],
      ['Karim Hassan', null, 'API keys needed', 'We need three production keys before the launch window. Can you rotate them by Friday?', -9, '17:22', true, false, 'inbox'],
    ];
    return seeds.map((s, i) => {
      const msg = engine.makeMessage(s[0], s[2], s[3], offsetDate(s[4]), s[5]);
      if (s[1]) msg.to = s[1]; // explicit recipient for sent mail
      msg.read = s[6];
      msg.starred = s[7];
      msg.folder = s[8];
      msg.id = 'seed-' + i + '-' + msg.id;
      return msg;
    });
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || !Array.isArray(obj.messages)) return null;
      const messages = obj.messages.filter(engine.validMessage);
      const tab = ['inbox', 'starred', 'sent'].includes(obj.activeTab) ? obj.activeTab : 'inbox';
      const selectedId = typeof obj.selectedId === 'string' ? obj.selectedId : null;
      return { messages, activeTab: tab, selectedId, query: '' };
    } catch (_) {
      return null;
    }
  }

  let state = loadState() || { messages: seedMessages(), activeTab: 'inbox', selectedId: null, query: '' };

  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        messages: state.messages,
        activeTab: state.activeTab,
        selectedId: state.selectedId,
      }));
    } catch (_) {}
  }

  function avatarColor(name) {
    let h = 0;
    const s = String(name || '?');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return AVATAR_COLORS[h % AVATAR_COLORS.length];
  }

  function initials(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    return (parts[0] ? parts[0][0] : '?') + (parts[1] ? parts[1][0] : '');
  }

  function findMessage(id) {
    return state.messages.find((m) => m.id === id) || null;
  }

  function visibleMessages() {
    return engine.visibleThread(state.messages, state.activeTab, state.query);
  }

  function renderTabs() {
    const counts = engine.tabCounts(state.messages);
    for (const btn of tabBtns) {
      const isActive = btn.dataset.tab === state.activeTab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
    badgeEls.inbox.textContent = counts.inboxUnread ? String(counts.inboxUnread) : '';
    badgeEls.starred.textContent = counts.starred ? String(counts.starred) : '';
    badgeEls.sent.textContent = counts.sent ? String(counts.sent) : '';
  }

  function renderList() {
    const list = visibleMessages();
    listEl.innerHTML = '';

    if (!list.length) {
      listEmpty.classList.remove('hidden');
      listEmpty.textContent = state.query
        ? 'Nothing matches “' + state.query + '”.'
        : state.activeTab === 'starred'
          ? 'No starred messages yet — star one to see it here.'
          : state.activeTab === 'sent'
            ? 'Nothing sent yet — press ✎ Compose to write one.'
            : 'No messages — press ✎ Compose to write one.';
      return;
    }
    listEmpty.classList.add('hidden');

    for (const m of list) {
      const row = document.createElement('div');
      row.className = 'message-item' + (m.read ? '' : ' unread') + (m.id === state.selectedId ? ' selected' : '');
      row.setAttribute('role', 'button');
      row.setAttribute('tabindex', '0');
      row.setAttribute('aria-label', m.from + ' — ' + m.subject);

      const avatar = document.createElement('span');
      avatar.className = 'msg-avatar';
      avatar.style.background = avatarColor(m.from);
      avatar.textContent = initials(m.from);

      const main = document.createElement('span');
      main.className = 'msg-main';

      const head = document.createElement('span');
      head.className = 'msg-row';
      const from = document.createElement('span');
      from.className = 'msg-from';
      from.textContent = m.folder === 'sent' ? 'To: ' + (m.to || '—') : m.from;
      const time = document.createElement('span');
      time.className = 'msg-time';
      time.textContent = engine.relativeTime(m.date, m.time);
      head.appendChild(from);
      head.appendChild(time);

      const subject = document.createElement('span');
      subject.className = 'msg-subject';
      subject.textContent = m.subject;

      const preview = document.createElement('span');
      preview.className = 'msg-preview';
      preview.textContent = engine.previewFromBody(m.body);

      main.appendChild(head);
      main.appendChild(subject);
      main.appendChild(preview);

      const side = document.createElement('span');
      side.className = 'msg-side';
      if (!m.read) {
        const dot = document.createElement('span');
        dot.className = 'msg-dot';
        dot.title = 'Unread';
        side.appendChild(dot);
      }
      const star = document.createElement('button');
      star.className = 'msg-star' + (m.starred ? ' on' : '');
      star.type = 'button';
      star.setAttribute('aria-label', m.starred ? 'Unstar message' : 'Star message');
      star.textContent = '★';
      star.addEventListener('click', (e) => {
        e.stopPropagation();
        m.starred = !m.starred;
        persist();
        renderAll();
      });
      side.appendChild(star);

      row.appendChild(avatar);
      row.appendChild(main);
      row.appendChild(side);

      const select = () => {
        state.selectedId = m.id;
        if (m.folder === 'inbox' && !m.read) {
          m.read = true;
          persist();
        }
        renderAll();
      };
      row.addEventListener('click', select);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); }
      });

      listEl.appendChild(row);
    }
  }

  function renderRead() {
    const m = findMessage(state.selectedId);
    if (!m || !visibleMessages().some((x) => x.id === m.id)) {
      readEmpty.classList.remove('hidden');
      readBody.classList.add('hidden');
      return;
    }
    readEmpty.classList.add('hidden');
    readBody.classList.remove('hidden');

    readAvatar.style.background = avatarColor(m.from);
    readAvatar.textContent = initials(m.from);

    readSubject.textContent = m.subject;
    const meta = m.folder === 'sent'
      ? 'To: <strong>' + escapeHtml(m.to || '—') + '</strong>'
      : 'From: <strong>' + escapeHtml(m.from) + '</strong>';
    const full = engine.formatFull(m.date, m.time);
    readMeta.innerHTML = meta + ' · ' + escapeHtml(full);

    readBodyText.textContent = m.body;

    starBtn.textContent = m.starred ? '★ Starred' : '☆ Star';
    starBtn.setAttribute('aria-pressed', String(m.starred));
    readBtn.textContent = m.read ? 'Mark unread' : 'Mark read';
    readBtn.setAttribute('aria-pressed', String(m.read));
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function renderAll() {
    renderTabs();
    renderList();
    renderRead();
  }

  starBtn.addEventListener('click', () => {
    const m = findMessage(state.selectedId);
    if (!m) return;
    m.starred = !m.starred;
    persist();
    renderAll();
  });

  readBtn.addEventListener('click', () => {
    const m = findMessage(state.selectedId);
    if (!m) return;
    m.read = !m.read;
    persist();
    renderAll();
  });

  deleteBtn.addEventListener('click', () => {
    const m = findMessage(state.selectedId);
    if (!m) return;
    if (!window.confirm('Delete “' + m.subject + '”?')) return;
    state.messages = state.messages.filter((x) => x.id !== m.id);
    state.selectedId = null;
    persist();
    renderAll();
  });

  function selectTab(tab) {
    state.activeTab = tab;
    state.query = '';
    searchInput.value = '';
    persist();
    // keep selection only if still visible; otherwise clear
    if (state.selectedId) {
      const visible = engine.visibleThread(state.messages, tab, '');
      if (!visible.some((x) => x.id === state.selectedId)) state.selectedId = null;
    }
    renderAll();
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => selectTab(btn.dataset.tab));
  });

  searchInput.addEventListener('input', () => {
    state.query = searchInput.value.trim();
    persist();
    renderAll();
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      searchInput.value = '';
      state.query = '';
      persist();
      renderAll();
      searchInput.blur();
    }
  });

  function openCompose() {
    composeTo.value = '';
    composeSubject.value = '';
    composeBody.value = '';
    modal.classList.remove('hidden');
    composeTo.focus();
  }

  function closeCompose() {
    modal.classList.add('hidden');
    composeTo.blur();
  }

  function sendMessage() {
    const to = composeTo.value.trim();
    const subject = composeSubject.value.trim();
    const body = composeBody.value.trim();
    if (!to) { composeTo.focus(); composeTo.classList.add('shake'); setTimeout(() => composeTo.classList.remove('shake'), 450); return; }
    if (!subject) { composeSubject.focus(); composeSubject.classList.add('shake'); setTimeout(() => composeSubject.classList.remove('shake'), 450); return; }
    if (!body) { composeBody.focus(); composeBody.classList.add('shake'); setTimeout(() => composeBody.classList.remove('shake'), 450); return; }

    const m = engine.makeMessage('Me', subject, body, engine.todayDateStr(), currentTime());
    m.to = to;
    m.folder = 'sent';
    m.read = true;
    m.starred = false;
    state.messages.push(m);

    state.activeTab = 'sent';
    state.selectedId = m.id;
    state.query = '';
    searchInput.value = '';
    persist();
    closeCompose();
    renderAll();
  }

  function currentTime() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  composeBtn.addEventListener('click', openCompose);
  composeCancel.addEventListener('click', closeCompose);
  composeSend.addEventListener('click', sendMessage);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeCompose(); });
  composeBody.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); sendMessage(); }
  });
  composeTo.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); sendMessage(); }
  });
  composeSubject.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); sendMessage(); }
  });

  document.addEventListener('keydown', (e) => {
    const target = e.target;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

    if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
      e.preventDefault();
      closeCompose();
      return;
    }
    if (typing) return;

    if (e.key === '/') {
      e.preventDefault();
      searchInput.focus();
    } else if ((e.key === 'e' || e.key === 'E') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      openCompose();
    }
  });

  renderAll();
})();
