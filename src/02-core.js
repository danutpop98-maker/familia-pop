/* =====================================================================
   NUCLEU (fără DOM): model de date, date calendaristice, operații,
   calcule, validare import, CSV, date demo. Testabil separat.
   ===================================================================== */
(function (root) {
'use strict';

const SCHEMA_VERSION = 1;
const APP_ID = 'familia-pop';

const STATUS = { todo: 'De făcut', doing: 'În lucru', done: 'Finalizat', cancelled: 'Anulat' };
const PRIORITY = { high: 'Ridicată', medium: 'Medie', low: 'Scăzută' };
const GOAL_STATUS = { draft: 'Schiță', active: 'Activ', paused: 'În pauză', done: 'Atins' };
const MONTHS = ['ianuarie','februarie','martie','aprilie','mai','iunie','iulie','august','septembrie','octombrie','noiembrie','decembrie'];
const MONTHS_SHORT = ['ian','feb','mar','apr','mai','iun','iul','aug','sep','oct','nov','dec'];
const WEEKDAYS = ['duminică','luni','marți','miercuri','joi','vineri','sâmbătă'];
const WEEKDAYS_SHORT = ['Du','Lu','Ma','Mi','Jo','Vi','Sâ'];

/* ---------------- Date calendaristice (YYYY-MM-DD, fără oră) ---------------- */
const pad2 = n => String(n).padStart(2, '0');
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function isISODate(s) {
  if (typeof s !== 'string') return false;
  const m = ISO_RE.exec(s); if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}
function isTime(s) { return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
function toUTC(iso) { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); }
function fromUTC(ms) { const t = new Date(ms); return String(t.getUTCFullYear()).padStart(4, '0') + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate()); }
// Aritmetica se face în UTC pe date fără oră: ora de vară nu poate muta ziua.
function addDays(iso, n) { return fromUTC(toUTC(iso) + n * 86400000); }
function diffDays(a, b) { return Math.round((toUTC(b) - toUTC(a)) / 86400000); }
function weekday(iso) { return new Date(toUTC(iso)).getUTCDay(); }           // 0=duminică
function isoWeekday(iso) { const w = weekday(iso); return w === 0 ? 7 : w; }   // 1=luni..7=duminică
function startOfWeek(iso, weekStart) { const ws = weekStart === 0 ? 0 : 1; return addDays(iso, -((weekday(iso) - ws + 7) % 7)); }
function weekDates(iso, weekStart) { const s = startOfWeek(iso, weekStart); return [0,1,2,3,4,5,6].map(i => addDays(s, i)); }
function eachDay(from, to, fn) { let d = from, g = 0; while (d <= to && g++ < 40000) { fn(d); d = addDays(d, 1); } }
function minDate(a, b) { return a < b ? a : b; }
function maxDate(a, b) { return a > b ? a : b; }
function isValidTimeZone(tz) { if (typeof tz !== 'string' || !tz) return false; try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch (e) { return false; } }
// Ziua locală în fusul configurat, din ceasul real (nu tăiem un timestamp UTC).
function todayIn(tz, now) {
  now = now || new Date();
  try {
    const p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).forEach(x => { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  } catch (e) { return now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate()); }
}
function hourIn(tz, now) {
  now = now || new Date();
  try { const h = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).find(x => x.type === 'hour'); return +h.value % 24; }
  catch (e) { return now.getHours(); }
}
function fmtLong(iso) { const [y, m, d] = iso.split('-').map(Number); return WEEKDAYS[weekday(iso)] + ', ' + d + ' ' + MONTHS[m - 1] + ' ' + y; }
function fmtShort(iso, refYear) { const [y, m, d] = iso.split('-').map(Number); return d + ' ' + MONTHS_SHORT[m - 1] + (refYear && refYear !== y ? ' ' + y : ''); }
function fmtRange(a, b) {
  const [ya, ma, da] = a.split('-').map(Number), [yb, mb, db] = b.split('-').map(Number);
  if (ya === yb && ma === mb) return da + '–' + db + ' ' + MONTHS[mb - 1] + ' ' + yb;
  if (ya === yb) return da + ' ' + MONTHS_SHORT[ma - 1] + ' – ' + db + ' ' + MONTHS_SHORT[mb - 1] + ' ' + yb;
  return da + ' ' + MONTHS_SHORT[ma - 1] + ' ' + ya + ' – ' + db + ' ' + MONTHS_SHORT[mb - 1] + ' ' + yb;
}
function fmtDateTime(ts, tz) {
  try { return new Intl.DateTimeFormat('ro-RO', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts)); }
  catch (e) { return new Date(ts).toLocaleString(); }
}
function fmtMinutes(min) { if (min == null) return '—'; const h = Math.floor(min / 60), m = min % 60; return h ? (h + ' h' + (m ? ' ' + m + ' min' : '')) : (m + ' min'); }

/* ---------------- Model ---------------- */
let uidCounter = 0;
function uid(prefix) {
  let r = '';
  try { if (root.crypto && typeof root.crypto.randomUUID === 'function') r = root.crypto.randomUUID().replace(/-/g, '').slice(0, 16); } catch (e) { r = ''; }
  if (!r) r = Date.now().toString(36) + (uidCounter++).toString(36) + Math.random().toString(36).slice(2, 9);
  return prefix + '_' + r;
}
function defaultCategories() {
  return [['cat_studii','Studii','#f59e0b'],['cat_casa','Casă','#60a5fa'],['cat_agricol','Agricol','#84cc16'],['cat_job','Job','#a78bfa'],
          ['cat_venit','Venit suplimentar','#2dd4bf'],['cat_familie','Familie','#f472b6'],['cat_sanatate','Sănătate','#34d399'],['cat_personal','Personal','#94a3b8']]
    .map(([id, name, color]) => ({ id, name, color }));
}
function defaultShiftTemplates() {
  return [
    { id: 'shift_morning', name: 'Dimineață', kind: 'work', start: '09:00', end: '17:30' },
    { id: 'shift_afternoon', name: 'După-amiază', kind: 'work', start: '13:30', end: '22:00' },
    { id: 'shift_off', name: 'Liber', kind: 'off', start: null, end: null },
    { id: 'shift_custom', name: 'Personalizat', kind: 'custom', start: null, end: null }
  ];
}
function createEmptyData(nowTs) {
  return {
    app: APP_ID, schemaVersion: SCHEMA_VERSION, createdAt: new Date(nowTs || Date.now()).toISOString(),
    settings: { name: 'Dănuț', language: 'ro', weekStart: 1, timeZone: 'Europe/Bucharest', planningYear: 2027, theme: 'light', designVersion: 2,
      categories: defaultCategories(), shiftTemplates: defaultShiftTemplates(), lastExportAt: null, starterGoalsAdded: false, dismissedSuggestions: [] },
    tasks: [], goals: [], habits: [], habitLogs: {}, days: {}, reviews: {}
  };
}
function nowISO() { return new Date().toISOString(); }
function makeTask(fields) {
  const t = nowISO();
  return Object.assign({ id: uid('t'), title: '', categoryId: null, goalId: null, plannedDate: null, dueDate: null, priority: 'medium',
    estimateMin: null, notes: '', status: 'todo', completedDate: null, ownerId: null, shared: false, createdAt: t, updatedAt: t }, fields || {});
}
function makeGoal(fields) {
  const t = nowISO();
  return Object.assign({ id: uid('g'), title: '', categoryId: null, description: '', reason: '', period: '', startDate: null, dueDate: null,
    status: 'draft', archived: false, manualProgress: null, milestones: [], createdAt: t, updatedAt: t }, fields || {});
}
function makeMilestone(title) { return { id: uid('m'), title: title, done: false, doneDate: null }; }
function makeHabit(fields, rule) {
  const t = nowISO();
  const h = Object.assign({ id: uid('h'), name: '', categoryId: null, startDate: null, archived: false, suggestionKey: null, versions: [], createdAt: t, updatedAt: t }, fields || {});
  h.versions = [Object.assign({ from: h.startDate }, normalizeRule(rule))];
  return h;
}
function normalizeRule(r) {
  r = r || {};
  const days = Array.from(new Set((r.days || []).map(Number).filter(n => n >= 1 && n <= 7))).sort((a, b) => a - b);
  const type = r.type === 'quantity' ? 'quantity' : 'check';
  return { days, type, unit: type === 'quantity' ? String(r.unit || '').trim() : '', target: type === 'quantity' ? Number(r.target) : 1 };
}

/* ---------------- Operații pe sarcini ---------------- */
const isOpen = t => t.status === 'todo' || t.status === 'doing';
function isOverdue(t, today) { return !!t.dueDate && t.dueDate < today && isOpen(t); }
function needsReplan(t, today) { return !!t.plannedDate && t.plannedDate < today && isOpen(t); }
function findTask(data, id) { return data.tasks.find(t => t.id === id) || null; }
function setTaskStatus(data, id, status, today) {
  const t = findTask(data, id); if (!t || !STATUS[status]) return false;
  t.status = status;
  if (status === 'done') { if (!t.completedDate) t.completedDate = today; }
  else t.completedDate = null;
  t.updatedAt = nowISO();
  return true;
}
function removeFromPriorities(data, taskId, exceptDate) {
  Object.keys(data.days).forEach(d => {
    if (d === exceptDate) return;
    const day = data.days[d];
    if (day.priorities && day.priorities.includes(taskId)) { day.priorities = day.priorities.filter(x => x !== taskId); cleanDay(data, d); }
  });
}
// Mută doar data planificată; termenul-limită rămâne neschimbat.
function moveTask(data, id, newDate) {
  const t = findTask(data, id); if (!t) return false;
  t.plannedDate = newDate || null;
  t.updatedAt = nowISO();
  removeFromPriorities(data, id, t.plannedDate);
  return true;
}
function duplicateTask(data, id) {
  const t = findTask(data, id); if (!t) return null;
  const c = makeTask(Object.assign({}, t, { id: uid('t'), status: 'todo', completedDate: null, createdAt: nowISO(), updatedAt: nowISO() }));
  data.tasks.splice(data.tasks.indexOf(t) + 1, 0, c);
  return c;
}
function deleteTask(data, id) {
  const i = data.tasks.findIndex(t => t.id === id); if (i < 0) return null;
  const task = data.tasks[i];
  const pri = [];
  Object.keys(data.days).forEach(d => { const p = data.days[d].priorities || []; const k = p.indexOf(id); if (k >= 0) pri.push({ date: d, index: k }); });
  data.tasks.splice(i, 1);
  removeFromPriorities(data, id, null);
  return { task, index: i, pri };
}
function restoreTask(data, info) {
  if (!info || findTask(data, info.task.id)) return;
  if (info.task.goalId && !info.task.shared && !data.goals.some(g => g.id === info.task.goalId)) info.task.goalId = null;
  data.tasks.splice(Math.min(info.index, data.tasks.length), 0, info.task);
  info.pri.forEach(p => { const day = ensureDay(data, p.date); if (!day.priorities.includes(info.task.id) && day.priorities.length < 3) day.priorities.splice(p.index, 0, info.task.id); });
}
function ensureDay(data, date) {
  if (!data.days[date]) data.days[date] = { shift: null, priorities: [], availableMin: null };
  return data.days[date];
}
function cleanDay(data, date) {
  const d = data.days[date];
  if (d && !d.shift && (!d.priorities || !d.priorities.length) && d.availableMin == null) delete data.days[date];
}
function getDay(data, date) { return data.days[date] || { shift: null, priorities: [], availableMin: null }; }
function togglePriority(data, date, taskId) {
  const t = findTask(data, taskId);
  if (!t) return { ok: false, reason: 'Sarcina nu există.' };
  const day = ensureDay(data, date);
  if (day.priorities.includes(taskId)) { day.priorities = day.priorities.filter(x => x !== taskId); cleanDay(data, date); return { ok: true, on: false }; }
  if (t.plannedDate !== date) return { ok: false, reason: 'Doar sarcinile planificate în această zi pot fi priorități.' };
  if (day.priorities.length >= 3) return { ok: false, reason: 'Ai deja 3 priorități pentru această zi. Scoate una înainte să alegi alta.' };
  day.priorities.push(taskId);
  return { ok: true, on: true };
}
function setShift(data, date, tpl, start, end) {
  const day = ensureDay(data, date);
  day.shift = tpl ? { templateId: tpl.id, name: tpl.name, kind: tpl.kind, start: tpl.kind === 'work' ? tpl.start : (start || null), end: tpl.kind === 'work' ? tpl.end : (end || null) } : null;
  cleanDay(data, date);
}
function setAvailable(data, date, minutes) { const day = ensureDay(data, date); day.availableMin = minutes; cleanDay(data, date); }
function dayEstimate(data, date) {
  const ts = data.tasks.filter(t => t.plannedDate === date && t.status !== 'cancelled');
  const sum = arr => arr.reduce((s, t) => s + (t.estimateMin || 0), 0);
  const open = ts.filter(isOpen);
  return { total: sum(ts), open: sum(open), count: ts.length, openCount: open.length, missing: open.filter(t => t.estimateMin == null).length };
}

/* ---------------- Obiective ---------------- */
function goalProgress(g) {
  const ms = g.milestones || [];
  if (ms.length) { const done = ms.filter(m => m.done).length; return { method: 'milestones', done, total: ms.length, percent: Math.round(done * 100 / ms.length) }; }
  if (typeof g.manualProgress === 'number') return { method: 'manual', percent: g.manualProgress };
  return { method: 'none', percent: null };
}
function goalTaskCounts(data, gid) {
  const ts = data.tasks.filter(t => t.goalId === gid);
  return { total: ts.filter(t => t.status !== 'cancelled').length, done: ts.filter(t => t.status === 'done').length };
}
function deleteGoal(data, id) {
  const i = data.goals.findIndex(g => g.id === id); if (i < 0) return null;
  const goal = data.goals[i];
  const linked = data.tasks.filter(t => t.goalId === id).map(t => t.id);
  data.tasks.forEach(t => { if (t.goalId === id) t.goalId = null; });
  data.goals.splice(i, 1);
  return { goal, index: i, linked };
}
function restoreGoal(data, info) {
  if (!info || data.goals.some(g => g.id === info.goal.id)) return;
  data.goals.splice(Math.min(info.index, data.goals.length), 0, info.goal);
  info.linked.forEach(tid => { const t = findTask(data, tid); if (t && !t.goalId) t.goalId = info.goal.id; });
}
const STARTER_GOALS = [
  { title: 'Finalizez studiile și licența în 2027', categoryId: 'cat_studii', period: '2027',
    milestones: ['Clarific examenele rămase', 'Aleg tema și coordonatorul', 'Redactez lucrarea', 'Pregătesc susținerea', 'Susțin examenul'] },
  { title: 'Clarific bugetul și etapele mutării în 2028', categoryId: 'cat_casa', period: '2028',
    milestones: ['Inventariez resursele', 'Estimez costurile', 'Stabilesc etapele', 'Definesc condițiile minime pentru mutare'] },
  { title: 'Testez activitatea agricolă în 2027', categoryId: 'cat_agricol', period: '2027',
    description: 'Test care să arate dacă există cumpărători la un preț care acoperă toate costurile.',
    milestones: ['Aleg cultura și suprafața', 'Stabilesc bugetul', 'Urmăresc lucrările și costurile', 'Testez vânzarea', 'Calculez rezultatul complet'] },
  { title: 'Îmbunătățesc jobul sau programul', categoryId: 'cat_job', period: '',
    milestones: ['Stabilesc criteriile', 'Pregătesc CV-ul', 'Identific variante', 'Aplic', 'Compar ofertele'] },
  { title: 'Testez o sursă de venit suplimentar', categoryId: 'cat_venit', period: '',
    milestones: ['Aleg o idee', 'Definesc un test mic', 'Realizez prima ofertă', 'Caut primul client', 'Evaluez rezultatul'] }
];
function addStarterGoals(data) {
  if (data.settings.starterGoalsAdded) return 0;
  const catIds = new Set(data.settings.categories.map(c => c.id));
  STARTER_GOALS.forEach(s => data.goals.push(makeGoal({ title: s.title, categoryId: catIds.has(s.categoryId) ? s.categoryId : null, period: s.period,
    description: s.description || '', status: 'draft', milestones: s.milestones.map(makeMilestone) })));
  data.settings.starterGoalsAdded = true;
  return STARTER_GOALS.length;
}
const HABIT_SUGGESTIONS = [
  { key: 'medeea', name: 'Timp cu Medeea fără telefon', categoryId: 'cat_familie' },
  { key: 'cuplu', name: 'Timp pentru cuplu', categoryId: 'cat_familie' },
  { key: 'studiu', name: 'Studiu', categoryId: 'cat_studii' },
  { key: 'miscare', name: 'Mișcare', categoryId: 'cat_sanatate' },
  { key: 'revizuire', name: 'Revizuire săptămânală', categoryId: 'cat_personal' }
];

/* ---------------- Obiceiuri ---------------- */
// Regula valabilă la o dată: ultima versiune cu from <= data (istoricul nu se rescrie).
function habitRule(h, date) {
  let r = h.versions[0];
  for (const v of h.versions) if (v.from <= date) r = v;
  return r;
}
function isScheduled(h, date) { return !!h.startDate && date >= h.startDate && habitRule(h, date).days.includes(isoWeekday(date)); }
function isMet(h, value, date) {
  if (value == null) return false;
  const r = habitRule(h, date);
  return r.type === 'quantity' ? Number(value) >= r.target : Number(value) >= 1;
}
function setHabitLog(data, hid, date, value, today) {
  if (date > today) return { ok: false, reason: 'Nu se pot face înregistrări în viitor.' };
  const h = data.habits.find(x => x.id === hid); if (!h) return { ok: false, reason: 'Obiceiul nu există.' };
  if (date < h.startDate) return { ok: false, reason: 'Data este înainte de începutul obiceiului.' };
  if (!data.habitLogs[hid]) data.habitLogs[hid] = {};
  if (value == null || !(Number(value) > 0)) delete data.habitLogs[hid][date];
  else data.habitLogs[hid][date] = Number(value);
  if (!Object.keys(data.habitLogs[hid]).length) delete data.habitLogs[hid];
  return { ok: true };
}
// Schimbarea programului/țintei se aplică de azi înainte; zilele anterioare își păstrează regula.
function updateHabitRule(h, rule, today) {
  const nr = normalizeRule(rule);
  const cur = h.versions[h.versions.length - 1];
  const same = JSON.stringify([cur.days, cur.type, cur.unit, cur.target]) === JSON.stringify([nr.days, nr.type, nr.unit, nr.target]);
  if (same) return 'unchanged';
  if (!h.startDate || today <= h.startDate) { h.versions = [Object.assign({ from: h.startDate }, nr)]; return 'replaced'; }
  if (cur.from >= today) { Object.assign(cur, nr); return 'replaced'; }
  h.versions.push(Object.assign({ from: today }, nr));
  return 'versioned';
}
function setHabitStart(h, startDate) {
  h.startDate = startDate;
  h.versions[0].from = startDate;
  // Versiunile ulterioare care ar începe înainte de noul start devin irelevante; le păstrăm doar pe cele de după.
  const first = h.versions[0];
  h.versions = [first].concat(h.versions.slice(1).filter(v => v.from > startDate));
}
function habitStreak(h, logs, today) {
  logs = logs || {};
  let count = 0;
  if (isScheduled(h, today) && isMet(h, logs[today], today)) count++; // ziua curentă neîncheiată nu rupe seria
  let d = addDays(today, -1), g = 0;
  while (h.startDate && d >= h.startDate && g++ < 4000) {
    if (isScheduled(h, d)) { if (isMet(h, logs[d], d)) count++; else break; }
    d = addDays(d, -1);
  }
  return count;
}
// Numitor: doar aparițiile programate între start și ultima zi încheiată a intervalului.
function habitStats(h, logs, from, to, today) {
  logs = logs || {};
  const start = maxDate(from, h.startDate || from);
  const end = minDate(to, addDays(today, -1));
  let scheduled = 0, met = 0;
  if (h.startDate && start <= end) eachDay(start, end, d => { if (isScheduled(h, d)) { scheduled++; if (isMet(h, logs[d], d)) met++; } });
  let todayState = null;
  if (today >= from && today <= to && isScheduled(h, today)) todayState = isMet(h, logs[today], today) ? 'met' : 'pending';
  return { scheduled, met, rate: scheduled ? met / scheduled : null, todayState };
}
function deleteHabit(data, id) {
  const i = data.habits.findIndex(x => x.id === id); if (i < 0) return null;
  const info = { habit: data.habits[i], index: i, logs: data.habitLogs[id] || null };
  data.habits.splice(i, 1); delete data.habitLogs[id];
  return info;
}
function restoreHabit(data, info) {
  if (!info || data.habits.some(x => x.id === info.habit.id)) return;
  data.habits.splice(Math.min(info.index, data.habits.length), 0, info.habit);
  if (info.logs) data.habitLogs[info.habit.id] = info.logs;
}
function scheduleLabel(rule) {
  if (rule.days.length === 7) return 'Zilnic';
  if (!rule.days.length) return 'Nicio zi';
  return rule.days.map(n => WEEKDAYS_SHORT[n % 7]).join(', ');
}

/* ---------------- Progres / agregări ---------------- */
function completedInRange(data, from, to) { return data.tasks.filter(t => t.status === 'done' && t.completedDate && t.completedDate >= from && t.completedDate <= to); }
function activityByDay(data, from, to, today) {
  const map = {};
  eachDay(from, to, d => { map[d] = { tasks: 0, habits: 0 }; });
  completedInRange(data, from, to).forEach(t => { map[t.completedDate].tasks++; });
  data.habits.forEach(h => {
    const logs = data.habitLogs[h.id] || {};
    Object.keys(logs).forEach(d => { if (map[d] && d <= today && isScheduled(h, d) && isMet(h, logs[d], d)) map[d].habits++; });
  });
  return map;
}
function bucketize(from, to, weekStart) {
  const n = diffDays(from, to) + 1, out = [];
  if (n <= 31) { eachDay(from, to, d => out.push({ from: d, to: d, label: fmtShort(d), unit: 'day' })); return out; }
  if (n <= 190) {
    let s = startOfWeek(from, weekStart);
    while (s <= to) { const a = maxDate(s, from), b = minDate(addDays(s, 6), to); out.push({ from: a, to: b, label: fmtShort(a), unit: 'week' }); s = addDays(s, 7); }
    return out;
  }
  let [y, m] = from.split('-').map(Number);
  for (let g = 0; g < 400; g++) {
    const ms = y + '-' + pad2(m) + '-01', me = y + '-' + pad2(m) + '-' + pad2(daysInMonth(y, m));
    if (ms > to) break;
    out.push({ from: maxDate(ms, from), to: minDate(me, to), label: MONTHS_SHORT[m - 1] + (String(y) !== from.slice(0, 4) || m === 1 ? ' ' + y : ''), unit: 'month' });
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}
function countByBuckets(buckets, dates) { return buckets.map(b => dates.filter(d => d >= b.from && d <= b.to).length); }
function heatLevel(n) { return n <= 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4; }

/* ---------------- CSV ---------------- */
function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralizează formulele în programele de calcul tabelar
  return '"' + s.replace(/"/g, '""') + '"';
}
function tasksToCSV(data, ownerName) {
  const cat = id => (data.settings.categories.find(c => c.id === id) || {}).name || '';
  const goal = id => (data.goals.find(g => g.id === id) || {}).title || '';
  const head = ['ID','Titlu','Stare','Categorie','Obiectiv','Data planificată','Termen-limită','Prioritate','Durată estimată (min)','Data finalizării','Note','Comună','Creată de','Creată la'];
  const rows = data.tasks.map(t => [t.id, t.title, STATUS[t.status], cat(t.categoryId), goal(t.goalId), t.plannedDate || '', t.dueDate || '',
    PRIORITY[t.priority], t.estimateMin == null ? '' : t.estimateMin, t.completedDate || '', t.notes, t.shared ? 'da' : 'nu', ownerName ? ownerName(t.ownerId) : '', t.createdAt]);
  return '\uFEFF' + [head].concat(rows).map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/* ---------------- Validare (import + date locale) ---------------- */
function validateData(input, opts) {
  opts = opts || {};
  const errors = [];
  const E = m => { if (errors.length < 25) errors.push(m); };
  const fail = m => ({ ok: false, errors: [m] });
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('Fișierul nu conține un obiect de date JSON.');
  if (input.app !== undefined && input.app !== APP_ID) return fail('Fișierul nu provine din „Familia Pop — Planul meu”.');
  const v = input.schemaVersion;
  if (!Number.isInteger(v)) return fail('Lipsește versiunea de schemă (schemaVersion). Fișierul nu este un export al acestei aplicații.');
  if (v > SCHEMA_VERSION) return fail('Fișierul folosește schema ' + v + ', mai nouă decât cea suportată (' + SCHEMA_VERSION + '). Folosește o versiune mai nouă a aplicației.');
  if (v < 1) return fail('Versiune de schemă invalidă.');
  const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
  const str = (x, ctx, def) => { if (x === undefined || x === null) return def === undefined ? '' : def; if (typeof x !== 'string') { E(ctx + ': trebuie să fie text.'); return ''; } return x; };
  const optDate = (x, ctx) => { if (x === undefined || x === null || x === '') return null; if (!isISODate(x)) { E(ctx + ': dată invalidă („' + String(x).slice(0, 20) + '”).'); return null; } return x; };
  const idOk = x => typeof x === 'string' && x.length > 0 && x.length <= 80;

  const s = input.settings;
  if (!isObj(s)) return fail('Lipsește secțiunea de setări.');
  const def = createEmptyData().settings;
  const out = { app: APP_ID, schemaVersion: SCHEMA_VERSION, createdAt: str(input.createdAt, 'createdAt') || nowISO(), settings: {}, tasks: [], goals: [], habits: [], habitLogs: {}, days: {}, reviews: {} };
  const st = out.settings;
  st.name = str(s.name, 'Setări → nume', def.name);
  st.language = 'ro';
  st.weekStart = s.weekStart === undefined ? 1 : s.weekStart;
  if (st.weekStart !== 0 && st.weekStart !== 1) E('Setări → începutul săptămânii trebuie să fie 0 sau 1.');
  st.timeZone = s.timeZone === undefined ? def.timeZone : s.timeZone;
  if (!isValidTimeZone(st.timeZone)) E('Setări → fus orar necunoscut.');
  st.planningYear = s.planningYear === undefined ? def.planningYear : s.planningYear;
  if (!Number.isInteger(st.planningYear) || st.planningYear < 1970 || st.planningYear > 2200) E('Setări → an de planificare invalid.');
  st.theme = s.theme === 'light' ? 'light' : (s.theme === undefined || s.theme === 'dark' ? 'dark' : (E('Setări → temă invalidă.'), 'dark'));
  st.designVersion = Number.isInteger(s.designVersion) ? s.designVersion : 1;
  st.lastExportAt = s.lastExportAt == null ? null : str(s.lastExportAt, 'Setări → ultimul export');
  st.starterGoalsAdded = s.starterGoalsAdded === true;
  st.shareByDefault = s.shareByDefault === true;
  st.dismissedSuggestions = Array.isArray(s.dismissedSuggestions) ? s.dismissedSuggestions.filter(x => typeof x === 'string') : [];
  if (!Array.isArray(s.categories)) { E('Setări → categoriile lipsesc.'); st.categories = []; }
  else {
    const seen = new Set();
    st.categories = s.categories.map((c, i) => {
      if (!isObj(c) || !idOk(c.id)) { E('Categoria #' + (i + 1) + ' nu are un ID valid.'); return null; }
      if (seen.has(c.id)) E('ID de categorie duplicat: ' + c.id); seen.add(c.id);
      const name = str(c.name, 'Categoria ' + c.id);
      if (!name.trim()) E('Categoria ' + c.id + ' nu are nume.');
      return { id: c.id, name, color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#94a3b8' };
    }).filter(Boolean);
  }
  if (!Array.isArray(s.shiftTemplates)) st.shiftTemplates = defaultShiftTemplates();
  else {
    const seen = new Set();
    st.shiftTemplates = s.shiftTemplates.map((t, i) => {
      if (!isObj(t) || !idOk(t.id) || seen.has(t.id)) { E('Șablonul de tură #' + (i + 1) + ' are ID lipsă sau duplicat.'); return null; }
      seen.add(t.id);
      if (!['work', 'off', 'custom'].includes(t.kind)) { E('Șablonul de tură ' + t.id + ' are un tip invalid.'); return null; }
      if (t.kind === 'work' && (!isTime(t.start) || !isTime(t.end))) E('Șablonul de tură ' + t.id + ' are ore invalide.');
      return { id: t.id, name: str(t.name, 'Tura ' + t.id) || t.id, kind: t.kind, start: t.kind === 'work' ? t.start : null, end: t.kind === 'work' ? t.end : null };
    }).filter(Boolean);
    defaultShiftTemplates().forEach(dt => { if (dt.kind !== 'work' && !st.shiftTemplates.some(t => t.kind === dt.kind)) st.shiftTemplates.push(dt); });
  }
  const catIds = new Set(st.categories.map(c => c.id));
  const catRef = (x, ctx) => { if (x == null || x === '') return null; if (!catIds.has(x)) { E(ctx + ': categorie inexistentă (' + x + ').'); return null; } return x; };

  // Obiective
  const goalIds = new Set(), msIds = new Set();
  if (!Array.isArray(input.goals)) E('Lista de obiective lipsește.');
  else input.goals.forEach((g, i) => {
    if (!isObj(g) || !idOk(g.id)) { E('Obiectivul #' + (i + 1) + ' nu are un ID valid.'); return; }
    if (goalIds.has(g.id)) { E('ID de obiectiv duplicat: ' + g.id); return; }
    goalIds.add(g.id);
    const ctx = 'Obiectivul „' + String(g.title || g.id).slice(0, 40) + '”';
    const title = str(g.title, ctx + ' → titlu'); if (!title.trim()) E(ctx + ': titlul lipsește.');
    if (!GOAL_STATUS[g.status]) E(ctx + ': stare invalidă.');
    let mp = g.manualProgress == null ? null : g.manualProgress;
    if (mp !== null && (typeof mp !== 'number' || !isFinite(mp) || mp < 0 || mp > 100)) { E(ctx + ': progres manual în afara intervalului 0–100.'); mp = null; }
    const ms = Array.isArray(g.milestones) ? g.milestones.map((m, k) => {
      if (!isObj(m) || !idOk(m.id) || msIds.has(m.id)) { E(ctx + ': etapa #' + (k + 1) + ' are ID lipsă sau duplicat.'); return null; }
      msIds.add(m.id);
      return { id: m.id, title: str(m.title, ctx + ' → etapă'), done: m.done === true, doneDate: m.done === true ? optDate(m.doneDate, ctx + ' → etapă') : null };
    }).filter(Boolean) : (g.milestones === undefined ? [] : (E(ctx + ': etapele trebuie să fie o listă.'), []));
    out.goals.push({ id: g.id, title, categoryId: catRef(g.categoryId, ctx), description: str(g.description, ctx), reason: str(g.reason, ctx), period: str(g.period, ctx),
      startDate: optDate(g.startDate, ctx + ' → început'), dueDate: optDate(g.dueDate, ctx + ' → termen'), status: GOAL_STATUS[g.status] ? g.status : 'draft',
      archived: g.archived === true, manualProgress: mp, milestones: ms, createdAt: str(g.createdAt, ctx) || nowISO(), updatedAt: str(g.updatedAt, ctx) || nowISO() });
  });

  // Sarcini
  const taskIds = new Set();
  if (!Array.isArray(input.tasks)) E('Lista de sarcini lipsește.');
  else input.tasks.forEach((t, i) => {
    if (!isObj(t) || !idOk(t.id)) { E('Sarcina #' + (i + 1) + ' nu are un ID valid.'); return; }
    if (taskIds.has(t.id)) { E('ID de sarcină duplicat: ' + t.id); return; }
    taskIds.add(t.id);
    const ctx = 'Sarcina „' + String(t.title || t.id).slice(0, 40) + '”';
    const title = str(t.title, ctx + ' → titlu'); if (!title.trim()) E(ctx + ': titlul lipsește.');
    if (!STATUS[t.status]) E(ctx + ': stare invalidă.');
    if (t.priority !== undefined && !PRIORITY[t.priority]) E(ctx + ': prioritate invalidă.');
    let est = t.estimateMin == null ? null : t.estimateMin;
    if (est !== null && (!Number.isInteger(est) || est < 0 || est > 1440)) { E(ctx + ': durata estimată trebuie să fie un număr întreg de minute (0–1440).'); est = null; }
    let goalId = t.goalId == null || t.goalId === '' ? null : t.goalId;
    // sarcinile comune pot indica obiectivul/categoria altui membru al familiei: se păstrează așa cum sunt
    if (goalId !== null && typeof goalId !== 'string') { E(ctx + ': obiectiv invalid.'); goalId = null; }
    else if (goalId !== null && !goalIds.has(goalId) && t.shared !== true) { E(ctx + ': face referire la un obiectiv inexistent.'); goalId = null; }
    const status = STATUS[t.status] ? t.status : 'todo';
    const categoryId = t.shared === true && typeof t.categoryId === 'string' && t.categoryId && !catIds.has(t.categoryId) ? t.categoryId : catRef(t.categoryId, ctx);
    out.tasks.push({ id: t.id, title, categoryId, goalId, plannedDate: optDate(t.plannedDate, ctx + ' → data planificată'),
      dueDate: optDate(t.dueDate, ctx + ' → termen'), priority: PRIORITY[t.priority] ? t.priority : 'medium', estimateMin: est, notes: str(t.notes, ctx + ' → note'),
      status, completedDate: status === 'done' ? optDate(t.completedDate, ctx + ' → data finalizării') : null,
      shared: t.shared === true, ownerId: typeof t.ownerId === 'string' && t.ownerId ? t.ownerId : null,
      createdAt: str(t.createdAt, ctx) || nowISO(), updatedAt: str(t.updatedAt, ctx) || nowISO() });
  });

  // Obiceiuri
  const habitIds = new Set();
  if (!Array.isArray(input.habits)) E('Lista de obiceiuri lipsește.');
  else input.habits.forEach((h, i) => {
    if (!isObj(h) || !idOk(h.id)) { E('Obiceiul #' + (i + 1) + ' nu are un ID valid.'); return; }
    if (habitIds.has(h.id)) { E('ID de obicei duplicat: ' + h.id); return; }
    habitIds.add(h.id);
    const ctx = 'Obiceiul „' + String(h.name || h.id).slice(0, 40) + '”';
    const name = str(h.name, ctx); if (!name.trim()) E(ctx + ': numele lipsește.');
    const startDate = optDate(h.startDate, ctx + ' → început'); if (!startDate) E(ctx + ': data de început lipsește.');
    if (!Array.isArray(h.versions) || !h.versions.length) { E(ctx + ': lipsesc regulile de programare.'); return; }
    const versions = [];
    h.versions.forEach((r, k) => {
      if (!isObj(r)) { E(ctx + ': regula #' + (k + 1) + ' este invalidă.'); return; }
      const from = optDate(r.from, ctx + ' → regula #' + (k + 1));
      if (!Array.isArray(r.days) || r.days.some(d => !Number.isInteger(d) || d < 1 || d > 7)) E(ctx + ': zilele programate sunt invalide.');
      if (r.type !== 'check' && r.type !== 'quantity') E(ctx + ': tip invalid.');
      if (r.type === 'quantity' && !(typeof r.target === 'number' && r.target > 0)) E(ctx + ': ținta trebuie să fie un număr pozitiv.');
      if (k > 0 && versions.length && from && from <= versions[versions.length - 1].from) E(ctx + ': regulile nu sunt în ordine cronologică.');
      versions.push(Object.assign({ from: from || startDate }, normalizeRule(r)));
    });
    out.habits.push({ id: h.id, name, categoryId: catRef(h.categoryId, ctx), startDate, archived: h.archived === true,
      suggestionKey: typeof h.suggestionKey === 'string' ? h.suggestionKey : null, versions, createdAt: str(h.createdAt, ctx) || nowISO(), updatedAt: str(h.updatedAt, ctx) || nowISO() });
  });
  if (input.habitLogs !== undefined && !isObj(input.habitLogs)) E('Evidența obiceiurilor are un format invalid.');
  else Object.keys(input.habitLogs || {}).forEach(hid => {
    if (!habitIds.has(hid)) { E('Evidența face referire la un obicei inexistent (' + hid + ').'); return; }
    const logs = input.habitLogs[hid];
    if (!isObj(logs)) { E('Evidența obiceiului ' + hid + ' este invalidă.'); return; }
    const o = {};
    Object.keys(logs).forEach(d => {
      if (!isISODate(d)) { E('Evidența obiceiului ' + hid + ': dată invalidă ' + d); return; }
      const val = logs[d];
      if (typeof val !== 'number' || !isFinite(val) || val < 0) { E('Evidența obiceiului ' + hid + ' (' + d + '): valoare invalidă.'); return; }
      if (val > 0) o[d] = val;
    });
    if (Object.keys(o).length) out.habitLogs[hid] = o;
  });

  // Zile
  if (input.days !== undefined && !isObj(input.days)) E('Planul zilelor are un format invalid.');
  else Object.keys(input.days || {}).forEach(d => {
    if (!isISODate(d)) { E('Plan de zi cu dată invalidă: ' + d); return; }
    const x = input.days[d];
    if (!isObj(x)) { E('Ziua ' + d + ' are un format invalid.'); return; }
    let shift = null;
    if (x.shift != null) {
      const sh = x.shift;
      if (!isObj(sh) || !['work', 'off', 'custom'].includes(sh.kind)) E('Ziua ' + d + ': tură invalidă.');
      else {
        if ((sh.start != null && !isTime(sh.start)) || (sh.end != null && !isTime(sh.end))) E('Ziua ' + d + ': ore de tură invalide.');
        shift = { templateId: str(sh.templateId, 'Ziua ' + d), name: str(sh.name, 'Ziua ' + d), kind: sh.kind, start: sh.start || null, end: sh.end || null };
      }
    }
    const pr = Array.isArray(x.priorities) ? x.priorities : [];
    if (pr.length > 3) E('Ziua ' + d + ': mai mult de 3 priorități.');
    pr.forEach(id => { if (!taskIds.has(id)) E('Ziua ' + d + ': prioritate care face referire la o sarcină inexistentă.'); });
    let av = x.availableMin == null ? null : x.availableMin;
    if (av !== null && (!Number.isInteger(av) || av < 0 || av > 1440)) { E('Ziua ' + d + ': timp disponibil invalid.'); av = null; }
    out.days[d] = { shift, priorities: pr.filter(id => taskIds.has(id)).slice(0, 3), availableMin: av };
  });

  // Revizuiri
  if (input.reviews !== undefined && !isObj(input.reviews)) E('Revizuirile au un format invalid.');
  else Object.keys(input.reviews || {}).forEach(d => {
    if (!isISODate(d)) { E('Revizuire cu dată invalidă: ' + d); return; }
    const r = input.reviews[d];
    if (!isObj(r)) { E('Revizuirea ' + d + ' are un format invalid.'); return; }
    const oc = Array.isArray(r.outcomes) ? r.outcomes : [];
    out.reviews[d] = { good: str(r.good, 'Revizuire'), blocked: str(r.blocked, 'Revizuire'), simplify: str(r.simplify, 'Revizuire'),
      outcomes: [0, 1, 2].map(k => str(oc[k], 'Revizuire')), updatedAt: str(r.updatedAt, 'Revizuire') || null };
  });

  if (errors.length) return { ok: false, errors };
  return { ok: true, data: out, summary: summarize(out) };
}
function summarize(d) {
  return { tasks: d.tasks.length, tasksDone: d.tasks.filter(t => t.status === 'done').length, goals: d.goals.length, habits: d.habits.length,
    logs: Object.values(d.habitLogs).reduce((s, o) => s + Object.keys(o).length, 0), days: Object.keys(d.days).length, reviews: Object.keys(d.reviews).length,
    categories: d.settings.categories.length, name: d.settings.name };
}
function buildExport(data, exportedAtISO) {
  const copy = JSON.parse(JSON.stringify(data));
  copy.exportedAt = exportedAtISO;
  return copy;
}


/* ---------------- Profiluri (schema 2): spații personale + sarcini comune ----------------
   Fiecare profil are setările, obiectivele, obiceiurile, zilele și revizuirile lui.
   Sarcinile marcate „shared” sunt comune: apar la toate profilurile.
   În memorie, spațiul profilului activ conține sarcinile lui + cele comune (aceleași obiecte);
   la salvare, cele comune se scriu o singură dată, în root.sharedTasks. */
const ROOT_SCHEMA = 2;
const PROFILE_COLORS = ['#f28c38', '#ec4899', '#3b82f6', '#10b981', '#a78bfa', '#eab308'];
function createRoot(nowTs) {
  const dn = createEmptyData(nowTs), al = createEmptyData(nowTs);
  al.settings.name = 'Alexandra';
  al.settings.starterGoalsAdded = true; // obiectivele de pornire sunt ale lui Dănuț
  return { app: APP_ID, schemaVersion: ROOT_SCHEMA, createdAt: dn.createdAt, activeProfileId: 'p_danut',
    profiles: [{ id: 'p_danut', color: PROFILE_COLORS[0] }, { id: 'p_alexandra', color: PROFILE_COLORS[1] }],
    sharedTasks: [], spaces: { p_danut: dn, p_alexandra: al } };
}
function migrateV1(v1) {
  const r = createRoot();
  v1.tasks.forEach(t => { t.ownerId = 'p_danut'; t.shared = false; });
  r.spaces.p_danut = v1;
  r.createdAt = v1.createdAt;
  ['timeZone', 'weekStart', 'planningYear', 'theme', 'designVersion'].forEach(k => { r.spaces.p_alexandra.settings[k] = v1.settings[k]; });
  return r;
}
function syncShared(root) { root.sharedTasks = root.spaces[root.activeProfileId].tasks.filter(t => t.shared); }
function pruneDays(space) {
  const ids = new Set(space.tasks.map(t => t.id));
  Object.keys(space.days).forEach(k => { const d = space.days[k]; d.priorities = (d.priorities || []).filter(id => ids.has(id)); cleanDay(space, k); });
}
function switchProfile(root, pid) {
  if (!root.spaces[pid] || pid === root.activeProfileId) return false;
  syncShared(root);
  const a = root.spaces[root.activeProfileId];
  a.tasks = a.tasks.filter(t => !t.shared);
  root.activeProfileId = pid;
  const b = root.spaces[pid];
  b.tasks = b.tasks.filter(t => !t.shared).concat(root.sharedTasks);
  pruneDays(b);
  return true;
}
function serializeRoot(root) {
  syncShared(root);
  const out = JSON.parse(JSON.stringify(root));
  const a = out.spaces[root.activeProfileId];
  a.tasks = a.tasks.filter(t => !t.shared);
  return out;
}
function addProfile(root, name) {
  const id = uid('p');
  const sp = createEmptyData();
  const cur = root.spaces[root.activeProfileId].settings;
  ['timeZone', 'weekStart', 'planningYear', 'theme', 'designVersion'].forEach(k => { sp.settings[k] = cur[k]; });
  sp.settings.name = name; sp.settings.starterGoalsAdded = true;
  root.profiles.push({ id, color: PROFILE_COLORS[root.profiles.length % PROFILE_COLORS.length] });
  root.spaces[id] = sp;
  return id;
}
function deleteProfile(root, pid) {
  if (pid === root.activeProfileId || root.profiles.length <= 1) return false;
  root.profiles = root.profiles.filter(p => p.id !== pid);
  delete root.spaces[pid];
  return true; // sarcinile comune create de profil rămân comune
}
function setShared(t, val, activeId) {
  if (val) { t.shared = true; if (!t.ownerId) t.ownerId = activeId; return true; }
  if (t.ownerId && t.ownerId !== activeId) return false; // doar cine a creat-o o face personală
  t.shared = false; t.ownerId = activeId; return true;
}
function summarizeRoot(root) {
  return { profiles: root.profiles.map(p => { const sp = root.spaces[p.id]; const own = sp.tasks.filter(t => !t.shared);
    return { id: p.id, name: sp.settings.name, tasks: own.length, goals: sp.goals.length, habits: sp.habits.length, days: Object.keys(sp.days).length, reviews: Object.keys(sp.reviews).length }; }),
    shared: root.sharedTasks.length };
}
function validateRoot(input) {
  const fail = m => ({ ok: false, errors: [m] });
  const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
  if (!isObj(input)) return fail('Fișierul nu conține un obiect de date JSON.');
  if (input.app !== undefined && input.app !== APP_ID) return fail('Fișierul nu provine din „Familia Pop — Planul meu”.');
  if (input.schemaVersion === 1) {
    const r = validateData(input);
    if (!r.ok) return r;
    const root = migrateV1(r.data);
    return { ok: true, root, migrated: true, summary: summarizeRoot(root) };
  }
  const v = input.schemaVersion;
  if (!Number.isInteger(v)) return fail('Lipsește versiunea de schemă (schemaVersion). Fișierul nu este un export al acestei aplicații.');
  if (v > ROOT_SCHEMA) return fail('Fișierul folosește schema ' + v + ', mai nouă decât cea suportată (' + ROOT_SCHEMA + '). Folosește o versiune mai nouă a aplicației.');
  if (v < 1) return fail('Versiune de schemă invalidă.');
  if (!Array.isArray(input.profiles) || !input.profiles.length) return fail('Lipsește lista de profiluri.');
  if (!isObj(input.spaces)) return fail('Lipsesc datele profilurilor.');
  if (!Array.isArray(input.sharedTasks)) return fail('Lipsește lista de sarcini comune.');
  const errors = [];
  const seen = new Set();
  const profiles = [];
  for (const p of input.profiles) {
    if (!isObj(p) || typeof p.id !== 'string' || !/^[A-Za-z0-9_-]{1,60}$/.test(p.id) || seen.has(p.id)) { errors.push('Profil cu ID lipsă, invalid sau duplicat.'); continue; }
    seen.add(p.id);
    if (!isObj(input.spaces[p.id])) { errors.push('Lipsesc datele profilului ' + p.id + '.'); continue; }
    profiles.push({ id: p.id, color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : PROFILE_COLORS[profiles.length % PROFILE_COLORS.length] });
  }
  if (errors.length) return { ok: false, errors };
  const active = seen.has(input.activeProfileId) ? input.activeProfileId : profiles[0].id;
  const allGoalIds = new Set();
  profiles.forEach(p => { const g = input.spaces[p.id].goals; if (Array.isArray(g)) g.forEach(x => { if (x && typeof x.id === 'string') allGoalIds.add(x.id); }); });
  const shared = input.sharedTasks.filter(t => t && typeof t === 'object').map(t => Object.assign({}, t, { shared: true }));
  const out = { app: APP_ID, schemaVersion: ROOT_SCHEMA, createdAt: typeof input.createdAt === 'string' ? input.createdAt : nowISO(), activeProfileId: active, profiles, sharedTasks: [], spaces: {} };
  const allIds = new Map();
  for (const p of profiles) {
    const sp = input.spaces[p.id];
    const name = (isObj(sp.settings) && typeof sp.settings.name === 'string' && sp.settings.name) || p.id;
    const priv = Array.isArray(sp.tasks) ? sp.tasks.filter(t => !(t && t.shared)) : sp.tasks;
    const merged = Object.assign({}, sp, { app: APP_ID, schemaVersion: 1, tasks: Array.isArray(priv) ? priv.concat(shared) : priv });
    if (isObj(merged.days) && Array.isArray(merged.tasks)) {
      // prioritățile care indică o sarcină dispărută (ex. comună ștearsă de alt profil) sunt doar o referință învechită: le eliminăm
      const ids = new Set(merged.tasks.map(t => t && t.id));
      const days = {};
      Object.keys(merged.days).forEach(k => { const d = merged.days[k]; days[k] = isObj(d) && Array.isArray(d.priorities) ? Object.assign({}, d, { priorities: d.priorities.filter(id => ids.has(id)) }) : d; });
      merged.days = days;
    }
    const r = validateData(merged, { extraGoalIds: allGoalIds });
    if (!r.ok) { r.errors.forEach(e => { if (errors.length < 25) errors.push('Profilul „' + name + '”: ' + e); }); continue; }
    r.data.tasks.filter(t => !t.shared).forEach(t => { if (allIds.has(t.id)) errors.push('ID de sarcină folosit în două profiluri: ' + t.id); allIds.set(t.id, p.id); });
    out.spaces[p.id] = r.data;
  }
  shared.forEach(t => { if (allIds.has(t.id)) errors.push('Sarcina comună ' + t.id + ' are același ID cu o sarcină personală.'); });
  if (errors.length) return { ok: false, errors };
  profiles.forEach(p => { if (p.id !== active) out.spaces[p.id].tasks = out.spaces[p.id].tasks.filter(t => !t.shared); });
  out.sharedTasks = out.spaces[active].tasks.filter(t => t.shared);
  return { ok: true, root: out, summary: summarizeRoot(out) };
}

/* ---------------- Date DEMO (fictive, doar în memorie) ---------------- */
function makeDemoData(today, baseSettings) {
  let seed = 20271;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const d = createEmptyData();
  if (baseSettings) ['name', 'timeZone', 'weekStart', 'planningYear', 'theme'].forEach(k => { d.settings[k] = baseSettings[k]; });
  d.settings.starterGoalsAdded = true;
  d.settings.dismissedSuggestions = HABIT_SUGGESTIONS.map(s => s.key);
  const g1 = makeGoal({ title: 'Termin lucrarea de licență (demo)', categoryId: 'cat_studii', status: 'active', period: '2027', reason: 'Exemplu fictiv pentru prezentare.',
    milestones: ['Clarific examenele', 'Aleg tema', 'Redactez capitolele', 'Pregătesc susținerea', 'Susțin'].map(makeMilestone) });
  g1.milestones[0].done = true; g1.milestones[0].doneDate = addDays(today, -40); g1.milestones[1].done = true; g1.milestones[1].doneDate = addDays(today, -12);
  const g2 = makeGoal({ title: 'Test de cultură pe o parcelă mică (demo)', categoryId: 'cat_agricol', status: 'active', period: '2027',
    milestones: ['Aleg cultura', 'Bugetul testului', 'Urmăresc costurile', 'Testez vânzarea', 'Calculez rezultatul'].map(makeMilestone) });
  g2.milestones[0].done = true; g2.milestones[0].doneDate = addDays(today, -20);
  const g3 = makeGoal({ title: 'Ieșiri de weekend în familie (demo)', categoryId: 'cat_familie', status: 'active', manualProgress: 40 });
  d.goals.push(g1, g2, g3);
  const titles = [['Citesc un capitol pentru examen', 'cat_studii', g1.id], ['Notez întrebări pentru coordonator', 'cat_studii', g1.id], ['Schițez cuprinsul', 'cat_studii', g1.id],
    ['Caut prețuri pentru semințe', 'cat_agricol', g2.id], ['Întreb 3 vecini dacă ar cumpăra', 'cat_agricol', g2.id], ['Plimbare în parc cu familia', 'cat_familie', g3.id],
    ['Actualizez CV-ul', 'cat_job', null], ['Fac o listă cu cheltuieli fixe', 'cat_casa', null], ['Alergare ușoară', 'cat_sanatate', null], ['Ordonez documentele', 'cat_personal', null]];
  for (let off = -34; off <= 6; off++) {
    const date = addDays(today, off);
    const n = off < 0 ? Math.floor(rnd() * 3) : (off === 0 ? 4 : Math.floor(rnd() * 2) + 1);
    for (let k = 0; k < n; k++) {
      const [title, cat, gid] = titles[Math.floor(rnd() * titles.length)];
      const t = makeTask({ title, categoryId: cat, goalId: gid, plannedDate: date, estimateMin: [15, 20, 30, 45, 60, 90][Math.floor(rnd() * 6)], priority: ['low', 'medium', 'high'][Math.floor(rnd() * 3)] });
      if (off < 0) { const r = rnd(); if (r < 0.78) { t.status = 'done'; t.completedDate = r < 0.6 ? date : minDate(addDays(date, 1), today); } else if (r < 0.85) t.status = 'cancelled'; }
      if (off === 0 && k === 0) { t.status = 'done'; t.completedDate = today; }
      d.tasks.push(t);
    }
  }
  d.tasks.push(makeTask({ title: 'Depun cererea la secretariat', categoryId: 'cat_studii', goalId: g1.id, plannedDate: addDays(today, -6), dueDate: addDays(today, -2), estimateMin: 30, priority: 'high' }));
  d.tasks.push(makeTask({ title: 'Idee: atelier de weekend pentru copii', categoryId: 'cat_venit', estimateMin: 45 }));
  d.tasks.push(makeTask({ title: 'Caut un model de buget pentru casă', categoryId: 'cat_casa' }));
  const tpl = d.settings.shiftTemplates;
  weekDates(today, d.settings.weekStart).forEach((date, i) => setShift(d, date, tpl[[0, 0, 1, 1, 0, 2, 2][i]]));
  const todays = d.tasks.filter(t => t.plannedDate === today && t.status !== 'done');
  todays.slice(0, 2).forEach(t => togglePriority(d, today, t.id));
  setAvailable(d, today, 90);
  const h1 = makeHabit({ name: 'Citit pentru studii (demo)', categoryId: 'cat_studii', startDate: addDays(today, -45) }, { days: [1, 2, 3, 4, 5], type: 'quantity', unit: 'min', target: 20 });
  const h2 = makeHabit({ name: 'Mișcare (demo)', categoryId: 'cat_sanatate', startDate: addDays(today, -45) }, { days: [2, 4, 6], type: 'check' });
  const h3 = makeHabit({ name: 'Seară în familie fără telefon (demo)', categoryId: 'cat_familie', startDate: addDays(today, -30) }, { days: [1, 2, 3, 4, 5, 6, 7], type: 'check' });
  d.habits.push(h1, h2, h3);
  [h1, h2, h3].forEach(h => {
    for (let off = -45; off <= 0; off++) {
      const date = addDays(today, off);
      if (!isScheduled(h, date) || (off === 0 && rnd() < 0.5)) continue;
      if (rnd() < 0.72) setHabitLog(d, h.id, date, h === h1 ? [10, 20, 25, 30][Math.floor(rnd() * 4)] : 1, today);
    }
  });
  d.reviews[startOfWeek(addDays(today, -7), d.settings.weekStart)] = { good: 'Am lucrat la licență în trei seri (exemplu demo).', blocked: 'Ture de după-amiază consecutive.',
    simplify: 'Pregătesc lista de sarcini duminică seara.', outcomes: ['Termin schița cuprinsului', 'Două plimbări în familie', 'Lista de costuri pentru test'], updatedAt: nowISO() };
  return d;
}

root.FPCore = {
  SCHEMA_VERSION, APP_ID, STATUS, PRIORITY, GOAL_STATUS, MONTHS, MONTHS_SHORT, WEEKDAYS, WEEKDAYS_SHORT, STARTER_GOALS, HABIT_SUGGESTIONS,
  pad2, isISODate, isTime, addDays, diffDays, weekday, isoWeekday, startOfWeek, weekDates, eachDay, minDate, maxDate, daysInMonth,
  isValidTimeZone, todayIn, hourIn, fmtLong, fmtShort, fmtRange, fmtDateTime, fmtMinutes,
  uid, defaultCategories, defaultShiftTemplates, createEmptyData, makeTask, makeGoal, makeMilestone, makeHabit, normalizeRule,
  isOpen, isOverdue, needsReplan, findTask, setTaskStatus, moveTask, duplicateTask, deleteTask, restoreTask, ensureDay, cleanDay, getDay,
  togglePriority, setShift, setAvailable, dayEstimate, removeFromPriorities,
  goalProgress, goalTaskCounts, deleteGoal, restoreGoal, addStarterGoals,
  habitRule, isScheduled, isMet, setHabitLog, updateHabitRule, setHabitStart, habitStreak, habitStats, deleteHabit, restoreHabit, scheduleLabel,
  completedInRange, activityByDay, bucketize, countByBuckets, heatLevel,
  csvCell, tasksToCSV, validateData, summarize, buildExport, makeDemoData,
  ROOT_SCHEMA, PROFILE_COLORS, createRoot, migrateV1, syncShared, pruneDays, switchProfile, serializeRoot, addProfile, deleteProfile, setShared, summarizeRoot, validateRoot
};
})(typeof window !== 'undefined' ? window : globalThis);
