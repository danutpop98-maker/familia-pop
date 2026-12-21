// Server de test care imită subsetul Supabase folosit de aplicație (Auth + PostgREST + RPC),
// cu aceleași reguli de acces ca supabase/schema.sql. Doar pentru teste locale.
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');

function createMock() {
  const users = new Map(); // id -> {id,email,password}
  const tokens = new Map(); // access -> uid
  const refresh = new Map(); // refresh -> uid
  const db = { households: [], members: [], spaces: [], shared_tasks: [] };
  let rev = 0;
  const uuid = () => crypto.randomUUID();
  const now = () => new Date().toISOString();
  const session = u => { const a = 'at_' + uuid(), r = 'rt_' + uuid(); tokens.set(a, u.id); refresh.set(r, u.id); return { access_token: a, refresh_token: r, expires_in: 3600, token_type: 'bearer', user: { id: u.id, email: u.email } }; };
  const isMember = (hh, uid) => db.members.some(m => m.household_id === hh && m.user_id === uid);
  const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  function filters(q) {
    const f = [];
    for (const [k, v] of q) {
      if (['select', 'order', 'on_conflict', 'redirect_to', 'grant_type'].includes(k)) continue;
      const i = v.indexOf('.'); f.push({ col: k, op: v.slice(0, i), val: v.slice(i + 1) });
    }
    return row => f.every(({ col, op, val }) => { const x = row[col]; const s = x == null ? 'null' : String(x);
      if (op === 'eq') return s === val; if (op === 'neq') return s !== val; if (op === 'gt') return Number(x) > Number(val); throw new Error('op ' + op); });
  }
  function project(rows, select) {
    if (!select || select === '*') return rows.map(r => JSON.parse(JSON.stringify(r)));
    const parts = select.split(',');
    return rows.map(r => { const o = {}; parts.forEach(p => { let alias = p, expr = p; if (p.includes(':')) [alias, expr] = p.split(':');
      if (expr.includes('->')) { const [c, k] = expr.split('->'); o[alias] = r[c] ? JSON.parse(JSON.stringify(r[c][k] === undefined ? null : r[c][k])) : null; } else o[alias] = JSON.parse(JSON.stringify(r[expr])); }); return o; });
  }
  // jsonb reordonează cheile: imităm (sortare) ca să prindem dependențe de ordine
  const jsonb = v => Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.keys(v).sort().reverse().reduce((o, k) => { o[k] = jsonb(v[k]); return o; }, {}) : v;

  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE' }); return res.end(); }
    let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
      try {
        const url = new URL(req.url, 'http://x'); const q = url.searchParams; const p = url.pathname;
        const json = body ? JSON.parse(body) : null;
        const auth = (req.headers.authorization || '').replace(/^Bearer /, '');
        const uid = tokens.get(auth) || null;
        if (!req.headers.apikey) return send(res, 401, { message: 'No API key found in request' });
        // ---- Auth
        if (p === '/auth/v1/settings') return send(res, 200, { external: {} });
        if (p === '/auth/v1/signup') {
          if ([...users.values()].some(u => u.email === json.email)) return send(res, 422, { msg: 'User already registered' });
          if (String(json.password).length < 6) return send(res, 422, { msg: 'Password should be at least 6 characters.' });
          const u = { id: uuid(), email: json.email, password: json.password }; users.set(u.id, u); return send(res, 200, session(u));
        }
        if (p === '/auth/v1/token') {
          if (q.get('grant_type') === 'password') { const u = [...users.values()].find(x => x.email === json.email && x.password === json.password); return u ? send(res, 200, session(u)) : send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' }); }
          const id = refresh.get(json.refresh_token); if (!id) return send(res, 400, { error_description: 'Invalid Refresh Token' }); refresh.delete(json.refresh_token); return send(res, 200, session(users.get(id)));
        }
        if (p === '/auth/v1/logout') { tokens.delete(auth); return send(res, 204); }
        if (p === '/auth/v1/recover') return send(res, 200, {});
        if (p === '/auth/v1/user') { if (!uid) return send(res, 401, { msg: 'JWT expired' }); const u = users.get(uid); if (req.method === 'PUT' && json.password) u.password = json.password; return send(res, 200, { id: u.id, email: u.email }); }
        // ---- REST
        if (!uid) return send(res, 401, { message: 'JWT expired', code: 'PGRST301' });
        if (p === '/rest/v1/rpc/fp_create_household') {
          if (db.members.some(m => m.user_id === uid)) return send(res, 400, { message: 'Contul face deja parte dintr-o familie.' });
          const h = { id: uuid(), name: json.p_name || 'Familia Pop', invite_code: crypto.randomBytes(4).toString('hex').toUpperCase(), created_by: uid, created_at: now() };
          db.households.push(h); db.members.push({ household_id: h.id, user_id: uid, display_name: json.p_display_name, color: json.p_color || '#f28c38' }); return send(res, 200, h);
        }
        if (p === '/rest/v1/rpc/fp_join_household') {
          if (db.members.some(m => m.user_id === uid)) return send(res, 400, { message: 'Contul face deja parte dintr-o familie.' });
          const h = db.households.find(x => x.invite_code === String(json.p_code).trim().toUpperCase()); if (!h) return send(res, 400, { message: 'Cod de invitație greșit.' });
          db.members.push({ household_id: h.id, user_id: uid, display_name: json.p_display_name, color: json.p_color || '#ec4899' }); return send(res, 200, h);
        }
        const table = p.replace('/rest/v1/', '');
        const rows = db[table]; if (!rows) return send(res, 404, { message: 'no table' });
        const visible = r => table === 'households' ? isMember(r.id, uid) : isMember(r.household_id, uid);
        const match = filters(q);
        const prefer = req.headers.prefer || '';
        if (req.method === 'GET') {
          let out = rows.filter(r => visible(r) && match(r));
          if (q.get('order')) { const [c, dir] = q.get('order').split('.'); out.sort((a, b) => (Number(a[c]) - Number(b[c])) * (dir === 'desc' ? -1 : 1)); }
          return send(res, 200, project(out, q.get('select')));
        }
        if (req.method === 'PATCH') {
          const targets = rows.filter(r => visible(r) && match(r) && (table === 'shared_tasks' || r.user_id === uid));
          targets.forEach(r => { Object.assign(r, table === 'spaces' || table === 'shared_tasks' ? Object.assign({}, json, json.data ? { data: jsonb(json.data) } : {}) : json);
            if (table === 'spaces') { r.version += 1; r.updated_at = now(); } });
          return prefer.includes('return=representation') ? send(res, 200, project(targets, '*')) : send(res, 204);
        }
        if (req.method === 'POST') {
          const list = Array.isArray(json) ? json : [json]; const out = [];
          for (const it of list) {
            if (table === 'spaces') {
              if (it.user_id !== uid || !isMember(it.household_id, uid)) return send(res, 403, { message: 'new row violates row-level security policy', code: '42501' });
              if (rows.some(r => r.user_id === it.user_id)) return send(res, 409, { message: 'duplicate key', code: '23505' });
              const r = { user_id: it.user_id, household_id: it.household_id, data: jsonb(it.data), version: 1, updated_at: now() }; rows.push(r); out.push(r);
            } else if (table === 'shared_tasks') {
              if (!isMember(it.household_id, uid)) return send(res, 403, { message: 'new row violates row-level security policy', code: '42501' });
              let r = rows.find(x => x.id === it.id);
              if (r && !isMember(r.household_id, uid)) return send(res, 403, { message: 'row-level security', code: '42501' });
              if (!r) { r = { id: it.id }; rows.push(r); }
              Object.assign(r, { household_id: it.household_id, data: jsonb(it.data), deleted: !!it.deleted, rev: ++rev, updated_by: uid, updated_at: now() }); out.push(r);
            } else return send(res, 403, { message: 'not allowed' });
          }
          return prefer.includes('return=representation') ? send(res, 201, project(out, '*')) : send(res, 201);
        }
        send(res, 405, { message: 'method' });
      } catch (e) { send(res, 500, { message: String(e && e.stack || e) }); }
    });
  });
  return { server, db, users };
}

// Server static pentru web/ cu config.js îndreptat spre serverul de test
function createStatic(dir, supaUrl) {
  return http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    if (p === '/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end('window.FP_SYNC_CONFIG = ' + JSON.stringify({ url: supaUrl, anonKey: 'test-anon-key-for-local-mock-server-only' }) + ';'); }
    const f = path.join(dir, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!f.startsWith(dir) || !fs.existsSync(f)) { res.writeHead(404); return res.end('nu există'); }
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
}
module.exports = { createMock, createStatic };
