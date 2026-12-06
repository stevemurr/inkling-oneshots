/* Mail app — pure logic (no DOM). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MailEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function dateStr(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function parseDate(s) {
    if (!s || typeof s !== 'string') return null;
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const d = new Date(year, month - 1, day);
    const y = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    if (y + '-' + mm + '-' + dd !== s) return null;
    return d;
  }

  function todayDateStr() {
    return dateStr(new Date());
  }

  // "9:41 AM" for today, "Previous Mon 5:12 AM" → "Yesterday 3:04 PM", "Nov 12"
  function relativeTime(dateStrValue, timeValue) {
    const d = parseDate(dateStrValue);
    if (!d) return '';
    const today = new Date();
    const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const diffDays = Math.round((t0 - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
    if (diffDays === 0) return timeValue ? formatTime(timeValue) : 'Today';
    if (diffDays === 1) return 'Yesterday';
    const year = d.getFullYear();
    const monthShort = MONTH_NAMES_SHORT[d.getMonth()];
    const dayNumber = d.getDate();
    if (diffDays <= 7) return WEEKDAYS_SHORT[d.getDay()] + ' ' + dayNumber + ', ' + monthShort;
    if (year === today.getFullYear()) return monthShort + ' ' + dayNumber;
    return monthShort + ' ' + dayNumber + ', ' + year;
  }

  function formatTime(time) {
    if (!time) return '';
    const m = String(time).match(/^(\d{2}):(\d{2})/);
    if (!m) return String(time);
    const h24 = Number(m[1]), min = m[2];
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const ampm = h24 < 12 ? 'AM' : 'PM';
    return h12 + ':' + min + ' ' + ampm;
  }

  function formatFull(dateStrValue, timeValue) {
    const d = parseDate(dateStrValue);
    if (!d) return dateStrValue || '';
    const weekday = WEEKDAYS[d.getDay()];
    const month = MONTH_NAMES_SHORT[d.getMonth()];
    const time = timeValue ? ' · ' + formatTime(timeValue) : '';
    return weekday + ', ' + month + ' ' + d.getDate() + ', ' + d.getFullYear() + time;
  }

  function previewFromBody(body, maxLen) {
    const text = String(body || '').replace(/\s+/g, ' ').trim();
    const limit = maxLen || 110;
    if (text.length <= limit) return text;
    return text.slice(0, limit - 1).trimEnd() + '…';
  }

  function makeMessage(from, subject, body, dateStrValue, timeValue) {
    return {
      id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      from: String(from || '').trim() || 'Someone',
      subject: String(subject || '').trim() || '(no subject)',
      body: String(body || '').trim(),
      date: dateStrValue || todayDateStr(),
      time: timeValue || null,
      read: false,
      starred: false,
      folder: 'inbox',
    };
  }

  function validMessage(m) {
    if (!m || typeof m !== 'object') return false;
    if (typeof m.id !== 'string' || !m.id) return false;
    if (typeof m.subject !== 'string' || !m.subject.trim()) return false;
    if (typeof m.from !== 'string' || !m.from.trim()) return false;
    if (!parseDate(m.date)) return false;
    if (m.time != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(m.time)) return false;
    if (typeof m.read !== 'boolean') return false;
    if (typeof m.folder !== 'string') return false;
    return true;
  }

  function searchFilter(messages, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return messages.slice();
    return messages.filter((m) =>
      String(m.from || '').toLowerCase().includes(q) ||
      String(m.subject || '').toLowerCase().includes(q) ||
      String(m.body || '').toLowerCase().includes(q)
    );
  }

  function tabCounts(messages) {
    const counts = { inbox: 0, inboxUnread: 0, starred: 0, sent: 0 };
    for (const m of messages) {
      if (m.folder === 'inbox') {
        counts.inbox++;
        if (!m.read) counts.inboxUnread++;
      }
      if (m.folder !== 'trash' && m.starred) counts.starred++;
      if (m.folder === 'sent') counts.sent++;
    }
    return counts;
  }

  function sortedForList(messages) {
    return messages.slice().sort((a, b) => {
      const ad = a.date, bd = b.date;
      if (ad !== bd) return ad < bd ? 1 : -1;
      const at = a.time || '00:00';
      const bt = b.time || '00:00';
      return at < bt ? 1 : -1;
    });
  }

  function visibleThread(messages, folder, query) {
    let list;
    if (folder === 'starred') list = messages.filter((m) => m.folder !== 'trash' && m.starred);
    else list = messages.filter((m) => m.folder === folder);
    list = searchFilter(list, query);
    return sortedForList(list);
  }

  return {
    WEEKDAYS,
    WEEKDAYS_SHORT,
    MONTH_NAMES_SHORT,
    dateStr,
    parseDate,
    todayDateStr,
    relativeTime,
    formatTime,
    formatFull,
    previewFromBody,
    makeMessage,
    validMessage,
    searchFilter,
    tabCounts,
    sortedForList,
    visibleThread,
  };
});
