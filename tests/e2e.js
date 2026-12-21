// Test end-to-end: deschide familia-pop.html direct din file:// în WebKit (motorul Safari) și Chromium.
// Rulare: node tests/e2e.js  (folosește playwright-core deja instalat pe acest Mac)
const path = require('path'), fs = require('fs'), os = require('os');
const PW = process.env.PW_CORE || path.join(os.homedir(), '.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const { webkit, chromium } = require(PW);
const FILE = 'file://' + path.resolve(__dirname, '..', 'familia-pop.html');
const OUT = process.env.OUT_DIR || os.tmpdir();
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

async function run(type, name, opts) {
  console.log('\n== ' + name + ' ==');
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-' + name.replace(/\W/g, '') + '-'));
  const ctx = await type.launchPersistentContext(userDir, Object.assign({ headless: true, viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Bucharest', locale: 'ro-RO' }, opts || {}));
  const page = ctx.pages()[0] || await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(FILE + '#/azi');
  await page.waitForSelector('h1');
  ok(/Dănuț/.test(await page.textContent('h1')), 'pornește, salut cu numele');
  const pill = await page.textContent('#save-pill');
  ok(!/temporar/i.test(pill), 'stocare locală disponibilă din file:// (' + pill.trim() + ')');

  // Sarcină cu caractere speciale, prin tastatură
  await page.keyboard.press('n');
  await page.keyboard.type('Test <b>&</b> „ghilimele” "x" ăîșț');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.task');
  ok((await page.textContent('.task .task-title')) === 'Test <b>&</b> „ghilimele” "x" ăîșț', 'textul special e afișat ca text');
  ok(await page.$('.task b') === null, 'niciun HTML injectat');
  await page.click('.task .check');
  ok((await page.getAttribute('.task .check', 'aria-pressed')) === 'true', 'finalizare');
  await page.click('.task .check');
  ok((await page.getAttribute('.task .check', 'aria-pressed')) === 'false', 'redeschidere');

  // Persistență după reîncărcare
  await page.reload(); await page.waitForSelector('h1');
  ok((await page.$$('.task')).length === 1, 'persistă după reîncărcare');

  // Persistență după închiderea completă a browserului
  await ctx.close();
  const ctx2 = await type.launchPersistentContext(userDir, Object.assign({ headless: true, viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Bucharest', locale: 'ro-RO' }, opts || {}));
  const p2 = ctx2.pages()[0] || await ctx2.newPage();
  p2.on('pageerror', e => errors.push(String(e)));
  await p2.goto(FILE + '#/azi'); await p2.waitForSelector('h1');
  ok((await p2.$$('.task')).length === 1, 'persistă după repornirea browserului');

  // Toate secțiunile se randează fără erori, la 375 px fără derulare orizontală
  await p2.setViewportSize({ width: 375, height: 812 });
  for (const r of ['panou', 'azi', 'saptamana', 'obiective', 'obiceiuri', 'progres', 'setari']) {
    await p2.evaluate(h => { location.hash = h; }, '#/' + r);
    await p2.waitForTimeout(150);
    const sw = await p2.evaluate(() => document.documentElement.scrollWidth);
    ok(sw <= 375, r + ': lățime ' + sw + ' px la 375');
  }
  const lowSel = await p2.evaluate(() => [...document.querySelectorAll('main select, main input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]), main button')].filter(e => { const r = e.getBoundingClientRect(); return r.height > 0 && r.height < 43.5; }).map(e => e.tagName + ':' + Math.round(e.getBoundingClientRect().height)));
  ok(lowSel.length === 0, 'Setări la 375 px: toate controalele ≥ 44 px' + (lowSel.length ? ' — ' + lowSel.join(', ') : ''));
  await p2.screenshot({ path: path.join(OUT, 'fp-' + name.replace(/\W/g, '') + '-375.png') });

  // Panou: temă luminoasă implicită, comutare la întunecat persistentă, cronologie cu sarcina azi
  await p2.setViewportSize({ width: 1280, height: 900 });
  await p2.evaluate(() => { location.hash = '#/panou'; });
  await p2.waitForSelector('.dash');
  ok(await p2.evaluate(() => document.documentElement.dataset.theme) === 'light', 'tema implicită: luminoasă');
  ok((await p2.$$('.tl-bar')).length >= 1 && (await p2.$$('.hero')).length === 1 && (await p2.$$('.mini-bars .mb')).length === 7, 'panoul are cardurile și cronologia');
  await p2.click('.theme-btn');
  ok(await p2.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'comutare la modul întunecat');
  await p2.reload(); await p2.waitForSelector('.dash');
  ok(await p2.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'modul întunecat rămâne după reîncărcare');
  await p2.setViewportSize({ width: 375, height: 812 });
  await p2.waitForTimeout(150);
  ok(await p2.evaluate(() => document.documentElement.scrollWidth) <= 375, 'panou întunecat la 375 px fără derulare orizontală');
  await p2.screenshot({ path: path.join(OUT, 'fp-' + name.replace(/\W/g, '') + '-panou-dark.png') });
  await p2.click('.theme-btn');

  // Profiluri: sarcină comună creată de Dănuț, văzută și finalizată de Alexandra; cea personală rămâne ascunsă
  await p2.setViewportSize({ width: 1280, height: 900 });
  await p2.evaluate(() => { location.hash = '#/azi'; });
  await p2.waitForSelector('h1');
  await p2.keyboard.press('n');
  await p2.keyboard.type('Cumpărături pentru weekend');
  await p2.check('#qa-shared');
  await p2.press('dialog input[type=text]', 'Enter');
  await p2.waitForTimeout(150);
  ok((await p2.$$('.chip.shared')).length === 1, 'sarcina marcată „Comun” are eticheta 👥');
  await p2.click('#side-user button');
  await p2.click('.profile-pick:not([aria-pressed="true"])');
  await p2.waitForTimeout(150);
  const titles = await p2.$$eval('.task .task-title', els => els.map(e => e.textContent));
  ok(titles.includes('Cumpărături pentru weekend') && !titles.some(t => t.startsWith('Test <b>')), 'Alexandra vede comuna, nu și sarcina personală a lui Dănuț (' + titles.join(' | ') + ')');
  ok(/de la Dănuț/.test(await p2.textContent('.chip.shared')), 'eticheta arată cine a creat-o');
  await p2.click('.task .check');
  await p2.reload(); await p2.waitForSelector('h1');
  ok(/Alexandra/.test(await p2.textContent('#side-user')), 'profilul activ rămâne după reîncărcare');
  await p2.click('#side-user button');
  await p2.click('.profile-pick:not([aria-pressed="true"])');
  await p2.waitForTimeout(150);
  const st = await p2.$$eval('.task', els => els.map(e => e.querySelector('.task-title').textContent + '=' + e.querySelector('.check').getAttribute('aria-pressed')));
  ok(st.includes('Cumpărături pentru weekend=true') && st.some(x => x.startsWith('Test <b>')), 'Dănuț vede comuna finalizată și sarcinile lui (' + st.join(' | ') + ')');

  // Demo intră/iese fără a modifica datele reale
  await p2.setViewportSize({ width: 1280, height: 900 });
  const before = await p2.evaluate(() => localStorage.getItem('familia-pop:data:v2'));
  await p2.evaluate(() => { FPApp.enterDemo(); });
  await p2.evaluate(() => { location.hash = '#/progres'; });
  await p2.waitForTimeout(200);
  ok((await p2.$$('.hm rect.c')).length > 0, 'calendarul activității apare în Demo');
  await p2.evaluate(() => { FPApp.exitDemo(); });
  ok(before === await p2.evaluate(() => localStorage.getItem('familia-pop:data:v2')), 'Demo nu modifică datele reale');

  // Imprimare: vederea săptămânală
  await p2.evaluate(() => { location.hash = '#/saptamana'; });
  await p2.waitForTimeout(150);
  await p2.evaluate(() => { window.print = () => {}; });
  await p2.click('text=Imprimă / salvează PDF');
  await p2.emulateMedia({ media: 'print' });
  const printTxt = await p2.evaluate(() => getComputedStyle(document.querySelector('#print-area')).display + '|' + getComputedStyle(document.querySelector('.app')).display + '|' + document.querySelector('#print-area').innerText.slice(0, 80));
  ok(/^block\|none\|Planul săptămânii/.test(printTxt), 'vederea de imprimare: ' + printTxt.replace(/\n/g, ' '));
  ok(!/\bnull\b|\bundefined\b/.test(await p2.evaluate(() => document.querySelector('#print-area').innerText)), 'imprimarea nu conține „null”/„undefined”');
  if (type === chromium) {
    await p2.pdf({ path: path.join(OUT, 'fp-saptamana.pdf'), format: 'A4' });
    ok(fs.statSync(path.join(OUT, 'fp-saptamana.pdf')).size > 1000, 'PDF generat (' + path.join(OUT, 'fp-saptamana.pdf') + ')');
  }
  await p2.emulateMedia({ media: 'screen' });

  ok(errors.length === 0, 'fără erori JS' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx2.close();
  fs.rmSync(userDir, { recursive: true, force: true });
}

async function migration(type, name) {
  console.log('\n== ' + name + ': migrarea datelor vechi (v1) ==');
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-mig-'));
  const ctx = await type.launchPersistentContext(userDir, { headless: true, timezoneId: 'Europe/Bucharest' });
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto(FILE + '#/azi'); await page.waitForSelector('h1');
  const v1 = await page.evaluate(() => { const d = FPCore.createEmptyData(); d.tasks.push(FPCore.makeTask({ title: 'Sarcină veche', plannedDate: FPCore.todayIn('Europe/Bucharest') }));
    localStorage.clear(); localStorage.setItem('familia-pop:data:v1', JSON.stringify(d)); return JSON.stringify(d); });
  await page.reload(); await page.waitForSelector('h1');
  const res = await page.evaluate(() => ({ v1: localStorage.getItem('familia-pop:data:v1'), v2: JSON.parse(localStorage.getItem('familia-pop:data:v2') || 'null'),
    titles: [...document.querySelectorAll('.task .task-title')].map(e => e.textContent), user: document.querySelector('#side-user').textContent }));
  ok(!!res.v2 && res.v2.schemaVersion === 2 && res.v2.profiles.length === 2, 'datele vechi sunt convertite: schema 2, 2 profiluri');
  ok(res.titles.includes('Sarcină veche') && /Dănuț/.test(res.user), 'sarcina veche apare în profilul Dănuț');
  ok(res.v1 === v1, 'copia veche (v1) rămâne neatinsă în browser');
  await ctx.close();
}

(async () => {
  await migration(webkit, 'WebKit');
  await run(webkit, 'WebKit (Safari) desktop');
  await run(webkit, 'WebKit iPhone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  await run(chromium, 'Chromium');
  console.log('\n' + (fails ? fails + ' verificări eșuate' : 'Toate verificările au trecut'));
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
