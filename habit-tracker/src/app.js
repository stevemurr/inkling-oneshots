/* Habit Tracker — UI driver. Data lives in localStorage. */
(function () {
  'use strict';

  const SAVE_KEY = 'habit-tracker:v1';
  const MAX_HABITS = 8;
  const WEEKS = 16;
  const COLORS = ['#38bdf8', '#4ade80', '#f59e0b', '#a855f7', '#f43f5e', '#2dd4bf', '#fbbf24', '#f97316'];

  const habitGrid = document.getElementById('habit-grid');
  const emptyState = document.getElementById('empty-state');
  const input = document.getElementById('habit-name');
  const addBtn = document.getElementById('add-habit');
  const addHint = document.getElementById('add-hint');
  const overview = document.getElementById('overview');

  function dateStr(d) {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function todayAtMidnight() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function mondayOf(date) {
    const d = new Date(date);
    const day = d.getDay(); // 0 = Sun … 6 = Sat
    const diff = (day + 6) % 7; // days since this week's Monday
    d.setDate(d.getDate() - diff);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function validHabit(h) {
    return (
      h && typeof h === 'object' &&
      typeof h.id === 'string' && h.id &&
      typeof h.name === 'string' && h.name.trim() &&
      typeof h.days === 'object' && h.days !== null && !Array.isArray(h.days) &&
      Object.values(h.days).every((v) => typeof v === 'number')
    );
  }

  function seedState() {
    const today = todayAtMidnight();
    const habitSeeds = ['Exercise', 'Read 20 min', 'Deep work'];
    const habits = habitSeeds.map((name, i) => {
      const days = {};
      for (let k = 1; k <= 20; k++) {
        if ((k + i * 2) % 3 === 0) {
          const d = new Date(today);
          d.setDate(d.getDate() - k);
          days[dateStr(d)] = 1;
        }
      }
      return { id: 'h' + (i + 1), name, color: COLORS[i % COLORS.length], days };
    });
    return { habits, nextId: habits.length + 1 };
  }

  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || !Array.isArray(obj.habits)) return null;
      const habits = obj.habits.filter(validHabit);
      if (!habits.length) return null;
      const nextId = Number.isInteger(obj.nextId) && obj.nextId > habits.length ? obj.nextId : habits.length + 1;
      return { habits, nextId };
    } catch (_) {
      return null;
    }
  }

  let state = load() || seedState();

  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function newHabit(name) {
    const id = 'h' + (state.nextId++);
    return {
      id,
      name,
      color: COLORS[(state.habits.length) % COLORS.length],
      days: {},
    };
  }

  function clearHint() {
    if (!addHint) return;
    addHint.textContent = '';
    addHint.classList.add('hidden');
  }

  function flashHint(msg) {
    if (!addHint) return;
    addHint.textContent = msg;
    addHint.classList.remove('hidden');
    clearTimeout(flashHint.t);
    flashHint.t = setTimeout(clearHint, 2600);
  }

  function streakFor(habit) {
    const today = todayAtMidnight();
    let cursor = new Date(today);
    if (!habit.days[dateStr(today)]) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    for (;;) {
      if (habit.days[dateStr(cursor)]) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      } else break;
    }
    return streak;
  }

  function weekTotal(habit, weekStart) {
    let total = 0;
    for (let d = 0; d < 7; d++) {
      const day = new Date(weekStart);
      day.setDate(day.getDate() + d);
      if (habit.days[dateStr(day)]) total++;
    }
    return total;
  }

  function overviewText() {
    const today = todayAtMidnight();
    const currentMonday = mondayOf(today);
    let daysThisWeek = 0;
    for (const habit of state.habits) daysThisWeek += weekTotal(habit, currentMonday);
    const habitCount = state.habits.length;
    return (
      habitCount + (habitCount === 1 ? ' habit' : ' habits') +
      ' · ' + daysThisWeek + ' completion' + (daysThisWeek === 1 ? '' : 's') + ' this week'
    );
  }

  function render() {
    habitGrid.innerHTML = '';
    const hasHabits = state.habits.length > 0;
    emptyState.classList.toggle('hidden', hasHabits);
    overview.textContent = hasHabits ? overviewText() : '';

    todayAtMidnight(); // (used consistently elsewhere)
    const today = todayAtMidnight();
    const currentMonday = mondayOf(today);

    for (const habit of state.habits) {
      const streak = streakFor(habit);
      const total = Object.keys(habit.days).length;

      const card = document.createElement('article');
      card.className = 'card habit-card';
      card.style.setProperty('--habit-color', habit.color);

      const head = document.createElement('div');
      head.className = 'habit-head';
      head.innerHTML =
        '<span class="habit-dot" aria-hidden="true"></span>' +
        '<h2 class="habit-name"></h2>';
      const nameEl = head.querySelector('.habit-name');
      nameEl.textContent = habit.name; // safe text — never injected as HTML

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'habit-delete';
      delBtn.textContent = '✕';
      delBtn.setAttribute('aria-label', 'Delete ' + habit.name);
      delBtn.title = 'Delete habit';
      delBtn.addEventListener('click', () => {
        const count = Object.keys(habit.days).length;
        const ok = window.confirm(
          'Delete "' + habit.name + '" and its ' + count + ' recorded day' +
          (count === 1 ? '' : 's') + '?'
        );
        if (!ok) return;
        state.habits = state.habits.filter((h) => h.id !== habit.id);
        persist();
        render();
      });
      head.appendChild(delBtn);
      card.appendChild(head);

      const stats = document.createElement('div');
      stats.className = 'habit-stats';
      stats.innerHTML =
        '<span class="habit-stat streak"><strong>' + streak + '</strong>-day streak</span>' +
        '<span class="habit-stat"><strong>' + total + '</strong> day' + (total === 1 ? '' : 's') + ' total</span>' +
        '<span class="habit-stat"><strong>' + weekTotal(habit, currentMonday) + '</strong> this week</span>';
      card.appendChild(stats);

      const hm = document.createElement('div');
      hm.className = 'heatmap';
      hm.setAttribute('aria-label', habit.name + ' — last 16 weeks');
      hm.setAttribute('role', 'group');

      for (let col = 0; col < WEEKS; col++) {
        const weekEl = document.createElement('div');
        weekEl.className = 'heatmap-week';
        const weekStart = new Date(currentMonday);
        weekStart.setDate(weekStart.getDate() - (WEEKS - 1 - col) * 7);

        for (let d = 0; d < 7; d++) {
          const day = new Date(weekStart);
          day.setDate(day.getDate() + d);
          const dayStr = dateStr(day);
          const future = day > today;
          const done = Boolean(habit.days[dayStr]);

          const cell = document.createElement('button');
          cell.type = 'button';
          cell.className = 'heat-cell';
          cell.style.setProperty('--habit-color', habit.color);
          if (done) cell.classList.add('done');
          if (future) {
            cell.classList.add('future');
            cell.disabled = true;
          } else {
            cell.setAttribute('aria-pressed', String(done));
          }
          if (dayStr === dateStr(today)) cell.classList.add('today');
          const label = dayStr + ' — ' + (future ? 'future' : done ? 'done' : 'not done');
          cell.setAttribute('aria-label', label);
          cell.title = label;
          cell.addEventListener('click', () => {
            if (future) return;
            if (habit.days[dayStr]) delete habit.days[dayStr];
            else habit.days[dayStr] = 1;
            persist();
            render();
          });
          weekEl.appendChild(cell);
        }
        hm.appendChild(weekEl);
      }
      card.appendChild(hm);

      const legend = document.createElement('div');
      legend.className = 'heatmap-legend';
      legend.innerHTML =
        '<span class="legend-swatch" style="background:#1a2238;"></span><span>less</span>' +
        '<span class="legend-swatch" style="background:' + habit.color + ';"></span><span>more</span>';
      card.appendChild(legend);

      habitGrid.appendChild(card);
    }
  }

  function addHabit() {
    const name = input.value.trim().replace(/\s+/g, ' ');
    if (!name) {
      flashHint('Type a habit name first.');
      input.focus();
      return;
    }
    if (state.habits.length >= MAX_HABITS) {
      flashHint('Limit reached (' + MAX_HABITS + ' habits). Delete one to free a slot.');
      return;
    }
    if (state.habits.some((h) => h.name.toLowerCase() === name.toLowerCase())) {
      flashHint('You already track "' + name + '".');
      return;
    }
    state.habits.push(newHabit(name));
    input.value = '';
    clearHint();
    persist();
    render();
    input.focus();
  }

  addBtn.addEventListener('click', addHabit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addHabit();
    }
  });

  render();
})();
