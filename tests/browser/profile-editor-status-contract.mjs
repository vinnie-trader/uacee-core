// Opt-in from the Core root: node --import tsx tests/browser/profile-editor-status-contract.mjs
// CHROME_BIN and PW_MODULE locate an existing browser and client. Probes are in-process fixtures.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {connect} from 'node:net';
import {listenProfileEditor} from '../../examples/profile-editor/server.mjs';

const require = createRequire(import.meta.url);
const {chromium, expect} = require(process.env.PW_MODULE || 'playwright/test');
const fixture = new URL('../fixtures/local-preflight/populated.json', import.meta.url);
const original = await readFile(fixture);
const edited = JSON.parse(original);
edited.from.model.id = 'synthetic-edited-from';
edited.to.model.id = 'synthetic-edited-to';
const pass = async () => true;
const required = {model:pass, runtime:pass, hardware:pass, fixtures:pass, oracle:pass, sandbox:pass};

async function inspect(page, origin, status) {
  const reply = path => page.waitForResponse(r => r.url() === origin + path && r.request().method() === 'POST');
  const [validation, preflight] = await Promise.all([
    reply('/validate'), reply('/preflight'), page.locator('#check').click()
  ]);
  const sent = validation.request().postDataBuffer();
  assert.deepEqual(JSON.parse(sent), edited);
  assert.deepEqual(preflight.request().postDataBuffer(), sent);
  assert.equal(validation.status(), 200);
  assert.equal(preflight.status(), 200);
  const v = await validation.json(), p = await preflight.json();
  await expect(page.locator('#summary')).toHaveText('Preflight ' + status);
  await expect(page.locator('#status')).toHaveText('Schema valid. Preflight ' + status + '.');
  assert.deepEqual(JSON.parse(await page.locator('#validation').innerText()), v);
  assert.deepEqual(JSON.parse(await page.locator('#preflight').innerText()), p);
  assert.equal(v.valid, true);
  assert.equal(v.executionReady, false);
  assert.equal(p.schemaValid, true);
  assert.equal(p.status, status);
  assert.equal(p.executionReady, status === 'READY');
  await expect(page.locator('#save')).toBeEnabled();
  await expect(page.getByRole('button', {name:/start|execute|run comparison/i})).toHaveCount(0);
  if (status === 'BLOCKED') {
    assert.deepEqual(p.verifiedChecks, []);
    for (const side of ['from','to']) {
      assert.ok(p.findings.some(f => f.code === 'CHECK_UNAVAILABLE' && f.path === '/' + side + '/runtime'));
    }
  } else {
    const checks = ['from.model','from.runtime','from.hardware','to.model','to.runtime','to.hardware','fixtures','oracle','sandbox'];
    if (status === 'READY') checks.push('telemetry');
    assert.deepEqual(p.verifiedChecks, checks);
    assert.deepEqual(p.findings, status === 'READY' ? [] : [{
      severity:'WARNING', code:'TELEMETRY_UNAVAILABLE', path:'/execution', message:'Optional telemetry check unavailable'
    }]);
  }
  return sent;
}

async function exercise(browser, status, probes) {
  const server = listenProfileEditor(probes);
  let context, address;
  const posts = [], unexpected = [];
  try {
    await once(server, 'listening');
    address = server.address();
    assert.equal(address.address,'127.0.0.1');
    const origin = 'http://127.0.0.1:' + address.port;
    context = await browser.newContext({serviceWorkers:'block'});
    // Fail unexpected resource requests before forwarding. Allowed responses come from the actual server.
    await context.route('**/*', async route => {
      const req = route.request(), u = new URL(req.url());
      if (req.method() === 'GET' && u.protocol === 'blob:' && u.origin === origin) return route.continue();
      const allowed = u.origin === origin && !u.search && (
        (req.method() === 'GET' && ['/','/editor.js','/favicon.ico'].includes(u.pathname)) ||
        (req.method() === 'POST' && ['/validate','/preflight'].includes(u.pathname)));
      if (!allowed) { unexpected.push(req.method() + ' ' + u.pathname); return route.abort(); }
      if (req.method() === 'POST') posts.push(u.pathname);
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    await page.goto(origin);
    const file = page.locator('#file');
    await file.setInputFiles({name:'synthetic.json', mimeType:'application/json', buffer:original});
    const from = page.getByLabel('FROM model id', {exact:true}), to = page.getByLabel('TO model id', {exact:true});
    await from.fill(edited.from.model.id);
    await to.fill(edited.to.model.id);
    const sent = await inspect(page, origin, status);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()]);
    assert.equal(download.suggestedFilename(),'checked-profile.json');
    const saved = await readFile(await download.path());
    assert.deepEqual(saved, sent);
    await file.setInputFiles({name:download.suggestedFilename(), mimeType:'application/json', buffer:saved});
    await expect(page.locator('#status')).toHaveText('Imported. Unchecked.');
    await expect(page.locator('#preflight')).toBeEmpty();
    await expect(page.locator('#save')).toBeDisabled();
    await expect(from).toHaveValue(edited.from.model.id);
    await expect(to).toHaveValue(edited.to.model.id);
    assert.deepEqual(posts, ['/validate','/preflight']);
    assert.deepEqual(await inspect(page, origin, status), saved);
    assert.deepEqual(posts, ['/validate','/preflight','/validate','/preflight']);
    assert.deepEqual(unexpected, []);
  } finally {
    try { await context?.close(); }
    finally {
      const closed = new Promise((resolve,reject) => server.close(err => err ? reject(err) : resolve()));
      server.closeAllConnections();
      await closed;
    }
  }
  const socket = connect(address.port, address.address);
  try { await assert.rejects(once(socket,'connect'),{code:'ECONNREFUSED'}); }
  finally { socket.destroy(); }
  console.log(JSON.stringify({status, posts, editSaveReopen:true, unexpectedRequests:unexpected, listenerClosed:true}));
}

const browser = await chromium.launch({
  executablePath:process.env.CHROME_BIN, headless:true,
  args:['--disable-background-networking','--disable-sync','--no-proxy-server','--no-first-run',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
});
try {
  console.log('Chromium', browser.version(), 'Node', process.version);
  await exercise(browser, 'BLOCKED');
  await exercise(browser, 'READY', {...required, telemetry:pass});
  await exercise(browser, 'WARNING', required);
} finally { await browser.close(); }
