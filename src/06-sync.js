/* =====================================================================
   SINCRONIZARE (Supabase, opțională). Datele locale rămân sursa de lucru:
   aplicația merge și offline, iar modificările se trimit când există conexiune.
   - fiecare profil local se poate lega de un cont (email + parolă);
   - datele personale ale profilului = un document (versionat pe server);
   - sarcinile comune = câte un rând pe sarcină (ultima modificare câștigă);
   - jetoanele de autentificare stau separat de date și NU intră în export.
   ===================================================================== */
(function () {
'use strict';
const F = window.FPApp;
const { C, App, h, toast, openModal, actions, field, setErr, confirmDialog, download, stamp } = F;
const META_KEY = 'familia-pop:sync:v1';
const BAKED = (window.FP_SYNC_CONFIG && window.FP_SYNC_CONFIG.url && window.FP_SYNC_CONFIG.anonKey) ? window.FP_SYNC_CONFIG : null;

/* ---------- stare locală a sincronizării (nu face parte din datele exportate) ---------- */
let meta = readMeta();
function readMeta() {
  let m = null;
  try { m = JSON.parse(localStorage.getItem(META_KEY) || 'null'); } catch (e) { m = null; }
  m = m && typeof m === 'object' ? m : {};
  m.config = m.config || null; m.sessions = m.sessions || {}; m.links = m.links || {}; m.peerMap = m.peerMap || {};
  m.space = m.space || {}; m.shared = m.shared || { cursor: 0, snap: {} }; m.peers = m.peers || {}; m.household = m.household || null;
  return m;
}
function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* stocare plină: sincronizarea continuă în memorie */ } }
const cfg = () => BAKED || meta.config;
const linkOf = pid => meta.links[pid] || null;
const userToPid = uid => { for (const pid in meta.links) if (meta.links[pid].userId === uid) return pid; return meta.peerMap[uid] || null; };
const pidToUser = pid => (meta.links[pid] && meta.links[pid].userId) || Object.keys(meta.peerMap).find(u => meta.peerMap[u] === pid) || null;

/* ---------- stare afișată ---------- */
const status = { state: 'off', text: '', at: null, error: null };
function setStatus(state, text) { status.state = state; status.text = text || ''; if (state === 'ok') status.at = Date.now(); paintStatus(); }
function paintStatus() {
  const map = { off: '', syncing: '☁ Se sincronizează…', ok: '☁ Sincronizat' + (status.at ? ' · ' + new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit' }).format(new Date(status.at)) : ''),
    offline: '☁ Offline — trimit modificările când revine conexiunea', login: '☁ Conectează-te din nou (Setări → Sincronizare)', conflict: '☁ Conflict de date — alege versiunea (Setări)', error: '☁ Eroare: ' + status.text };
  const txt = App.mode !== 'real' ? '' : (map[status.state] || '');
  ['#sync-pill', '#sync-pill-m'].forEach(sel => { const el = document.querySelector(sel); if (!el) return; el.textContent = sel === '#sync-pill-m' ? (txt ? txt.slice(0, 2) + (status.state === 'ok' ? '✓' : status.state === 'syncing' ? '…' : '!') : '') : txt;
    el.hidden = !txt; el.className = 'save-pill sync-pill' + (['error', 'login', 'conflict'].includes(status.state) ? ' is-err' : status.state === 'offline' ? ' is-warn' : ''); el.title = txt; });
}

/* ---------- HTTP către Supabase (fără biblioteci externe) ---------- */
async function api(path, o) {
  o = o || {};
  const c = cfg(); if (!c) throw Object.assign(new Error('Sincronizarea nu este configurată.'), { status: 0 });
  const headers = { apikey: c.anonKey, Authorization: 'Bearer ' + (o.token || c.anonKey), 'Content-Type': 'application/json' };
  if (o.prefer) headers.Prefer = o.prefer;
  let res;
  try { res = await fetch(c.url.replace(/\/+$/, '') + path, { method: o.method || 'GET', headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) }); }
  catch (e) { throw Object.assign(new Error('Fără conexiune la server.'), { offline: true }); }
  const text = await res.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
  if (!res.ok) {
    const msg = (json && (json.msg || json.message || json.error_description || json.error)) || ('HTTP ' + res.status);
    throw Object.assign(new Error(translate(msg)), { status: res.status, raw: msg });
  }
  return json;
}
function translate(m) {
  const s = String(m);
  if (/Invalid login credentials/i.test(s)) return 'Email sau parolă greșită.';
  if (/Email not confirmed/i.test(s)) return 'Emailul nu este confirmat încă. Deschide linkul primit pe email, apoi intră.';
  if (/already registered|already exists/i.test(s)) return 'Există deja un cont cu acest email. Folosește „Intră”.';
  if (/Password should be at least/i.test(s)) return 'Parola e prea scurtă (minimum 6 caractere).';
  if (/rate limit/i.test(s)) return 'Prea multe încercări. Așteaptă câteva minute.';
  if (/JWT expired/i.test(s)) return 'Sesiune expirată.';
  return s;
}
const qs = o => Object.keys(o).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(o[k])).join('&');

/* ---------- autentificare ---------- */
function storeSession(pid, r) {
  meta.sessions[pid] = { access_token: r.access_token, refresh_token: r.refresh_token, expires_at: Date.now() + (Number(r.expires_in) || 3600) * 1000, user: { id: r.user.id, email: r.user.email } };
  saveMeta();
}
async function token(pid) {
  const s = meta.sessions[pid];
  if (!s) throw Object.assign(new Error('Nu ești conectat.'), { status: 401, login: true });
  if (Date.now() < s.expires_at - 60000) return s.access_token;
  try { storeSession(pid, await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } })); }
  catch (e) { if (e.offline) throw e; delete meta.sessions[pid]; saveMeta(); throw Object.assign(new Error('Sesiunea a expirat. Conectează-te din nou.'), { status: 401, login: true }); }
  return meta.sessions[pid].access_token;
}
async function signIn(pid, email, password) { const r = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } }); storeSession(pid, r); return r.user; }
async function signUp(pid, email, password) {
  const redirect = /^https?:/.test(location.href) ? location.href.split('#')[0] : undefined;
  const r = await api('/auth/v1/signup' + (redirect ? '?redirect_to=' + encodeURIComponent(redirect) : ''), { method: 'POST', body: { email, password } });
  if (r && r.access_token) { storeSession(pid, r); return { user: r.user, confirmed: true }; }
  meta.pendingAuth = { pid, email }; saveMeta();
  return { confirmed: false };
}
async function signOut(pid) {
  const s = meta.sessions[pid];
  if (s) { try { await api('/auth/v1/logout', { method: 'POST', token: s.access_token }); } catch (e) { /* oricum ștergem local */ } }
  delete meta.sessions[pid]; saveMeta();
}
// Linkurile din email (confirmare cont / resetare parolă) aduc sesiunea în adresa paginii.
function captureAuthRedirect() {
  const hsh = location.hash || '';
  if (!/access_token=/.test(hsh)) return null;
  const p = {}; hsh.replace(/^#/, '').split('&').forEach(kv => { const i = kv.indexOf('='); if (i > 0) p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
  try { history.replaceState(null, '', location.pathname + location.search + '#/setari'); } catch (e) { location.hash = '#/setari'; }
  return p;
}
const redirectParams = captureAuthRedirect();

/* ---------- conversii între date locale și server ---------- */
function hashStr(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36) + ':' + s.length; }
// JSON cu chei sortate: serverul (jsonb) poate schimba ordinea cheilor
function stable(v) { return Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' : JSON.stringify(v === undefined ? null : v); }
const taskHash = t => hashStr(stable(t));
function spaceData(pid) {
  const sp = App.root.spaces[pid];
  const d = JSON.parse(JSON.stringify(sp));
  d.tasks = d.tasks.filter(t => !t.shared);
  delete d.settings.lastExportAt; // ține de dispozitiv
  return d;
}
function toRemoteTask(t) { const c = JSON.parse(JSON.stringify(t)); c.ownerId = t.ownerId ? (pidToUser(t.ownerId) || t.ownerId) : null; c.shared = true; return c; }
function fromRemoteTask(d) { const c = JSON.parse(JSON.stringify(d)); c.ownerId = d.ownerId ? (userToPid(d.ownerId) || d.ownerId) : null; c.shared = true; return c; }
function validTask(t) {
  const r = C.validateData({ app: C.APP_ID, schemaVersion: 1, settings: { categories: [] }, goals: [], habits: [], tasks: [Object.assign({}, t, { categoryId: null, goalId: null })] });
  return r.ok;
}
function allGoalIds() { const s = new Set(); Object.values(App.root.spaces).forEach(sp => sp.goals.forEach(g => s.add(g.id))); App.root.sharedTasks.forEach(t => { if (t.goalId) s.add(t.goalId); }); return s; }
function applyRemoteSpace(pid, data) {
  const sp = App.root.spaces[pid];
  const shared = pid === App.root.activeProfileId ? sp.tasks.filter(t => t.shared) : [];
  const priv = Array.isArray(data.tasks) ? data.tasks.filter(t => !(t && t.shared)) : [];
  const ids = new Set(priv.concat(shared).map(t => t && t.id));
  const days = {};
  Object.keys(data.days || {}).forEach(k => { const x = data.days[k]; days[k] = x && Array.isArray(x.priorities) ? Object.assign({}, x, { priorities: x.priorities.filter(id => ids.has(id)) }) : x; });
  const merged = Object.assign({}, data, { app: C.APP_ID, schemaVersion: 1, tasks: priv.concat(shared), days });
  const r = C.validateData(merged, { extraGoalIds: allGoalIds() });
  if (!r.ok) throw new Error('Datele primite de pe server nu trec verificarea (' + r.errors[0] + '). Nu le-am aplicat.');
  r.data.settings.lastExportAt = sp.settings.lastExportAt;
  App.root.spaces[pid] = r.data;
  if (pid === App.root.activeProfileId) App.data = r.data;
}
const isEmptySpace = d => !d.tasks.filter(t => !t.shared).length && !d.goals.length && !d.habits.length && !Object.keys(d.days).length && !Object.keys(d.reviews).length;

/* ---------- ciclul de sincronizare ---------- */
let busy = false, again = false, timer = null, quiet = false, conflict = null;
function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => syncNow('auto'), ms == null ? 1500 : ms); }
function activeLinked() { return App.mode === 'real' && cfg() && linkOf(App.root.activeProfileId) && meta.sessions[App.root.activeProfileId]; }
async function syncNow(reason) {
  if (!activeLinked()) { if (App.mode === 'real' && cfg() && linkOf(App.root.activeProfileId) && !meta.sessions[App.root.activeProfileId]) setStatus('login'); else setStatus('off'); return; }
  if (busy) { again = true; return; }
  busy = true; setStatus('syncing');
  const pid = App.root.activeProfileId, link = linkOf(pid);
  let changed = false;
  try {
    const tok = await token(pid);
    changed = (await syncMembers(tok, link)) || changed;
    changed = (await syncShared(tok, link)) || changed;
    if (!conflict) changed = (await syncSpace(tok, pid, link)) || changed;
    changed = (await syncPeers(tok, link)) || changed;
    saveMeta();
    if (changed) { quiet = true; F.persist(); quiet = false; F.render(); }
    if (conflict && !conflict.told) { conflict.told = true; toast('Datele personale diferă între acest dispozitiv și server.', { action: 'Alege', onAction: openConflict, timeout: 20000 }); }
    setStatus(conflict ? 'conflict' : 'ok');
  } catch (e) {
    saveMeta();
    if (changed) { quiet = true; F.persist(); quiet = false; F.render(); }
    if (e.offline) setStatus('offline');
    else if (e.login || e.status === 401) setStatus('login');
    else setStatus('error', e.message);
  } finally {
    busy = false;
    if (again) { again = false; schedule(300); }
  }
}
async function syncMembers(tok, link) {
  const rows = await api('/rest/v1/members?' + qs({ household_id: 'eq.' + link.householdId, select: 'user_id,display_name,color' }), { token: tok });
  let changed = false;
  const R = App.root;
  rows.forEach(m => {
    let pid = userToPid(m.user_id);
    if (!pid) {
      const taken = new Set(Object.values(meta.links).map(l => l.pid).concat(Object.values(meta.peerMap)));
      const linkedPids = new Set(Object.keys(meta.links));
      const match = R.profiles.find(p => !linkedPids.has(p.id) && !taken.has(p.id) && (R.spaces[p.id].settings.name || '').toLowerCase() === m.display_name.toLowerCase());
      pid = match ? match.id : C.addProfile(R, m.display_name);
      meta.peerMap[m.user_id] = pid; changed = true;
    }
    const p = R.profiles.find(x => x.id === pid); const sp = R.spaces[pid];
    if (!p || !sp) return;
    if (meta.links[pid] && meta.links[pid].userId === m.user_id) {
      // propriul profil: trimitem numele/culoarea locale dacă diferă
      if (pid === R.activeProfileId && (sp.settings.name !== m.display_name || p.color !== m.color)) {
        api('/rest/v1/members?' + qs({ user_id: 'eq.' + m.user_id }), { method: 'PATCH', token: tok, body: { display_name: (sp.settings.name || m.display_name).slice(0, 40), color: p.color } }).catch(() => {});
      }
    } else if (sp.settings.name !== m.display_name || p.color !== m.color) { sp.settings.name = m.display_name; p.color = m.color; changed = true; }
  });
  return changed;
}
async function syncShared(tok, link) {
  const S = meta.shared.householdId === link.householdId ? meta.shared : (meta.shared = { householdId: link.householdId, cursor: 0, snap: {} });
  const sp = App.data;
  let changed = false;
  const from = Math.max(0, (S.cursor || 0) - 200); // suprapunere mică: tranzacții confirmate în altă ordine
  const rows = await api('/rest/v1/shared_tasks?' + qs({ household_id: 'eq.' + link.householdId, rev: 'gt.' + from, order: 'rev.asc', select: 'id,data,deleted,rev' }), { token: tok });
  const localById = () => new Map(sp.tasks.filter(t => t.shared).map(t => [t.id, t]));
  for (const row of rows) {
    S.cursor = Math.max(S.cursor || 0, Number(row.rev) || 0);
    const local = localById().get(row.id);
    const dirty = local && S.snap[row.id] !== taskHash(local);
    if (row.deleted) {
      if (local && !dirty) { C.deleteTask(sp, row.id); changed = true; }
      if (!dirty) delete S.snap[row.id];
      continue;
    }
    const remote = fromRemoteTask(row.data);
    if (!validTask(remote) || remote.id !== row.id) continue;
    if (!local) {
      if (S.snap[row.id] && !sp.tasks.some(t => t.id === row.id)) continue; // șters local, ștergerea pleacă la push
      const priv = sp.tasks.find(t => t.id === row.id); // devenită personală aici
      if (priv) continue;
      sp.tasks.push(remote); S.snap[row.id] = taskHash(remote); changed = true;
    } else if (!dirty || String(remote.updatedAt) > String(local.updatedAt)) {
      if (taskHash(local) !== taskHash(remote)) { Object.keys(local).forEach(k => { delete local[k]; }); Object.assign(local, remote); changed = true; }
      S.snap[row.id] = taskHash(local);
    }
  }
  // push: sarcini comune noi/modificate + ștergeri (inclusiv cele făcute personale)
  const cur = localById();
  const up = [], tomb = [];
  cur.forEach((t, id) => { if (S.snap[id] !== taskHash(t)) up.push(t); });
  Object.keys(S.snap).forEach(id => { if (!cur.has(id)) tomb.push(id); });
  if (up.length) {
    await api('/rest/v1/shared_tasks?on_conflict=id', { method: 'POST', token: tok, prefer: 'resolution=merge-duplicates,return=minimal',
      body: up.map(t => ({ id: t.id, household_id: link.householdId, data: toRemoteTask(t), deleted: false })) });
    up.forEach(t => { S.snap[t.id] = taskHash(t); });
  }
  if (tomb.length) {
    await api('/rest/v1/shared_tasks?on_conflict=id', { method: 'POST', token: tok, prefer: 'resolution=merge-duplicates,return=minimal',
      body: tomb.map(id => ({ id, household_id: link.householdId, data: { id }, deleted: true })) });
    tomb.forEach(id => { delete S.snap[id]; });
  }
  return changed;
}
async function syncSpace(tok, pid, link) {
  const st = meta.space[pid] || null;
  const local = spaceData(pid), lh = hashStr(stable(local));
  const rows = await api('/rest/v1/spaces?' + qs({ user_id: 'eq.' + link.userId, select: 'version,updated_at' }), { token: tok });
  const remote = rows[0];
  if (!remote) {
    const ins = await api('/rest/v1/spaces', { method: 'POST', token: tok, prefer: 'return=representation', body: { user_id: link.userId, household_id: link.householdId, data: local } });
    meta.space[pid] = { version: ins[0].version, hash: lh };
    return false;
  }
  if (!st) {
    // prima legare pe acest dispozitiv: dacă aici nu e nimic, luăm de pe server; altfel întrebăm
    const full = (await api('/rest/v1/spaces?' + qs({ user_id: 'eq.' + link.userId, select: 'version,data,updated_at' }), { token: tok }))[0];
    if (isEmptySpace(App.root.spaces[pid])) { applyRemoteSpace(pid, full.data); meta.space[pid] = { version: full.version, hash: hashStr(stable(spaceData(pid))) }; return true; }
    conflict = { pid, remote: full, first: true }; return false;
  }
  if (Number(remote.version) === Number(st.version)) {
    if (lh === st.hash) return false;
    const upd = await api('/rest/v1/spaces?' + qs({ user_id: 'eq.' + link.userId, version: 'eq.' + st.version }), { method: 'PATCH', token: tok, prefer: 'return=representation', body: { data: local } });
    if (upd && upd.length) { meta.space[pid] = { version: upd[0].version, hash: lh }; return false; }
    // altcineva a scris între timp (alt dispozitiv): reluăm ciclul
    again = true; return false;
  }
  const full = (await api('/rest/v1/spaces?' + qs({ user_id: 'eq.' + link.userId, select: 'version,data,updated_at' }), { token: tok }))[0];
  if (lh === st.hash) { applyRemoteSpace(pid, full.data); meta.space[pid] = { version: full.version, hash: hashStr(stable(spaceData(pid))) }; return true; }
  conflict = { pid, remote: full, first: false }; return false;
}
async function syncPeers(tok, link) {
  const rows = await api('/rest/v1/spaces?' + qs({ household_id: 'eq.' + link.householdId, user_id: 'neq.' + link.userId, select: 'user_id,days:data->days' }), { token: tok });
  const today = F.today(), lo = C.addDays(today, -60), hi = C.addDays(today, 120);
  let changed = false;
  rows.forEach(r => {
    const shifts = {};
    Object.keys(r.days || {}).forEach(d => { const x = r.days[d]; if (d >= lo && d <= hi && x && x.shift && typeof x.shift === 'object') shifts[d] = { name: String(x.shift.name || ''), kind: String(x.shift.kind || ''), start: x.shift.start || null, end: x.shift.end || null }; });
    const prev = JSON.stringify((meta.peers[r.user_id] || {}).shifts || {});
    meta.peers[r.user_id] = { shifts };
    if (prev !== JSON.stringify(shifts)) changed = true;
  });
  return changed;
}
async function resolveConflict(keep) {
  const c = conflict; if (!c) return;
  const pid = c.pid, link = linkOf(pid);
  try {
    const tok = await token(pid);
    if (keep === 'remote') {
      applyRemoteSpace(pid, c.remote.data);
      meta.space[pid] = { version: c.remote.version, hash: hashStr(stable(spaceData(pid))) };
      quiet = true; F.persist(); quiet = false;
    } else {
      const local = spaceData(pid);
      const upd = await api('/rest/v1/spaces?' + qs({ user_id: 'eq.' + link.userId, version: 'eq.' + c.remote.version }), { method: 'PATCH', token: tok, prefer: 'return=representation', body: { data: local } });
      if (!upd || !upd.length) { toast('Între timp au apărut alte modificări pe server. Reîncerc.'); conflict = null; meta.space[pid] = { version: c.remote.version, hash: 'x' }; saveMeta(); return syncNow('conflict'); }
      meta.space[pid] = { version: upd[0].version, hash: hashStr(stable(local)) };
    }
    conflict = null; saveMeta(); F.render(); toast(keep === 'remote' ? 'Am folosit datele de pe server.' : 'Am păstrat datele de pe acest dispozitiv și le-am trimis pe server.');
    syncNow('after-conflict');
  } catch (e) { toast(e.message); }
}

/* ---------- interfață: legare cont, familie, conflicte ---------- */
function openConnect(pid, opts) {
  opts = opts || {};
  const R = App.root, name = R.spaces[pid].settings.name;
  const email = h('input', { type: 'email', autocomplete: 'username', inputmode: 'email', autocapitalize: 'off', value: opts.email || (meta.sessions[pid] && meta.sessions[pid].user.email) || '', autofocus: true });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', minlength: 6 });
  const msg = h('p', { class: 'small', role: 'status' });
  const busyBtn = (b, on) => { b.disabled = on; };
  const doIn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Intră');
  const doUp = h('button', { class: 'btn', type: 'button' }, 'Creează cont nou');
  const forgot = h('button', { class: 'btn btn-ghost btn-sm', type: 'button' }, 'Am uitat parola');
  const check = () => { if (!/^\S+@\S+\.\S+$/.test(email.value.trim())) { setErr(email, 'Scrie o adresă de email validă.'); return false; } setErr(email, ''); if (pw.value.length < 6) { setErr(pw, 'Parola are minimum 6 caractere.'); return false; } setErr(pw, ''); return true; };
  const form = h('form', { class: 'stack', novalidate: true },
    h('p', { class: 'muted' }, 'Leagă profilul „' + name + '” de un cont, ca datele să se sincronizeze între laptop și telefon. Fiecare persoană are contul ei.'),
    field('Email', email), field('Parolă', pw, { help: 'Minimum 6 caractere. Parola merge direct la serverul de autentificare; aplicația păstrează doar sesiunea.' }), msg,
    h('div', { class: 'modal-actions', style: 'justify-content:space-between' }, forgot, h('div', { class: 'row' }, doUp, doIn)));
  const after = async () => { m.close(); await ensureHousehold(pid); };
  form.addEventListener('submit', async e => {
    e.preventDefault(); if (!check()) return;
    busyBtn(doIn, true); msg.textContent = 'Se conectează…';
    try { await signIn(pid, email.value.trim(), pw.value); pw.value = ''; await after(); }
    catch (err) { msg.textContent = err.offline ? 'Fără conexiune. Încearcă din nou când ai internet.' : err.message; }
    finally { busyBtn(doIn, false); }
  });
  doUp.addEventListener('click', async () => {
    if (!check()) return;
    busyBtn(doUp, true); msg.textContent = 'Se creează contul…';
    try {
      const r = await signUp(pid, email.value.trim(), pw.value); pw.value = '';
      if (r.confirmed) await after();
      else msg.textContent = 'Cont creat. Deschide emailul primit și apasă linkul de confirmare; te întorci automat în aplicație. Dacă linkul se deschide în alt browser, revino aici și apasă „Intră”.';
    } catch (err) { msg.textContent = err.offline ? 'Fără conexiune. Încearcă din nou când ai internet.' : err.message; }
    finally { busyBtn(doUp, false); }
  });
  forgot.addEventListener('click', async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.value.trim())) return setErr(email, 'Scrie întâi adresa de email.');
    try {
      const redirect = /^https?:/.test(location.href) ? location.href.split('#')[0] : undefined;
      await api('/auth/v1/recover' + (redirect ? '?redirect_to=' + encodeURIComponent(redirect) : ''), { method: 'POST', body: { email: email.value.trim() } });
      meta.pendingAuth = { pid, email: email.value.trim(), recovery: true }; saveMeta();
      msg.textContent = 'Am trimis un email pentru resetarea parolei. Deschide linkul din el pe acest dispozitiv.';
    } catch (err) { msg.textContent = err.message; }
  });
  const m = openModal('Conectare: ' + name, form);
}
async function ensureHousehold(pid) {
  const tok = await token(pid), uid = meta.sessions[pid].user.id;
  const rows = await api('/rest/v1/members?' + qs({ user_id: 'eq.' + uid, select: 'household_id,display_name,color' }), { token: tok });
  if (rows.length) return finishLink(pid, uid, rows[0].household_id);
  openHouseholdChoice(pid, uid);
}
function finishLink(pid, uid, hh) {
  // un cont = un singur profil pe acest dispozitiv
  Object.keys(meta.links).forEach(p => { if (p !== pid && meta.links[p].userId === uid) delete meta.links[p]; });
  delete meta.peerMap[uid];
  meta.links[pid] = { userId: uid, householdId: hh };
  delete meta.space[pid];
  saveMeta();
  toast('Profilul „' + App.root.spaces[pid].settings.name + '” este legat de cont. Sincronizez…');
  if (pid !== App.root.activeProfileId) F.switchTo(pid, true); else { F.render(); syncNow('link'); }
}
function openHouseholdChoice(pid, uid) {
  const name = App.root.spaces[pid].settings.name, color = (App.root.profiles.find(p => p.id === pid) || {}).color || '#f28c38';
  const code = h('input', { type: 'text', autocapitalize: 'characters', autocomplete: 'off', maxlength: 12, placeholder: 'ex. 7F3A91C2' });
  const msg = h('p', { class: 'small', role: 'status' });
  const create = h('button', { class: 'btn btn-primary', type: 'button' }, 'Creează familia');
  const join = h('button', { class: 'btn', type: 'submit' }, 'Intră în familie');
  const form = h('form', { class: 'stack' },
    h('p', {}, 'Contul nu face încă parte dintr-o familie.'),
    h('div', { class: 'card', style: 'padding:14px' }, h('b', {}, 'Primul din familie?'), h('p', { class: 'small muted', style: 'margin:4px 0 10px' }, 'Creezi familia și primești un cod de invitație pentru Alexandra.'), create),
    h('div', { class: 'card', style: 'padding:14px' }, h('b', {}, 'Ai primit un cod?'), field('Codul de invitație', code), join), msg);
  create.addEventListener('click', async () => {
    create.disabled = true; msg.textContent = 'Se creează familia…';
    try { const tok = await token(pid); const hh = await api('/rest/v1/rpc/fp_create_household', { method: 'POST', token: tok, body: { p_name: 'Familia Pop', p_display_name: name, p_color: color } });
      meta.household = { id: hh.id, name: hh.name, invite_code: hh.invite_code }; m.close(); finishLink(pid, uid, hh.id); showInvite(); }
    catch (e) { msg.textContent = e.message; create.disabled = false; }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault(); if (!code.value.trim()) return setErr(code, 'Scrie codul primit.');
    join.disabled = true; msg.textContent = 'Se verifică codul…';
    try { const tok = await token(pid); const hh = await api('/rest/v1/rpc/fp_join_household', { method: 'POST', token: tok, body: { p_code: code.value.trim(), p_display_name: name, p_color: color } });
      meta.household = { id: hh.id, name: hh.name, invite_code: hh.invite_code }; m.close(); finishLink(pid, uid, hh.id); }
    catch (err) { msg.textContent = err.message; join.disabled = false; }
  });
  const m = openModal('Familia', form);
}
async function loadHousehold() {
  const pid = App.root.activeProfileId, l = linkOf(pid); if (!l || !meta.sessions[pid]) return null;
  try { const tok = await token(pid); const r = await api('/rest/v1/households?' + qs({ id: 'eq.' + l.householdId, select: 'id,name,invite_code' }), { token: tok }); if (r[0]) { meta.household = r[0]; saveMeta(); } }
  catch (e) { /* folosim ce e salvat */ }
  return meta.household;
}
async function showInvite() {
  const hh = await loadHousehold();
  if (!hh) return toast('Nu am putut citi codul familiei. Verifică conexiunea.');
  const body = h('div', { class: 'stack' }, h('p', {}, 'Codul de invitație al familiei:'), h('p', { class: 'invite-code', 'aria-label': 'Cod: ' + hh.invite_code.split('').join(' ') }, hh.invite_code),
    h('p', { class: 'small muted' }, 'Pe dispozitivul Alexandrei: profilul ei → Setări → Sincronizare → „Conectează contul” → creează contul → „Intră în familie” cu acest cod. Pe laptop: comută pe profilul Alexandra și conectează-l la contul ei.'),
    actions(h('button', { class: 'btn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(hh.invite_code); toast('Cod copiat.'); } catch (e) { toast('Copierea nu e permisă aici; notează codul.'); } } }, 'Copiază codul'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => m.close() }, 'Gata')));
  const m = openModal('Invită în familie', body);
}
function openConflict() {
  const c = conflict; if (!c) return;
  const when = c.remote.updated_at ? C.fmtDateTime(c.remote.updated_at, F.S().timeZone) : '';
  const body = h('div', { class: 'stack' },
    h('p', {}, c.first ? 'Pe server există deja date pentru „' + App.root.spaces[c.pid].settings.name + '”' + (when ? ' (salvate ' + when + ')' : '') + ', iar pe acest dispozitiv există și alte date.'
      : 'Datele personale au fost modificate și pe alt dispozitiv' + (when ? ' (' + when + ')' : '') + ', și aici. Nu le pot combina automat fără risc.'),
    h('p', { class: 'small muted' }, 'Sarcinile comune nu sunt afectate: ele se sincronizează separat. Recomandat: descarcă întâi o copie a datelor de pe acest dispozitiv.'),
    h('button', { class: 'btn', type: 'button', style: 'align-self:flex-start', onclick: () => { download('familia-pop-inainte-de-sincronizare_' + stamp() + '.json', JSON.stringify(C.buildExport(C.serializeRoot(App.root), new Date().toISOString()), null, 2), 'application/json'); toast('Descărcarea copiei a pornit.'); } }, '⬇ Descarcă o copie a datelor de aici'),
    actions(h('button', { class: 'btn', type: 'button', onclick: () => { m.close(); resolveConflict('remote'); } }, 'Folosește datele de pe server'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { m.close(); resolveConflict('local'); } }, 'Păstrează datele de pe acest dispozitiv')));
  const m = openModal('Alege ce date păstrezi', body, { wide: true });
}
function openConfig() {
  const url = h('input', { type: 'url', autocapitalize: 'off', autocomplete: 'off', placeholder: 'https://xxxx.supabase.co', value: (meta.config && meta.config.url) || '' });
  const key = h('input', { type: 'text', autocapitalize: 'off', autocomplete: 'off', placeholder: 'cheia publică (anon / publishable)', value: (meta.config && meta.config.anonKey) || '' });
  const msg = h('p', { class: 'small', role: 'status' });
  const form = h('form', { class: 'stack', novalidate: true }, h('p', { class: 'small muted' }, 'Din Supabase: Project Settings → API (sau Data API): „Project URL” și cheia publică „anon”/„publishable”. Nu folosi cheia „service_role”/„secret”.'),
    field('Adresa proiectului', url), field('Cheia publică', key), msg,
    actions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Renunță'), h('button', { class: 'btn btn-primary', type: 'submit' }, 'Verifică și salvează')));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const u = url.value.trim().replace(/\/+$/, ''), k = key.value.trim();
    if (!/^https:\/\/[a-z0-9.-]+$/i.test(u)) return setErr(url, 'Adresa trebuie să înceapă cu https:// (ex. https://abcd.supabase.co).');
    if (/service_role|sb_secret_/.test(k) || /"role"\s*:\s*"service_role"/.test(safeJwtPayload(k))) return setErr(key, 'Aceasta este cheia secretă. Folosește cheia publică (anon / publishable).');
    if (k.length < 20) return setErr(key, 'Cheia pare incompletă.');
    msg.textContent = 'Se verifică…';
    try {
      const res = await fetch(u + '/auth/v1/settings', { headers: { apikey: k } });
      if (!res.ok) throw new Error('Serverul a răspuns ' + res.status + '. Verifică adresa și cheia.');
      meta.config = { url: u, anonKey: k }; saveMeta(); m.close(); F.render(); toast('Sincronizarea este configurată.');
    } catch (err) { msg.textContent = err.message === 'Failed to fetch' ? 'Nu pot ajunge la adresă. Verifică adresa și conexiunea.' : err.message; }
  });
  const m = openModal('Configurare Supabase', form);
}
function safeJwtPayload(k) { try { return atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')); } catch (e) { return ''; } }

function syncCard() {
  if (App.mode !== 'real') return null;
  const R = App.root, pid = R.activeProfileId, link = linkOf(pid), sess = meta.sessions[pid], name = R.spaces[pid].settings.name;
  const rows = [];
  if (!cfg()) {
    rows.push(h('p', { class: 'small muted' }, 'Sincronizarea între laptop și telefoane folosește proiectul tău Supabase. Fără ea, aplicația funcționează normal, doar local.'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: openConfig }, 'Configurează Supabase…'));
  } else {
    rows.push(h('p', { class: 'small' }, 'Server: ', h('b', {}, cfg().url.replace(/^https:\/\//, '')), BAKED ? '' : ' ', BAKED ? null : h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: openConfig }, 'Schimbă')));
    rows.push(h('ul', { class: 'tasks' }, R.profiles.map(p => {
      const l = linkOf(p.id), s = meta.sessions[p.id], isPeer = !l && !!pidToUser(p.id);
      const state = l && s ? '☁ conectat · ' + s.user.email : l ? 'legat de cont · sesiune expirată' : isPeer ? 'membru al familiei · conectat pe alt dispozitiv' : 'doar local (nesincronizat)';
      return h('li', { class: 'habit-today' }, h('div', {}, h('b', {}, R.spaces[p.id].settings.name), h('div', { class: 'small muted' }, state)),
        p.id !== pid ? h('span', { class: 'small muted' }, 'comută pe profil ca să-l conectezi') :
          l && s ? h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
            if (!(await confirmDialog('Deconectezi profilul?', 'Datele rămân pe acest dispozitiv și pe server. Sincronizarea profilului „' + name + '” se oprește până te conectezi din nou.', 'Deconectează'))) return;
            await signOut(pid); delete meta.links[pid]; delete meta.space[pid]; saveMeta(); setStatus('off'); F.render(); toast('Profil deconectat.'); } }, 'Deconectează')
          : h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => openConnect(pid, { email: l && meta.sessions[pid] ? meta.sessions[pid].user.email : '' }) }, l ? 'Conectează-te din nou' : 'Conectează contul…'));
    })));
    if (link && sess) {
      rows.push(h('div', { class: 'row', style: 'margin-top:10px' },
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => syncNow('manual') }, '↻ Sincronizează acum'),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: showInvite }, '👥 Codul de invitație'),
        conflict ? h('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: openConflict }, 'Rezolvă conflictul') : null));
    }
    rows.push(h('p', { class: 'small', role: 'status', style: 'margin-top:8px' }, status.state === 'off' ? 'Profilul activ nu este conectat.' : (document.querySelector('#sync-pill') || {}).textContent || ''));
  }
  rows.push(h('p', { class: 'small muted', style: 'margin-top:8px' }, 'Se sincronizează: datele personale ale fiecărui profil conectat și sarcinile „👥 Comun”. Turele celorlalți membri se văd în Săptămâna. Aplicația funcționează și offline; modificările pleacă la server când revine conexiunea. Exportul JSON nu conține parole sau sesiuni.'));
  return h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Sincronizare'), h('span', { class: 'hint' }, 'Supabase · opțional')), rows);
}

/* ---------- legături cu restul aplicației ---------- */
F.syncCard = syncCard;
F.onPersist = () => { if (!quiet && activeLinked()) schedule(1500); };
F.beforeSwitch = pid => {
  if (App.mode !== 'real') return true;
  const l = linkOf(pid), uid = pidToUser(pid);
  if ((l && !meta.sessions[pid]) || (!l && uid)) {
    // profil legat de un cont fără sesiune aici: cerem autentificarea înainte, ca să nu lucrăm pe date vechi
    openConnect(pid, {}); return false;
  }
  return true;
};
const baseSwitch = F.switchTo;
F.switchTo = (pid, force) => { conflict = null; baseSwitch(pid, force); setTimeout(() => syncNow('switch'), 50); };
F.otherShift = (pid, date) => {
  const uid = pidToUser(pid);
  if (uid && !meta.sessions[pid] && meta.peers[uid]) return meta.peers[uid].shifts[date] || null;
  const sp = App.root.spaces[pid]; const od = sp && sp.days[date]; return (od && od.shift) || (uid && meta.peers[uid] && meta.peers[uid].shifts[date]) || null;
};
F.onProfileDeleted = pid => { delete meta.links[pid]; delete meta.sessions[pid]; delete meta.space[pid]; Object.keys(meta.peerMap).forEach(u => { if (meta.peerMap[u] === pid) delete meta.peerMap[u]; }); saveMeta(); };
F.onDataReplaced = kind => {
  if (kind === 'reset') { const config = meta.config; Object.keys(meta.sessions).forEach(p => { signOut(p); }); meta = { config, sessions: {}, links: {}, peerMap: {}, space: {}, shared: { cursor: 0, snap: {} }, peers: {}, household: null }; saveMeta(); setStatus('off'); return; }
  // import: datele de pe server nu se suprascriu orbește; prima sincronizare cere alegerea
  meta.space = {}; meta.shared = { cursor: 0, snap: {} }; saveMeta(); if (activeLinked()) schedule(500);
};
F.syncNow = syncNow;
F.syncMeta = () => meta;

// pastila de stare (desktop + mobil)
(function mountPills() {
  const foot = document.querySelector('.side-foot');
  if (foot && !document.querySelector('#sync-pill')) foot.append(h('div', { class: 'save-pill sync-pill', id: 'sync-pill', role: 'status', 'aria-live': 'polite', hidden: true }));
  const mr = document.querySelector('.mobile-right');
  if (mr && !document.querySelector('#sync-pill-m')) mr.insertBefore(h('button', { class: 'save-pill sync-pill', id: 'sync-pill-m', type: 'button', hidden: true, onclick: () => F.go('#/setari') }), mr.firstChild);
})();

/* ---------- pornire ---------- */
F.afterInit = async () => {
  paintStatus();
  // offline pentru varianta găzduită (GitHub Pages); fișierul local nu are nevoie
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && document.querySelector('link[rel=manifest]')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (redirectParams && redirectParams.access_token && meta.pendingAuth && App.mode === 'real') {
    const pid = App.root.spaces[meta.pendingAuth.pid] ? meta.pendingAuth.pid : App.root.activeProfileId;
    try {
      const user = await api('/auth/v1/user', { token: redirectParams.access_token });
      storeSession(pid, { access_token: redirectParams.access_token, refresh_token: redirectParams.refresh_token, expires_in: redirectParams.expires_in, user });
      const recovery = meta.pendingAuth.recovery || redirectParams.type === 'recovery';
      delete meta.pendingAuth; saveMeta();
      if (recovery) openNewPassword(pid); else { toast('Email confirmat. Continuăm cu familia.'); await ensureHousehold(pid); }
    } catch (e) { toast('Linkul din email nu a mai putut fi folosit: ' + e.message); }
  }
  if (activeLinked()) syncNow('start'); else if (App.mode === 'real' && linkOf(App.root.activeProfileId)) setStatus('login');
  setInterval(() => { if (document.visibilityState === 'visible' && activeLinked() && !busy) syncNow('interval'); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && activeLinked()) schedule(200); });
  window.addEventListener('online', () => { if (activeLinked()) schedule(200); });
};
function openNewPassword(pid) {
  const pw = h('input', { type: 'password', autocomplete: 'new-password', minlength: 6, autofocus: true });
  const form = h('form', { class: 'stack' }, field('Parola nouă', pw, { help: 'Minimum 6 caractere.' }), actions(h('button', { class: 'btn btn-primary', type: 'submit' }, 'Salvează parola')));
  form.addEventListener('submit', async e => { e.preventDefault(); if (pw.value.length < 6) return setErr(pw, 'Minimum 6 caractere.');
    try { await api('/auth/v1/user', { method: 'PUT', token: await token(pid), body: { password: pw.value } }); pw.value = ''; m.close(); toast('Parola a fost schimbată.'); await ensureHousehold(pid); }
    catch (err) { setErr(pw, err.message); } });
  const m = openModal('Setează o parolă nouă', form);
}
})();
