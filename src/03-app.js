/* =====================================================================
   INTERFAȚĂ: stocare, stare, componente, secțiuni.
   ===================================================================== */
(function () {
'use strict';
const C = window.FPCore;
const $ = (s, r) => (r || document).querySelector(s);

/* ---------------- Stocare locală (strat separat) ---------------- */
const Store = (function () {
  const KEY = 'familia-pop:data:v2', V1KEY = 'familia-pop:data:v1', PROBE = 'familia-pop:probe', CORRUPT = 'familia-pop:corrupt-copy:';
  let ls = null;
  function probe() {
    try { ls = window.localStorage; const v = String(Date.now()) + Math.random(); ls.setItem(PROBE, v); const ok = ls.getItem(PROBE) === v; ls.removeItem(PROBE); if (!ok) ls = null; return ok; }
    catch (e) { ls = null; return false; }
  }
  function load() {
    if (!ls) return { status: 'unavailable' };
    let raw, migrated = false;
    try { raw = ls.getItem(KEY); if (raw == null) { raw = ls.getItem(V1KEY); migrated = raw != null; } } catch (e) { return { status: 'unavailable' }; }
    if (raw == null) return { status: 'empty' };
    let obj; try { obj = JSON.parse(raw); } catch (e) { return { status: 'corrupt', raw, errors: ['Conținutul salvat nu este JSON valid.'] }; }
    // Datele din versiunea cu un singur profil (v1) se convertesc; cheia veche rămâne neatinsă, ca rezervă.
    const r = C.validateRoot(obj);
    return r.ok ? { status: 'ok', root: r.root, migrated } : { status: 'corrupt', raw, errors: r.errors };
  }
  function save(data) {
    if (!ls) return { ok: false, reason: 'unavailable' };
    try { ls.setItem(KEY, JSON.stringify(C.serializeRoot(data))); return { ok: true }; }
    catch (e) { const q = e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014); return { ok: false, reason: q ? 'quota' : 'error' }; }
  }
  function keepCorrupt(raw) { if (!ls) return false; try { ls.setItem(CORRUPT + Date.now(), raw); return true; } catch (e) { return false; } }
  return { probe, load, save, keepCorrupt, KEY };
})();

/* ---------------- Stare ---------------- */
const App = {
  root: null, data: null, demo: null, mode: 'real',
  storage: { state: 'ok', savedAt: null, error: null, recovery: null },
  ui: { route: 'panou', tl: { weeks: 2, offset: 0, cats: null }, param: null, selDate: null, weekAnchor: null, todayTab: 'day', filters: { q: '', cat: '', status: 'open', goal: '', vis: '' }, weekVis: '',
        goalsTab: 'active', habitsTab: 'active', progress: { kind: '30', year: null, from: null, to: null } }
};
const D = () => (App.mode === 'demo' ? App.demo : App.data);
const S = () => D().settings;
const today = () => C.todayIn(S().timeZone);
const catById = id => S().categories.find(c => c.id === id) || null;
const goalById = id => D().goals.find(g => g.id === id) || null;
function setRoot(root) { App.root = root; App.data = root.spaces[root.activeProfileId]; }
const activePid = () => App.root.activeProfileId;
const profileName = pid => { const sp = App.root && App.root.spaces[pid]; return sp ? (sp.settings.name || 'Profil') : 'profil șters'; };
const profileColor = pid => ((App.root && App.root.profiles.find(p => p.id === pid)) || { color: '#9a9da5' }).color;
const otherNames = () => App.root.profiles.filter(p => p.id !== activePid()).map(p => profileName(p.id)).join(', ') || 'celelalte profiluri';
const multi = () => App.mode === 'real' && App.root && App.root.profiles.length > 1;
function switchTo(pid, force) {
  const FA = window.FPApp;
  if (!force && FA.beforeSwitch && FA.beforeSwitch(pid) === false) return; // ex. profil legat de un cont, fără sesiune pe acest dispozitiv
  if (App.mode !== 'real' || !C.switchProfile(App.root, pid)) return;
  App.data = App.root.spaces[pid];
  Object.assign(App.ui, { selDate: null, weekAnchor: null, param: App.ui.route === 'obiective' ? null : App.ui.param });
  persist();
  if (App.ui.route === 'obiective' && location.hash !== '#/obiective') { closeAllModals(); location.hash = '#/obiective'; }
  render();
  toast('Profil activ: ' + profileName(pid) + '.');
}
function openProfiles() {
  if (App.mode !== 'real') return toast('Ieși din Demo ca să schimbi profilul.');
  const body = h('div', { class: 'stack' },
    h('ul', { class: 'tasks' }, App.root.profiles.map(p => h('li', {}, h('button', { class: 'profile-pick', type: 'button', 'aria-pressed': String(p.id === activePid()),
      onclick: () => { m.close(); window.FPApp.switchTo(p.id); } }, h('span', { class: 'avatar', style: 'background:' + p.color, 'aria-hidden': 'true' }, profileName(p.id).charAt(0).toUpperCase()),
      h('span', {}, h('b', {}, profileName(p.id)), h('br'), h('span', { class: 'small muted' }, p.id === activePid() ? 'profil activ' : 'deschide acest profil')))))),
    h('p', { class: 'small muted' }, 'Profilurile nu au parolă și nu sunt conturi securizate: oricine folosește acest browser le poate deschide. Sarcinile marcate „Comun” apar la toate profilurile.'),
    h('a', { class: 'btn btn-ghost', href: '#/setari', onclick: navClick, style: 'align-self:flex-start' }, 'Gestionează profilurile în Setări'));
  const m = openModal('Alege profilul', body);
}

function persist() {
  if (App.mode !== 'real') return;
  const st = App.storage;
  if (st.state === 'recovery' || st.state === 'temporary') { updateStatus(); return; }
  const r = Store.save(App.root);
  if (r.ok) { st.state = 'ok'; st.savedAt = Date.now(); st.error = null; if (window.FPApp.onPersist) window.FPApp.onPersist(); }
  else { st.state = 'error'; st.error = r.reason; }
  updateStatus();
}
function commit(fn, opt) {
  fn(D());
  persist();
  if (!opt || opt.render !== false) render();
}

/* ---------------- Utilitare DOM (text tratat mereu ca text) ---------------- */
function h(tag, props) {
  const el = document.createElement(tag);
  const kids = Array.prototype.slice.call(arguments, 2);
  if (props) for (const k in props) {
    const v = props[k];
    if (v == null || v === false || k === 'value' || k === 'checked') continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  add(el, kids);
  if (props && props.value != null) el.value = props.value;
  if (props && props.checked) el.checked = true;
  return el;
}
function add(el, kids) { kids.flat(Infinity).forEach(k => { if (k == null || k === false || k === true) return; el.append(k instanceof Node ? k : document.createTextNode(String(k))); }); }
const SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, props) {
  const el = document.createElementNS(SVGNS, tag);
  for (const k in (props || {})) { const v = props[k]; if (v == null) continue; if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v); else el.setAttribute(k, String(v)); }
  Array.prototype.slice.call(arguments, 2).flat(Infinity).forEach(k => { if (k != null) el.append(k instanceof Node ? k : document.createTextNode(String(k))); });
  return el;
}
// Marchează câmpurile de formular pentru avertizarea la părăsire.
function guard(el) { el.dataset.init = el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : el.value; return el; }
function hasUnsaved() {
  return Array.prototype.some.call(document.querySelectorAll('[data-init]'), el => (el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : el.value) !== el.dataset.init);
}
let fid = 0;
const nid = p => (p || 'f') + '-' + (++fid);
function field(label, input, opt) {
  opt = opt || {};
  if (!input.id) input.id = nid('in');
  const err = h('div', { class: 'err', id: input.id + '-err', role: 'alert' });
  if (opt.help) { const hid = input.id + '-help'; input.setAttribute('aria-describedby', hid); }
  return h('div', { class: 'field' + (opt.full ? ' full' : '') }, h('label', { for: input.id }, label), input, opt.help && h('div', { class: 'help', id: input.id + '-help' }, opt.help), err);
}
function setErr(input, msg) { const e = document.getElementById(input.id + '-err'); if (e) e.textContent = msg || ''; if (msg) { input.setAttribute('aria-invalid', 'true'); input.focus(); } else input.removeAttribute('aria-invalid'); }
function selectEl(options, value, props) {
  return h('select', Object.assign({ value: value == null ? '' : value }, props || {}), options.map(o => h('option', { value: o[0] }, o[1])));
}
function catOptions(empty) { return [['', empty || '— Fără categorie']].concat(S().categories.map(c => [c.id, c.name])); }
function goalOptions(includeId) { return [['', '— Fără obiectiv']].concat(D().goals.filter(g => !g.archived || g.id === includeId).map(g => [g.id, g.title + (g.archived ? ' (arhivat)' : '')])); }
function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename, style: 'display:none' });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
}
function stamp() { const t = today(); const now = new Date(); return t + '_' + C.pad2(C.hourIn(S().timeZone, now)) + C.pad2(now.getMinutes()); }

/* ---------------- Dialoguri, toast ---------------- */
const modals = [];
function openModal(title, body, opt) {
  opt = opt || {};
  const tid = nid('mt');
  const opener = document.activeElement;
  const dlg = h('dialog', { class: 'modal' + (opt.wide ? ' wide' : ''), 'aria-labelledby': tid });
  const m = { dlg, close };
  dlg.append(h('div', { class: 'modal-head' }, h('h2', { id: tid }, title),
    h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Închide fără salvare', onclick: () => close() }, '✕')),
    h('div', { class: 'modal-body' }, body));
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); }); // Escape închide fără salvare
  document.body.append(dlg);
  modals.push(m);
  dlg.showModal();
  const f = dlg.querySelector('[autofocus]') || dlg.querySelector('.modal-body input:not([type=hidden]), .modal-body select, .modal-body textarea, .modal-body button');
  if (f) f.focus();
  function close() {
    if (!dlg.isConnected) return;
    try { dlg.close(); } catch (e) { /* deja închis */ }
    dlg.remove();
    const i = modals.indexOf(m); if (i >= 0) modals.splice(i, 1);
    if (opt.onClose) opt.onClose();
    if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
  }
  return m;
}
function closeAllModals() { modals.slice().reverse().forEach(m => m.close()); }
function actions() { return h('div', { class: 'modal-actions' }, Array.prototype.slice.call(arguments)); }
function confirmDialog(title, message, okText, danger) {
  return new Promise(resolve => {
    let done = false;
    const fin = v => { if (done) return; done = true; m.close(); resolve(v); };
    const body = h('div', { class: 'stack' }, h('p', {}, message),
      actions(h('button', { class: 'btn', type: 'button', onclick: () => fin(false) }, 'Renunț'),
              h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), type: 'button', autofocus: true, onclick: () => fin(true) }, okText || 'Confirm')));
    const m = openModal(title, body, { onClose: () => { if (!done) { done = true; resolve(false); } } });
  });
}
function toast(msg, opt) {
  opt = opt || {};
  const el = h('div', { class: 'toast' }, h('span', {}, msg));
  let timer;
  const kill = () => { clearTimeout(timer); el.remove(); };
  if (opt.action) el.append(h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { kill(); opt.onAction(); } }, opt.action));
  $('#toasts').append(el);
  timer = setTimeout(kill, opt.timeout || (opt.action ? 10000 : 4000));
}
function undoToast(msg, undo) { toast(msg, { action: 'Anulează', onAction: () => { commit(undo); toast('Ștergerea a fost anulată.'); } }); }

/* ---------------- Navigare ---------------- */
const SECTIONS = [
  { id: 'panou', label: 'Panou', ico: '◧' }, { id: 'azi', label: 'Astăzi', ico: '☀' }, { id: 'saptamana', label: 'Săptămâna', ico: '▦' }, { id: 'obiective', label: 'Obiective', ico: '◎' },
  { id: 'obiceiuri', label: 'Obiceiuri', ico: '↻' }, { id: 'progres', label: 'Progres', ico: '▲' }, { id: 'setari', label: 'Setări', ico: '⚙' }
];
function parseHash() {
  const p = (location.hash || '').replace(/^#\/?/, '').split('/');
  const sec = SECTIONS.some(s => s.id === p[0]) ? p[0] : 'panou';
  return { route: sec, param: p[1] ? decodeURIComponent(p[1]) : null };
}
let lastHash = location.hash || '#/panou';
function safeReplace(hash) { try { history.replaceState(null, '', hash); return true; } catch (e) { return false; } }
function discardGuards() { document.querySelectorAll('[data-init]').forEach(el => el.removeAttribute('data-init')); }
async function go(hash) {
  if (hash === location.hash) { closeAllModals(); return; }
  if (hasUnsaved()) { if (!(await confirmLeave())) return; discardGuards(); }
  closeAllModals();
  location.hash = hash;
}
function confirmLeave() { return confirmDialog('Modificări nesalvate', 'Ai completat un formular și nu l-ai salvat. Dacă pleci acum, modificările se pierd.', 'Pleacă fără salvare', true); }
let skipHash = false;
window.addEventListener('hashchange', async () => {
  if (skipHash) { skipHash = false; return; }
  const target = location.hash;
  if (hasUnsaved()) {
    const reverted = safeReplace(lastHash);
    if (!(await confirmLeave())) { if (!reverted) { skipHash = true; location.hash = lastHash; } return; }
    discardGuards(); closeAllModals();
    lastHash = target; if (reverted) safeReplace(target);
  } else closeAllModals();
  lastHash = location.hash;
  const r = parseHash(); App.ui.route = r.route; App.ui.param = r.param;
  render(); window.scrollTo(0, 0);
  const h1 = $('#main h1'); if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
});
window.addEventListener('beforeunload', e => { if (hasUnsaved()) { e.preventDefault(); e.returnValue = ''; } });

function renderNav() {
  const cur = App.ui.route;
  const side = $('#side-nav'); side.replaceChildren();
  SECTIONS.forEach(s => side.append(h('a', { class: 'nav-link', href: '#/' + s.id, 'aria-current': cur === s.id ? 'page' : null, onclick: navClick },
    h('span', { class: 'nav-ico', 'aria-hidden': 'true' }, s.ico), s.label)));
  const bn = $('#bottom-nav'); bn.replaceChildren();
  SECTIONS.slice(0, 4).forEach(s => bn.append(h('a', { class: 'bn-item', href: '#/' + s.id, 'aria-current': cur === s.id ? 'page' : null, onclick: navClick },
    h('span', { class: 'bn-ico', 'aria-hidden': 'true' }, s.ico), s.label)));
  const more = SECTIONS.slice(4).some(s => s.id === cur);
  const gl = $('#side-goals');
  if (gl) {
    const gs = D().goals.filter(g => !g.archived).slice(0, 8);
    gl.replaceChildren(...(gs.length ? [h('div', { class: 'side-title' }, 'Obiective')].concat(gs.map(g => { const c = catById(g.categoryId);
      return h('a', { class: 'side-goal', href: '#/obiective/' + encodeURIComponent(g.id), onclick: navClick, 'aria-current': App.ui.route === 'obiective' && App.ui.param === g.id ? 'page' : null },
        h('i', { class: 'dot', style: 'background:' + (c ? c.color : '#9a9da5'), 'aria-hidden': 'true' }), h('span', {}, g.title)); })) : []));
  }
  const uc = $('#side-user');
  if (uc) uc.replaceChildren(h('button', { type: 'button', class: 'side-user-btn', onclick: openProfiles, disabled: App.mode !== 'real', 'aria-label': 'Profil activ: ' + (S().name || '') + '. Schimbă profilul' },
    h('span', { class: 'avatar', style: App.mode === 'real' ? 'background:' + profileColor(activePid()) : null, 'aria-hidden': 'true' }, (S().name || 'D').trim().charAt(0).toUpperCase() || 'D'),
    h('span', { class: 'su-text' }, h('b', {}, S().name || 'Dănuț'), h('br'), h('span', { class: 'small muted' }, App.mode === 'demo' ? 'Mod Demo' : 'Schimbă profilul ⇅'))));
  const mp = $('#mobile-profile');
  if (mp) mp.replaceChildren(App.mode === 'real' ? h('button', { type: 'button', class: 'avatar avatar-btn', style: 'background:' + profileColor(activePid()), onclick: openProfiles, 'aria-label': 'Profil activ: ' + S().name + '. Schimbă profilul' }, (S().name || 'D').charAt(0).toUpperCase()) : '');
  bn.append(h('button', { class: 'bn-item', type: 'button', 'aria-current': more ? 'page' : null, 'aria-haspopup': 'dialog', onclick: openMoreSheet },
    h('span', { class: 'bn-ico', 'aria-hidden': 'true' }, '⋯'), more ? SECTIONS.find(s => s.id === cur).label : 'Mai multe'));
}
function navClick(e) { e.preventDefault(); go(e.currentTarget.getAttribute('href')); }
function openMoreSheet() {
  const body = h('div', { class: 'sheet-links' },
    SECTIONS.slice(4).map(s => h('a', { class: 'btn', href: '#/' + s.id, onclick: navClick }, s.ico + ' ' + s.label)),
    App.mode === 'real' ? h('button', { class: 'btn', type: 'button', onclick: () => { closeAllModals(); openProfiles(); } }, '⇅ Schimbă profilul (acum: ' + S().name + ')') : null,
    h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { closeAllModals(); App.mode === 'demo' ? exitDemo() : enterDemo(); } }, App.mode === 'demo' ? 'Ieși din Demo' : 'Deschide modul Demo'));
  openModal('Mai multe', body);
}

function updateStatus() {
  const st = App.storage;
  let text, cls = '';
  if (App.mode === 'demo') { text = 'Mod Demo — nimic nu se salvează'; cls = 'is-warn'; }
  else if (st.state === 'temporary') { text = 'Mod temporar — exportă datele înainte de închidere'; cls = 'is-warn'; }
  else if (st.state === 'recovery') { text = 'Salvare oprită — date locale nerecuperate'; cls = 'is-err'; }
  else if (st.state === 'error') { text = st.error === 'quota' ? 'Nesalvat: spațiu insuficient în browser' : 'Nesalvat: browserul a refuzat scrierea'; cls = 'is-err'; }
  else if (st.savedAt) text = '✓ Salvat local · ' + new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: S().timeZone }).format(new Date(st.savedAt));
  else text = '✓ Date locale încărcate';
  ['#save-pill', '#save-pill-m'].forEach(sel => { const el = $(sel); if (el) { el.textContent = text; el.className = 'save-pill ' + cls; } });
}
function banners() {
  const st = App.storage, out = [];
  if (App.mode === 'demo') out.push(h('div', { class: 'banner is-demo', role: 'status' }, 'MOD DEMO — date fictive pentru prezentare. Datele tale reale nu sunt afectate și nimic din Demo nu se salvează.',
    h('button', { class: 'btn btn-sm', type: 'button', onclick: exitDemo }, 'Ieși din Demo')));
  else if (st.state === 'temporary') out.push(h('div', { class: 'banner', role: 'status' }, 'Mod temporar — browserul nu permite salvarea locală aici. Exportă datele înainte de închidere.',
    h('button', { class: 'btn btn-sm', type: 'button', onclick: exportJSON }, 'Exportă JSON')));
  else if (st.state === 'error') out.push(h('div', { class: 'banner is-err', role: 'alert' }, (st.error === 'quota' ? 'Ultima modificare NU a fost salvată: spațiul de stocare al browserului e plin. ' : 'Ultima modificare NU a fost salvată: browserul a refuzat scrierea. ') + 'Exportă datele ca să nu le pierzi; poți elibera spațiu ștergând datele altor site-uri.',
    h('button', { class: 'btn btn-sm', type: 'button', onclick: exportJSON }, 'Exportă JSON')));
  else if (st.state === 'recovery') out.push(h('div', { class: 'banner is-err', role: 'alert' }, 'Datele salvate anterior în acest browser nu au putut fi citite și NU au fost suprascrise. Modificările de acum nu se salvează până alegi o variantă.',
    h('button', { class: 'btn btn-sm', type: 'button', onclick: openRecovery }, 'Opțiuni de recuperare')));
  return out;
}

/* ---------------- Randare ---------------- */
function captureFocus() {
  const a = document.activeElement;
  if (!a || a === document.body || !$('#main').contains(a)) return null;
  return { fk: a.getAttribute('data-fk'), id: a.id, s: a.selectionStart, e: a.selectionEnd };
}
function restoreFocus(f) {
  if (!f) return;
  const el = (f.fk && document.querySelector('[data-fk="' + CSS.escape(f.fk) + '"]')) || (f.id && document.getElementById(f.id));
  if (!el) return;
  el.focus({ preventScroll: true });
  try { if (f.s != null && el.setSelectionRange) el.setSelectionRange(f.s, f.e); } catch (e) { /* nu e câmp text */ }
}
function render() {
  const f = captureFocus();
  document.documentElement.setAttribute('data-theme', S().theme);
  document.body.classList.toggle('is-demo-mode', App.mode === 'demo');
  const mc = document.querySelector('meta[name=theme-color]'); if (mc) mc.setAttribute('content', S().theme === 'light' ? '#f4f2ee' : '#141518');
  renderNav(); updateStatus();
  const views = { panou: () => window.FPApp.viewDashboard(), azi: viewToday, saptamana: viewWeek, obiective: viewGoals, obiceiuri: viewHabits, progres: viewProgress, setari: viewSettings };
  const main = $('#main');
  main.replaceChildren(h('div', {}, banners()), views[App.ui.route]());
  restoreFocus(f);
}

/* ---------------- Componente sarcini ---------------- */
function chipCat(id) { const c = catById(id); return c && h('span', { class: 'chip' }, h('i', { class: 'dot', style: 'background:' + c.color, 'aria-hidden': 'true' }), c.name); }
function taskMeta(t, opt) {
  const td = today(), out = [];
  if (t.status === 'doing') out.push(h('span', { class: 'chip acc' }, '▶ În lucru'));
  if (t.status === 'done') out.push(h('span', { class: 'chip ok' }, '✓ Finalizat' + (t.completedDate ? ' ' + C.fmtShort(t.completedDate) : '')));
  if (t.status === 'cancelled') out.push(h('span', { class: 'chip' }, '✕ Anulat'));
  if (opt.showDate) out.push(h('span', { class: 'chip' }, t.plannedDate ? '📅 ' + C.fmtShort(t.plannedDate, +td.slice(0, 4)) : '📥 Inbox'));
  if (C.isOverdue(t, td)) out.push(h('span', { class: 'chip warn' }, '⚠ Restantă · termen ' + C.fmtShort(t.dueDate, +td.slice(0, 4))));
  else if (t.dueDate) out.push(h('span', { class: 'chip' }, '⏰ Termen ' + C.fmtShort(t.dueDate, +td.slice(0, 4))));
  if (t.estimateMin != null) out.push(h('span', { class: 'chip' }, '⏱ ' + C.fmtMinutes(t.estimateMin)));
  if (t.priority === 'high') out.push(h('span', { class: 'chip acc' }, '↑ Prioritate ridicată'));
  if (t.priority === 'low') out.push(h('span', { class: 'chip' }, '↓ Prioritate scăzută'));
  out.push(chipCat(t.categoryId));
  const g = goalById(t.goalId); if (g && !opt.hideGoal) out.push(h('span', { class: 'chip' }, '◎ ' + g.title));
  if (t.shared && multi()) out.push(h('span', { class: 'chip shared' }, '👥 Comun' + (t.ownerId && t.ownerId !== activePid() ? ' · de la ' + profileName(t.ownerId) : '')));
  return h('div', { class: 'meta' }, out);
}
function checkBtn(t, small) {
  const done = t.status === 'done';
  return h('button', { class: 'check', type: 'button', 'aria-pressed': String(done), 'data-fk': 'chk-' + t.id + (small ? '-w' : ''), disabled: t.status === 'cancelled',
    'aria-label': (done ? 'Redeschide: ' : 'Marchează ca finalizată: ') + t.title, onclick: () => toggleDone(t.id) }, h('span', { 'aria-hidden': 'true' }, done ? '✓' : ''));
}
function taskRow(t, opt) {
  opt = opt || {};
  const pd = opt.priorityDate;
  const isPri = pd && C.getDay(D(), pd).priorities.includes(t.id);
  const tools = h('div', { class: 'task-tools' });
  if (pd && t.plannedDate === pd && t.status !== 'cancelled') tools.append(h('button', { class: 'btn btn-icon btn-ghost star', type: 'button', 'aria-pressed': String(!!isPri), 'data-fk': 'pri-' + t.id,
    'aria-label': (isPri ? 'Scoate din prioritățile zilei: ' : 'Alege ca prioritate a zilei: ') + t.title, onclick: () => togglePri(pd, t.id) }, isPri ? '★' : '☆'));
  tools.append(h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-haspopup': 'dialog', 'data-fk': 'act-' + t.id, 'aria-label': 'Acțiuni pentru: ' + t.title, onclick: () => openTaskActions(t.id) }, '⋯'));
  return h('li', { class: 'task' + (t.status === 'done' ? ' is-done' : '') + (t.status === 'cancelled' ? ' is-cancelled' : '') + (isPri ? ' is-pri' : '') },
    checkBtn(t), h('div', { class: 'task-main' }, h('button', { class: 'task-title', type: 'button', 'data-fk': 'ttl-' + t.id, onclick: () => openTaskForm(t.id) }, t.title), taskMeta(t, opt)), tools);
}
function taskList(tasks, opt) { return h('ul', { class: 'tasks' }, tasks.map(t => taskRow(t, opt))); }
function sortTasks(arr) {
  const so = { doing: 0, todo: 1, done: 2, cancelled: 3 }, po = { high: 0, medium: 1, low: 2 };
  return arr.slice().sort((a, b) => so[a.status] - so[b.status] || po[a.priority] - po[b.priority] || (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.createdAt.localeCompare(b.createdAt));
}
function toggleDone(id) {
  const t = C.findTask(D(), id); if (!t) return;
  const wasDone = t.status === 'done';
  commit(d => C.setTaskStatus(d, id, wasDone ? 'todo' : 'done', today()));
  toast(wasDone ? 'Sarcina a fost redeschisă.' : 'Sarcină finalizată.');
}
function togglePri(date, id) {
  let res; commit(d => { res = C.togglePriority(d, date, id); });
  if (!res.ok) toast(res.reason);
}
function deleteTaskUI(id) {
  let info; commit(d => { info = C.deleteTask(d, id); });
  if (info) undoToast('Sarcina „' + info.task.title + '” a fost ștearsă.', d => C.restoreTask(d, info));
}

/* ---------------- Formular sarcină ---------------- */
function openQuickAdd(date) {
  const td = today();
  const t = h('input', { type: 'text', autofocus: true, maxlength: 300, placeholder: 'Ce ai de făcut?', autocomplete: 'off', enterkeyhint: 'done' });
  const opts = [];
  if (date && date !== td) opts.push([date, C.fmtLong(date)]);
  opts.push([td, 'Azi (' + C.fmtShort(td) + ')'], [C.addDays(td, 1), 'Mâine (' + C.fmtShort(C.addDays(td, 1)) + ')'], ['', 'Inbox (fără dată)']);
  const when = selectEl(opts, date === undefined ? '' : (date || ''));
  const shareCb = multi() ? h('input', { type: 'checkbox', id: 'qa-shared', checked: !!S().shareByDefault }) : null;
  guard(t);
  const form = h('form', { class: 'stack', novalidate: true },
    field('Titlu', t, { help: 'Doar titlul este obligatoriu. Enter salvează, Escape închide fără salvare.' }),
    field('Când', when),
    shareCb ? h('label', { class: 'check-line', for: 'qa-shared' }, shareCb, '👥 Comun — apare și la ' + otherNames()) : null,
    actions(h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { const title = t.value; const pd = when.value || null; t.dataset.init = t.value; m.close(); openTaskForm(null, { title, plannedDate: pd, shared: !!(shareCb && shareCb.checked) }); } }, 'Mai multe detalii…'),
            h('button', { class: 'btn btn-primary', type: 'submit' }, 'Adaugă')));
  form.addEventListener('submit', e => {
    e.preventDefault();
    const title = t.value.trim();
    if (!title) return setErr(t, 'Scrie un titlu pentru sarcină.');
    const own = App.mode === 'real' ? activePid() : null;
    commit(d => d.tasks.push(C.makeTask({ title, plannedDate: when.value || null, ownerId: own, shared: !!(shareCb && shareCb.checked) })));
    t.dataset.init = t.value; m.close();
    toast(when.value ? 'Sarcină adăugată pentru ' + C.fmtShort(when.value) + '.' : 'Sarcină adăugată în Inbox.');
  });
  const m = openModal('Sarcină nouă', form);
}
function openTaskForm(id, preset) {
  const d = D(), td = today();
  const t = id ? C.findTask(d, id) : null;
  if (id && !t) return toast('Sarcina nu mai există.');
  const v = t ? Object.assign({}, t) : Object.assign({ title: '', categoryId: null, goalId: null, plannedDate: null, dueDate: null, priority: 'medium', estimateMin: null, notes: '', status: 'todo', completedDate: null }, preset || {});
  const f = {
    title: h('input', { type: 'text', value: v.title, maxlength: 300, autofocus: true, autocomplete: 'off' }),
    status: selectEl(Object.keys(C.STATUS).map(k => [k, C.STATUS[k]]), v.status),
    cat: selectEl(catOptions().concat(v.categoryId && !catById(v.categoryId) ? [[v.categoryId, 'Categorie din alt profil (păstrată)']] : []), v.categoryId),
    goal: selectEl(goalOptions(v.goalId).concat(v.goalId && !goalById(v.goalId) ? [[v.goalId, 'Obiectiv din profilul ' + (App.root ? profileName(v.ownerId) : 'altui profil') + ' (păstrat)']] : []), v.goalId),
    planned: h('input', { type: 'date', value: v.plannedDate || '' }),
    due: h('input', { type: 'date', value: v.dueDate || '' }),
    pri: selectEl([['high', 'Ridicată'], ['medium', 'Medie'], ['low', 'Scăzută']], v.priority),
    est: h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 1440, step: 5, value: v.estimateMin == null ? '' : v.estimateMin, placeholder: 'ex. 30' }),
    completed: h('input', { type: 'date', value: v.completedDate || td }),
    notes: h('textarea', { rows: 3, maxlength: 5000, value: v.notes })
  };
  Object.values(f).forEach(guard);
  if (preset && !t) Object.values(f).forEach(el => { if (el !== f.title || true) el.dataset.init = '\u0000'; }); // formular nou precompletat = nesalvat
  const canUnshare = !t || !t.shared || !t.ownerId || App.mode !== 'real' || t.ownerId === activePid();
  const shareIn = multi() ? guard(h('input', { type: 'checkbox', id: 'tf-shared', checked: !!v.shared, disabled: !canUnshare })) : null;
  if (shareIn && preset && !t) shareIn.dataset.init = '\u0000';
  const shareBox = shareIn ? h('div', { class: 'full' }, h('label', { class: 'check-line', for: 'tf-shared' }, shareIn, '👥 Comun — apare și la ' + otherNames() + ' în calendar și liste'),
    !canUnshare ? h('p', { class: 'small muted' }, 'Creată de ' + profileName(t.ownerId) + '. Doar ' + profileName(t.ownerId) + ' o poate face personală.') : null) : null;
  const compWrap = field('Data finalizării', f.completed, { help: 'Se păstrează separat de data planificată.' });
  const syncComp = () => { compWrap.style.display = f.status.value === 'done' ? '' : 'none'; };
  f.status.addEventListener('change', syncComp); syncComp();
  const form = h('form', { class: 'stack', novalidate: true },
    h('div', { class: 'fgrid' },
      h('div', { class: 'full' }, field('Titlu (obligatoriu)', f.title)),
      field('Stare', f.status), field('Prioritate', f.pri),
      field('Categorie', f.cat), field('Obiectiv asociat', f.goal),
      field('Data planificată', f.planned, { help: 'Ziua în care vrei să lucrezi. Fără dată → Inbox.' }),
      field('Termen-limită', f.due, { help: 'Când trebuie să fie gata. Diferit de data planificată.' }),
      field('Durată estimată (minute)', f.est), compWrap,
      h('div', { class: 'full' }, field('Note', f.notes)),
      shareBox),
    actions(t && h('button', { class: 'btn btn-danger', type: 'button', onclick: () => { Object.values(f).forEach(el => { el.dataset.init = el.value; }); m.close(); deleteTaskUI(t.id); } }, 'Șterge'),
            h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'),
            h('button', { class: 'btn btn-primary', type: 'submit' }, 'Salvează')));
  form.addEventListener('submit', e => {
    e.preventDefault();
    const title = f.title.value.trim();
    if (!title) return setErr(f.title, 'Titlul este obligatoriu.');
    setErr(f.title, '');
    let est = null;
    if (f.est.value !== '') { est = Number(f.est.value); if (!Number.isInteger(est) || est < 0 || est > 1440) return setErr(f.est, 'Introdu un număr întreg de minute, între 0 și 1440.'); }
    setErr(f.est, '');
    for (const k of ['planned', 'due', 'completed']) if (f[k].value && !C.isISODate(f[k].value)) return setErr(f[k], 'Dată invalidă. Alege o dată din calendar.');
    if (f.status.value === 'done' && !f.completed.value) return setErr(f.completed, 'Alege data finalizării.');
    const vals = { title, status: f.status.value, categoryId: f.cat.value || null, goalId: f.goal.value || null, plannedDate: f.planned.value || null, dueDate: f.due.value || null,
      priority: f.pri.value, estimateMin: est, notes: f.notes.value, completedDate: f.status.value === 'done' ? f.completed.value : null };
    const wantShared = shareIn ? shareIn.checked : (t ? !!t.shared : false);
    commit(dd => {
      if (t) { const x = C.findTask(dd, t.id); if (!x) return; const oldPlanned = x.plannedDate; Object.assign(x, vals, { updatedAt: new Date().toISOString() }); if (oldPlanned !== x.plannedDate) C.removeFromPriorities(dd, x.id, x.plannedDate);
        if (shareIn && wantShared !== !!x.shared) C.setShared(x, wantShared, activePid()); }
      else dd.tasks.push(C.makeTask(Object.assign(vals, { ownerId: App.mode === 'real' ? activePid() : null, shared: wantShared })));
    });
    Object.values(f).forEach(el => { el.dataset.init = el.value; });
    if (shareIn) shareIn.dataset.init = String(shareIn.checked);
    m.close();
    toast(t ? 'Modificări salvate.' : (vals.plannedDate ? 'Sarcină adăugată.' : 'Sarcină adăugată în Inbox.'));
  });
  const m = openModal(t ? 'Editează sarcina' : 'Sarcină nouă', form, { wide: true });
}
function openTaskActions(id) {
  const t = C.findTask(D(), id); if (!t) return;
  const td = today();
  const dateIn = h('input', { type: 'date', value: t.plannedDate || td });
  const setStatus = s => { m.close(); commit(d => C.setTaskStatus(d, id, s, today())); toast('Stare: ' + C.STATUS[s] + '.'); };
  const move = date => { m.close(); commit(d => C.moveTask(d, id, date)); toast(date ? 'Mutată pe ' + C.fmtShort(date) + '. Termenul-limită nu s-a schimbat.' : 'Mutată în Inbox.'); };
  const body = h('div', { class: 'stack' },
    h('p', { class: 'muted' }, t.title),
    h('div', {}, h('div', { class: 'section-title', id: 'st-lbl' }, 'Stare'),
      h('div', { class: 'seg', role: 'group', 'aria-labelledby': 'st-lbl' }, Object.keys(C.STATUS).map(s => h('button', { type: 'button', 'aria-pressed': String(t.status === s), onclick: () => setStatus(s) }, C.STATUS[s])))),
    h('div', {}, h('div', { class: 'section-title' }, 'Mută (termenul-limită rămâne neschimbat)'),
      h('div', { class: 'row' }, h('button', { class: 'btn btn-sm', type: 'button', onclick: () => move(td) }, 'Azi'), h('button', { class: 'btn btn-sm', type: 'button', onclick: () => move(C.addDays(td, 1)) }, 'Mâine'),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => move(null) }, 'Inbox')),
      h('form', { class: 'row', style: 'margin-top:8px', onsubmit: e => { e.preventDefault(); if (!C.isISODate(dateIn.value)) return toast('Alege o dată validă.'); move(dateIn.value); } },
        h('label', { class: 'sr-only', for: 'mv-date' }, 'Dată nouă'), Object.assign(dateIn, { id: 'mv-date', style: 'width:auto;flex:1' }), h('button', { class: 'btn btn-sm', type: 'submit' }, 'Mută la data aleasă'))),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: () => { m.close(); openTaskForm(id); } }, '✎ Editează'),
      h('button', { class: 'btn', type: 'button', onclick: () => { m.close(); commit(d => C.duplicateTask(d, id)); toast('Sarcina a fost duplicată.'); } }, '⧉ Duplică'),
      multi() ? h('button', { class: 'btn', type: 'button', onclick: () => {
        m.close(); let ok = true; commit(d => { const x = C.findTask(d, id); ok = C.setShared(x, !x.shared, activePid()); });
        toast(!ok ? 'Doar ' + profileName(t.ownerId) + ' poate face personală această sarcină.' : C.findTask(D(), id).shared ? 'Sarcina e acum comună cu ' + otherNames() + '.' : 'Sarcina e acum personală.');
      } }, t.shared ? '🔒 Fă personală' : '👥 Fă comună') : null,
      h('button', { class: 'btn btn-danger', type: 'button', onclick: () => { m.close(); deleteTaskUI(id); } }, '🗑 Șterge')));
  const m = openModal('Acțiuni', body);
}

/* ---------------- ASTĂZI ---------------- */
function greeting() { const hr = C.hourIn(S().timeZone); return hr >= 5 && hr < 12 ? 'Bună dimineața' : hr >= 12 && hr < 18 ? 'Bună ziua' : 'Bună seara'; }
function viewToday() {
  const d = D(), td = today();
  const sel = App.ui.selDate && C.isISODate(App.ui.selDate) ? App.ui.selDate : td;
  const setSel = v => { App.ui.selDate = v; render(); };
  const dateIn = h('input', { type: 'date', id: 'today-date', value: sel, 'aria-label': 'Alege data', onchange: e => { if (C.isISODate(e.target.value)) setSel(e.target.value); } });
  const inboxCount = d.tasks.filter(t => !t.plannedDate && C.isOpen(t)).length;
  const tab = App.ui.todayTab;
  const tabBtn = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === id), 'data-fk': 'tab-' + id, onclick: () => { App.ui.todayTab = id; render(); } }, label);
  const head = h('div', { class: 'page-head' },
    h('div', {}, h('h1', {}, sel === td ? greeting() + ', ' + (S().name || 'Dănuț') : 'Planul zilei'),
      h('p', { class: 'sub' }, C.fmtLong(sel) + (sel === td ? ' · azi' : sel < td ? ' · în trecut' : ' · în viitor'))),
    h('div', { class: 'date-nav' },
      h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Ziua anterioară', 'data-fk': 'prev-day', onclick: () => setSel(C.addDays(sel, -1)) }, '‹'), dateIn,
      h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Ziua următoare', 'data-fk': 'next-day', onclick: () => setSel(C.addDays(sel, 1)) }, '›'),
      h('button', { class: 'btn', type: 'button', disabled: sel === td, onclick: () => setSel(td) }, 'Revino la azi')));
  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Vizualizare sarcini' }, tabBtn('day', 'Planul zilei'), tabBtn('inbox', 'Inbox (' + inboxCount + ')'), tabBtn('all', 'Toate sarcinile'));
  let body;
  if (tab === 'inbox') body = viewInbox();
  else if (tab === 'all') body = viewAllTasks();
  else body = viewDay(sel, td);
  return h('div', {}, head, tabs, body);
}
function welcomeCard() {
  const d = D();
  if (App.mode !== 'real' || d.tasks.length || d.goals.length || d.habits.length) return null;
  return h('div', { class: 'card' }, h('h2', {}, 'Bun venit! Aplicația pornește goală, fără date inventate.'),
    h('p', { class: 'muted', style: 'margin:6px 0 12px' }, 'Începe cu un pas mic. Datele rămân în acest browser; fă din când în când un export din Setări.'),
    h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openQuickAdd(App.ui.selDate || today()) }, '＋ Prima sarcină'),
      h('a', { class: 'btn', href: '#/obiective', onclick: navClick }, '◎ Obiectivele de pornire'), h('a', { class: 'btn', href: '#/obiceiuri', onclick: navClick }, '↻ Alege obiceiuri'),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: enterDemo }, 'Vezi un Demo')));
}
function viewDay(sel, td) {
  const d = D();
  const day = C.getDay(d, sel);
  const tasks = sortTasks(d.tasks.filter(t => t.plannedDate === sel));
  const pris = day.priorities.map(id => C.findTask(d, id)).filter(Boolean);
  const rest = tasks.filter(t => !day.priorities.includes(t.id));
  const est = C.dayEstimate(d, sel);
  // Tura
  const tpls = S().shiftTemplates;
  const sh = day.shift;
  const shiftBtns = h('div', { class: 'seg', role: 'group', 'aria-label': 'Tura zilei' },
    tpls.map(tp => h('button', { type: 'button', 'aria-pressed': String(!!sh && sh.templateId === tp.id), 'data-fk': 'sh-' + tp.id,
      onclick: () => commit(dd => C.setShift(dd, sel, tp, sh && sh.kind === 'custom' ? sh.start : null, sh && sh.kind === 'custom' ? sh.end : null)) },
      tp.name, tp.kind === 'work' && h('span', { class: 'seg-sub' }, tp.start + '–' + tp.end))),
    h('button', { type: 'button', 'aria-pressed': String(!sh), 'data-fk': 'sh-none', onclick: () => commit(dd => C.setShift(dd, sel, null)) }, 'Nesetat'));
  let custom = null;
  if (sh && sh.kind === 'custom') {
    const tpl = tpls.find(x => x.id === sh.templateId) || { id: sh.templateId, name: sh.name, kind: 'custom' };
    const sIn = h('input', { type: 'time', value: sh.start || '', id: 'cs-start' }), eIn = h('input', { type: 'time', value: sh.end || '', id: 'cs-end' });
    const save = () => commit(dd => C.setShift(dd, sel, tpl, sIn.value || null, eIn.value || null));
    sIn.addEventListener('change', save); eIn.addEventListener('change', save);
    custom = h('div', { class: 'fgrid', style: 'margin-top:10px' }, field('Început', sIn), field('Sfârșit', eIn));
  }
  const shiftCard = h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Tura'), h('span', { class: 'hint' }, 'Se salvează doar pentru ' + C.fmtShort(sel))), shiftBtns, custom);
  // Timp
  const avIn = h('input', { type: 'number', id: 'avail', inputmode: 'numeric', min: 0, max: 1440, step: 5, value: day.availableMin == null ? '' : day.availableMin, placeholder: 'ex. 90' });
  avIn.addEventListener('change', () => {
    const v = avIn.value === '' ? null : Number(avIn.value);
    if (v !== null && (!Number.isInteger(v) || v < 0 || v > 1440)) { setErr(avIn, 'Introdu minute întregi între 0 și 1440, sau lasă gol.'); return; }
    commit(dd => C.setAvailable(dd, sel, v));
  });
  let capacity;
  if (day.availableMin == null) capacity = h('p', { class: 'muted small' }, 'Nu ai introdus timpul disponibil, deci nu calculez o capacitate.');
  else if (est.open > day.availableMin) capacity = h('p', { class: 'warnbox', role: 'status' }, '⚠ Estimările deschise (' + C.fmtMinutes(est.open) + ') depășesc timpul disponibil (' + C.fmtMinutes(day.availableMin) + ') cu ' + C.fmtMinutes(est.open - day.availableMin) + '.');
  else capacity = h('p', { class: 'okbox' }, '✓ Estimările deschise încap în timpul disponibil (rămân ' + C.fmtMinutes(day.availableMin - est.open) + ').');
  const timeCard = h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Timp estimat'), h('span', { class: 'hint' }, 'estimări, nu timp lucrat')),
    h('div', { class: 'stat-line' }, h('span', {}, 'Total zi: ', h('b', {}, C.fmtMinutes(est.total))), h('span', {}, 'Încă deschis: ', h('b', {}, C.fmtMinutes(est.open))),
      est.missing ? h('span', { class: 'muted' }, est.missing + ' sarcin' + (est.missing === 1 ? 'ă' : 'i') + ' fără estimare') : null),
    h('div', { style: 'margin-top:12px' }, field('Timp disponibil pentru proiecte (minute)', avIn, { help: 'Opțional. Doar tu știi cât timp ai liber în această zi.' })), capacity);
  // Priorități + sarcini
  const addBtn = h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openQuickAdd(sel) }, '＋ Adaugă');
  const priCard = h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Prioritățile zilei (' + pris.length + '/3)'), h('span', { class: 'hint' }, 'Atinge ☆ pe o sarcină ca s-o alegi')),
    pris.length ? taskList(pris, { priorityDate: sel }) : h('p', { class: 'muted' }, tasks.length ? 'Alege până la trei sarcini importante cu ☆.' : 'Nu ai sarcini planificate în această zi.'));
  const taskCard = h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Celelalte sarcini ale zilei'), addBtn),
    rest.length ? taskList(rest, { priorityDate: sel }) : h('div', { class: 'empty' }, h('span', {}, pris.length ? 'Toate sarcinile zilei sunt în priorități.' : 'Nimic planificat pentru ' + C.fmtShort(sel) + '.'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openQuickAdd(sel) }, '＋ Adaugă o sarcină')));
  const dueHere = sortTasks(d.tasks.filter(t => t.dueDate === sel && t.plannedDate !== sel && C.isOpen(t)));
  const dueCard = dueHere.length ? h('div', { class: 'card' }, h('h2', { style: 'margin-bottom:10px' }, 'Cu termen-limită în această zi'), taskList(dueHere, { showDate: true })) : null;
  // Restante + de replanificat (doar pentru azi)
  let side = [];
  if (sel === td) {
    const over = sortTasks(d.tasks.filter(t => C.isOverdue(t, td)));
    const repl = sortTasks(d.tasks.filter(t => C.needsReplan(t, td)));
    if (over.length) side.push(h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, '⚠ Restante (' + over.length + ')'), h('span', { class: 'hint' }, 'termen-limită depășit')), taskList(over, { showDate: true })));
    if (repl.length) side.push(h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'De replanificat (' + repl.length + ')'),
      h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openReplan() }, 'Replanifică…')),
      h('p', { class: 'muted small', style: 'margin-bottom:8px' }, 'Planificate în trecut și neterminate. Nu le mut automat.'), taskList(repl, { showDate: true })));
  }
  return h('div', {}, welcomeCard(), h('div', { class: 'grid-2', style: welcomeCard() ? 'margin-top:16px' : '' },
    h('div', {}, priCard, taskCard, dueCard),
    h('div', {}, shiftCard, timeCard, habitsTodayCard(sel, td), side)));
}
function habitsTodayCard(sel, td) {
  const d = D();
  const list = d.habits.filter(x => !x.archived && C.isScheduled(x, sel));
  const future = sel > td;
  const items = list.map(x => {
    const r = C.habitRule(x, sel), v = (d.habitLogs[x.id] || {})[sel], met = C.isMet(x, v, sel);
    let ctrl;
    if (r.type === 'check') ctrl = h('button', { class: 'btn btn-sm', type: 'button', 'aria-pressed': String(met), disabled: future, 'data-fk': 'hb-' + x.id,
      'aria-label': (met ? 'Debifează: ' : 'Bifează ca făcut: ') + x.name, onclick: () => commit(dd => C.setHabitLog(dd, x.id, sel, met ? null : 1, today())) }, met ? '✓ Făcut' : 'Bifează');
    else {
      const q = h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: v == null ? '' : v, disabled: future, 'data-fk': 'hq-' + x.id, 'aria-label': x.name + ' — valoare în ' + r.unit });
      q.addEventListener('change', () => { const n = q.value === '' ? null : Number(q.value); if (n != null && !(n >= 0)) return toast('Introdu un număr pozitiv.'); commit(dd => C.setHabitLog(dd, x.id, sel, n, today())); });
      ctrl = h('div', { class: 'qty' }, q, h('span', { class: 'muted small' }, '/ ' + r.target + ' ' + r.unit));
    }
    return h('li', { class: 'habit-today' }, h('div', {}, h('div', { style: 'font-weight:600' }, x.name), h('div', { class: 'small ' + (met ? 'okbox' : 'muted') }, met ? '✓ Îndeplinit' : (future ? 'Zi viitoare' : 'Încă neîndeplinit'))), ctrl);
  });
  return h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Obiceiuri programate'), h('a', { href: '#/obiceiuri', onclick: navClick, class: 'small' }, 'Gestionează')),
    future && list.length ? h('p', { class: 'muted small', style: 'margin-bottom:8px' }, 'Nu poți înregistra în viitor.') : null,
    list.length ? h('ul', { class: 'tasks' }, items) : h('p', { class: 'muted' }, d.habits.length ? 'Niciun obicei programat în această zi.' : 'Nu ai obiceiuri active încă.'));
}
function viewInbox() {
  const list = D().tasks.filter(t => !t.plannedDate && C.isOpen(t)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Inbox'), h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openQuickAdd(null) }, '＋ Adaugă în Inbox')),
    h('p', { class: 'muted small', style: 'margin-bottom:10px' }, 'Sarcini fără dată planificată. Nu devin restante decât dacă au termen-limită depășit. Folosește ⋯ ca să le planifici.'),
    list.length ? taskList(list, {}) : h('div', { class: 'empty' }, h('strong', {}, 'Inbox gol.'), h('span', {}, 'Ideile fără dată ajung aici.')));
}
function viewAllTasks() {
  const d = D(), f = App.ui.filters;
  const q = h('input', { type: 'search', id: 'f-q', value: f.q, placeholder: 'Caută după titlu…', autocomplete: 'off', 'aria-label': 'Caută după titlu', oninput: e => { f.q = e.target.value; render(); } });
  const cat = selectEl(catOptions('Toate categoriile'), f.cat, { id: 'f-cat', 'aria-label': 'Filtru categorie', onchange: e => { f.cat = e.target.value; render(); } });
  const st = selectEl([['', 'Toate stările'], ['open', 'Deschise (de făcut + în lucru)']].concat(Object.keys(C.STATUS).map(k => [k, C.STATUS[k]])), f.status, { id: 'f-st', 'aria-label': 'Filtru stare', onchange: e => { f.status = e.target.value; render(); } });
  const gl = selectEl([['', 'Toate obiectivele'], ['none', 'Fără obiectiv']].concat(d.goals.map(g => [g.id, g.title])), f.goal, { id: 'f-goal', 'aria-label': 'Filtru obiectiv', onchange: e => { f.goal = e.target.value; render(); } });
  const vis = multi() ? selectEl([['', 'Toate (comune + personale)'], ['shared', '👥 Doar comune'], ['mine', 'Doar personale']], f.vis, { id: 'f-vis', 'aria-label': 'Filtru vizibilitate', onchange: e => { f.vis = e.target.value; render(); } }) : null;
  const norm = s => s.toLocaleLowerCase('ro').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const nq = norm(f.q.trim());
  const res = sortTasks(d.tasks.filter(t => (!nq || norm(t.title).includes(nq)) && (!f.cat || t.categoryId === f.cat) &&
    (!f.status || (f.status === 'open' ? C.isOpen(t) : t.status === f.status)) && (!f.goal || (f.goal === 'none' ? !t.goalId : t.goalId === f.goal)) && (!vis || !f.vis || (f.vis === 'shared' ? t.shared : !t.shared))));
  return h('div', { class: 'card' }, h('div', { class: 'filters' }, h('div', { class: 'f-q' }, q), cat, st, gl, vis),
    h('p', { class: 'muted small', role: 'status', style: 'margin-bottom:10px' }, res.length + ' sarcin' + (res.length === 1 ? 'ă găsită' : 'i găsite') + ' din ' + d.tasks.length),
    res.length ? taskList(res, { showDate: true }) : h('div', { class: 'empty' }, d.tasks.length ? 'Nicio sarcină nu corespunde filtrelor.' : 'Nu ai încă sarcini.',
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openQuickAdd(null) }, '＋ Sarcină nouă')));
}

/* ---------------- Replanificare cu previzualizare ---------------- */
function openReplan(onlyIds) {
  const d = D(), td = today();
  const cands = sortTasks(d.tasks.filter(t => C.needsReplan(t, td) && (!onlyIds || onlyIds.includes(t.id))));
  if (!cands.length) return toast('Nu există sarcini neterminate planificate în trecut.');
  const sel = new Set(cands.map(t => t.id));
  let mode = 'today';
  const custom = h('input', { type: 'date', value: C.addDays(td, 1), id: 'rp-date' });
  const target = () => mode === 'today' ? td : mode === 'tomorrow' ? C.addDays(td, 1) : mode === 'inbox' ? null : (C.isISODate(custom.value) ? custom.value : undefined);
  const prev = h('ul', { class: 'preview-list', 'aria-live': 'polite' });
  const applyBtn = h('button', { class: 'btn btn-primary', type: 'submit' });
  const draw = () => {
    const tg = target();
    prev.replaceChildren(...cands.map(t => {
      const cb = h('input', { type: 'checkbox', checked: sel.has(t.id), id: 'rp-' + t.id, onchange: e => { e.target.checked ? sel.add(t.id) : sel.delete(t.id); draw(); } });
      return h('li', {}, h('label', { class: 'check-line', for: 'rp-' + t.id }, cb, h('span', { style: 'font-weight:600' }, t.title)),
        h('div', { class: 'small muted' }, sel.has(t.id) ? ('Planificat: ' + C.fmtShort(t.plannedDate) + ' → ' + (tg === undefined ? '?' : tg ? C.fmtShort(tg) : 'Inbox') +
          ' · Termen-limită: ' + (t.dueDate ? C.fmtShort(t.dueDate) : 'fără') + ' (neschimbat)') : 'Rămâne neschimbată.'));
    }));
    applyBtn.textContent = 'Aplică pentru ' + sel.size + ' sarcin' + (sel.size === 1 ? 'ă' : 'i');
    applyBtn.disabled = !sel.size || tg === undefined;
  };
  const radios = [['today', 'Azi (' + C.fmtShort(td) + ')'], ['tomorrow', 'Mâine'], ['inbox', 'Inbox (fără dată)'], ['date', 'Dată aleasă']].map(([v, l]) =>
    h('label', { class: 'check-line' }, h('input', { type: 'radio', name: 'rp-mode', value: v, checked: v === mode, onchange: () => { mode = v; draw(); } }), l));
  custom.addEventListener('change', () => { mode = 'date'; const r = form.querySelector('input[value=date]'); if (r) r.checked = true; draw(); });
  const form = h('form', { class: 'stack' }, h('fieldset', { style: 'border:0;padding:0;margin:0' }, h('legend', { class: 'section-title' }, 'Mută pe'), h('div', { class: 'row' }, radios), custom),
    h('div', { class: 'section-title' }, 'Previzualizare'), prev, actions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'), applyBtn));
  form.addEventListener('submit', e => {
    e.preventDefault(); const tg = target(); if (tg === undefined || !sel.size) return;
    const n = sel.size; commit(dd => sel.forEach(id => C.moveTask(dd, id, tg))); m.close();
    toast(n + ' sarcin' + (n === 1 ? 'ă replanificată' : 'i replanificate') + '. Termenele-limită nu s-au schimbat.');
  });
  draw();
  const m = openModal('Replanifică sarcinile neterminate', form, { wide: true });
}

/* ---------------- SĂPTĂMÂNA ---------------- */
function viewWeek() {
  const d = D(), td = today(), ws = S().weekStart;
  const anchor = App.ui.weekAnchor || td;
  const days = C.weekDates(anchor, ws);
  const isCur = days.includes(td);
  const setA = v => { App.ui.weekAnchor = v; render(); };
  const replN = d.tasks.filter(t => C.needsReplan(t, td)).length;
  let wTotal = 0, wDone = 0, wMin = 0;
  const cols = days.map(date => {
    const day = C.getDay(d, date);
    const wv = multi() ? App.ui.weekVis : '';
    const ts = sortTasks(d.tasks.filter(t => t.plannedDate === date && (!wv || (wv === 'shared' ? t.shared : !t.shared))));
    const others = multi() ? App.root.profiles.filter(p => p.id !== activePid()).map(p => { const os = window.FPApp.otherShift(p.id, date);
      return os ? h('span', { class: 'small other-shift' }, h('i', { class: 'dot', style: 'background:' + p.color, 'aria-hidden': 'true' }), profileName(p.id) + ': ' + os.name + (os.start && os.end ? ' ' + os.start + '–' + os.end : '')) : null; }) : [];
    const est = C.dayEstimate(d, date);
    wTotal += ts.filter(t => t.status !== 'cancelled').length; wDone += ts.filter(t => t.status === 'done').length; wMin += est.total;
    const sh = day.shift;
    const shSel = selectEl([['', '— Tură nesetată']].concat(S().shiftTemplates.map(tp => [tp.id, tp.name])), sh ? sh.templateId : '',
      { 'aria-label': 'Tura pentru ' + C.fmtLong(date), 'data-fk': 'wsh-' + date });
    shSel.addEventListener('change', () => {
      const tp = S().shiftTemplates.find(x => x.id === shSel.value);
      if (tp && tp.kind === 'custom') return openCustomShift(date, tp);
      commit(dd => C.setShift(dd, date, tp || null));
    });
    const shText = sh ? (sh.start && sh.end ? sh.start + '–' + sh.end : sh.kind === 'off' ? 'Zi liberă' : sh.kind === 'custom' ? 'Ore nesetate' : '') : '';
    const items = ts.map(t => {
      const pri = day.priorities.includes(t.id);
      return h('li', { class: 'wtask' + (t.status === 'done' ? ' is-done' : '') + (pri ? ' is-pri' : '') }, checkBtn(t, true),
        h('button', { class: 'task-title', type: 'button', 'data-fk': 'wt-' + t.id, onclick: () => openTaskForm(t.id) },
          pri ? h('span', { 'aria-label': 'Prioritate: ' }, '★ ') : null, t.shared && multi() ? h('span', { 'aria-label': 'Comun: ', title: 'Comun' }, '👥 ') : null, t.title, t.status === 'cancelled' ? ' (anulat)' : '', t.estimateMin != null ? h('span', { class: 'muted' }, ' · ' + t.estimateMin + ' min') : '',
          C.isOverdue(t, td) ? h('span', { class: 'chip warn', style: 'margin-left:4px' }, 'Restantă') : ''),
        h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Mută: ' + t.title, 'data-fk': 'wm-' + t.id, onclick: () => openMoveDay(t.id, days) }, '⇄'));
    });
    const dw = C.weekday(date);
    return h('section', { class: 'wday' + (date === td ? ' is-today' : ''), 'aria-label': C.fmtLong(date) },
      h('div', { class: 'wday-side' },
        h('div', { class: 'wday-head' }, h('strong', {}, C.WEEKDAYS[dw].replace(/^./, c => c.toUpperCase())), h('span', { class: 'muted small' }, C.fmtShort(date))),
        date === td ? h('span', { class: 'chip acc', style: 'align-self:flex-start' }, 'Azi') : null,
        shSel, shText ? h('span', { class: 'small muted' }, shText) : null, others,
        h('span', { class: 'small' }, '⏱ ', h('b', {}, C.fmtMinutes(est.total)), ' planificate')),
      h('div', { class: 'wday-body' },
        items.length ? h('ul', { class: 'wtasks' }, items) : h('span', { class: 'small muted' }, 'Nimic planificat'),
        h('button', { class: 'btn btn-sm btn-ghost', type: 'button', style: 'align-self:flex-start', 'aria-label': 'Adaugă sarcină pe ' + C.fmtLong(date), onclick: () => openQuickAdd(date) }, '＋ Adaugă')));
  });
  const head = h('div', { class: 'page-head' },
    h('div', {}, h('h1', {}, 'Săptămâna'), h('p', { class: 'sub' }, C.fmtRange(days[0], days[6]) + (isCur ? ' · săptămâna curentă' : ''))),
    h('div', { class: 'toolbar' },
      h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Săptămâna anterioară', 'data-fk': 'wprev', onclick: () => setA(C.addDays(days[0], -7)) }, '‹'),
      h('button', { class: 'btn', type: 'button', disabled: isCur, 'aria-label': 'Revino la săptămâna curentă', onclick: () => setA(td) }, 'Săptămâna curentă'),
      h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Săptămâna următoare', 'data-fk': 'wnext', onclick: () => setA(C.addDays(days[0], 7)) }, '›')));
  const summary = h('div', { class: 'kpis' },
    kpi('Sarcini planificate', String(wTotal), 'fără cele anulate'), kpi('Finalizate', String(wDone), wTotal ? 'din ' + wTotal : 'nimic planificat'),
    kpi('Minute planificate', C.fmtMinutes(wMin), 'estimări'));
  const acts = h('div', { class: 'row', style: 'margin-bottom:16px' },
    multi() ? h('div', { class: 'seg seg-compact', role: 'group', 'aria-label': 'Ce sarcini arăt' }, [['', 'Toate'], ['shared', '👥 Comune'], ['mine', 'Personale']].map(([k, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(App.ui.weekVis === k), 'data-fk': 'wv-' + k, onclick: () => { App.ui.weekVis = k; render(); } }, l))) : null,
    h('button', { class: 'btn', type: 'button', disabled: !replN, onclick: () => openReplan() }, 'Replanifică neterminatele (' + replN + ')…'),
    h('button', { class: 'btn', type: 'button', onclick: () => printWeek(days) }, '🖨 Imprimă / salvează PDF'));
  return h('div', {}, head, summary, acts, h('div', { class: 'week' }, cols), reviewCard(days));
}
function kpi(label, value, sub) { return h('div', { class: 'kpi' }, h('div', { class: 'l' }, label), h('div', { class: 'v' }, value), sub ? h('div', { class: 'l' }, sub) : null); }
function openCustomShift(date, tpl) {
  const cur = C.getDay(D(), date).shift;
  const s = guard(h('input', { type: 'time', value: cur && cur.kind === 'custom' ? cur.start || '' : '' })), e = guard(h('input', { type: 'time', value: cur && cur.kind === 'custom' ? cur.end || '' : '' }));
  const form = h('form', { class: 'stack' }, h('p', { class: 'muted' }, C.fmtLong(date)), h('div', { class: 'fgrid' }, field('Început', s), field('Sfârșit', e)),
    actions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Salvează tura')));
  form.addEventListener('submit', ev => { ev.preventDefault(); s.dataset.init = s.value; e.dataset.init = e.value; m.close(); commit(dd => C.setShift(dd, date, tpl, s.value || null, e.value || null)); });
  const m = openModal('Tură personalizată', form, { onClose: () => render() });
}
function openMoveDay(id, days) {
  const t = C.findTask(D(), id); if (!t) return;
  const dIn = h('input', { type: 'date', value: t.plannedDate || today(), id: 'md-date' });
  const mv = date => { m.close(); commit(dd => C.moveTask(dd, id, date)); toast(date ? 'Mutată pe ' + C.fmtShort(date) + '. Termenul-limită a rămas neschimbat.' : 'Mutată în Inbox.'); };
  const body = h('div', { class: 'stack' }, h('p', {}, h('b', {}, t.title)), h('p', { class: 'muted small' }, 'Se schimbă doar ziua planificată; termenul-limită' + (t.dueDate ? ' (' + C.fmtShort(t.dueDate) + ')' : '') + ' rămâne neschimbat.'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Zilele săptămânii' }, days.map(dt => h('button', { type: 'button', 'aria-pressed': String(t.plannedDate === dt), onclick: () => mv(dt) },
      C.WEEKDAYS_SHORT[C.weekday(dt)] + ' ' + C.fmtShort(dt))), h('button', { type: 'button', 'aria-pressed': String(!t.plannedDate), onclick: () => mv(null) }, 'Inbox')),
    h('form', { class: 'row', onsubmit: ev => { ev.preventDefault(); if (C.isISODate(dIn.value)) mv(dIn.value); else toast('Alege o dată validă.'); } },
      h('label', { for: 'md-date', class: 'sr-only' }, 'Altă dată'), dIn, h('button', { class: 'btn', type: 'submit' }, 'Mută la altă dată')));
  const m = openModal('Mută sarcina', body);
}
function reviewCard(days) {
  const key = days[0];
  const r = D().reviews[key] || { good: '', blocked: '', simplify: '', outcomes: ['', '', ''] };
  const status = h('span', { class: 'hint', role: 'status' }, r.updatedAt ? 'Salvată' : 'Se salvează automat');
  let timer = null;
  const fields = {};
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      commit(dd => { dd.reviews[key] = { good: fields.good.value, blocked: fields.blocked.value, simplify: fields.simplify.value, outcomes: [0, 1, 2].map(i => fields['o' + i].value), updatedAt: new Date().toISOString() };
        const x = dd.reviews[key]; if (!x.good && !x.blocked && !x.simplify && !x.outcomes.some(Boolean)) delete dd.reviews[key]; }, { render: false });
      status.textContent = App.mode === 'demo' ? 'Doar în Demo (nesalvat)' : App.storage.state === 'ok' ? '✓ Salvată' : 'Nesalvată — vezi mesajul de stocare';
    }, 400);
  };
  const ta = (k, label) => { fields[k] = h('textarea', { rows: 3, maxlength: 4000, value: r[k], 'data-fk': 'rv-' + key + k, oninput: save }); return field(label, fields[k]); };
  [0, 1, 2].forEach(i => { fields['o' + i] = h('input', { type: 'text', maxlength: 300, value: r.outcomes[i] || '', 'data-fk': 'rv-' + key + 'o' + i, oninput: save, 'aria-label': 'Rezultatul principal ' + (i + 1) }); });
  return h('div', { class: 'card', style: 'margin-top:16px' }, h('div', { class: 'card-head' }, h('h2', {}, 'Revizuirea săptămânii ' + C.fmtRange(days[0], days[6])), status),
    h('div', { class: 'fgrid' }, ta('good', 'Ce a mers bine?'), ta('blocked', 'Ce m-a blocat?'), h('div', { class: 'full' }, ta('simplify', 'Ce simplific săptămâna viitoare?')),
      h('div', { class: 'field full' }, h('span', { class: 'lbl' }, 'Cele trei rezultate principale pentru săptămâna următoare'), h('div', { class: 'stack', style: 'gap:8px' }, fields.o0, fields.o1, fields.o2))));
}
function printWeek(days) {
  const d = D(), area = $('#print-area');
  const rows = days.map(date => {
    const day = C.getDay(d, date), ts = sortTasks(d.tasks.filter(t => t.plannedDate === date && t.status !== 'cancelled'));
    const sh = day.shift ? day.shift.name + (day.shift.start && day.shift.end ? ' ' + day.shift.start + '–' + day.shift.end : '') : '—';
    return h('tr', {}, h('td', {}, C.fmtLong(date)), h('td', {}, sh),
      h('td', {}, ts.length ? h('ul', {}, ts.map(t => h('li', {}, (t.status === 'done' ? '☑ ' : '☐ ') + (day.priorities.includes(t.id) ? '★ ' : '') + t.title + (t.estimateMin != null ? ' (' + t.estimateMin + ' min)' : '') + (t.dueDate ? ' — termen ' + C.fmtShort(t.dueDate) : '')))) : '—'),
      h('td', {}, C.fmtMinutes(C.dayEstimate(d, date).total)));
  });
  const rv = d.reviews[days[0]];
  area.replaceChildren(...[h('h1', {}, 'Planul săptămânii ' + C.fmtRange(days[0], days[6])), h('p', {}, (S().name || '') + ' · Familia Pop — Planul meu' + (App.mode === 'demo' ? ' · DATE DEMO FICTIVE' : '')),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Ziua'), h('th', {}, 'Tura'), h('th', {}, 'Sarcini (★ prioritate)'), h('th', {}, 'Minute estimate'))), h('tbody', {}, rows)),
    rv && rv.outcomes.some(Boolean) ? h('div', {}, h('h2', {}, 'Rezultate principale pentru săptămâna următoare'), h('ol', {}, rv.outcomes.filter(Boolean).map(o => h('li', {}, o)))) : null].filter(Boolean));
  window.print();
}

/* ---------------- OBIECTIVE ---------------- */
function progressText(p) {
  if (p.method === 'milestones') return p.percent + '% · din etape (' + p.done + '/' + p.total + ')';
  if (p.method === 'manual') return p.percent + '% · manual';
  return '— · progres nesetat';
}
function progressBar(p, label) {
  if (p.percent == null) return h('div', { class: 'bar', role: 'img', 'aria-label': label + ': progres nesetat' });
  return h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': p.percent, 'aria-valuetext': progressText(p), 'aria-label': label }, h('i', { style: 'width:' + p.percent + '%' }));
}
function viewGoals() {
  if (App.ui.param) return viewGoalDetail(App.ui.param);
  const d = D();
  const tab = App.ui.goalsTab;
  const list = d.goals.filter(g => tab === 'archive' ? g.archived : !g.archived);
  const archN = d.goals.filter(g => g.archived).length;
  const starter = !S().starterGoalsAdded ? h('div', { class: 'card', style: 'margin-bottom:16px' }, h('h2', {}, 'Obiectivele mele de pornire'),
    h('p', { class: 'muted', style: 'margin:6px 0 12px' }, 'Cinci direcții (studii, mutare, test agricol, job, venit suplimentar) ca schițe editabile, cu etape propuse, fără termene și fără progres. Se pot adăuga o singură dată.'),
    h('button', { class: 'btn btn-primary', type: 'button', onclick: openStarterPreview }, 'Adaugă obiectivele mele de pornire…')) : null;
  const cards = list.map(g => {
    const p = C.goalProgress(g), tc = C.goalTaskCounts(d, g.id);
    return h('article', { class: 'card goal-card' },
      h('div', { class: 'row', style: 'justify-content:space-between' }, chipCat(g.categoryId) || h('span'), h('span', { class: 'chip' + (g.status === 'active' ? ' acc' : '') }, C.GOAL_STATUS[g.status])),
      h('h3', {}, h('a', { href: '#/obiective/' + encodeURIComponent(g.id), onclick: navClick }, g.title)),
      progressBar(p, 'Progres ' + g.title), h('div', { class: 'small' }, progressText(p)),
      h('div', { class: 'small muted' }, 'Sarcini finalizate: ' + tc.done + ' din ' + tc.total + (g.dueDate ? ' · termen ' + C.fmtShort(g.dueDate, 1) : g.period ? ' · perioadă: ' + g.period : '')));
  });
  return h('div', {},
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Obiective'), h('p', { class: 'sub' }, 'Direcții, etape și sarcinile asociate')),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openGoalForm(null) }, '＋ Obiectiv nou')),
    starter,
    h('div', { class: 'tabs', role: 'tablist' }, h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === 'active'), onclick: () => { App.ui.goalsTab = 'active'; render(); } }, 'Active (' + (d.goals.length - archN) + ')'),
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === 'archive'), onclick: () => { App.ui.goalsTab = 'archive'; render(); } }, 'Arhivă (' + archN + ')')),
    cards.length ? h('div', { class: 'cards' }, cards) : h('div', { class: 'empty' }, h('strong', {}, tab === 'archive' ? 'Arhiva e goală.' : 'Nu ai încă obiective.'),
      tab === 'archive' ? null : h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openGoalForm(null) }, '＋ Creează primul obiectiv')));
}
function openStarterPreview() {
  const body = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Previzualizare. Se adaugă ca „Schiță”, fără termene, fără progres și fără sarcini finalizate. Le poți edita sau șterge oricând.'),
    h('ul', { class: 'preview-list' }, C.STARTER_GOALS.map(s => h('li', {}, h('b', {}, s.title), h('div', { class: 'small muted' }, (catById(s.categoryId) || { name: '—' }).name + ' · Schiță · ' + s.milestones.length + ' etape'),
      h('ol', { class: 'small', style: 'margin:6px 0 0;padding-left:20px' }, s.milestones.map(x => h('li', {}, x)))))),
    actions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { let n = 0; commit(d => { n = C.addStarterGoals(d); }); m.close(); toast(n ? n + ' obiective adăugate ca schițe.' : 'Obiectivele de pornire au fost deja adăugate.'); } }, 'Adaugă cele 5 obiective')));
  const m = openModal('Obiectivele de pornire', body, { wide: true });
}
function openGoalForm(id) {
  const g = id ? goalById(id) : null;
  const v = g || { title: '', categoryId: null, description: '', reason: '', period: '', startDate: null, dueDate: null, status: 'active' };
  const f = {
    title: h('input', { type: 'text', value: v.title, maxlength: 200, autofocus: true }), cat: selectEl(catOptions(), v.categoryId),
    status: selectEl(Object.keys(C.GOAL_STATUS).map(k => [k, C.GOAL_STATUS[k]]), v.status),
    desc: h('textarea', { rows: 3, maxlength: 4000, value: v.description }), reason: h('textarea', { rows: 2, maxlength: 2000, value: v.reason }),
    period: h('input', { type: 'text', maxlength: 60, value: v.period, placeholder: 'ex. 2027 sau „primăvara 2027”' }),
    start: h('input', { type: 'date', value: v.startDate || '' }), due: h('input', { type: 'date', value: v.dueDate || '' })
  };
  Object.values(f).forEach(guard);
  const form = h('form', { class: 'stack', novalidate: true }, h('div', { class: 'fgrid' },
    h('div', { class: 'full' }, field('Titlu (obligatoriu)', f.title)), field('Categorie', f.cat), field('Stare', f.status),
    h('div', { class: 'full' }, field('Descriere', f.desc)), h('div', { class: 'full' }, field('Motivul personal — de ce contează', f.reason)),
    h('div', { class: 'full' }, field('Perioadă (opțional)', f.period)), field('Început (opțional)', f.start), field('Termen (opțional)', f.due, { help: 'Lasă gol dacă nu îl știi încă.' })),
    actions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Salvează')));
  let newId = null;
  form.addEventListener('submit', e => {
    e.preventDefault();
    const title = f.title.value.trim(); if (!title) return setErr(f.title, 'Titlul este obligatoriu.');
    if (f.start.value && f.due.value && f.due.value < f.start.value) return setErr(f.due, 'Termenul este înaintea datei de început.');
    const vals = { title, categoryId: f.cat.value || null, status: f.status.value, description: f.desc.value, reason: f.reason.value, period: f.period.value.trim(), startDate: f.start.value || null, dueDate: f.due.value || null, updatedAt: new Date().toISOString() };
    commit(d => { if (g) { const x = d.goals.find(y => y.id === g.id); if (x) Object.assign(x, vals); } else { const ng = C.makeGoal(vals); newId = ng.id; d.goals.push(ng); } }, { render: false });
    Object.values(f).forEach(el => { el.dataset.init = el.value; });
    m.close();
    if (newId) { go('#/obiective/' + encodeURIComponent(newId)); toast('Obiectiv creat. Adaugă etape sau setează progresul manual.'); } else { render(); toast('Obiectiv salvat.'); }
  });
  const m = openModal(g ? 'Editează obiectivul' : 'Obiectiv nou', form, { wide: true });
}
function viewGoalDetail(id) {
  const d = D(), g = goalById(id);
  const back = h('a', { href: '#/obiective', onclick: navClick, class: 'btn btn-ghost', style: 'margin-bottom:8px;padding-left:4px' }, '‹ Toate obiectivele');
  if (!g) return h('div', {}, back, h('div', { class: 'empty' }, h('strong', {}, 'Obiectivul nu există (poate a fost șters).')));
  const p = C.goalProgress(g), tc = C.goalTaskCounts(d, g.id);
  const tasks = sortTasks(d.tasks.filter(t => t.goalId === g.id));
  // Etape
  const msItems = g.milestones.map((ms, i) => h('li', { class: 'ms' + (ms.done ? ' is-done' : '') },
    h('label', {}, h('input', { type: 'checkbox', checked: ms.done, 'data-fk': 'ms-' + ms.id, 'aria-label': (ms.done ? 'Etapă finalizată: ' : 'Etapă nefinalizată: ') + ms.title,
      onchange: e => commit(dd => { const x = dd.goals.find(y => y.id === g.id).milestones[i]; x.done = e.target.checked; x.doneDate = x.done ? today() : null; }) })),
    h('span', { class: 'ms-t' }, ms.title, ms.done && ms.doneDate ? h('span', { class: 'small muted' }, ' · ✓ ' + C.fmtShort(ms.doneDate)) : ''),
    h('div', { class: 'task-tools' },
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Mută mai sus: ' + ms.title, disabled: i === 0, onclick: () => commit(dd => { const a = dd.goals.find(y => y.id === g.id).milestones; a.splice(i - 1, 0, a.splice(i, 1)[0]); }) }, '↑'),
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Redenumește: ' + ms.title, onclick: () => renameMilestone(g.id, ms.id) }, '✎'),
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Șterge etapa: ' + ms.title, onclick: () => {
        let saved; commit(dd => { const a = dd.goals.find(y => y.id === g.id).milestones; saved = a.splice(i, 1)[0]; });
        undoToast('Etapa a fost ștearsă.', dd => { const gg = dd.goals.find(y => y.id === g.id); if (gg) gg.milestones.splice(i, 0, saved); });
      } }, '🗑'))));
  const msIn = guard(h('input', { type: 'text', id: 'ms-new', maxlength: 200, placeholder: 'Etapă nouă…', 'aria-label': 'Titlul etapei noi' }));
  const msForm = h('form', { class: 'row', style: 'margin-top:10px', onsubmit: e => { e.preventDefault(); const v = msIn.value.trim(); if (!v) return setErr(msIn, 'Scrie titlul etapei.'); msIn.dataset.init = msIn.value; commit(dd => dd.goals.find(y => y.id === g.id).milestones.push(C.makeMilestone(v))); const n = $('#ms-new'); if (n) n.focus(); } },
    h('div', { style: 'flex:1;min-width:180px' }, msIn), h('button', { class: 'btn', type: 'submit' }, '＋ Adaugă etapa'));
  msIn.id = 'ms-new';
  // Progres manual (doar fără etape)
  let manual = null;
  if (!g.milestones.length) {
    const val = g.manualProgress == null ? 0 : g.manualProgress;
    const out = h('output', { for: 'mp-range', style: 'font-weight:700;min-width:48px' }, g.manualProgress == null ? 'nesetat' : val + '%');
    const rng = h('input', { type: 'range', id: 'mp-range', min: 0, max: 100, step: 5, value: val, 'aria-label': 'Progres manual', oninput: e => { out.textContent = e.target.value + '%'; } });
    rng.addEventListener('change', () => commit(dd => { dd.goals.find(y => y.id === g.id).manualProgress = Number(rng.value); }));
    manual = h('div', { class: 'stack', style: 'gap:6px;margin-top:10px' }, h('div', { class: 'lbl', style: 'font-weight:600' }, 'Progres manual (fără etape)'), h('div', { class: 'row' }, h('div', { style: 'flex:1;min-width:160px' }, rng), out),
      g.manualProgress != null ? h('button', { class: 'btn btn-sm btn-ghost', type: 'button', style: 'align-self:flex-start', onclick: () => commit(dd => { dd.goals.find(y => y.id === g.id).manualProgress = null; }) }, 'Șterge valoarea manuală') : null,
      h('p', { class: 'small muted' }, 'Dacă adaugi etape, progresul se calculează automat din ele; valoarea manuală nu se mai folosește și nu este modificată.'));
  }
  return h('div', {}, back,
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, g.title), h('div', { class: 'row', style: 'margin-top:8px' }, chipCat(g.categoryId), h('span', { class: 'chip acc' }, C.GOAL_STATUS[g.status]), g.archived ? h('span', { class: 'chip' }, '🗄 Arhivat') : null,
      g.period ? h('span', { class: 'chip' }, 'Perioadă: ' + g.period) : null, g.startDate ? h('span', { class: 'chip' }, 'Început ' + C.fmtShort(g.startDate, 1)) : null, g.dueDate ? h('span', { class: 'chip' }, 'Termen ' + C.fmtShort(g.dueDate, 1)) : null)),
      h('div', { class: 'toolbar' }, h('button', { class: 'btn', type: 'button', onclick: () => openGoalForm(g.id) }, '✎ Editează'),
        h('button', { class: 'btn', type: 'button', onclick: () => { commit(dd => { const x = dd.goals.find(y => y.id === g.id); x.archived = !x.archived; }); toast(g.archived ? 'Obiectiv arhivat.' : 'Obiectiv restaurat din arhivă.'); } }, g.archived ? 'Restaurează' : 'Arhivează'),
        h('button', { class: 'btn btn-danger', type: 'button', onclick: async () => {
          if (!(await confirmDialog('Ștergi obiectivul?', 'Obiectivul „' + g.title + '” și etapele lui vor fi șterse. Sarcinile asociate rămân, dar fără obiectiv. Poți anula imediat după.', 'Șterge', true))) return;
          let info; commit(dd => { info = C.deleteGoal(dd, g.id); }, { render: false }); go('#/obiective');
          undoToast('Obiectiv șters.', dd => C.restoreGoal(dd, info));
        } }, 'Șterge'))),
    h('div', { class: 'grid-2' },
      h('div', {},
        h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Progres'), h('span', { class: 'hint' }, p.method === 'milestones' ? 'calculat din etape' : p.method === 'manual' ? 'setat manual' : 'nesetat')),
          progressBar(p, 'Progres ' + g.title), h('p', { style: 'margin-top:8px;font-weight:600' }, progressText(p)),
          h('p', { class: 'small muted' }, 'Sarcini finalizate: ' + tc.done + ' din ' + tc.total + ' (afișat separat de progres)'), manual),
        h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Etape (' + g.milestones.filter(x => x.done).length + '/' + g.milestones.length + ')')),
          msItems.length ? h('ul', { class: 'ms-list' }, msItems) : h('p', { class: 'muted' }, 'Fără etape. Adaugă etape pentru progres calculat automat.'), msForm),
        h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Sarcini asociate'), h('button', { class: 'btn btn-sm', type: 'button', onclick: () => openTaskForm(null, { goalId: g.id, categoryId: g.categoryId }) }, '＋ Sarcină')),
          tasks.length ? taskList(tasks, { showDate: true, hideGoal: true }) : h('p', { class: 'muted' }, 'Nicio sarcină legată de acest obiectiv.'))),
      h('div', {},
        h('div', { class: 'card' }, h('h2', { style: 'margin-bottom:8px' }, 'Descriere'), g.description ? h('p', { style: 'white-space:pre-wrap' }, g.description) : h('p', { class: 'muted' }, 'Fără descriere.')),
        h('div', { class: 'card' }, h('h2', { style: 'margin-bottom:8px' }, 'De ce contează'), g.reason ? h('p', { style: 'white-space:pre-wrap' }, g.reason) : h('p', { class: 'muted' }, 'Adaugă motivul personal din „Editează”.')))));
}
function renameMilestone(gid, mid) {
  const g = goalById(gid), ms = g && g.milestones.find(x => x.id === mid); if (!ms) return;
  const inp = guard(h('input', { type: 'text', value: ms.title, maxlength: 200, autofocus: true }));
  const form = h('form', { class: 'stack' }, field('Titlul etapei', inp), actions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Salvează')));
  form.addEventListener('submit', e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return setErr(inp, 'Titlul nu poate fi gol.'); inp.dataset.init = inp.value; m.close();
    commit(dd => { const x = dd.goals.find(y => y.id === gid).milestones.find(y => y.id === mid); if (x) x.title = v; }); });
  const m = openModal('Redenumește etapa', form);
}

/* export intern pentru partea a doua */
function otherShift(pid, date) { const sp = App.root.spaces[pid]; const od = sp && sp.days[date]; return od && od.shift; }
window.FPApp = { otherShift, setRoot, switchTo, openProfiles, profileName, profileColor, activePid, multi, safeReplace, C, $, Store, App, D, S, today, catById, goalById, persist, commit, h, sv, guard, hasUnsaved, field, setErr, selectEl, catOptions, download, stamp,
  openModal, closeAllModals, actions, confirmDialog, toast, undoToast, go, navClick, render, chipCat, taskList, sortTasks, kpi, progressBar, progressText, openQuickAdd, openTaskForm, nid };
// Funcții definite în partea a doua, accesate prin late-binding:
function enterDemo() { window.FPApp.enterDemo(); }
function exitDemo() { window.FPApp.exitDemo(); }
function exportJSON() { window.FPApp.exportJSON(); }
function openRecovery() { window.FPApp.openRecovery(); }
function viewHabits() { return window.FPApp.viewHabits(); }
function viewProgress() { return window.FPApp.viewProgress(); }
function viewSettings() { return window.FPApp.viewSettings(); }
})();
