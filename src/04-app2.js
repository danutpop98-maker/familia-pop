/* =====================================================================
   INTERFAȚĂ (partea 2): Obiceiuri, Progres, Setări, backup, Demo, pornire.
   ===================================================================== */
(function () {
'use strict';
const F = window.FPApp;
const { C, $, Store, App, D, S, today, catById, commit, h, sv, guard, field, setErr, selectEl, catOptions, download, stamp,
  openModal, actions, confirmDialog, toast, undoToast, navClick, render, chipCat, kpi, progressBar, progressText } = F;

/* ---------------- OBICEIURI ---------------- */
function viewHabits() {
  const d = D(), td = today();
  const tab = App.ui.habitsTab;
  const list = d.habits.filter(x => tab === 'archive' ? x.archived : !x.archived);
  const archN = d.habits.filter(x => x.archived).length;
  const used = new Set(d.habits.map(x => x.suggestionKey).filter(Boolean));
  const sugg = C.HABIT_SUGGESTIONS.filter(s => !used.has(s.key) && !S().dismissedSuggestions.includes(s.key));
  const suggCard = sugg.length ? h('div', { class: 'card', style: 'margin-bottom:16px' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Propuneri'), h('span', { class: 'hint' }, 'Nimic nu se activează automat')),
    h('p', { class: 'muted small', style: 'margin-bottom:10px' }, 'Alegi zilele și durata când activezi. Timpul cu familia nu este un concurs: aici urmărești doar dacă ți-ai făcut loc pentru el.'),
    h('ul', { class: 'tasks' }, sugg.map(s => h('li', { class: 'habit-today' }, h('div', {}, h('b', {}, s.name), h('div', { class: 'small muted' }, (catById(s.categoryId) || { name: '' }).name)),
      h('div', { class: 'row' }, h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => openHabitForm(null, s) }, 'Activează…'),
        h('button', { class: 'btn btn-sm btn-ghost', type: 'button', 'aria-label': 'Ascunde propunerea ' + s.name, onclick: () => commit(dd => dd.settings.dismissedSuggestions.push(s.key)) }, 'Ascunde')))))) : null;
  const from30 = C.addDays(td, -29);
  const cards = list.map(x => {
    const logs = d.habitLogs[x.id] || {};
    const r = C.habitRule(x, td);
    const st = C.habitStats(x, logs, from30, td, td);
    const streak = C.habitStreak(x, logs, td);
    const strip = [];
    for (let i = 13; i >= 0; i--) {
      const date = C.addDays(td, -i), sch = C.isScheduled(x, date), v = logs[date], met = C.isMet(x, v, date);
      const lbl = C.WEEKDAYS_SHORT[C.weekday(date)] + ' ' + C.fmtShort(date);
      if (!sch) { strip.push(h('span', { title: lbl + ': neprogramat', 'aria-label': lbl + ': neprogramat' }, h('b', { 'aria-hidden': 'true' }, '·'), date.slice(8))); continue; }
      const state = met ? 'îndeplinit' : date === td ? 'în desfășurare' : 'neîndeplinit';
      strip.push(h('button', { type: 'button', class: (met ? 's-met' : 's-miss') + (date === td ? ' s-today' : ''), 'data-fk': 'hs-' + x.id + date,
        'aria-label': lbl + ': ' + state + (C.habitRule(x, date).type === 'quantity' ? ' (' + (v || 0) + ' ' + C.habitRule(x, date).unit + ')' : '') + '. Apasă pentru a corecta.',
        onclick: () => editLog(x, date) }, h('b', { 'aria-hidden': 'true' }, met ? '✓' : date === td ? '…' : '✕'), date.slice(8)));
    }
    return h('article', { class: 'card stack' },
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('h3', {}, x.name), chipCat(x.categoryId)),
      h('div', { class: 'stat-line' }, h('span', {}, '📅 ' + C.scheduleLabel(r)), h('span', {}, r.type === 'check' ? '☑ Bifă' : '🎯 ' + r.target + ' ' + r.unit + ' / zi'), h('span', { class: 'muted' }, 'din ' + C.fmtShort(x.startDate, 1)),
        x.versions.length > 1 ? h('span', { class: 'muted' }, 'program modificat ' + (x.versions.length === 2 ? 'o dată' : 'de ' + (x.versions.length - 1) + ' ori') + ' (istoricul păstrează regulile vechi)') : null),
      h('div', { class: 'stat-line' }, h('span', {}, 'Serie: ', h('b', {}, streak + ' ' + (streak === 1 ? 'zi programată' : 'zile programate'))),
        h('span', {}, 'Consecvență 30 zile: ', h('b', {}, st.rate == null ? '—' : Math.round(st.rate * 100) + '%'), st.rate == null ? ' (nicio zi programată încheiată)' : ' (' + st.met + '/' + st.scheduled + ')'),
        st.todayState ? h('span', {}, 'Azi: ', h('b', {}, st.todayState === 'met' ? '✓ îndeplinit' : 'în desfășurare')) : null),
      h('div', {}, h('div', { class: 'small muted', style: 'margin-bottom:6px' }, 'Ultimele 14 zile (✓ îndeplinit · ✕ neîndeplinit · … azi · punct = neprogramat)'), h('div', { class: 'strip' }, strip)),
      h('div', { class: 'row' }, h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openHabitForm(x.id) }, '✎ Editează'),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { commit(dd => { const y = dd.habits.find(z => z.id === x.id); y.archived = !y.archived; }); toast(x.archived ? 'Obicei restaurat.' : 'Obicei arhivat. Istoricul rămâne.'); } }, x.archived ? 'Restaurează' : 'Arhivează'),
        h('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: async () => {
          if (!(await confirmDialog('Ștergi obiceiul?', 'Se șterg obiceiul „' + x.name + '” și toată evidența lui. Dacă vrei doar să-l oprești, folosește Arhivează.', 'Șterge', true))) return;
          let info; commit(dd => { info = C.deleteHabit(dd, x.id); }); undoToast('Obicei șters.', dd => C.restoreHabit(dd, info));
        } }, 'Șterge')));
  });
  return h('div', {},
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Obiceiuri'), h('p', { class: 'sub' }, 'Rutine programate pe zile, cu istoric corectabil')),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openHabitForm(null) }, '＋ Obicei nou')),
    suggCard,
    h('div', { class: 'tabs', role: 'tablist' }, h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === 'active'), onclick: () => { App.ui.habitsTab = 'active'; render(); } }, 'Active (' + (d.habits.length - archN) + ')'),
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === 'archive'), onclick: () => { App.ui.habitsTab = 'archive'; render(); } }, 'Arhivate (' + archN + ')')),
    cards.length ? h('div', { class: 'cards' }, cards) : h('div', { class: 'empty' }, h('strong', {}, tab === 'archive' ? 'Niciun obicei arhivat.' : 'Nu ai obiceiuri active.'),
      tab === 'archive' ? null : h('span', {}, 'Activează o propunere de mai sus sau creează unul nou.')));
}
function editLog(x, date) {
  const td = today();
  if (date > td) return toast('Nu se pot face înregistrări în viitor.');
  const r = C.habitRule(x, date), cur = (D().habitLogs[x.id] || {})[date];
  if (r.type === 'check') { commit(dd => C.setHabitLog(dd, x.id, date, cur ? null : 1, td)); toast((cur ? 'Debifat: ' : 'Bifat: ') + C.fmtShort(date)); return; }
  const inp = guard(h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: cur == null ? '' : cur, autofocus: true }));
  const form = h('form', { class: 'stack' }, field('Valoare pentru ' + C.fmtLong(date) + ' (' + r.unit + ', țintă ' + r.target + ')', inp, { help: 'Lasă gol sau 0 pentru a șterge înregistrarea.' }),
    actions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Salvează')));
  form.addEventListener('submit', e => { e.preventDefault(); const n = inp.value === '' ? null : Number(inp.value); if (n != null && !(n >= 0)) return setErr(inp, 'Introdu un număr pozitiv.');
    inp.dataset.init = inp.value; m.close(); commit(dd => C.setHabitLog(dd, x.id, date, n, td)); });
  const m = openModal(x.name, form);
}
function openHabitForm(id, sugg) {
  const td = today();
  const x = id ? D().habits.find(y => y.id === id) : null;
  const r = x ? x.versions[x.versions.length - 1] : { days: [], type: 'check', unit: 'min', target: 30 };
  const f = {
    name: h('input', { type: 'text', maxlength: 120, value: x ? x.name : sugg ? sugg.name : '', autofocus: true }),
    cat: selectEl(catOptions(), x ? x.categoryId : sugg && catById(sugg.categoryId) ? sugg.categoryId : null),
    start: h('input', { type: 'date', value: x ? x.startDate : td }),
    unit: h('input', { type: 'text', maxlength: 20, value: r.unit || 'min' }),
    target: h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: r.type === 'quantity' ? r.target : 30 })
  };
  const dayBoxes = [1, 2, 3, 4, 5, 6, 7].map(n => guard(h('input', { type: 'checkbox', value: n, checked: r.days.includes(n), id: 'hd-' + n })));
  const types = ['check', 'quantity'].map(tp => guard(h('input', { type: 'radio', name: 'h-type', value: tp, checked: r.type === tp, id: 'ht-' + tp })));
  Object.values(f).forEach(guard);
  if (sugg) f.name.dataset.init = '\u0000';
  const qWrap = h('div', { class: 'fgrid' }, field('Unitate', f.unit, { help: 'ex. min, pagini, pași' }), field('Țintă pe zi', f.target));
  const sync = () => { qWrap.style.display = types[1].checked ? '' : 'none'; };
  types.forEach(t => t.addEventListener('change', sync)); sync();
  const dayErr = h('div', { class: 'err', role: 'alert' });
  const hasHistory = x && x.startDate < td;
  const form = h('form', { class: 'stack', novalidate: true },
    h('div', { class: 'fgrid' }, h('div', { class: 'full' }, field('Nume (obligatoriu)', f.name)), field('Categorie', f.cat), field('Data de început', f.start)),
    h('fieldset', { style: 'border:0;margin:0;padding:0' }, h('legend', { style: 'font-weight:600;font-size:.9rem;margin-bottom:6px' }, 'Zilele programate'),
      h('div', { class: 'row' }, dayBoxes.map((b, i) => h('label', { class: 'check-line', for: b.id, style: 'padding-right:8px' }, b, C.WEEKDAYS_SHORT[(i + 1) % 7]))),
      h('div', { class: 'row', style: 'margin-top:4px' }, h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => dayBoxes.forEach(b => { b.checked = true; }) }, 'Toate zilele'),
        h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => dayBoxes.forEach((b, i) => { b.checked = i < 5; }) }, 'Luni–vineri')), dayErr),
    h('fieldset', { style: 'border:0;margin:0;padding:0' }, h('legend', { style: 'font-weight:600;font-size:.9rem;margin-bottom:6px' }, 'Tip'),
      h('div', { class: 'row' }, h('label', { class: 'check-line', for: 'ht-check' }, types[0], 'Bifă (făcut / nefăcut)'), h('label', { class: 'check-line', for: 'ht-quantity' }, types[1], 'Cantitate cu țintă'))),
    qWrap,
    hasHistory ? h('p', { class: 'small muted' }, 'Modificarea zilelor, tipului sau țintei se aplică de azi (' + C.fmtShort(td) + ') înainte. Zilele anterioare își păstrează regulile vechi.') : null,
    actions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'), h('button', { class: 'btn btn-primary', type: 'submit' }, x ? 'Salvează' : 'Activează obiceiul')));
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = f.name.value.trim(); if (!name) return setErr(f.name, 'Numele este obligatoriu.');
    if (!C.isISODate(f.start.value)) return setErr(f.start, 'Alege data de început.');
    const days = dayBoxes.filter(b => b.checked).map(b => Number(b.value));
    if (!days.length) { dayErr.textContent = 'Alege cel puțin o zi.'; dayBoxes[0].focus(); return; }
    dayErr.textContent = '';
    const type = types[1].checked ? 'quantity' : 'check';
    const rule = { days, type, unit: f.unit.value.trim(), target: Number(f.target.value) };
    if (type === 'quantity') {
      if (!rule.unit) return setErr(f.unit, 'Scrie unitatea (ex. min).');
      if (!(rule.target > 0)) return setErr(f.target, 'Ținta trebuie să fie mai mare decât 0.');
    }
    let res = '';
    commit(dd => {
      if (x) {
        const y = dd.habits.find(z => z.id === x.id);
        y.name = name; y.categoryId = f.cat.value || null; y.updatedAt = new Date().toISOString();
        if (f.start.value !== y.startDate) C.setHabitStart(y, f.start.value);
        res = C.updateHabitRule(y, rule, td);
        // jurnalele dinainte de noua dată de început nu se mai socotesc; le eliminăm ca să nu rămână orfane
        const logs = dd.habitLogs[y.id]; if (logs) Object.keys(logs).forEach(k => { if (k < y.startDate) delete logs[k]; });
      } else dd.habits.push(C.makeHabit({ name, categoryId: f.cat.value || null, startDate: f.start.value, suggestionKey: sugg ? sugg.key : null }, rule));
    });
    [...Object.values(f), ...dayBoxes, ...types].forEach(el => { el.dataset.init = el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : el.value; });
    m.close();
    toast(!x ? 'Obicei activat.' : res === 'versioned' ? 'Salvat. Noul program se aplică de azi; istoricul a rămas neschimbat.' : 'Obicei salvat.');
  });
  const m = openModal(x ? 'Editează obiceiul' : 'Obicei nou', form, { wide: true });
}

/* ---------------- PROGRES ---------------- */
function rangeOf() {
  const td = today(), p = App.ui.progress;
  if (p.kind === '7') return { from: C.addDays(td, -6), to: td, label: 'Ultimele 7 zile' };
  if (p.kind === '30') return { from: C.addDays(td, -29), to: td, label: 'Ultimele 30 de zile' };
  if (p.kind === 'year') { const y = p.year || Number(td.slice(0, 4)); return { from: y + '-01-01', to: y + '-12-31', label: 'Anul ' + y }; }
  const from = C.isISODate(p.from) ? p.from : C.addDays(td, -29), to = C.isISODate(p.to) ? p.to : td;
  return from <= to ? { from, to, label: 'Interval ales' } : { from: to, to: from, label: 'Interval ales' };
}
function viewProgress() {
  const d = D(), td = today(), p = App.ui.progress, rg = rangeOf();
  const setK = k => { p.kind = k; render(); };
  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Interval' }, [['7', '7 zile'], ['30', '30 de zile'], ['year', 'An'], ['custom', 'Interval ales']].map(([k, l]) =>
    h('button', { type: 'button', role: 'tab', 'aria-selected': String(p.kind === k), 'data-fk': 'pr-' + k, onclick: () => setK(k) }, l)));
  let extra = null;
  if (p.kind === 'year') {
    const ys = new Set([Number(td.slice(0, 4)), S().planningYear]);
    d.tasks.forEach(t => { if (t.completedDate) ys.add(Number(t.completedDate.slice(0, 4))); });
    extra = h('div', { style: 'max-width:200px;margin-bottom:16px' }, field('Anul', selectEl([...ys].sort().map(y => [String(y), String(y)]), String(p.year || td.slice(0, 4)), { id: 'pr-year', onchange: e => { p.year = Number(e.target.value); render(); } })));
  } else if (p.kind === 'custom') {
    const a = h('input', { type: 'date', id: 'pr-from', value: rg.from, onchange: e => { p.from = e.target.value; render(); } });
    const b = h('input', { type: 'date', id: 'pr-to', value: rg.to, onchange: e => { p.to = e.target.value; render(); } });
    extra = h('div', { class: 'fgrid', style: 'max-width:420px;margin-bottom:16px' }, field('De la', a), field('Până la', b));
  }
  const done = C.completedInRange(d, rg.from, rg.to);
  const estSum = done.reduce((s, t) => s + (t.estimateMin || 0), 0), noEst = done.filter(t => t.estimateMin == null).length;
  const activeGoals = d.goals.filter(g => !g.archived);
  const head = h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Progres'), h('p', { class: 'sub' }, rg.label + ': ' + C.fmtRange(rg.from, rg.to) + (rg.to >= td && rg.from <= td ? ' · ziua de azi e în desfășurare' : ''))));
  const kpis = h('div', { class: 'kpis' }, kpi('Sarcini finalizate', String(done.length), 'în interval'),
    kpi('Minute estimate aferente', C.fmtMinutes(estSum), 'estimate, nu timp efectiv lucrat' + (noEst ? ' · ' + noEst + ' fără estimare' : '')),
    kpi('Obiective active', String(activeGoals.length), activeGoals.filter(g => C.goalProgress(g).percent == null).length + ' fără progres setat'),
    kpi('Obiceiuri urmărite', String(d.habits.filter(x => !x.archived).length), 'fără scor general'));
  const noData = !d.tasks.length && !d.goals.length && !d.habits.length;
  if (noData) return h('div', {}, head, h('div', { class: 'empty' }, h('strong', {}, 'Încă nu există date de afișat.'), h('span', {}, 'Graficele se completează din sarcinile finalizate, etapele obiectivelor și evidența obiceiurilor. Nu afișez activitate fictivă.'),
    h('div', { class: 'row', style: 'justify-content:center' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => F.openQuickAdd(today()) }, '＋ Adaugă o sarcină'), h('a', { class: 'btn', href: '#/obiceiuri', onclick: navClick }, 'Alege obiceiuri'))));
  // Grafic sarcini finalizate
  const buckets = C.bucketize(rg.from, rg.to, S().weekStart);
  const vals = C.countByBuckets(buckets, done.map(t => t.completedDate));
  const unitTxt = buckets[0] && buckets[0].unit === 'week' ? 'pe săptămână' : buckets[0] && buckets[0].unit === 'month' ? 'pe lună' : 'pe zi';
  const chartCard = h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Sarcini finalizate ' + unitTxt), h('span', { class: 'hint' }, 'după data finalizării')),
    done.length ? barChart(buckets, vals) : h('div', { class: 'empty' }, 'Nicio sarcină finalizată în acest interval.', h('a', { class: 'btn', href: '#/azi', onclick: navClick }, 'Mergi la Astăzi')),
    done.length ? h('details', { class: 'alt' }, h('summary', {}, 'Vezi valorile ca text'), h('div', { class: 'table-scroll' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', {}, 'Perioadă'), h('th', {}, 'Sarcini finalizate'))),
      h('tbody', {}, buckets.map((b, i) => h('tr', {}, h('td', {}, b.from === b.to ? C.fmtLong(b.from) : C.fmtRange(b.from, b.to)), h('td', {}, String(vals[i])))))))) : null);
  // Calendar intensitate
  const act = C.activityByDay(d, rg.from, rg.to, td);
  const anyAct = Object.values(act).some(a => a.tasks + a.habits > 0);
  const heatCard = h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Calendarul activității'), h('span', { class: 'hint' }, 'intensitate = sarcini finalizate + obiceiuri îndeplinite în zi')),
    heatmap(rg.from, rg.to, act, td),
    h('div', { class: 'legend' }, 'Mai puțin', [0, 1, 2, 3, 4].map(l => h('i', { class: 'l' + l, style: 'background:var(--heat' + l + ')', 'aria-hidden': 'true' })), 'Mai mult · niveluri: 0, 1, 2–3, 4–5, 6+'),
    h('details', { class: 'alt' }, h('summary', {}, 'Vezi zilele cu activitate ca text'), anyAct ? h('div', { class: 'table-scroll' }, h('table', { class: 'data' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Data'), h('th', {}, 'Sarcini'), h('th', {}, 'Obiceiuri'))),
      h('tbody', {}, Object.keys(act).filter(k => act[k].tasks + act[k].habits > 0).map(k => h('tr', {}, h('td', {}, C.fmtLong(k)), h('td', {}, String(act[k].tasks)), h('td', {}, String(act[k].habits))))))) : h('p', { class: 'muted' }, 'Nicio activitate înregistrată în interval.')));
  // Obiective
  const goalCard = h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Obiective — stare curentă'), h('span', { class: 'hint' }, 'nu depinde de interval')),
    activeGoals.length ? activeGoals.map(g => { const gp = C.goalProgress(g), tc = C.goalTaskCounts(d, g.id);
      return h('div', { class: 'gbar' }, h('div', { class: 'gbar-top' }, h('a', { href: '#/obiective/' + encodeURIComponent(g.id), onclick: navClick }, g.title), h('span', {}, progressText(gp))),
        progressBar(gp, g.title), h('span', { class: 'small muted' }, 'Sarcini finalizate (total): ' + tc.done + ' din ' + tc.total + ' · în interval: ' + done.filter(t => t.goalId === g.id).length)); })
      : h('div', { class: 'empty' }, 'Nu ai obiective active.', h('a', { class: 'btn', href: '#/obiective', onclick: navClick }, 'Mergi la Obiective')));
  // Obiceiuri
  const hs = d.habits.filter(x => !x.archived || Object.keys(d.habitLogs[x.id] || {}).some(k => k >= rg.from && k <= rg.to));
  const habitCard = h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Consecvența obiceiurilor'), h('span', { class: 'hint' }, 'doar zile programate și încheiate')),
    hs.length ? h('div', { class: 'table-scroll' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', {}, 'Obicei'), h('th', {}, 'Îndeplinite / programate'), h('th', {}, 'Consecvență'), h('th', {}, 'Azi'))),
      h('tbody', {}, hs.map(x => { const st = C.habitStats(x, d.habitLogs[x.id], rg.from, rg.to, td);
        return h('tr', {}, h('td', {}, x.name + (x.archived ? ' (arhivat)' : '')), h('td', {}, st.scheduled ? st.met + ' / ' + st.scheduled : '—'),
          h('td', {}, st.rate == null ? h('span', {}, '— ', h('span', { class: 'small muted' }, '(nicio zi programată încheiată în interval)')) : Math.round(st.rate * 100) + '%'),
          h('td', {}, st.todayState === 'met' ? '✓ îndeplinit' : st.todayState === 'pending' ? 'în desfășurare' : '—')); }))))
      : h('div', { class: 'empty' }, 'Nu ai obiceiuri.', h('a', { class: 'btn', href: '#/obiceiuri', onclick: navClick }, 'Mergi la Obiceiuri')),
    h('p', { class: 'small muted', style: 'margin-top:8px' }, 'Ziua de azi nu intră în procent cât timp e în desfășurare. Zilele viitoare și cele neprogramate sunt excluse.'));
  return h('div', {}, head, tabs, extra, kpis, h('div', { class: 'grid-2' }, h('div', {}, chartCard, heatCard), h('div', {}, goalCard, habitCard)));
}
function tipFor(wrap) {
  let tip = wrap.querySelector('.chart-tip');
  if (!tip) { tip = h('div', { class: 'chart-tip', 'aria-hidden': 'true' }); tip.style.display = 'none'; wrap.append(tip); }
  return {
    show(el, text) { const wr = wrap.getBoundingClientRect(), r = el.getBoundingClientRect(); tip.textContent = text; tip.style.display = 'block';
      let x = r.left + r.width / 2 - wr.left; x = Math.max(60, Math.min(wr.width - 60, x)); tip.style.left = x + 'px'; tip.style.top = (r.top - wr.top - 6) + 'px'; },
    hide() { tip.style.display = 'none'; }
  };
}
function barChart(buckets, vals) {
  const W = 640, H = 230, pl = 34, pr = 8, pt = 14, pb = 30, n = buckets.length;
  const max = Math.max(1, ...vals);
  const step = max <= 5 ? 1 : max <= 10 ? 2 : Math.ceil(max / 5);
  const top = Math.ceil(max / step) * step;
  const y = v => pt + (H - pt - pb) * (1 - v / top);
  const cw = (W - pl - pr) / n;
  const wrap = h('div', { class: 'chart-wrap' });
  const tip = tipFor(wrap);
  const g = [];
  for (let v = 0; v <= top; v += step) g.push(sv('line', { class: 'gl', x1: pl, x2: W - pr, y1: y(v), y2: y(v) }), sv('text', { class: 'ax', x: pl - 6, y: y(v) + 4, 'text-anchor': 'end' }, String(v)));
  const every = Math.ceil(n / 8);
  buckets.forEach((b, i) => {
    const x = pl + i * cw, bw = Math.max(2, cw * 0.66), v = vals[i];
    const label = (b.from === b.to ? C.fmtLong(b.from) : C.fmtRange(b.from, b.to)) + ': ' + v + ' ' + (v === 1 ? 'sarcină finalizată' : 'sarcini finalizate');
    const grp = sv('g', { class: 'bk', tabindex: 0, role: 'img', 'aria-label': label,
      onmouseenter: e => tip.show(e.currentTarget.querySelector('.hit'), label), onmouseleave: () => tip.hide(), onfocus: e => tip.show(e.currentTarget.querySelector('.hit'), label), onblur: () => tip.hide(),
      onclick: e => tip.show(e.currentTarget.querySelector('.hit'), label) },
      sv('rect', { class: 'hit', x: x + 1, y: pt, width: Math.max(1, cw - 2), height: H - pt - pb, rx: 4 }),
      v ? sv('rect', { class: 'bar-r', x: x + (cw - bw) / 2, y: y(v), width: bw, height: y(0) - y(v), rx: 3 }) : null);
    g.push(grp);
    if (i % every === 0) g.push(sv('text', { class: 'ax', x: x + cw / 2, y: H - 10, 'text-anchor': 'middle', 'aria-hidden': 'true' }, b.label));
  });
  wrap.append(sv('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'group', 'aria-label': 'Grafic: sarcini finalizate. Folosește Tab pentru a parcurge valorile.' }, g));
  return wrap;
}
function heatmap(from, to, act, td) {
  const ws = S().weekStart, start = C.startOfWeek(from, ws);
  const weeks = Math.floor(C.diffDays(start, to) / 7) + 1;
  const cell = 13, gap = 3, left = 24, topP = 16;
  const W = left + weeks * (cell + gap), H = topP + 7 * (cell + gap);
  const wrap = h('div', { class: 'chart-wrap', style: 'max-width:' + Math.round(Math.max(W * (weeks > 20 ? 1.25 : 2.2), 200)) + 'px' });
  const tip = tipFor(wrap);
  const kids = [], cells = [];
  [0, 2, 4, 6].forEach(r => kids.push(sv('text', { class: 'ax', x: 0, y: topP + r * (cell + gap) + cell * 0.75, 'aria-hidden': 'true' }, C.WEEKDAYS_SHORT[(r + ws) % 7])));
  let lastM = '';
  for (let w = 0; w < weeks; w++) {
    for (let r = 0; r < 7; r++) {
      const date = C.addDays(start, w * 7 + r);
      if (date < from || date > to) continue;
      const m = date.slice(5, 7);
      if (m !== lastM && r === 0 || (w === 0 && r === 0)) { if (m !== lastM) kids.push(sv('text', { class: 'ax', x: left + w * (cell + gap), y: 11, 'aria-hidden': 'true' }, C.MONTHS_SHORT[Number(m) - 1])); lastM = m; }
      const a = act[date] || { tasks: 0, habits: 0 }, n = a.tasks + a.habits;
      const fut = date > td;
      const label = C.fmtLong(date) + ': ' + (fut ? 'zi viitoare' : n + ' activități (' + a.tasks + ' sarcini finalizate, ' + a.habits + ' obiceiuri îndeplinite)');
      const rc = sv('rect', { class: 'c l' + (fut ? 0 : C.heatLevel(n)), x: left + w * (cell + gap), y: topP + r * (cell + gap), width: cell, height: cell, tabindex: -1, role: 'img', 'aria-label': label, 'data-date': date,
        'fill-opacity': fut ? 0.35 : 1, onmouseenter: e => tip.show(e.currentTarget, label), onmouseleave: () => tip.hide(), onfocus: e => tip.show(e.currentTarget, label), onblur: () => tip.hide(), onclick: e => { e.currentTarget.focus(); } });
      cells.push(rc); kids.push(rc);
    }
  }
  // Navigare cu tastatura: un singur punct Tab, săgețile mută între zile.
  const focusIdx = Math.max(0, cells.findIndex(c => c.getAttribute('data-date') === C.minDate(td, to)));
  if (cells[focusIdx]) cells[focusIdx].setAttribute('tabindex', '0');
  const svg = sv('svg', { class: 'hm', viewBox: '0 0 ' + W + ' ' + H, role: 'group', 'aria-label': 'Calendarul activității. Folosește săgețile pentru a te deplasa între zile.' }, kids);
  svg.addEventListener('keydown', e => {
    const i = cells.indexOf(document.activeElement); if (i < 0) return;
    const delta = { ArrowRight: 7, ArrowLeft: -7, ArrowDown: 1, ArrowUp: -1, Home: -i, End: cells.length - 1 - i }[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    const cur = cells[i].getAttribute('data-date'), target = delta === -i ? cells[0] : delta === cells.length - 1 - i ? cells[cells.length - 1] : cells.find(c => c.getAttribute('data-date') === C.addDays(cur, delta));
    if (!target) return;
    cells.forEach(c => c.setAttribute('tabindex', '-1')); target.setAttribute('tabindex', '0'); target.focus();
  });
  wrap.append(svg);
  return wrap;
}

/* ---------------- SETĂRI ---------------- */
function viewSettings() {
  const s = S(), real = App.mode === 'real';
  const saveSet = (k, v) => commit(d => { d.settings[k] = v; });
  const name = h('input', { type: 'text', id: 'set-name', maxlength: 60, value: s.name, onchange: e => saveSet('name', e.target.value.trim()) });
  const year = h('input', { type: 'number', id: 'set-year', min: 1970, max: 2200, step: 1, inputmode: 'numeric', value: s.planningYear });
  year.addEventListener('change', () => { const v = Number(year.value); if (!Number.isInteger(v) || v < 1970 || v > 2200) return setErr(year, 'Introdu un an între 1970 și 2200.'); saveSet('planningYear', v); });
  const theme = selectEl([['light', 'Luminoasă (panou)'], ['dark', 'Închisă (antracit și portocaliu)']], s.theme, { id: 'set-theme', onchange: e => saveSet('theme', e.target.value) });
  const ws = selectEl([['1', 'Luni'], ['0', 'Duminică']], String(s.weekStart), { id: 'set-ws', onchange: e => saveSet('weekStart', Number(e.target.value)) });
  const tzList = ['Europe/Bucharest', 'Europe/Chisinau', 'Europe/London', 'Europe/Berlin', 'Europe/Rome', 'Europe/Madrid', 'America/New_York', 'UTC'];
  const tz = h('input', { type: 'text', id: 'set-tz', list: 'tz-list', value: s.timeZone, autocomplete: 'off' });
  tz.addEventListener('change', () => { const v = tz.value.trim(); if (!C.isValidTimeZone(v)) return setErr(tz, 'Fus orar necunoscut. Folosește un nume IANA, ex. Europe/Bucharest.'); saveSet('timeZone', v); toast('Fus orar: ' + v); });
  const general = h('section', { class: 'card' }, h('h2', { style: 'margin-bottom:12px' }, 'General'),
    h('div', { class: 'fgrid' }, field('Nume', name), field('An de planificare', year), field('Temă', theme), field('Săptămâna începe', ws),
      field('Fus orar', tz, { help: 'Ziua curentă se calculează în acest fus. Acum: ' + C.fmtLong(today()) + '.' }), h('datalist', { id: 'tz-list' }, tzList.map(z => h('option', { value: z }))),
      h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Limba'), h('p', { style: 'min-height:44px;display:flex;align-items:center' }, 'Română'))),
    h('p', { class: 'small muted', style: 'margin-top:10px' }, 'Modificările se salvează imediat.'));
  // Categorii
  const d = D();
  const used = id => d.tasks.some(t => t.categoryId === id) || d.goals.some(g => g.categoryId === id) || d.habits.some(x => x.categoryId === id);
  const catRows = s.categories.map((c, i) => {
    const nm = h('input', { type: 'text', maxlength: 40, value: c.name, 'aria-label': 'Numele categoriei ' + c.name, 'data-fk': 'cn-' + c.id });
    nm.addEventListener('change', () => { const v = nm.value.trim(); if (!v) { nm.value = c.name; return toast('Numele categoriei nu poate fi gol.'); } commit(dd => { dd.settings.categories[i].name = v; }); });
    const col = h('input', { type: 'color', value: c.color, 'aria-label': 'Culoarea categoriei ' + c.name, onchange: e => commit(dd => { dd.settings.categories[i].color = e.target.value; }) });
    const u = used(c.id);
    return h('li', { class: 'habit-today', style: 'grid-template-columns:auto minmax(0,1fr) auto' }, col, nm,
      h('button', { class: 'btn btn-icon btn-ghost btn-danger', type: 'button', 'aria-label': u ? 'Categoria ' + c.name + ' este folosită și nu poate fi ștearsă' : 'Șterge categoria ' + c.name,
        onclick: () => { if (used(c.id)) return toast('„' + c.name + '” este folosită de sarcini, obiective sau obiceiuri. Schimbă întâi categoria acelor elemente.');
          let saved; commit(dd => { saved = dd.settings.categories.splice(i, 1)[0]; }); undoToast('Categoria a fost ștearsă.', dd => dd.settings.categories.splice(i, 0, saved)); } }, '🗑'));
  });
  const newCat = guard(h('input', { type: 'text', id: 'cat-new', maxlength: 40, placeholder: 'Categorie nouă', 'aria-label': 'Numele categoriei noi' }));
  const cats = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Categorii'), h('span', { class: 'hint' }, 'Familie și Sănătate sunt incluse implicit')),
    h('ul', { class: 'tasks' }, catRows),
    h('form', { class: 'row', style: 'margin-top:10px', onsubmit: e => { e.preventDefault(); const v = newCat.value.trim(); if (!v) return setErr(newCat, 'Scrie un nume.'); newCat.dataset.init = newCat.value;
      commit(dd => dd.settings.categories.push({ id: C.uid('cat'), name: v, color: '#f28c38' })); } }, h('div', { style: 'flex:1;min-width:160px' }, newCat), h('button', { class: 'btn', type: 'submit' }, '＋ Adaugă')));
  // Ture
  const shRows = s.shiftTemplates.map((t, i) => {
    if (t.kind !== 'work') return h('li', { class: 'habit-today' }, h('span', {}, h('b', {}, t.name), h('span', { class: 'muted small' }, t.kind === 'off' ? ' · zi liberă' : ' · orele se aleg pe fiecare zi')), h('span'));
    const nm = h('input', { type: 'text', maxlength: 30, value: t.name, 'aria-label': 'Numele turei', 'data-fk': 'tn-' + t.id });
    const a = h('input', { type: 'time', value: t.start, 'aria-label': 'Început ' + t.name, 'data-fk': 'ta-' + t.id }), b = h('input', { type: 'time', value: t.end, 'aria-label': 'Sfârșit ' + t.name, 'data-fk': 'tb-' + t.id });
    const save = () => { if (!nm.value.trim() || !C.isTime(a.value) || !C.isTime(b.value)) return toast('Completează numele și ambele ore ale turei.'); commit(dd => Object.assign(dd.settings.shiftTemplates[i], { name: nm.value.trim(), start: a.value, end: b.value })); };
    [nm, a, b].forEach(x => x.addEventListener('change', save));
    const builtin = t.id === 'shift_morning' || t.id === 'shift_afternoon';
    return h('li', { class: 'habit-today', style: 'grid-template-columns:minmax(0,1fr) auto' }, h('div', { class: 'fgrid', style: 'grid-template-columns:minmax(0,1.3fr) 1fr 1fr' }, nm, a, b),
      builtin ? h('span', { class: 'small muted', style: 'width:44px;text-align:center' }, 'implicită') : h('button', { class: 'btn btn-icon btn-ghost btn-danger', type: 'button', 'aria-label': 'Șterge tura ' + t.name, onclick: () => commit(dd => dd.settings.shiftTemplates.splice(i, 1)) }, '🗑'));
  });
  const shifts = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Șabloane de ture'), h('span', { class: 'hint' }, 'Zilele deja planificate își păstrează orele')), h('ul', { class: 'tasks' }, shRows),
    h('button', { class: 'btn btn-sm', type: 'button', style: 'margin-top:10px', onclick: () => commit(dd => dd.settings.shiftTemplates.splice(dd.settings.shiftTemplates.findIndex(x => x.kind !== 'work'), 0, { id: C.uid('shift'), name: 'Tură nouă', kind: 'work', start: '08:00', end: '16:00' })) }, '＋ Adaugă o tură'));
  // Date și backup
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', id: 'imp-file', tabindex: -1, onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); } });
  const last = App.data.settings.lastExportAt;
  const dataCard = h('section', { class: 'card' }, h('h2', { style: 'margin-bottom:10px' }, 'Date, backup și transfer'),
    !real ? h('p', { class: 'warnbox', style: 'margin-bottom:10px' }, 'Ești în modul Demo. Exportul, importul și resetarea lucrează doar cu datele reale; ieși din Demo pentru a le folosi.') : null,
    h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'button', disabled: !real, onclick: exportJSON }, '⬇ Exportă tot (JSON, toate profilurile)'),
      h('button', { class: 'btn', type: 'button', disabled: !real, onclick: () => fileIn.click() }, '⬆ Importă JSON…'), fileIn,
      h('button', { class: 'btn', type: 'button', disabled: !real, onclick: exportCSV }, '⬇ Sarcini (CSV)'),
      h('button', { class: 'btn', type: 'button', onclick: () => { F.go('#/saptamana'); } }, '🖨 Imprimare săptămână')),
    h('p', { class: 'small', style: 'margin-top:10px' }, 'Ultimul export inițiat: ', h('b', {}, last ? C.fmtDateTime(last, s.timeZone) : 'niciunul'),
      h('span', { class: 'muted' }, ' — aplicația știe doar că descărcarea a pornit, nu poate verifica dacă fișierul a fost păstrat. Verifică în dosarul Descărcări.')),
    h('details', { class: 'alt', open: true }, h('summary', {}, 'Unde sunt salvate datele?'),
      h('ul', { class: 'small', style: 'margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px' },
        h('li', {}, 'Datele sunt salvate în stocarea locală a acestui browser, pentru exact acest mod de deschidere a fișierului (ex. Safari cu fișierul din Descărcări). Nu sunt în fișierul HTML.'),
        h('li', {}, 'Mutarea, copierea sau redenumirea fișierului HTML ori deschiderea lui în alt browser NU mută datele — vei vedea o aplicație goală.'),
        h('li', {}, 'Ștergerea datelor de navigare/site-uri din browser poate șterge și datele aplicației. Navigarea privată nu le păstrează.'),
        h('li', {}, 'Nu există sincronizare automată între iPhone și Mac. Pentru transfer: Exportă JSON aici → trimite fișierul pe celălalt dispozitiv → deschide aplicația acolo → Importă JSON.'),
        h('li', {}, 'Starea actuală: ' + (App.storage.state === 'ok' ? 'salvare locală activă.' : App.storage.state === 'temporary' ? 'mod temporar (browserul nu permite salvarea).' : App.storage.state === 'recovery' ? 'salvare oprită până la recuperare.' : 'ultima salvare a eșuat.')))));
  const resetCard = h('section', { class: 'card' }, h('h2', { style: 'margin-bottom:8px' }, 'Resetare'),
    h('p', { class: 'muted small', style: 'margin-bottom:10px' }, 'Șterge toate datele reale din acest browser și revine la starea de prima pornire. Nu se execută niciodată automat.'),
    h('button', { class: 'btn btn-danger', type: 'button', disabled: !real, onclick: openReset }, 'Resetează datele…'));
  const demoCard = h('section', { class: 'card' }, h('h2', { style: 'margin-bottom:8px' }, 'Mod Demo'),
    h('p', { class: 'muted small', style: 'margin-bottom:10px' }, 'Arată aplicația cu date fictive, generate doar în memorie. Intrarea și ieșirea nu modifică datele reale, iar exportul real nu include nimic din Demo.'),
    real ? h('button', { class: 'btn', type: 'button', onclick: enterDemo }, 'Deschide Demo') : h('button', { class: 'btn btn-primary', type: 'button', onclick: exitDemo }, 'Ieși din Demo'));
  return h('div', {}, h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Setări'), h('p', { class: 'sub' }, 'Familia Pop — Planul meu · schema de date v' + C.ROOT_SCHEMA + ' · profiluri locale, fără parolă'))),
    h('div', { class: 'grid-2' }, h('div', {}, profilesCard(), general, cats, shifts), h('div', {}, F.syncCard ? F.syncCard() : null, dataCard, demoCard, resetCard)));
}

function profilesCard() {
  if (App.mode !== 'real') return null;
  const R = App.root;
  const rows = R.profiles.map(p => {
    const sp = R.spaces[p.id], isAct = p.id === F.activePid();
    const nm = h('input', { type: 'text', maxlength: 40, value: sp.settings.name, 'aria-label': 'Numele profilului ' + sp.settings.name, 'data-fk': 'pn-' + p.id });
    nm.addEventListener('change', () => { const v = nm.value.trim(); if (!v) { nm.value = sp.settings.name; return toast('Numele profilului nu poate fi gol.'); } sp.settings.name = v; F.persist(); render(); });
    const col = h('input', { type: 'color', value: p.color, 'aria-label': 'Culoarea profilului ' + sp.settings.name, onchange: e => { p.color = e.target.value; F.persist(); render(); } });
    return h('li', { class: 'habit-today', style: 'grid-template-columns:auto minmax(0,1fr) auto' }, col, nm,
      isAct ? h('span', { class: 'chip acc' }, 'activ') : h('div', { class: 'row', style: 'gap:4px' },
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => F.switchTo(p.id) }, 'Deschide'),
        h('button', { class: 'btn btn-icon btn-ghost btn-danger', type: 'button', 'aria-label': 'Șterge profilul ' + sp.settings.name, onclick: async () => {
          if (!(await confirmDialog('Ștergi profilul „' + sp.settings.name + '”?', 'Se șterg obiectivele, obiceiurile, sarcinile personale, turele și revizuirile acestui profil. Sarcinile comune create de el rămân comune. Exportă întâi un backup dacă ai nevoie de ele.', 'Șterge profilul', true))) return;
          C.deleteProfile(R, p.id); if (F.onProfileDeleted) F.onProfileDeleted(p.id); F.persist(); render(); toast('Profil șters.');
        } }, '🗑')));
  });
  const newIn = guard(h('input', { type: 'text', id: 'prof-new', maxlength: 40, placeholder: 'Nume profil nou (ex. Medeea)', 'aria-label': 'Numele profilului nou' }));
  const share = h('input', { type: 'checkbox', id: 'set-share', checked: !!S().shareByDefault, onchange: e => commit(d => { d.settings.shareByDefault = e.target.checked; }) });
  return h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Profiluri'), h('span', { class: 'hint' }, 'fără parolă · pe acest browser')),
    h('ul', { class: 'tasks' }, rows),
    h('form', { class: 'row', style: 'margin-top:10px', onsubmit: e => { e.preventDefault(); const v = newIn.value.trim(); if (!v) return setErr(newIn, 'Scrie un nume.'); newIn.dataset.init = newIn.value; C.addProfile(R, v); F.persist(); render(); toast('Profil adăugat: ' + v + '.'); } },
      h('div', { style: 'flex:1;min-width:160px' }, newIn), h('button', { class: 'btn', type: 'submit' }, '＋ Adaugă profil')),
    h('label', { class: 'check-line', for: 'set-share', style: 'margin-top:8px' }, share, 'Sarcinile noi ale profilului ' + S().name + ' sunt comune implicit'),
    h('p', { class: 'small muted', style: 'margin-top:6px' }, 'Fiecare profil are propriile obiective, obiceiuri, ture, priorități și revizuiri. Sarcinile marcate „👥 Comun” apar la toate profilurile, în Panou, Astăzi și Săptămâna; o sarcină comună finalizată apare finalizată la toți. Profilurile nu sunt conturi securizate: oricine folosește acest browser le poate deschide. Pentru laptop + telefoane, leagă fiecare profil de contul lui în cardul „Sincronizare”.'));
}

/* ---------------- Export / import ---------------- */
function exportJSON() {
  if (App.mode !== 'real') return toast('Ieși din Demo ca să exporți datele reale.');
  const ts = new Date().toISOString();
  Object.values(App.root.spaces).forEach(sp => { sp.settings.lastExportAt = ts; });
  const payload = C.buildExport(C.serializeRoot(App.root), ts);
  download('familia-pop-backup_' + stamp() + '.json', JSON.stringify(payload, null, 2), 'application/json');
  F.persist(); render();
  toast('Descărcarea backupului a fost inițiată. Verifică fișierul în Descărcări.');
}
function exportCSV() {
  if (App.mode !== 'real') return toast('Ieși din Demo ca să exporți datele reale.');
  download('familia-pop-sarcini_' + stamp() + '.csv', C.tasksToCSV(App.data, F.profileName), 'text/csv;charset=utf-8');
  toast('Descărcarea CSV a fost inițiată.');
}
function importFile(file) {
  if (file.size > 20 * 1024 * 1024) return showImportErrors(['Fișierul este prea mare (peste 20 MB) pentru un backup al acestei aplicații.']);
  const rd = new FileReader();
  rd.onerror = () => showImportErrors(['Fișierul nu a putut fi citit. Încearcă din nou sau alege alt fișier.']);
  rd.onload = () => {
    let obj; try { obj = JSON.parse(String(rd.result).replace(/^\uFEFF/, '')); } catch (e) { return showImportErrors(['Fișierul nu este JSON valid.']); }
    const r = C.validateData(obj);
    if (!r.ok) return showImportErrors(r.errors);
    showImportSummary(r, file.name, obj.exportedAt);
  };
  rd.readAsText(file, 'utf-8');
}
function showImportErrors(errs) {
  const body = h('div', { class: 'stack' }, h('p', { class: 'warnbox' }, 'Importul a fost oprit. Datele tale curente NU au fost modificate.'),
    h('ul', { class: 'small', style: 'margin:0;padding-left:18px;max-height:40vh;overflow:auto' }, errs.map(e => h('li', {}, e))),
    h('p', { class: 'small muted' }, 'Alege un fișier exportat din această aplicație (Setări → Exportă tot).'),
    actions(h('button', { class: 'btn btn-primary', type: 'button', autofocus: true, onclick: () => m.close() }, 'Am înțeles')));
  const m = openModal('Fișier invalid', body);
}
function showImportSummary(r, fname, exportedAt) {
  const s = r.summary;
  syncSharedNow();
  const cur = C.summarizeRoot(App.root);
  let backupNote = h('p', { class: 'small muted', role: 'status' }, 'Recomandat: descarcă întâi un backup al datelor curente.');
  const confirmBox = h('input', { type: 'checkbox', id: 'imp-ok' });
  const go = h('button', { class: 'btn btn-danger', type: 'button', disabled: true }, 'Înlocuiește datele curente');
  confirmBox.addEventListener('change', () => { go.disabled = !confirmBox.checked; });
  const rowsFor = (sum, label) => sum.profiles.map(p => h('tr', {}, h('td', {}, label + p.name), h('td', {}, String(p.tasks)), h('td', {}, String(p.goals)), h('td', {}, String(p.habits)), h('td', {}, String(p.days)), h('td', {}, String(p.reviews))))
    .concat([h('tr', {}, h('td', {}, label + '👥 sarcini comune'), h('td', {}, String(sum.shared)), h('td'), h('td'), h('td'), h('td'))]);
  const body = h('div', { class: 'stack' },
    h('p', {}, 'Fișier: ', h('b', {}, fname), exportedAt && typeof exportedAt === 'string' ? ' · exportat ' + C.fmtDateTime(exportedAt, S().timeZone) : ''),
    r.migrated ? h('p', { class: 'small muted' }, 'Fișier din versiunea cu un singur profil: datele lui intră în profilul Dănuț; profilul Alexandra pornește gol.') : null,
    h('div', { class: 'table-scroll' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', {}, 'Profil'), h('th', {}, 'Sarcini personale'), h('th', {}, 'Obiective'), h('th', {}, 'Obiceiuri'), h('th', {}, 'Zile'), h('th', {}, 'Revizuiri'))),
      h('tbody', {}, h('tr', {}, h('th', { colspan: 6 }, 'În fișier')), rowsFor(s, ''), h('tr', {}, h('th', { colspan: 6 }, 'Acum în aplicație')), rowsFor(cur, '')))),
    h('p', { class: 'warnbox' }, 'Importul ÎNLOCUIEȘTE toate datele din acest browser (nu le combină).'),
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => { exportJSON(); backupNote.textContent = 'Descărcarea backupului curent a fost inițiată la ' + new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit' }).format(new Date()) + '. Verifică în Descărcări că fișierul există înainte să continui.'; } }, '⬇ Descarcă backup al datelor curente')),
    backupNote,
    h('label', { class: 'check-line', for: 'imp-ok' }, confirmBox, 'Confirm înlocuirea datelor curente cu cele din fișier'),
    actions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'), go));
  go.addEventListener('click', () => {
    if (App.storage.state === 'recovery' && App.storage.recovery) Store.keepCorrupt(App.storage.recovery.raw);
    F.setRoot(r.root);
    if (F.onDataReplaced) F.onDataReplaced('import');
    if (App.storage.state === 'recovery') { App.storage.state = 'ok'; App.storage.recovery = null; }
    F.persist(); m.close(); render();
    toast(App.storage.state === 'ok' ? 'Datele au fost importate și salvate.' : 'Datele au fost importate, dar NU au putut fi salvate în browser. Vezi mesajul de sus.');
  });
  const m = openModal('Rezumatul importului', body, { wide: true });
}
function syncSharedNow() { if (App.root) C.syncShared(App.root); }
function openReset() {
  const box = h('input', { type: 'checkbox', id: 'rs-ok' });
  const btn = h('button', { class: 'btn btn-danger', type: 'button', disabled: true }, 'Șterge toate datele');
  box.addEventListener('change', () => { btn.disabled = !box.checked; });
  btn.addEventListener('click', () => { F.setRoot(C.createRoot()); if (F.onDataReplaced) F.onDataReplaced('reset'); F.persist(); m.close(); App.ui.selDate = null; App.ui.weekAnchor = null; F.go('#/azi'); render(); toast('Datele au fost resetate.'); });
  const body = h('div', { class: 'stack' }, h('p', {}, 'Se vor șterge, pentru TOATE profilurile (' + App.root.profiles.map(p => F.profileName(p.id)).join(', ') + '), sarcinile, sarcinile comune, obiectivele, obiceiurile, istoricul, revizuirile și setările din acest browser. Acțiunea nu poate fi anulată. Datele din cloud (Supabase) nu se șterg; acest dispozitiv se deconectează de la sincronizare.'),
    h('button', { class: 'btn btn-primary', type: 'button', style: 'align-self:flex-start', onclick: exportJSON }, '⬇ Exportă întâi un backup'),
    h('label', { class: 'check-line', for: 'rs-ok' }, box, 'Înțeleg că datele vor fi șterse definitiv'), actions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'), btn));
  const m = openModal('Resetare completă', body);
}

/* ---------------- Demo ---------------- */
function enterDemo() {
  if (App.mode === 'demo') return;
  App.demo = C.makeDemoData(C.todayIn(App.data.settings.timeZone), App.data.settings);
  App.mode = 'demo'; App.ui.selDate = null; App.ui.weekAnchor = null;
  F.closeAllModals(); render(); toast('Mod Demo pornit. Datele reale sunt neatinse.');
}
function exitDemo() {
  App.mode = 'real'; App.demo = null; App.ui.selDate = null; App.ui.weekAnchor = null;
  if (App.ui.route === 'obiective' && App.ui.param) { F.go('#/obiective'); }
  F.closeAllModals(); render(); toast('Ai revenit la datele tale reale.');
}

/* ---------------- Recuperare date locale corupte ---------------- */
function openRecovery() {
  const rec = App.storage.recovery; if (!rec) return;
  const body = h('div', { class: 'stack' },
    h('p', {}, 'Datele salvate în acest browser nu trec verificarea și nu au fost suprascrise. Motive:'),
    h('ul', { class: 'small', style: 'margin:0;padding-left:18px;max-height:30vh;overflow:auto' }, rec.errors.map(e => h('li', {}, e))),
    h('p', { class: 'small muted' }, 'Variante: descarcă datele brute (pentru a le păstra sau repara), importă un backup JSON bun, sau începe cu date noi (o copie a datelor nereușite rămâne în browser).'),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { download('familia-pop-date-brute_' + stamp() + '.json', rec.raw, 'application/json'); toast('Descărcarea datelor brute a fost inițiată.'); } }, '⬇ Descarcă datele brute'),
      h('button', { class: 'btn', type: 'button', onclick: () => { m.close(); F.go('#/setari'); setTimeout(() => { const f = $('#imp-file'); if (f) f.click(); }, 50); } }, '⬆ Importă un backup'),
      h('button', { class: 'btn btn-danger', type: 'button', onclick: async () => {
        if (!(await confirmDialog('Începi cu date noi?', 'Datele care nu pot fi citite vor fi copiate într-o cheie separată a browserului (dacă există spațiu), apoi aplicația pornește goală și salvarea se reactivează.', 'Începe cu date noi', true))) return;
        const kept = Store.keepCorrupt(rec.raw);
        F.setRoot(C.createRoot()); App.storage.state = 'ok'; App.storage.recovery = null; F.persist(); m.close(); render();
        toast(kept ? 'Pornit cu date noi. Copia datelor vechi a rămas în browser.' : 'Pornit cu date noi. Copia datelor vechi NU a putut fi păstrată — folosește descărcarea brută dacă ai nevoie de ea.');
      } }, 'Începe cu date noi')));
  const m = openModal('Recuperarea datelor', body, { wide: true });
}

/* ---------------- Pornire ---------------- */
Object.assign(F, { enterDemo, exitDemo, exportJSON, openRecovery, viewHabits, viewProgress, viewSettings });
function init() {
  const ok = Store.probe();
  if (!ok) { F.setRoot(C.createRoot()); App.storage.state = 'temporary'; }
  else {
    const r = Store.load();
    if (r.status === 'ok') {
      F.setRoot(r.root);
      let changed = r.migrated;
      Object.values(App.root.spaces).forEach(sp => { if ((sp.settings.designVersion || 1) < 2) { sp.settings.theme = 'light'; sp.settings.designVersion = 2; changed = true; } });
      if (changed) F.persist();
      if (r.migrated) setTimeout(() => toast('Am adăugat profilul Alexandra. Datele tale sunt în profilul Dănuț; copia veche rămâne neatinsă în browser.', { timeout: 9000 }), 300);
    }
    else if (r.status === 'empty') { F.setRoot(C.createRoot()); F.persist(); }
    else if (r.status === 'corrupt') { F.setRoot(C.createRoot()); App.storage.state = 'recovery'; App.storage.recovery = { raw: r.raw, errors: r.errors }; }
    else { F.setRoot(C.createRoot()); App.storage.state = 'temporary'; }
  }
  const p = (location.hash || '').replace(/^#\/?/, '').split('/');
  App.ui.route = ['panou', 'azi', 'saptamana', 'obiective', 'obiceiuri', 'progres', 'setari'].includes(p[0]) ? p[0] : 'panou';
  App.ui.param = p[1] ? decodeURIComponent(p[1]) : null;
  if (!location.hash) F.safeReplace('#/panou');
  render();
  if (App.storage.state === 'recovery') openRecovery();
  const add = () => { const r = App.ui.route; F.openQuickAdd(r === 'azi' ? (App.ui.selDate || today()) : r === 'panou' ? today() : undefined); };
  $('#side-add').addEventListener('click', add);
  $('#fab').addEventListener('click', add);
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    const tg = e.target; if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); add(); }
  });
  // Ziua curentă se schimbă la miezul nopții (în fusul configurat).
  let lastDay = today();
  setInterval(() => { const t = today(); if (t !== lastDay) { lastDay = t; if (!document.querySelector('dialog[open]')) render(); } }, 30000);
  // Alt tab a modificat datele: nu suprascriem tăcut.
  window.addEventListener('storage', e => { if (e.key === Store.KEY && App.mode === 'real') toast('Datele au fost modificate în alt tab. Reîncarcă pagina pentru a le vedea; altfel următoarea salvare de aici le înlocuiește.', { timeout: 12000 }); });
}
F.init = init; // pornește după ce toate modulele sunt încărcate (vezi 05-dashboard.js)
})();
