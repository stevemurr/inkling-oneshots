/* Calendar app — pure logic (no DOM).
 * Month grid math, event filtering, formatting. All date logic is
 * local-time (no UTC juggling) so the grid lines up with what the user sees
 * in their clock.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CalendarEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COLOR_POOL = ['#38bdf8', '#4ade80', '#f59e0b', '#a855f7', '#f43f5e', '#2dd4bf'];

  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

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
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const d = new Date(year, month - 1, day);
    // constructed date must round-trip (rolls over for e.g. Feb 30 or Aug 32)
    if (isNaN(d.getTime())) return null;
    const y = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    if (y + '-' + mm + '-' + dd !== s) return null;
    return d;
  }

  function daysInMonth(year, month) {
    return new Date(year, month + 1, 0).getDate();
  }

  // Monday-first day index (0=Mon, 6=Sun) for a given date
  function mondayIndex(date) {
    return (date.getDay() + 6) % 7;
  }

  // Build a month grid starting on Monday: [{ date, inMonth }]
  // size = weeks * 7. The grid covers the full month plus padding days.
  function monthGrid(year, month) {
    const first = new Date(year, month, 1);
    const offset = mondayIndex(first);
    const total = daysInMonth(year, month);
    const needed = offset + total;
    const weeks = Math.ceil(needed / 7);
    const days = [];
    const cursor = new Date(first);
    cursor.setDate(cursor.getDate() - offset);
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(cursor);
      days.push({
        date: dateStr(d),
        inMonth: d.getMonth() === month && d.getFullYear() === year,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return days;
  }

  function monthLabel(year, month) {
    return MONTH_NAMES[month] + ' ' + year;
  }

  function prevMonth(year, month) {
    const m = month - 1;
    return m < 0 ? { year: year - 1, month: 11 } : { year, month: m };
  }
  function nextMonth(year, month) {
    const m = month + 1;
    return m > 11 ? { year: year + 1, month: 0 } : { year, month: m };
  }

  function monthOf(date) {
    return { year: date.getFullYear(), month: date.getMonth() };
  }

  function eventsFor(events, dateStrValue) {
    const list = [];
    for (const e of events) {
      if (!e || typeof e !== 'object') continue;
      if (e.date === dateStrValue) list.push(e);
    }
    // sort by time (undated events come last, then alphabetically)
    list.sort((a, b) => {
      if (a.time && b.time && a.time !== b.time) return a.time < b.time ? -1 : 1;
      if (a.time !== b.time) return a.time ? -1 : 1;
      return String(a.title).localeCompare(String(b.title));
    });
    return list;
  }

  function validEvent(e) {
    if (!e || typeof e !== 'object') return false;
    if (typeof e.title !== 'string' || !e.title.trim()) return false;
    if (typeof e.date !== 'string' || !parseDate(e.date)) return false;
    if (e.time != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)) return false;
    return true;
  }

  function isToday(dateStrValue) {
    return dateStrValue === dateStr(new Date());
  }

  function formatTime(time) {
    if (!time) return '';
    const m = time.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
    if (!m) return time;
    const h24 = Number(m[1]);
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const ampm = h24 < 12 ? 'AM' : 'PM';
    return h12 + ':' + m[2] + ' ' + ampm;
  }

  function formatDateTitle(dateStrValue) {
    const d = parseDate(dateStrValue);
    if (!d) return dateStrValue;
    const weekday = WEEKDAY_NAMES[mondayIndex(d)];
    const m = MONTH_NAMES[d.getMonth()].slice(0, 3);
    return weekday + ', ' + m + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

  function makeEvent(title, dateStrValue, time, color) {
    return {
      id: 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      title: String(title).trim(),
      date: dateStrValue,
      time: time || null,
      color: color || COLOR_POOL[0],
    };
  }

  function validateEvent(e) {
    return validEvent(e);
  }

  return {
    COLOR_POOL,
    MONTH_NAMES,
    WEEKDAY_NAMES,
    dateStr,
    parseDate,
    daysInMonth,
    mondayIndex,
    monthGrid,
    monthLabel,
    prevMonth,
    nextMonth,
    monthOf,
    eventsFor,
    validEvent,
    isToday,
    formatTime,
    formatDateTitle,
    makeEvent,
    validateEvent,
  };
});
