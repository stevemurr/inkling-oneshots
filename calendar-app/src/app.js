/* Calendar app — UI driver. Pure logic in src/engine.js. */
(function () {
  'use strict';
  const engine = window.CalendarEngine;

  const SAVE_KEY = 'calendar-app:v1';

  const monthLabel = document.getElementById('month-label');
  const grid = document.getElementById('month-grid');
  const prevBtn = document.getElementById('prev-month');
  const nextBtn = document.getElementById('next-month');
  const todayBtn = document.getElementById('today-btn');
  const dayList = document.getElementById('day-events');
  const dayTitle = document.getElementById('day-title');
  const dayEmpty = document.getElementById('day-empty');
  const titleInput = document.getElementById('event-title');
  const timeInput = document.getElementById('event-time');
  const addBtn = document.getElementById('add-event');
  const totalChip = document.getElementById('total-chip');

  function todayStr() {
    return engine.dateStr(new Date());
  }

  function seedState() {
    const today = new Date();
    const t0 = engine.dateStr(today);
    const offset = (n) => {
      const d = new Date(today);
      d.setDate(d.getDate() + n);
      return engine.dateStr(d);
    };
    const events = [
      engine.makeEvent('Lunch with Sam', t0, '12:30', '#38bdf8'),
      engine.makeEvent('Gym / mobility', t0, '18:00', '#4ade80'),
      engine.makeEvent('Call the dentist', offset(1), '10:00', '#f59e0b'),
      engine.makeEvent('Receipts for S', offset(-2), '17:30', '#a855f7'),
      engine.makeEvent('Team standup', offset(3), '09:30', '#f43f5e'),
      engine.makeEvent('Trip: visit Mom', offset(7), '09:00', '#2dd4bf'),
      engine.makeEvent('Project deadline', offset(-5), '17:00', '#f59e0b'),
    ];
    return {
      events,
      view: { year: today.getFullYear(), month: today.getMonth() },
      selected: t0,
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || !Array.isArray(obj.events) || !obj.view) return null;
      const year = Number(obj.view.year), month = Number(obj.view.month);
      if (!Number.isInteger(year) || !Number.isInteger(month) || month < 0 || month > 11) return null;
      const events = obj.events.filter(engine.validEvent);
      const selected = typeof obj.selected === 'string' && engine.parseDate(obj.selected) ? obj.selected : todayStr();
      return { events, view: { year, month }, selected };
    } catch (_) {
      return null;
    }
  }

  let state = loadState() || seedState();

  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ events: state.events, view: state.view, selected: state.selected }));
    } catch (_) {}
  }

  function totalLabel() {
    const n = state.events.length;
    return n + ' event' + (n === 1 ? '' : 's') + ' tracked';
  }

  function render() {
    const { year, month } = state.view;
    const days = engine.monthGrid(year, month);
    const t0 = todayStr();

    monthLabel.textContent = engine.monthLabel(year, month);
    totalChip.textContent = totalLabel();

    // toolbar — today button is only meaningful outside the current month
    const inCurrentMonth =
      year === new Date().getFullYear() && month === new Date().getMonth();
    todayBtn.classList.toggle('disabled', inCurrentMonth && state.selected === t0);

    // month grid
    grid.innerHTML = '';
    for (const d of days) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'day';
      cell.dataset.date = d.date;
      if (!d.inMonth) cell.classList.add('other-month');
      if (d.date === t0) cell.classList.add('today');
      if (d.date === state.selected) cell.classList.add('selected');

      const num = document.createElement('span');
      num.className = 'day-num';
      num.textContent = String(Number(d.date.slice(8)));
      cell.appendChild(num);

      const dayEvents = engine.eventsFor(state.events, d.date);
      if (dayEvents.length) {
        cell.classList.add('has-events');
        const dots = document.createElement('span');
        dots.className = 'dots';
        dots.setAttribute('aria-hidden', 'true');
        for (const e of dayEvents.slice(0, 3)) {
          const dot = document.createElement('i');
          dot.style.setProperty('--dot', e.color || '#38bdf8');
          dots.appendChild(dot);
        }
        if (dayEvents.length > 3) {
          const more = document.createElement('span');
          more.className = 'more';
          more.textContent = '+' + (dayEvents.length - 3);
          dots.appendChild(more);
        }
        cell.appendChild(dots);
      }

      cell.setAttribute('aria-label', d.date + (dayEvents.length ? ' — ' + dayEvents.length + ' event' + (dayEvents.length === 1 ? '' : 's') : ''));
      cell.addEventListener('click', () => {
        state.selected = d.date;
        persist();
        render();
      });
      grid.appendChild(cell);
    }

    // side panel
    const selected = engine.parseDate(state.selected) ? state.selected : t0;
    state.selected = selected;
    dayTitle.textContent = engine.formatDateTitle(selected);
    dayList.innerHTML = '';
    const dayEvents = engine.eventsFor(state.events, selected);
    dayEmpty.classList.toggle('hidden', dayEvents.length > 0);
    for (const e of dayEvents) {
      const item = document.createElement('div');
      item.className = 'event';
      item.style.setProperty('--event-color', e.color || '#38bdf8');
      item.innerHTML =
        '<span class="event-dot" aria-hidden="true"></span>' +
        '<div class="event-body">' +
          '<div class="event-title"></div>' +
          '<div class="event-meta"></div>' +
        '</div>' +
        '<button class="event-delete" type="button" aria-label="Delete event" title="Delete">✕</button>';
      item.querySelector('.event-title').textContent = e.title; // safe text, never injected HTML
      const meta = document.createElement('span');
      if (e.time) meta.textContent = engine.formatTime(e.time);
      else meta.textContent = 'All day';
      item.querySelector('.event-meta').appendChild(meta);
      const delBtn = item.querySelector('.event-delete');
      delBtn.addEventListener('click', () => {
        state.events = state.events.filter((x) => x.id !== e.id);
        persist();
        render();
      });
      dayList.appendChild(item);
    }
  }

  function goToMonth(year, month) {
    state.view = { year, month };
    persist();
    render();
  }

  function goToToday() {
    const today = new Date();
    state.view = { year: today.getFullYear(), month: today.getMonth() };
    state.selected = todayStr();
    persist();
    render();
    titleInput.focus({ preventScroll: true });
  }

  prevBtn.addEventListener('click', () => {
    const m = engine.prevMonth(state.view.year, state.view.month);
    goToMonth(m.year, m.month);
  });
  nextBtn.addEventListener('click', () => {
    const m = engine.nextMonth(state.view.year, state.view.month);
    goToMonth(m.year, m.month);
  });
  todayBtn.addEventListener('click', goToToday);

  function addEvent() {
    const title = titleInput.value.trim();
    if (!title) {
      titleInput.focus();
      titleInput.classList.add('shake');
      setTimeout(() => titleInput.classList.remove('shake'), 450);
      return;
    }
    const time = timeInput.value || null;
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return;
    const color = engine.COLOR_POOL[state.events.length % engine.COLOR_POOL.length];
    const ev = engine.makeEvent(title, state.selected, time, color);
    if (!engine.validateEvent(ev)) return;
    state.events.push(ev);
    persist();
    titleInput.value = '';
    timeInput.value = '';
    render();
    titleInput.focus();
  }

  const addForm = document.getElementById('add-form');
  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    addEvent();
  });
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addEvent(); }
  });
  timeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addEvent(); }
  });

  document.addEventListener('keydown', (e) => {
    const target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
    if (e.key === 'ArrowRight') {
      const m = engine.nextMonth(state.view.year, state.view.month);
      goToMonth(m.year, m.month);
    } else if (e.key === 'ArrowLeft') {
      const m = engine.prevMonth(state.view.year, state.view.month);
      goToMonth(m.year, m.month);
    } else if (e.key === 't' || e.key === 'T') {
      goToToday();
    }
  });

  render();
})();
