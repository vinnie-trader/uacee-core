import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';

const require = createRequire(import.meta.url);
const {chromium, expect} = require(process.env.PW_MODULE || 'playwright/test');
const fixtures = join(process.cwd(), 'tests/fixtures/local-preflight');
const worker = spawn(process.execPath, ['--import', 'tsx', 'examples/profile-editor/server.mjs'], {
  stdio: ['ignore', 'pipe', 'inherit']
});
const closed = once(worker, 'close');
const lines = createInterface({input: worker.stdout});
const output = [];
lines.on('line', line => output.push(line));
async function within(promise, ms, label) {
  const controller = new AbortController();
  try {
    return await Promise.race([promise, delay(ms, undefined, {signal: controller.signal})
      .then(() => { throw new Error(label + ' timed out'); })]);
  } finally { controller.abort(); }
}
let browser;
try {
  const [origin] = await within(once(lines, 'line'), 10000, 'editor startup');
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    headless: true,
    args: ['--disable-background-networking', '--disable-sync', '--no-proxy-server',
      '--no-first-run', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
  });
  const page = await browser.newPage({serviceWorkers: 'block'});
  page.setDefaultTimeout(7000);
  const traffic = [];
  page.on('request', r => traffic.push([r.method(), r.url()]));
  const posts = () => traffic.filter(([method]) => method === 'POST').map(([,url]) => new URL(url).pathname);
  const display = id => page.locator('#' + id);
  const check = display('check'), save = display('save');
  async function importFixture(name) {
    await display('file').setInputFiles(join(fixtures, name + '.json'));
    await expect(display('status')).toHaveText('Imported. Unchecked.');
    await expect(check).toBeEnabled();
  }
  function responseAt(stage) {
    return page.waitForResponse(r => r.url() === origin + '/' + stage && r.request().method() === 'POST');
  }
  async function checkDisplayed(id, response) {
    assert.equal(response.status(), 200);
    const data = await response.json();
    await expect(display(id)).toBeVisible();
    assert.deepEqual(JSON.parse(await display(id).textContent()), data);
    return data;
  }
  await page.goto(origin);
  await importFixture('missing');
  const [missing] = await Promise.all([responseAt('validate'), check.click()]);
  await expect(display('summary')).toHaveText('Validation errors');
  const invalid = await checkDisplayed('validation', missing);
  assert.equal(invalid.valid, false);
  assert.ok(invalid.issues.some(issue => issue.keyword === 'required' && issue.path.endsWith('/to')));
  await expect(display('preflight')).toBeEmpty();
  await expect(save).toBeDisabled();
  assert.deepEqual(posts(), ['/validate']);
  console.log('PASS missing TO: displayed schema JSON, no preflight, export disabled.');

  await importFixture('populated');
  const [valid, preflight] = await Promise.all([responseAt('validate'), responseAt('preflight'), check.click()]);
  await expect(display('summary')).toHaveText('Preflight BLOCKED');
  assert.equal((await checkDisplayed('validation', valid)).valid, true);
  const blocked = await checkDisplayed('preflight', preflight);
  assert.equal(blocked.status, 'BLOCKED');
  assert.equal(blocked.executionReady, false);
  assert.deepEqual(blocked.verifiedChecks, []);
  for (const side of ['from','to']) {
    assert.ok(blocked.findings.some(f => f.code === 'CHECK_UNAVAILABLE' && f.path === '/' + side + '/runtime'));
  }
  assert.equal(await page.getByRole('button', {name: /start|execute|run comparison/i}).count(), 0);
  await expect(save).toBeEnabled();
  assert.deepEqual(posts(), ['/validate','/validate','/preflight']);
  console.log('PASS populated: displayed validation and BLOCKED JSON, both adapter findings, no Start.');

  worker.kill('SIGTERM');
  assert.deepEqual(await within(closed, 8000, 'editor shutdown'), [0, null]);
  assert.ok(output.includes('listener closed'));
  const [failed] = await Promise.all([
    page.waitForEvent('requestfailed', {predicate: r => r.url() === origin + '/validate'}), check.click()
  ]);
  assert.match(failed.failure().errorText, /CONNECTION_REFUSED/);
  await expect(display('summary')).toHaveText('validate unavailable');
  await expect(display('status')).toContainText('validate transport or response error');
  await expect(display('validation')).toBeEmpty();
  await expect(display('preflight')).toBeEmpty();
  await expect(save).toBeDisabled();
  assert.deepEqual(posts(), ['/validate','/validate','/preflight','/validate']);
  assert.ok(traffic.every(([method,url]) => {
    const path = new URL(url);
    return path.origin === origin && (method === 'GET' && ['/','/editor.js','/favicon.ico'].includes(path.pathname)
      || method === 'POST' && ['/validate','/preflight'].includes(path.pathname));
  }));
  console.log('PASS stopped listener: connection refused, unavailable, stale panes cleared, export disabled.');
  console.log(JSON.stringify({browser:browser.version(), node:process.version, posts:posts(),
    startRequests:0,modelRequests:0,externalPageRequests:0,closedListener:true}));
} finally {
  try { if (browser) await browser.close(); }
  finally {
    if (worker.exitCode === null && worker.signalCode === null) worker.kill('SIGTERM');
    await within(closed, 8000, 'owned child cleanup');
  }
}
