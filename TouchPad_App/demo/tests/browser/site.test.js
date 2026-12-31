// Opens the built site in a real browser. Run `npm run build` first, then `npm run test:browser`.
// Claude is always played by the test, so nothing here can cost money.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { server } from '../../scripts/serve.js';
import { random } from '../random.js';

let browser;
let site;
before(async () => {
  delete process.env.ANTHROPIC_API_KEY;
  await new Promise((ready) => { server.listen(0, '127.0.0.1', ready); });
  site = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server.close();
  server.closeAllConnections();
});

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

/** Open the site and hand the page to `work`. Any script error along the way fails the test. */
async function visit(work, { hash = '', viewport = DESKTOP, prepare = () => {}, wait = true } = {}) {
  const context = await browser.newContext({ viewport });
  try {
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (error) => problems.push(error.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ body: '', contentType: 'text/css' }));
    await prepare(page, context);
    await page.goto(`${site}/${hash}`);
    if (wait) await page.locator('#page h1, #page h2[role=status]:not(#loaded)').first().waitFor();
    await work(page, context);
    assert.deepEqual(problems, []);
  } finally { await context.close(); }
}
const ask = async (page, question) => {
  await page.locator('#question').fill(question);
  await page.locator('#question').press('Enter');
};
const found = (page) => page.locator('.found h2').innerText();
const chips = (page) => page.locator('.chips button').evaluateAll((all) => all.map((b) => b.firstChild.textContent));
const claude = (page, answer) => page.route('**/api/read', answer);
const json = (status, body) => (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
/** The built-in rules cannot read "tough", so this always asks Claude. */
const TOUGH = 'tough women in the 100 fly';

test('a rehearsed question gives its rehearsed answer, and its filters can be taken off and sorted', () => visit(async (page) => {
  await ask(page, 'Men under 29.5 in the second 50 of a 100 breaststroke');
  await page.getByRole('link', { name: 'Luca Ravensholt' }).first().waitFor();
  assert.equal(await found(page), '5 swimmers');
  assert.deepEqual(await chips(page), ['Men', '100 breast, second 50 under 29.50']);
  await page.locator('.chips button').nth(1).click();
  assert.deepEqual(await chips(page), ['Men']);
  assert.equal(await found(page), '264 swimmers');
  await page.locator('#sort').selectOption('gpa');
  const gpas = await page.locator('td[data-l=GPA]').allInnerTexts();
  assert.deepEqual(gpas, [...gpas].sort().reverse());
  assert.equal(gpas.length, 25);
  await page.getByRole('button', { name: 'Show 25 more' }).click();
  assert.equal(await page.locator('td[data-l=GPA]').count(), 50);
}));

const PAGES = ['#search', '#browse', '#program', '#coach', '#shortlist', '#swimmer-1001', '#team-1', '#meet-1', '#event-200-free-y-f', '#event-50-back-l-m', '#compare-1001-1002-1003', '#swimmer-999999', '#nonsense'];
for (const [name, viewport] of [['a computer', DESKTOP], ['a phone', PHONE], ['a small phone', { width: 320, height: 640 }]]) {
  test(`every kind of page opens and fits on ${name}`, () => Promise.all(PAGES.map((hash) => visit(async (page) => {
    const { wide, broken, headings } = await page.evaluate(() => ({
      wide: document.documentElement.scrollWidth - innerWidth,
      broken: /undefined|NaN|\[object/.exec(document.body.innerText)?.[0],
      headings: document.querySelectorAll('h1').length,
    }));
    assert.ok(wide <= 0, `${hash} is ${wide} pixels too wide`);
    assert.equal(broken, undefined, hash);
    assert.ok(headings >= 1, hash);
    for (const chart of await page.locator('.chart').all()) assert.ok(await chart.locator('svg .dot').count() > 0, `${hash} has an empty chart`);
  }, { hash, viewport }))));
}

test('Back returns to a page as it was left', () => visit(async (page) => {
  await page.locator('#browse-season').selectOption('2024');
  await page.locator('table a[href^="#meet-"]').first().click();
  await page.locator('#meet-event').waitFor();
  await page.goBack();
  assert.equal(await page.locator('#browse-season').inputValue(), '2024');
}, { hash: '#browse' }));

test('a question typed before the data arrives runs when it does', () => {
  let release;
  const held = new Promise((done) => { release = done; });
  return visit(async (page) => {
    await ask(page, 'Class of 2028 men under 48 in the 100 free');
    await page.getByText('Your search will run as soon as the data is here.').waitFor();
    release();
    await page.locator('.chips').waitFor();
    assert.deepEqual(await chips(page), ['Men', 'Class of 2028', '100 free, under 48.00']);
  }, { wait: false, prepare: (page) => page.route('**/data/swims.csv', async (route) => { await held; await route.continue(); }) });
});

test('data that will not load says why, keeps the question and can be loaded again', () => {
  let down = true;
  return visit(async (page) => {
    await page.locator('#question').fill('women in the 100 back');
    await page.getByRole('heading', { name: 'The sample data did not load' }).waitFor();
    assert.match(await page.locator('[role=alert]').innerText(), /may need you to sign in/);
    down = false;
    await page.getByRole('button', { name: 'Load it again' }).click();
    await page.locator('.found').waitFor();
    assert.equal(await page.locator('#question').inputValue(), 'women in the 100 back');
  }, { wait: false, prepare: (page) => page.route('**/data/core.json', (route) => (down ? route.fulfill({ contentType: 'text/html', body: '<html>Hotel Wi-Fi</html>' }) : route.continue())) });
});

test("Claude's answer is used when the rules leave words over", () => visit(async (page) => {
  await ask(page, TOUGH);
  await page.locator('.warn').waitFor();
  assert.deepEqual(await chips(page), ['Women', '100 fly, under 55.00']);
  assert.match(await page.locator('.warn').innerText(), /tough/);
}, { prepare: (page) => claude(page, json(200, { filters: { gender: 'F', wants: [{ events: ['100-fly-Y'], under: 5500 }] }, unread: ['tough'] })) }));

for (const [name, answer, says, retry] of [
  ['is not set up', json(501, { error: 'none' }), /Try saying it another way/, false],
  ['has reached its limit', json(429, { error: 'Claude has read as many questions as it is allowed today.' }), /as many questions as it is allowed/, true],
  ['is down', json(502, { error: 'Claude did not answer.' }), /Claude did not answer/, true],
  ['is behind a Wi-Fi sign-in page', (route) => route.fulfill({ contentType: 'text/html', body: '<html>Welcome</html>' }), /need you to sign in/, true],
  ['answers with nonsense', json(200, ['?']), /Claude did not answer/, true],
  ['loses the connection', (route) => route.abort(), /Claude did not answer/, true],
]) {
  test(`when Claude ${name}, the rules answer and the coach is told`, () => visit(async (page) => {
    await ask(page, TOUGH);
    await page.locator('.warn').waitFor();
    assert.deepEqual(await chips(page), ['Women', '100 fly']);
    const warning = await page.locator('.warn').innerText();
    assert.match(warning, /Not used in this search: tough/);
    assert.match(warning, says);
    assert.equal(await page.getByRole('button', { name: 'Ask again' }).count(), retry ? 1 : 0);
  }, { prepare: (page) => claude(page, answer) }));
}

test('a slow Claude can be skipped, and its late answer changes nothing', () => {
  let answerLate;
  const late = new Promise((done) => { answerLate = done; });
  return visit(async (page) => {
    await ask(page, TOUGH);
    await page.getByRole('heading', { name: 'Claude is reading your question' }).waitFor();
    await page.getByRole('button', { name: 'Search without them now' }).click();
    assert.deepEqual(await chips(page), ['Women', '100 fly']);
    answerLate();
    await page.waitForTimeout(300);
    assert.deepEqual(await chips(page), ['Women', '100 fly']);
  }, { prepare: (page) => claude(page, async (route) => { await late; await json(200, { filters: { gender: 'M' }, unread: [] })(route).catch(() => {}); }) });
});

test('the same question goes to Claude once, however often Search or Ask again is pressed', () => {
  let sent = 0;
  let working = true;
  return visit(async (page) => {
    const search = page.locator('#ask button[type=submit]');
    const settled = async (count) => { await page.locator('.warn').waitFor(); assert.equal(sent, count); };
    await page.locator('#question').fill(TOUGH);
    await search.click({ clickCount: 3 });
    await settled(1);
    await search.click();
    await settled(1);

    working = false;
    await ask(page, 'tough men in the 100 fly');
    const again = page.locator('[data-retry]');
    await again.waitFor();
    assert.equal(sent, 2);
    working = true;
    await again.dblclick();
    await settled(3);
    assert.equal(await again.count(), 0);
  }, {
    prepare: (page) => claude(page, async (route) => {
      sent += 1;
      await new Promise((done) => { setTimeout(done, 300); }); // long enough for the extra clicks to land first
      await (working ? json(200, { filters: { gender: 'F' }, unread: ['tough'] }) : json(502, { error: 'x' }))(route);
    }),
  });
});

test('a new question replaces one Claude is still reading, and moving away stays away', () => {
  const release = [];
  return visit(async (page) => {
    await ask(page, TOUGH);
    await page.getByRole('heading', { name: 'Claude is reading your question' }).waitFor();
    await ask(page, 'men in the 100 back');
    await page.locator('.chips').waitFor();
    release.forEach((done) => done());
    await page.waitForTimeout(300);
    assert.deepEqual(await chips(page), ['Men', '100 back']);

    await ask(page, 'gritty men in the 200 back');
    await page.getByRole('heading', { name: 'Claude is reading your question' }).waitFor();
    await page.getByRole('link', { name: 'Browse' }).click();
    await page.getByRole('heading', { name: 'Events, meets and teams' }).waitFor();
    release.forEach((done) => done());
    await page.waitForTimeout(300);
    assert.equal(new URL(page.url()).hash, '#browse');
  }, { prepare: (page) => claude(page, async (route) => { await new Promise((done) => { release.push(done); }); await json(200, { filters: { gender: 'F' }, unread: [] })(route).catch(() => {}); }) });
});

test('code typed as a question is shown, not run', () => visit(async (page) => {
  await ask(page, '<img src=x onerror="window.ran = 1"> women');
  await page.locator('.warn').waitFor();
  assert.equal(await page.evaluate(() => window.ran), undefined);
  assert.equal(await page.locator('#page img').count(), 0);
}, { prepare: (page) => claude(page, json(501, {})) }));

test('the site works with storage blocked or damaged', () => Promise.all([
  () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); },
  () => { for (const key of ['touchpad-shortlist', 'touchpad-recent', 'touchpad-coach', 'touchpad-plans']) localStorage.setItem(key, '{"broken'); },
  () => { localStorage.setItem('touchpad-shortlist', '["x",null,-5,1001]'); localStorage.setItem('touchpad-recent', '[1,null,{}]'); localStorage.setItem('touchpad-coach', '99'); localStorage.setItem('touchpad-plans', '{"1":7}'); },
].map((damage) => visit(async (page) => {
  await ask(page, 'women in the 100 fly');
  assert.deepEqual(await chips(page), ['Women', '100 fly']);
  await page.getByRole('link', { name: 'My program' }).click();
  await page.locator('#program-gender').waitFor();
}, { prepare: (page) => page.addInitScript(damage) }))));

test('clicking around at random never breaks a page', () => Promise.all([11, 12, 13, 14].map((seed) => visit(async (page) => {
  const { number } = random(seed);
  const steps = [];
  for (let i = 0; i < 150; i++) {
    // Chosen and pressed in one go, or the page could change in between. The privacy policy is a separate page, so links to it are left out.
    steps.push(await page.evaluate(async ([which, value]) => {
      const seen = [...document.querySelectorAll('a:not([href^="privacy.html"]), button, select, input[type=checkbox]')].filter((x) => x.offsetParent && !x.disabled);
      const chosen = seen[Math.floor(which * seen.length)];
      const name = `${location.hash} ${chosen.tagName} ${chosen.id || chosen.innerText.slice(0, 40)}`;
      if (chosen.tagName === 'SELECT') {
        chosen.selectedIndex = Math.floor(value * chosen.options.length);
        chosen.dispatchEvent(new Event('change', { bubbles: true }));
      } else chosen.click();
      await new Promise((done) => { setTimeout(done, 20); }); // the address changes a moment after a click
      return name;
    }, [number(), number()]));
    const { text, main, menus } = await page.evaluate(() => ({
      text: document.body.innerText, main: document.getElementById('page').innerText.trim(), menus: [...document.querySelectorAll('select')].every((x) => x.options.length && x.selectedIndex >= 0),
    }));
    const path = `seed ${seed}: ${steps.slice(-4).join(' > ')}`;
    assert.doesNotMatch(text, /undefined|NaN|\[object/, path);
    assert.ok(main, `blank page after ${path}`);
    assert.ok(menus, `empty menu after ${path}`);
  }
}, { prepare: (page) => claude(page, json(501, {})) }))));

test('a broken page is reported once, without the rest of its address', async () => {
  const reports = [];
  const prepare = (page) => page.route('**/api/problem', (route) => { reports.push(route.request().postDataJSON()); route.fulfill({ status: 204 }); });
  const fail = (filename) => dispatchEvent(new ErrorEvent('error', { message: 'broke', filename }));
  await visit(async (page) => {
    await page.evaluate(fail, 'chrome-extension://someone/else.js');
    for (let i = 0; i < 2; i++) await page.evaluate(fail, `${site}/app/main.js`);
    await page.waitForTimeout(300);
  }, { prepare, hash: '#browse-private' });
  assert.deepEqual(reports.map((r) => [r.message, r.page]), [['broke', '#browse']]);
});

test('the footer leads to the privacy policy and its contact section', async () => {
  await visit(async (page) => {
    await page.getByRole('link', { name: 'Contact' }).click();
    await page.getByRole('heading', { name: 'Contact' }).waitFor();
    assert.equal(await page.locator('.policy a[href^="mailto:"]').count(), 1);
  });
});
