/* =====================================================================
   PANOU: salut, carduri de sus, cronologie pe zile, termene, încărcarea zilelor.
   Doar date reale: fără ore, persoane sau progres inventate.
   ===================================================================== */
(function () {
'use strict';
const F = window.FPApp;
const { C, App, D, S, today, catById, goalById, commit, h, selectEl, navClick, render, toast } = F;

const rgba = (hex, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 'rgba(150,150,155,' + a + ')'; const n = parseInt(m[1], 16); return 'rgba(' + (n >> 16) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; };
const colorOf = catId => (catById(catId) || { color: '#9a9da5' }).color;
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
function greeting() { const hr = C.hourIn(S().timeZone); return hr >= 5 && hr < 12 ? 'Bună dimineața' : hr >= 12 && hr < 18 ? 'Bună ziua' : 'Bună seara'; }
function relDays(date, td) {
  const n = C.diffDays(td, date);
  if (n === 0) return 'Azi'; if (n === 1) return 'Mâine'; if (n === -1) return 'Ieri';
  return n > 0 ? 'în ' + n + ' zile' : 'acum ' + (-n) + ' zile';
}

function viewDashboard() {
  const d = D(), td = today(), ws = S().weekStart;
  const week = C.weekDates(td, ws);
  const todays = F.sortTasks(d.tasks.filter(t => t.plannedDate === td && t.status !== 'cancelled'));
  const openToday = todays.filter(C.isOpen);
  const dueWeek = F.sortTasks(d.tasks.filter(t => C.isOpen(t) && t.dueDate && t.dueDate <= week[6]));
  const searchIn = h('input', { type: 'search', id: 'dash-q', placeholder: 'Caută sarcini…', autocomplete: 'off', 'aria-label': 'Caută sarcini după titlu' });
  const top = h('form', { class: 'topbar', role: 'search', onsubmit: e => { e.preventDefault(); App.ui.filters.q = searchIn.value; App.ui.filters.status = ''; App.ui.todayTab = 'all'; F.go('#/azi'); } },
    h('div', { class: 'search' }, h('span', { class: 'search-ico', 'aria-hidden': 'true' }, '⌕'), searchIn),
    h('button', { class: 'btn btn-icon theme-btn', type: 'button', 'data-fk': 'theme-toggle', 'aria-pressed': String(S().theme === 'dark'),
      'aria-label': S().theme === 'dark' ? 'Mod întunecat activ. Treci la tema luminoasă' : 'Mod luminos activ. Treci la modul întunecat',
      title: S().theme === 'dark' ? 'Tema luminoasă' : 'Mod întunecat', onclick: () => commit(dd => { dd.settings.theme = dd.settings.theme === 'dark' ? 'light' : 'dark'; }) },
      S().theme === 'dark' ? '☀' : '☾'),
    h('button', { class: 'btn btn-primary', type: 'button', onclick: () => F.openQuickAdd(td) }, '＋ Sarcină nouă'));
  const head = h('div', { class: 'page-head' },
    h('div', {}, h('h1', { class: 'hello' }, greeting() + ', ' + (S().name || 'Dănuț')),
      h('p', { class: 'sub' }, C.fmtLong(td).replace(/^./, c => c.toUpperCase()) + ' · ' + plural(openToday.length, 'sarcină deschisă azi', 'sarcini deschise azi') +
        ' · ' + plural(dueWeek.length, 'termen săptămâna asta', 'termene săptămâna asta'))),
    h('div', { class: 'seg seg-compact', role: 'group', 'aria-label': 'Intervalul cronologiei' }, [2, 4].map(n =>
      h('button', { type: 'button', 'aria-pressed': String(App.ui.tl.weeks === n), 'data-fk': 'tlw-' + n, onclick: () => { App.ui.tl.weeks = n; render(); } }, n + ' săptămâni'))));
  return h('div', { class: 'dash' }, top, head,
    h('div', { class: 'dash-cards' }, cardToday(todays, openToday, td), cardWeek(week, td), cardGoals()),
    timeline(td),
    h('div', { class: 'dash-bottom' }, cardDue(dueWeek, td, week), cardLoad(week, td)));
}

/* --- Card 1 (închis): azi --- */
function cardToday(todays, openToday, td) {
  const day = C.getDay(D(), td);
  const sh = day.shift;
  const list = day.priorities.map(id => C.findTask(D(), id)).filter(t => t && C.isOpen(t)).concat(openToday.filter(t => !day.priorities.includes(t.id))).slice(0, 3);
  return h('section', { class: 'card hero', 'aria-label': 'Azi' },
    h('div', { class: 'hero-top' }, h('span', { class: 'hero-lbl' }, 'Azi'), h('span', { class: 'hero-badge' }, sh ? sh.name + (sh.start && sh.end ? ' ' + sh.start + '–' + sh.end : '') : 'Tură nesetată')),
    h('div', { class: 'hero-row' }, h('div', { class: 'hero-num' }, String(openToday.length)), h('div', { class: 'hero-cap' }, openToday.length === 1 ? 'sarcină' : 'sarcini', h('br'), openToday.length === 1 ? 'deschisă' : 'deschise')),
    list.length ? h('ul', { class: 'hero-list' }, list.map(t => h('li', {}, h('i', { class: 'dot', style: 'background:' + colorOf(t.categoryId), 'aria-hidden': 'true' }),
      h('button', { type: 'button', class: 'hero-task', onclick: () => F.openTaskForm(t.id) }, t.title), day.priorities.includes(t.id) ? h('span', { class: 'hero-star', 'aria-label': 'prioritate' }, '★') : null)))
      : h('p', { class: 'hero-empty' }, todays.length ? 'Tot ce era planificat azi e gata.' : 'Nimic planificat azi.'),
    h('a', { class: 'hero-link', href: '#/azi', onclick: e => { App.ui.selDate = null; App.ui.todayTab = 'day'; navClick(e); } }, 'Deschide ziua →'));
}
/* --- Card 2: minute planificate în săptămână --- */
function cardWeek(week, td) {
  const vals = week.map(dt => C.dayEstimate(D(), dt).total);
  const total = vals.reduce((a, b) => a + b, 0), max = Math.max(1, ...vals);
  const hh = Math.floor(total / 60), mm = total % 60;
  return h('section', { class: 'card stat-card', 'aria-label': 'Planificat săptămâna asta' },
    h('div', { class: 'stat-lbl' }, 'Planificat săptămâna asta'),
    h('div', { class: 'stat-big' }, String(hh), h('small', {}, ' h'), mm ? h('span', {}, ' ' + mm, h('small', {}, ' min')) : null),
    h('div', { class: 'stat-note' }, 'minute estimate, nu timp lucrat'),
    h('div', { class: 'mini-bars', role: 'img', 'aria-label': week.map((dt, i) => C.WEEKDAYS_SHORT[C.weekday(dt)] + ' ' + C.fmtMinutes(vals[i])).join(', ') },
      week.map((dt, i) => h('div', { class: 'mb' + (dt === td ? ' is-today' : '') }, h('i', { style: 'height:' + Math.max(4, Math.round(vals[i] / max * 100)) + '%' }), h('span', {}, C.WEEKDAYS_SHORT[C.weekday(dt)])))));
}
/* --- Card 3: obiective --- */
function cardGoals() {
  const gs = D().goals.filter(g => !g.archived);
  const withP = gs.filter(g => C.goalProgress(g).percent != null);
  return h('section', { class: 'card stat-card', 'aria-label': 'Obiective' },
    h('div', { class: 'stat-lbl' }, 'Obiective active'),
    h('div', { class: 'stat-big' }, String(withP.length), h('small', {}, ' / ' + gs.length)),
    h('div', { class: 'stat-note' }, gs.length ? 'cu progres măsurat' : 'niciun obiectiv încă'),
    gs.length ? h('ul', { class: 'goal-mini' }, gs.slice(0, 4).map(g => { const p = C.goalProgress(g);
      return h('li', {}, h('a', { href: '#/obiective/' + encodeURIComponent(g.id), onclick: navClick }, g.title),
        h('span', { class: 'gm-bar', role: 'img', 'aria-label': F.progressText(p) }, h('i', { style: 'width:' + (p.percent || 0) + '%;background:' + colorOf(g.categoryId) })),
        h('span', { class: 'gm-val' }, p.percent == null ? '—' : p.percent + '%')); }))
      : h('a', { class: 'btn btn-sm', href: '#/obiective', onclick: navClick, style: 'margin-top:10px' }, 'Adaugă obiective'));
}

/* --- Cronologie --- */
function timeline(td) {
  const d = D(), tl = App.ui.tl, ws = S().weekStart;
  const start = C.addDays(C.startOfWeek(td, ws), tl.offset * 7);
  const n = tl.weeks * 7, end = C.addDays(start, n - 1);
  const days = []; for (let i = 0; i < n; i++) days.push(C.addDays(start, i));
  const idx = date => C.diffDays(start, date);
  const span = t => { const s = t.plannedDate || t.dueDate; const e = t.plannedDate && t.dueDate && t.dueDate > t.plannedDate ? t.dueDate : s; return [s, e]; };
  const inWin = (s, e) => s && e >= start && s <= end;
  const cats = tl.cats;
  const visibleCat = id => !cats || cats.includes(id || '');
  // Grupuri: obiective active + „Fără obiectiv”
  const groups = [];
  d.goals.filter(g => !g.archived).forEach(g => {
    const ts = d.tasks.filter(t => t.goalId === g.id && t.status !== 'cancelled');
    const dates = ts.map(span).filter(x => x[0]).flat();
    const gs = g.startDate || (dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null);
    const ge = g.dueDate || (dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null);
    groups.push({ goal: g, title: g.title, catId: g.categoryId, gs, ge: ge && gs && ge < gs ? gs : ge, tasks: ts.filter(t => inWin(...span(t))) });
  });
  const loose = d.tasks.filter(t => (!t.goalId || !goalById(t.goalId)) && t.status !== 'cancelled' && inWin(...span(t)));
  if (loose.length) groups.push({ goal: null, title: 'Fără obiectiv', catId: null, gs: null, ge: null, tasks: loose });
  const usedCats = [...new Set(groups.flatMap(g => [g.catId || ''].concat(g.tasks.map(t => t.catId || t.categoryId || ''))))];
  const chips = h('div', { class: 'tl-chips', role: 'group', 'aria-label': 'Filtrează după categorie' },
    h('button', { type: 'button', class: 'tl-chip', 'aria-pressed': String(!cats), onclick: () => { tl.cats = null; render(); } }, 'Toate'),
    usedCats.filter(Boolean).map(id => { const c = catById(id); if (!c) return null; const on = !!cats && cats.includes(id);
      return h('button', { type: 'button', class: 'tl-chip', 'aria-pressed': String(on), 'data-fk': 'tlc-' + id, onclick: () => { const cur = new Set(tl.cats || []); on ? cur.delete(id) : cur.add(id); tl.cats = cur.size ? [...cur] : null; render(); } },
        h('i', { class: 'dot', style: 'background:' + c.color, 'aria-hidden': 'true' }), c.name); }));
  const nav = h('div', { class: 'row' },
    h('button', { class: 'btn btn-icon btn-sm', type: 'button', 'aria-label': 'Mai devreme cu o săptămână', 'data-fk': 'tl-prev', onclick: () => { tl.offset--; render(); } }, '‹'),
    h('button', { class: 'btn btn-sm', type: 'button', disabled: tl.offset === 0, onclick: () => { tl.offset = 0; render(); } }, 'Azi'),
    h('button', { class: 'btn btn-icon btn-sm', type: 'button', 'aria-label': 'Mai târziu cu o săptămână', 'data-fk': 'tl-next', onclick: () => { tl.offset++; render(); } }, '›'));
  const cols = 'var(--tl-lbl) repeat(' + n + ', minmax(var(--tl-cw), 1fr))';
  const ti = idx(td);
  const todayMark = ti >= 0 && ti < n ? h('span', { class: 'tl-today', style: 'grid-column:' + (ti + 2), 'aria-hidden': 'true' }) : null;
  const header = h('div', { class: 'tl-row tl-head', style: 'grid-template-columns:' + cols },
    h('div', { class: 'tl-lbl muted small' }, C.fmtRange(start, end)),
    days.map((dt, i) => { const w = C.weekday(dt); return h('div', { class: 'tl-day' + (w === 0 || w === 6 ? ' we' : '') + (dt === td ? ' is-today' : ''), style: 'grid-column:' + (i + 2) },
      h('span', {}, C.WEEKDAYS_SHORT[w]), h('b', {}, dt.slice(8).replace(/^0/, ''))); }));
  const rows = [];
  let shown = 0;
  groups.forEach(g => {
    const tasks = g.tasks.filter(t => visibleCat(t.categoryId) || (g.goal && visibleCat(g.catId)));
    if (cats && !visibleCat(g.catId) && !tasks.length) return;
    if (!g.goal && !tasks.length) return;
    shown++;
    const color = g.goal ? colorOf(g.catId) : '#9a9da5';
    const gcells = [h('div', { class: 'tl-lbl' }, h('i', { class: 'dot', style: 'background:' + color, 'aria-hidden': 'true' }),
      g.goal ? h('a', { href: '#/obiective/' + encodeURIComponent(g.goal.id), onclick: navClick, class: 'tl-gname' }, g.title) : h('span', { class: 'tl-gname' }, g.title),
      g.goal ? h('span', { class: 'tl-gsub' }, (catById(g.catId) || { name: '' }).name + ' · ' + F.progressText(C.goalProgress(g.goal)).replace(' · progres nesetat', ' nesetat')) : null)];
    if (g.goal && g.gs && g.ge && g.ge >= start && g.gs <= end) {
      const a = Math.max(0, idx(g.gs)), b = Math.min(n - 1, idx(g.ge));
      gcells.push(h('div', { class: 'tl-span', style: 'grid-column:' + (a + 2) + ' / ' + (b + 3) + ';background:' + rgba(color, .16) + ';border-color:' + rgba(color, .5),
        title: 'Interval: ' + C.fmtShort(g.gs, 1) + ' – ' + C.fmtShort(g.ge, 1) }, g.gs < start ? '‹ ' : '', g.goal.dueDate ? 'termen ' + C.fmtShort(g.goal.dueDate) : 'interval din sarcini', g.ge > end ? ' ›' : ''));
    } else if (g.goal) gcells.push(h('div', { class: 'tl-none', style: 'grid-column:2 / ' + (n + 2) }, g.gs ? (g.ge < start ? '← înaintea intervalului' : 'după interval →') : 'fără date: adaugă un termen sau sarcini planificate'));
    rows.push(h('div', { class: 'tl-row tl-group', style: 'grid-template-columns:' + cols }, todayMark && todayMark.cloneNode(), gcells));
    tasks.slice(0, 8).forEach(t => {
      const [s, e] = span(t); const a = Math.max(0, idx(s)), b = Math.min(n - 1, idx(e));
      const c = colorOf(t.categoryId || g.catId);
      const done = t.status === 'done', over = C.isOverdue(t, td);
      const label = t.title + (t.shared && F.multi() ? ' (comună)' : '') + ': ' + (t.plannedDate ? 'planificată ' + C.fmtShort(t.plannedDate) : 'fără dată planificată') + (t.dueDate ? ', termen ' + C.fmtShort(t.dueDate) : '') + ', ' + C.STATUS[t.status] + (over ? ', restantă' : '');
      rows.push(h('div', { class: 'tl-row', style: 'grid-template-columns:' + cols }, todayMark && todayMark.cloneNode(),
        h('div', { class: 'tl-lbl tl-tlbl' + (done ? ' is-done' : '') }, t.title),
        (() => {
          const len = b - a + 1, cls = 'tl-bar' + (done ? ' is-done' : '') + (over ? ' is-over' : '') + (!t.plannedDate ? ' is-due' : '');
          const mark = (done ? '✓ ' : over ? '⚠ ' : !t.plannedDate ? '◆ ' : '') + (t.shared && F.multi() ? '👥' : '');
          if (len >= 4) return h('button', { type: 'button', class: cls, 'aria-label': label, title: label, 'data-fk': 'tlb-' + t.id,
            style: 'grid-column:' + (a + 2) + ' / ' + (b + 3) + ';background:' + rgba(c, done ? .14 : .28) + ';border-color:' + c, onclick: () => F.openTaskForm(t.id) }, mark, h('span', {}, t.title));
          // bară scurtă: pastila colorată + eticheta alături, ca să se poată citi titlul
          const endCol = Math.min(n - 1, b + 5), cols = endCol - a + 1;
          return h('button', { type: 'button', class: cls + ' is-short', 'aria-label': label, title: label, 'data-fk': 'tlb-' + t.id,
            style: 'grid-column:' + (a + 2) + ' / ' + (endCol + 3) + ';border-color:' + c, onclick: () => F.openTaskForm(t.id) },
            h('i', { class: 'tl-pill', style: 'flex:0 0 calc(' + (len / cols * 100) + '% - 4px);background:' + rgba(c, done ? .2 : .4) + ';border-left:3px solid ' + c, 'aria-hidden': 'true' }, mark),
            h('span', {}, t.title));
        })()));
    });
    if (tasks.length > 8) rows.push(h('div', { class: 'tl-more' }, '+ încă ' + (tasks.length - 8) + ' sarcini în interval'));
  });
  const body = shown ? h('div', { class: 'tl-scroll', role: 'region', 'aria-label': 'Cronologie, derulabilă orizontal', tabindex: 0 },
    h('div', { class: 'tl', style: '--n:' + n }, header, rows))
    : h('div', { class: 'empty' }, h('strong', {}, 'Nimic de afișat în cronologie.'), h('span', {}, 'Cronologia arată obiectivele cu termen și sarcinile cu dată planificată sau termen în acest interval.'),
      h('div', { class: 'row', style: 'justify-content:center' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => F.openQuickAdd(td) }, '＋ Planifică o sarcină'),
        h('a', { class: 'btn', href: '#/obiective', onclick: navClick }, 'Obiective')));
  return h('section', { class: 'card tl-card', 'aria-labelledby': 'tl-title' },
    h('div', { class: 'card-head' }, h('h2', { id: 'tl-title' }, 'Cronologie'), nav), chips, body,
    h('p', { class: 'small muted', style: 'margin-top:10px' }, 'Bara unei sarcini merge de la data planificată la termenul-limită. ◆ = doar termen · ✓ = finalizată · ⚠ = restantă. Linia neagră = azi.'));
}

/* --- Termene săptămâna asta --- */
function cardDue(list, td, week) {
  return h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Termene săptămâna asta'), h('span', { class: 'hint' }, 'inclusiv restante')),
    list.length ? h('ul', { class: 'due-list' }, list.slice(0, 7).map(t => {
      const c = catById(t.categoryId), g = goalById(t.goalId), over = C.isOverdue(t, td);
      return h('li', {}, h('span', { class: 'due-ico', style: 'background:' + rgba(c ? c.color : '#9a9da5', .2) + ';color:' + (c ? c.color : '#6a6a6f'), 'aria-hidden': 'true' }, (c ? c.name : '•').charAt(0)),
        h('div', { class: 'due-main' }, h('button', { type: 'button', class: 'due-title', onclick: () => F.openTaskForm(t.id) }, t.title),
          h('div', { class: 'small muted' }, [g ? g.title : (c ? c.name : 'Fără categorie'), 'termen ' + C.fmtLong(t.dueDate).split(',')[0] + ' ' + C.fmtShort(t.dueDate)].join(' · '))),
        h('span', { class: 'due-badge' + (over ? ' is-over' : t.dueDate === td ? ' is-today' : '') }, over ? 'Restantă' : relDays(t.dueDate, td)));
    })) : h('div', { class: 'empty' }, 'Niciun termen-limită până duminică.', h('span', { class: 'small' }, 'Termenele se pun din formularul sarcinii.')));
}
/* --- Încărcarea zilelor (în locul listei de echipă: utilizator unic) --- */
function cardLoad(week, td) {
  const d = D();
  const rows = week.map(dt => {
    const day = C.getDay(d, dt), est = C.dayEstimate(d, dt), sh = day.shift;
    const av = day.availableMin;
    const pct = av ? Math.min(100, Math.round(est.open / Math.max(1, av) * 100)) : null;
    const over = av != null && est.open > av;
    return h('li', { class: dt === td ? 'is-today' : '' },
      h('span', { class: 'load-day', 'aria-hidden': 'true' }, C.WEEKDAYS_SHORT[C.weekday(dt)]),
      h('div', { class: 'load-main' }, h('div', { class: 'load-top' }, h('b', {}, C.fmtShort(dt) + (dt === td ? ' · azi' : '')),
        h('span', { class: 'small muted' }, sh ? sh.name + (sh.start && sh.end ? ' ' + sh.start + '–' + sh.end : '') : 'tură nesetată')),
        av != null ? h('span', { class: 'load-bar', role: 'img', 'aria-label': C.fmtMinutes(est.open) + ' din ' + C.fmtMinutes(av) + ' disponibile' + (over ? ', depășit' : '') },
          h('i', { class: over ? 'is-over' : '', style: 'width:' + pct + '%' })) : null),
      h('span', { class: 'load-val small' + (over ? ' warn-text' : '') }, av != null ? C.fmtMinutes(est.open) + ' / ' + C.fmtMinutes(av) : est.open ? C.fmtMinutes(est.open) : '—'));
  });
  return h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Încărcarea săptămânii'), h('a', { href: '#/saptamana', onclick: navClick, class: 'small' }, 'Planifică')),
    h('ul', { class: 'load-list' }, rows),
    h('p', { class: 'small muted', style: 'margin-top:8px' }, 'Minute estimate deschise / timp disponibil introdus de tine. Fără timp disponibil nu calculez capacitate.'));
}

F.viewDashboard = viewDashboard;
})();
