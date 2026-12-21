// Test de sincronizare: laptop (Chromium, 2 profiluri) + iPhone-ul Alexandrei (WebKit mobil),
// pe serverul de test care imită Supabase. Rulare: node tests/sync.e2e.js
const path = require('path'), os = require('os');
const PW = process.env.PW_CORE || path.join(os.homedir(), '.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const { webkit, chromium } = require(PW);
const { createMock, createStatic } = require('./mock-supabase');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));

async function waitFor(page, fn, arg, ms) { try { await page.waitForFunction(fn, arg, { timeout: ms || 8000 }); return true; } catch (e) { return false; } }
const taskStates = page => page.$$eval('.task', els => els.map(e => e.querySelector('.task-title').textContent + '=' + e.querySelector('.check').getAttribute('aria-pressed')));
async function connect(page, email, pw, mode) {
  await page.evaluate(() => { location.hash = '#/setari'; });
  await page.waitForSelector('text=Conectează contul…');
  await page.click('text=Conectează contul…');
  await page.fill('dialog input[type=email]', email);
  await page.fill('dialog input[type=password]', pw);
  await page.click(mode === 'signup' ? 'dialog >> text=Creează cont nou' : 'dialog button[type=submit]');
}
async function addTask(page, title, shared) {
  await page.evaluate(() => { location.hash = '#/azi'; });
  await page.waitForSelector('h1');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('n');
  await page.fill('dialog input[type=text]', title);
  if (shared) await page.check('#qa-shared');
  await page.press('dialog input[type=text]', 'Enter');
}

(async () => {
  const mock = createMock(); await new Promise(r => mock.server.listen(0, '127.0.0.1', r));
  const supa = 'http://127.0.0.1:' + mock.server.address().port;
  const stat = createStatic(path.resolve(__dirname, '..', 'web'), supa); await new Promise(r => stat.listen(0, '127.0.0.1', r));
  const site = 'http://127.0.0.1:' + stat.address().port + '/';
  const errors = [];

  console.log('\n== Laptop (Chromium): Dănuț creează contul și familia ==');
  const lb = await chromium.launch({ headless: true });
  const lc = await lb.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Bucharest' });
  const L = await lc.newPage(); L.on('pageerror', e => errors.push('laptop: ' + e));
  await L.goto(site + '#/setari'); await L.waitForSelector('h1');
  ok(await L.isVisible('text=Conectează contul…'), 'Setări arată cardul Sincronizare (adresa Supabase e deja configurată)');
  await connect(L, 'danut@test.ro', 'parola123', 'signup');
  await L.waitForSelector('text=Creează familia'); await L.click('text=Creează familia');
  await L.waitForSelector('.invite-code');
  const code = (await L.textContent('.invite-code')).trim();
  ok(/^[0-9A-F]{8}$/.test(code), 'familia e creată, cod de invitație: ' + code);
  await L.click('dialog >> text=Gata');
  await addTask(L, 'Doar al lui Dănuț', false);
  await addTask(L, 'Cumpărături comune', true);
  await L.evaluate(() => { const F = window.FPApp, C = window.FPCore; F.commit(d => C.setShift(d, F.today(), d.settings.shiftTemplates[0])); });
  ok(await waitFor(L, () => /Sincronizat/.test(document.querySelector('#sync-pill').textContent)), 'laptop: „☁ Sincronizat”');
  await wait(2500);
  ok(mock.db.shared_tasks.length === 1 && mock.db.spaces.length === 1, 'pe server: 1 sarcină comună și datele personale ale lui Dănuț');
  ok(!JSON.stringify(mock.db.spaces[0].data).includes('Cumpărături comune'), 'sarcina comună nu e dublată în datele personale');

  console.log('\n== Laptop: profilul Alexandra se alătură familiei ==');
  await L.click('#side-user button'); await L.click('.profile-pick:not([aria-pressed="true"])');
  await wait(300);
  await connect(L, 'alexandra@test.ro', 'parola456', 'signup');
  await L.waitForSelector('dialog input[placeholder^="ex. 7F"]');
  await L.fill('dialog input[placeholder^="ex. 7F"]', code.toLowerCase());
  await L.click('dialog >> text=Intră în familie');
  ok(await waitFor(L, () => /Sincronizat/.test(document.querySelector('#sync-pill').textContent)), 'Alexandra (pe laptop) e conectată și sincronizată');
  await L.evaluate(() => { location.hash = '#/azi'; }); await L.waitForSelector('.task');
  let st = await taskStates(L);
  ok(st.includes('Cumpărături comune=false') && !st.some(s => s.startsWith('Doar al lui')), 'Alexandra vede comuna, nu și sarcina personală a lui Dănuț');
  await L.evaluate(() => { const F = window.FPApp, C = window.FPCore; F.commit(d => C.setShift(d, F.today(), d.settings.shiftTemplates[1])); });
  await wait(2500);
  ok(mock.db.members.length === 2 && mock.db.spaces.length === 2, 'pe server: 2 membri, 2 seturi de date personale');

  console.log('\n== iPhone-ul Alexandrei (WebKit mobil) ==');
  const pb = await webkit.launch({ headless: true });
  const pc = await pb.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Europe/Bucharest' });
  const P = await pc.newPage(); P.on('pageerror', e => errors.push('iphone: ' + e));
  await P.goto(site + '#/panou'); await P.waitForSelector('h1');
  await P.evaluate(() => window.FPApp.switchTo('p_alexandra'));
  await wait(300);
  await connect(P, 'alexandra@test.ro', 'parola456', 'signin');
  ok(await waitFor(P, () => /☁/.test((document.querySelector('#sync-pill-m') || {}).textContent || '') && window.FPApp.syncMeta().links.p_alexandra), 'iPhone: autentificare reușită, profil legat');
  await P.evaluate(() => { location.hash = '#/azi'; });
  ok(await waitFor(P, () => [...document.querySelectorAll('.task-title')].some(e => e.textContent === 'Cumpărături comune'), null, 10000), 'iPhone: sarcina comună a sosit de pe server');
  const shiftTxt = await P.evaluate(() => { const D = window.FPApp.D(); const d = D.days[window.FPApp.today()]; return d && d.shift && d.shift.name; });
  ok(shiftTxt === 'După-amiază', 'iPhone: tura Alexandrei setată pe laptop a sosit (' + shiftTxt + ')');
  await P.evaluate(() => { location.hash = '#/saptamana'; });
  ok(await waitFor(P, () => /Dănuț: Dimineață/.test(document.body.innerText)), 'iPhone: în Săptămâna se vede tura lui Dănuț');
  // profilul lui Dănuț pe telefonul Alexandrei cere autentificare
  await P.evaluate(() => window.FPApp.switchTo('p_danut'));
  ok(await waitFor(P, () => /Conectare: Dănuț/.test((document.querySelector('dialog[open] h2') || {}).textContent || '')), 'iPhone: profilul lui Dănuț nu se deschide fără parola lui');
  await P.keyboard.press('Escape');
  ok(await P.evaluate(() => window.FPApp.App.root.activeProfileId) === 'p_alexandra', 'iPhone: a rămas pe profilul Alexandra');

  console.log('\n== Modificare pe iPhone → apare pe laptop ==');
  await P.evaluate(() => { location.hash = '#/azi'; }); await P.waitForSelector('.task');
  await P.click('.task .check');
  await addTask(P, 'Programare la doctor (Medeea)', true);
  ok(await waitFor(P, () => /✓/.test(document.querySelector('#sync-pill-m').textContent), null, 8000), 'iPhone: trimis la server');
  await wait(2000);
  await L.click('#side-user button'); await L.click('.profile-pick:not([aria-pressed="true"])'); // înapoi la Dănuț pe laptop
  await L.evaluate(() => { location.hash = '#/azi'; });
  ok(await waitFor(L, () => { const s = [...document.querySelectorAll('.task')].map(e => e.querySelector('.task-title').textContent + '=' + e.querySelector('.check').getAttribute('aria-pressed')); return s.includes('Cumpărături comune=true') && s.includes('Programare la doctor (Medeea)=false'); }, null, 10000),
    'laptop (Dănuț): vede comuna bifată de Alexandra și sarcina nouă comună');

  console.log('\n== Offline pe iPhone ==');
  await pc.setOffline(true);
  await addTask(P, 'Scrisă fără internet', true);
  ok(await waitFor(P, () => /☁!/.test(document.querySelector('#sync-pill-m').textContent) || /Offline/.test(document.querySelector('#sync-pill-m').title), null, 8000), 'iPhone offline: aplicația merge, starea arată „Offline”');
  ok((await taskStates(P)).some(s => s.startsWith('Scrisă fără internet')), 'iPhone offline: sarcina e salvată local');
  await pc.setOffline(false);
  await P.evaluate(() => window.dispatchEvent(new Event('online')));
  ok(await waitFor(P, () => /✓/.test(document.querySelector('#sync-pill-m').textContent), null, 10000), 'iPhone înapoi online: s-a sincronizat');
  await wait(1500);
  ok(mock.db.shared_tasks.some(r => r.data.title === 'Scrisă fără internet'), 'pe server: sarcina scrisă offline a ajuns');

  console.log('\n== Ștergere și „fă personală” ==');
  await L.evaluate(() => window.FPApp.syncNow('test')); await wait(1500);
  const offId = await L.evaluate(() => window.FPApp.D().tasks.find(t => t.title === 'Programare la doctor (Medeea)').id);
  await L.evaluate(id => { const F = window.FPApp, C = window.FPCore; F.commit(d => C.deleteTask(d, id)); }, offId);
  await wait(2500);
  await P.evaluate(() => window.FPApp.syncNow('test'));
  ok(await waitFor(P, () => ![...document.querySelectorAll('.task-title')].some(e => e.textContent === 'Programare la doctor (Medeea)'), null, 8000), 'ștearsă pe laptop → dispare și de pe iPhone');

  console.log('\n== Reîncărcare și conflict ==');
  await P.reload(); await P.waitForSelector('h1');
  ok(await P.evaluate(() => window.FPApp.App.root.activeProfileId === 'p_alexandra' && !!window.FPApp.syncMeta().sessions.p_alexandra), 'iPhone după reîncărcare: tot conectat, același profil');
  // Alexandra modifică datele personale pe două dispozitive fără să se sincronizeze între ele
  await pc.setOffline(true);
  await P.evaluate(() => { const F = window.FPApp, C = window.FPCore; F.commit(d => C.setAvailable(d, F.today(), 60)); });
  await L.click('#side-user button'); await L.click('.profile-pick:not([aria-pressed="true"])'); // laptop → Alexandra
  await wait(1500);
  await L.evaluate(() => { const F = window.FPApp, C = window.FPCore; F.commit(d => C.setAvailable(d, F.today(), 120)); });
  await wait(2500);
  await pc.setOffline(false);
  await P.evaluate(() => window.FPApp.syncNow('test'));
  ok(await waitFor(P, () => /Alege ce date păstrezi/.test((document.querySelector('dialog[open] h2') || {}).textContent || '') || /Datele personale diferă/.test(document.body.innerText), null, 8000), 'conflict detectat: aplicația întreabă, nu suprascrie');
  await P.evaluate(() => { const b = [...document.querySelectorAll('.toast button')].find(x => /Alege/.test(x.textContent)); if (b) b.click(); });
  await P.waitForSelector('dialog >> text=Folosește datele de pe server');
  await P.click('dialog >> text=Folosește datele de pe server');
  ok(await waitFor(P, () => { const d = window.FPApp.D().days[window.FPApp.today()]; return d && d.availableMin === 120; }), 'după alegere: iPhone are versiunea de pe server (120 min)');

  ok(errors.length === 0, 'fără erori JS' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await lb.close(); await pb.close(); mock.server.close(); stat.close();
  console.log('\n' + (fails ? fails + ' verificări eșuate' : 'Toate verificările de sincronizare au trecut'));
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
