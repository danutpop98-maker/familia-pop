// Rulează: node tests/core.test.js — extrage nucleul din familia-pop.html și îl testează.
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'familia-pop.html'), 'utf8');
const core = /<script id="fp-core">([\s\S]*?)<\/script>/.exec(html)[1];
const ctx = { Intl, Date, Math, JSON, Object, Array, String, Number, Set, Map, console, crypto: require('crypto').webcrypto };
ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(core, ctx);
const C = ctx.FPCore;
let pass = 0, fail = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); ok ? pass++ : fail++; if (!ok) console.log('FAIL', msg, '\n  got     ', JSON.stringify(a), '\n  expected', JSON.stringify(b)); };

// ---- Date
eq(C.addDays('2026-12-31', 1), '2027-01-01', 'trecere de an');
eq(C.addDays('2028-02-28', 1), '2028-02-29', 'an bisect');
eq(C.addDays('2027-02-28', 1), '2027-03-01', 'februarie non-bisect');
eq(C.addDays('2027-03-28', 1), '2027-03-29', 'ora de vară EU (28 mar 2027)');
eq(C.addDays('2027-10-31', 1), '2027-11-01', 'ora de iarnă EU');
eq(C.isISODate('2027-02-29'), false, '29 feb 2027 invalid');
eq(C.isISODate('2028-02-29'), true, '29 feb 2028 valid');
eq(C.startOfWeek('2026-12-21', 1), '2026-12-21', 'luni 21 dec 2026 e început de săptămână');
eq(C.startOfWeek('2027-01-03', 1), '2026-12-28', 'duminică 3 ian 2027 → luni 28 dec 2026');
eq(C.startOfWeek('2027-01-03', 0), '2027-01-03', 'săptămâna începând duminică');
eq(C.weekDates('2027-01-01', 1), ['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03'], 'săptămână peste an');
eq(C.todayIn('Europe/Bucharest', new Date('2026-12-31T22:30:00Z')), '2027-01-01', 'UTC 22:30 = 00:30 la București');
eq(C.todayIn('Europe/Bucharest', new Date('2027-03-28T21:30:00Z')), '2027-03-29', 'după ora de vară');
eq(C.todayIn('America/New_York', new Date('2027-01-01T03:00:00Z')), '2026-12-31', 'alt fus');
eq(C.diffDays('2027-03-27', '2027-03-29'), 2, 'diff peste DST');
eq(C.isoWeekday('2026-12-27'), 7, 'duminică = 7');

// ---- Sarcini
const today = '2027-01-10';
let d = C.createEmptyData();
const t = C.makeTask({ title: 'Test <b>&"\'', plannedDate: '2027-01-08', dueDate: '2027-01-09' });
d.tasks.push(t);
eq(C.isOverdue(t, today), true, 'restantă după termen');
eq(C.needsReplan(t, today), true, 'de replanificat');
C.moveTask(d, t.id, '2027-01-12');
eq([t.plannedDate, t.dueDate], ['2027-01-12', '2027-01-09'], 'mutarea nu schimbă termenul');
const inbox = C.makeTask({ title: 'inbox' }); d.tasks.push(inbox);
eq([C.isOverdue(inbox, today), C.needsReplan(inbox, today)], [false, false], 'Inbox nu e restant');
C.setTaskStatus(d, t.id, 'done', today);
eq([t.status, t.completedDate, C.isOverdue(t, today)], ['done', today, false], 'finalizare');
C.setTaskStatus(d, t.id, 'todo', today);
eq([t.status, t.completedDate], ['todo', null], 'redeschidere');
C.moveTask(d, t.id, today);
eq(C.togglePriority(d, today, t.id).ok, true, 'prioritate 1');
const ex = []; for (let i = 0; i < 3; i++) { const x = C.makeTask({ title: 'p' + i, plannedDate: today }); d.tasks.push(x); ex.push(x); }
C.togglePriority(d, today, ex[0].id); C.togglePriority(d, today, ex[1].id);
eq(C.togglePriority(d, today, ex[2].id).ok, false, 'max 3 priorități');
C.moveTask(d, ex[0].id, '2027-01-11');
eq(C.getDay(d, today).priorities.includes(ex[0].id), false, 'mutarea scoate din prioritățile zilei vechi');
const info = C.deleteTask(d, t.id);
eq(d.tasks.some(x => x.id === t.id) || C.getDay(d, today).priorities.includes(t.id), false, 'ștergere');
C.restoreTask(d, info);
eq([d.tasks.some(x => x.id === t.id), C.getDay(d, today).priorities.includes(t.id)], [true, true], 'anulare ștergere');
const dup = C.duplicateTask(d, t.id);
eq([dup.id !== t.id, dup.title, dup.status], [true, t.title, 'todo'], 'duplicare');

// ---- Obiective
const g = C.makeGoal({ title: 'G' });
eq(C.goalProgress(g), { method: 'none', percent: null }, '0 etape, fără manual');
g.manualProgress = 35; eq(C.goalProgress(g).percent, 35, 'manual');
g.milestones = ['a', 'b', 'c'].map(C.makeMilestone);
eq(C.goalProgress(g), { method: 'milestones', done: 0, total: 3, percent: 0 }, 'etape 0/3 (manual ignorat)');
g.milestones[0].done = true; eq(C.goalProgress(g).percent, 33, 'etape parțiale');
g.milestones.forEach(m => { m.done = true; }); eq(C.goalProgress(g).percent, 100, 'toate etapele');
eq(g.manualProgress, 35, 'manualul nu e modificat în fundal');
const d2 = C.createEmptyData(); eq(C.addStarterGoals(d2), 5, 'obiective de pornire'); eq(C.addStarterGoals(d2), 0, 'o singură dată');
eq(d2.goals.every(x => x.status === 'draft' && x.manualProgress === null && !x.dueDate && x.milestones.every(m => !m.done)), true, 'fără progres inventat');

// ---- Obiceiuri
const h = C.makeHabit({ name: 'H', startDate: '2027-01-04' }, { days: [1, 3, 5], type: 'check' }); // L, Mi, V
const logs = { '2027-01-04': 1, '2027-01-06': 1, '2027-01-08': 1 };
eq(C.habitStreak(h, logs, '2027-01-10'), 3, 'seria ignoră zilele neprogramate (S, D)');
eq(C.habitStreak(h, logs, '2027-01-11'), 3, 'ziua curentă neîncheiată nu rupe seria');
eq(C.habitStreak(h, logs, '2027-01-12'), 0, 'o zi programată ratată rupe seria');
let st = C.habitStats(h, logs, '2027-01-01', '2027-01-11', '2027-01-11');
eq([st.scheduled, st.met, st.todayState], [3, 3, 'pending'], 'rată: azi exclus, înainte de start exclus');
st = C.habitStats(h, logs, '2027-01-12', '2027-01-20', '2027-01-11');
eq([st.scheduled, st.rate], [0, null], 'interval viitor → — (null), nu 0%');
const q = C.makeHabit({ name: 'Q', startDate: '2027-01-01' }, { days: [1, 2, 3, 4, 5, 6, 7], type: 'quantity', unit: 'min', target: 20 });
eq([C.isMet(q, 19, '2027-01-02'), C.isMet(q, 20, '2027-01-02')], [false, true], 'cantitate atinge ținta');
C.updateHabitRule(q, { days: [1, 2, 3, 4, 5, 6, 7], type: 'quantity', unit: 'min', target: 30 }, '2027-01-10');
eq([C.isMet(q, 20, '2027-01-05'), C.isMet(q, 20, '2027-01-10')], [true, false], 'ținta nouă nu rescrie istoricul');
const dd = C.createEmptyData(); dd.habits.push(q);
eq(C.setHabitLog(dd, q.id, '2027-01-11', 1, '2027-01-10').ok, false, 'fără înregistrări în viitor');
eq(C.setHabitLog(dd, q.id, '2027-01-03', 25, '2027-01-10').ok, true, 'corectare zi trecută');

// ---- CSV
const csvd = C.createEmptyData(); csvd.tasks.push(C.makeTask({ title: '=SUM(A1)', notes: 'are "ghilimele", virgule\nși rând nou ăîșț' }));
const csv = C.tasksToCSV(csvd);
eq(csv.charCodeAt(0), 0xFEFF, 'CSV cu BOM UTF-8');
eq(csv.includes('"\'=SUM(A1)"'), true, 'formulă neutralizată');
eq(csv.includes('"are ""ghilimele"", virgule\nși rând nou ăîșț"'), true, 'citare corectă');

// ---- Validare / export-import
const full = C.makeDemoData('2027-01-10');
const roundtrip = JSON.parse(JSON.stringify(C.buildExport(full, '2027-01-10T10:00:00Z')));
const v = C.validateData(roundtrip);
eq(v.ok, true, 'export demo → import valid ' + (v.errors || []).join(' | '));
if (v.ok) {
  eq(v.data.tasks.length, full.tasks.length, 'număr sarcini păstrat');
  eq(JSON.stringify(v.data.habitLogs), JSON.stringify(full.habitLogs), 'evidența obiceiurilor păstrată');
  eq(v.data.tasks.filter(x => x.goalId).length, full.tasks.filter(x => x.goalId).length, 'legături sarcină→obiectiv păstrate');
  eq(JSON.stringify(v.data.days), JSON.stringify(full.days), 'zile/ture/priorități păstrate');
}
const bad1 = JSON.parse(JSON.stringify(roundtrip)); bad1.tasks[0].goalId = 'g_inexistent';
eq(C.validateData(bad1).ok, false, 'referință invalidă respinsă');
const bad2 = JSON.parse(JSON.stringify(roundtrip)); bad2.schemaVersion = 99;
eq(C.validateData(bad2).ok, false, 'versiune viitoare respinsă');
const bad3 = JSON.parse(JSON.stringify(roundtrip)); bad3.tasks.push(Object.assign({}, bad3.tasks[0]));
eq(C.validateData(bad3).ok, false, 'ID duplicat respins');
const bad4 = JSON.parse(JSON.stringify(roundtrip)); bad4.tasks[0].plannedDate = '2027-02-30';
eq(C.validateData(bad4).ok, false, 'dată invalidă respinsă');
eq(C.validateData([]).ok, false, 'array respins');
eq(C.validateData({ foo: 1 }).ok, false, 'obiect străin respins');
eq(C.validateData(C.createEmptyData()).ok, true, 'date goale valide');

// ---- Agregări
const buckets = C.bucketize('2027-01-01', '2027-12-31', 1);
eq([buckets.length, buckets[0].from, buckets[11].to], [12, '2027-01-01', '2027-12-31'], 'an → 12 luni');
eq(C.bucketize('2027-01-01', '2027-01-07', 1).length, 7, '7 zile → 7 coloane');
const act = C.activityByDay(full, '2026-12-12', '2027-01-10', '2027-01-10');
eq(Object.keys(act).length, 30, 'activitate pe 30 zile');


// ---- Profiluri și sarcini comune (schema 2)
{
  const v1 = C.makeDemoData('2027-01-10');
  const v1json = JSON.parse(JSON.stringify(v1));
  const mr = C.validateRoot(v1json);
  eq([mr.ok, mr.migrated, mr.root && mr.root.profiles.length], [true, true, 2], 'migrare v1 → 2 profiluri');
  const root = mr.root;
  eq(root.spaces.p_danut.tasks.length, v1.tasks.length, 'datele vechi ajung la Dănuț');
  eq([root.spaces.p_alexandra.settings.name, root.spaces.p_alexandra.tasks.length], ['Alexandra', 0], 'Alexandra pornește goală');
  const D1 = root.spaces.p_danut;
  const sh = C.makeTask({ title: 'Cumpărături comune', plannedDate: '2027-01-11', ownerId: 'p_danut', goalId: D1.goals[0].id });
  C.setShared(sh, true, 'p_danut'); D1.tasks.push(sh);
  C.togglePriority(D1, '2027-01-11', sh.id);
  C.switchProfile(root, 'p_alexandra');
  const A = root.spaces.p_alexandra;
  eq([A.tasks.length, A.tasks[0].title], [1, 'Cumpărături comune'], 'sarcina comună apare la Alexandra');
  eq(root.spaces.p_danut.tasks.some(t => t.shared), false, 'spațiul inactiv nu dublează sarcinile comune');
  eq(C.setShared(A.tasks[0], false, 'p_alexandra'), false, 'doar autorul o poate face personală');
  C.setTaskStatus(A, sh.id, 'done', '2027-01-11');
  const priv = C.makeTask({ title: 'Doar Alexandra', ownerId: 'p_alexandra' }); A.tasks.push(priv);
  C.switchProfile(root, 'p_danut');
  const D2 = root.spaces.p_danut;
  eq(D2.tasks.find(t => t.id === sh.id).status, 'done', 'finalizarea comună se vede la Dănuț');
  eq(D2.tasks.some(t => t.id === priv.id), false, 'sarcina personală a Alexandrei nu apare la Dănuț');
  eq(C.getDay(D2, '2027-01-11').priorities.includes(sh.id), true, 'prioritățile rămân per profil');
  // export / import complet
  const ser = JSON.parse(JSON.stringify(C.serializeRoot(root)));
  eq(ser.sharedTasks.length, 1, 'comunele se salvează o singură dată');
  const back = C.validateRoot(ser);
  eq(back.ok, true, 'export schema 2 → import valid ' + (back.errors || []).join(' | '));
  if (back.ok) {
    eq(back.root.spaces.p_danut.tasks.find(t => t.id === sh.id).goalId, D1.goals[0].id, 'legătura cu obiectivul se păstrează');
    C.switchProfile(back.root, 'p_alexandra');
    eq(back.root.spaces.p_alexandra.tasks.map(t => t.title).sort(), ['Cumpărături comune', 'Doar Alexandra'], 'după import: Alexandra vede ce trebuie');
  }
  // ștergerea unei comune de către alt profil nu strică datele celuilalt
  const r2 = C.validateRoot(JSON.parse(JSON.stringify(ser)));
  C.switchProfile(r2.root, 'p_alexandra');
  C.deleteTask(r2.root.spaces.p_alexandra, sh.id);
  const r3 = C.validateRoot(JSON.parse(JSON.stringify(C.serializeRoot(r2.root))));
  eq(r3.ok, true, 'prioritate învechită la Dănuț nu blochează încărcarea');
  if (r3.ok) { C.switchProfile(r3.root, 'p_danut'); eq(C.getDay(r3.root.spaces.p_danut, '2027-01-11').priorities.includes(sh.id), false, 'prioritatea învechită e curățată'); }
  const bad = JSON.parse(JSON.stringify(ser)); bad.schemaVersion = 3;
  eq(C.validateRoot(bad).ok, false, 'schemă viitoare respinsă');
  const bad2 = JSON.parse(JSON.stringify(ser)); bad2.spaces.p_alexandra.tasks.push(Object.assign({}, ser.spaces.p_danut.tasks[0]));
  eq(C.validateRoot(bad2).ok, false, 'ID duplicat între profiluri respins');
  const csv = C.tasksToCSV(D2, id => id === 'p_danut' ? 'Dănuț' : 'Alexandra');
  eq(csv.includes('"Cumpărături comune"') && csv.includes('"da","Dănuț"'), true, 'CSV: coloanele Comună și Creată de');
}

console.log(pass + ' trecute, ' + fail + ' eșuate');
process.exit(fail ? 1 : 0);
