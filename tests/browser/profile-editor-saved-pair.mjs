import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';

// Run from the Core root, with the directory containing the two reviewed exports.
const {chromium, expect} = createRequire(import.meta.url)(process.env.PW_MODULE || 'playwright/test');
const [directory] = process.argv.slice(2);
assert.ok(directory, 'Supply the directory containing the reviewed exports.');
const cases = [
  {name:'pass-fail', sha:'1681a508483f19f37f1d1fe808cbd2d05b783e485d4d74bf2ad8f6b36586905c',
    status:'COMPLETE', from:['"OK"', 'PASS', 'EXACT_MATCH'], to:['"OK\\n"', 'FAIL', 'ANSWER_MISMATCH']},
  {name:'timeout', sha:'2b44b471d4acaceb3fd10ebf8397f19d243a472a06be7ed48cf5f93b171f5c4c',
    status:'INCOMPLETE', from:['No answer (ungraded)', 'INCONCLUSIVE', 'EXECUTION_BLOCKED / REQUEST_TIMEOUT'],
    to:['"OK"', 'PASS', 'EXACT_MATCH']},
];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function checkInputs() {
  for (const item of cases) {
    const bytes = await readFile(join(directory, item.name + '.json'));
    assert.equal(sha(bytes), item.sha);
  }
}
async function bounded(promise, label) {
  const controller = new AbortController();
  try {
    return await Promise.race([promise, delay(10000, undefined, {signal:controller.signal})
      .then(() => { throw Error(label + ' timed out'); })]);
  } finally { controller.abort(); }
}

async function session(number) {
  const server = spawn(process.execPath, ['--import','tsx','examples/profile-editor/server.mjs'], {
    stdio:['ignore','pipe','inherit'],
  });
  const closed = once(server, 'close');
  const lines = createInterface({input:server.stdout});
  let shutdown = false;
  lines.on('line', line => { if (line === 'listener closed') shutdown = true; });
  let browser;
  try {
    const [origin] = await bounded(once(lines, 'line'), 'startup');
    assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    browser = await chromium.launch({executablePath:process.env.CHROME_BIN, headless:true,
      args:['--disable-background-networking','--disable-sync','--no-proxy-server','--no-first-run']});
    const page = await browser.newPage({serviceWorkers:'block'});
    const requests = [];
    page.on('request', request => requests.push([request.method(),request.url()]));
    await page.goto(origin);
    const input = page.getByLabel('Open saved synthetic pair');
    const output = page.locator('#saved-result');
    const status = page.locator('#saved-status');
    const receive = () => page.waitForResponse(r => r.url() === origin + '/saved-pair');
    const uploaded = (buffer) => ({name:'review.json',mimeType:'application/json',buffer});
    async function open(item) {
      const [response] = await Promise.all([receive(),input.setInputFiles(join(directory,item.name+'.json'))]);
      assert.equal(response.status(),200);
      await expect(status).toHaveText('Verified saved synthetic evidence.');
      const rows = await output.textContent();
      for (const phrase of ['Pair: synthetic-demo-' + item.name + ' · ' + item.status,
        'Policy: strict-exact-v1','Question: Reply with exactly OK','Expected: "OK"',
        'Producer commit: a274811327e0cf32d6d06e5e518b7560646d092b','File SHA-256: ' + item.sha])
        assert.ok(rows.split('\n').includes(phrase),phrase);
      for (const side of ['from','to']) {
        const [actual,verdict,reason] = item[side];
        assert.ok(rows.includes([side.toUpperCase()+' · synthetic-'+side+'-'+item.name,
          'Actual: '+actual,'Saved verdict: '+verdict,'Reason: '+reason].join('\n')));
      }
      const original = JSON.parse(await readFile(join(directory,item.name+'.json'),'utf8'));
      assert.ok(rows.split('\n').includes('Pair digest: '+original.evidence.pairDigest));
      console.log('PASS session',number,item.name);
    }
    let validatedProfile;
    if (number === 1) {
      await page.locator('#file').setInputFiles(join('tests','fixtures','local-preflight','populated.json'));
      await expect(page.locator('#status')).toHaveText('Imported. Unchecked.');
      const [validation] = await Promise.all([
        page.waitForResponse(r => r.url() === origin + '/validate'), page.locator('#check').click()
      ]);
      assert.equal((await validation.json()).valid,true);
      validatedProfile = validation.request().postDataBuffer();
      await expect(page.locator('#summary')).toHaveText('Preflight BLOCKED');
    }
    await open(cases[0]);
    await open(cases[1]);
    if (number === 1) {
      await expect(page.locator('#summary')).toHaveText('Preflight BLOCKED');
      const [download] = await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
      assert.equal(download.suggestedFilename(),'checked-profile.json');
      assert.deepEqual(await readFile(await download.path()),validatedProfile);
      console.log('PASS setup/check/export: exported profile bytes match the validated request after viewing both pairs');
    }

    if (number === 2) {
      const raw = await readFile(join(directory,'pass-fail.json'),'utf8');
      const changed = JSON.parse(raw);
      changed.evidence.from.evaluation.verdict = 'FAIL';
      const wrongPolicy = JSON.parse(raw);
      wrongPolicy.request.policy = 'trim-boundary-whitespace-v1';
      for (const [label,body] of [['altered verdict',JSON.stringify(changed)],['unregistered object','{}'],
        ['different policy',JSON.stringify(wrongPolicy)],['truncated',raw.slice(0,40)],
        ['extra file whitespace',raw+' ']]) {
        // Each rejection starts with a real, previously displayed pair.
        if (!(await output.textContent())) await open(cases[0]);
        const [response] = await Promise.all([receive(),input.setInputFiles(uploaded(Buffer.from(body)))]);
        assert.equal(response.status(),422);
        await expect(status).toContainText('Could not verify');
        await expect(output).toBeEmpty();
        console.log('PASS reject',label);
      }
      await open(cases[0]);
      const before = requests.length;
      await input.setInputFiles(uploaded(Buffer.alloc(65537,32)));
      await expect(status).toContainText('64 KiB');
      await expect(output).toBeEmpty();
      assert.equal(requests.length,before);
      console.log('PASS oversized selection cleared locally');

      // Defer consumption of one genuine HTTP response, without replacing network traffic or its JSON.
      await page.evaluate(() => {
        const original = Response.prototype.json;
        Response.prototype.json = async function (...args) {
          const result = await original.apply(this,args);
          if (new URL(this.url).pathname === '/saved-pair') {
            Response.prototype.json = original;
            await new Promise(resolve => { window.releaseSavedRead = resolve; });
          }
          return result;
        };
      });
      await input.setInputFiles(join(directory,'pass-fail.json'));
      await page.waitForFunction(() => typeof window.releaseSavedRead === 'function');
      await input.setInputFiles(uploaded(Buffer.from('{}')));
      await expect(status).toContainText('Could not verify');
      await page.evaluate(async () => {
        window.releaseSavedRead();
        await new Promise(resolve => setTimeout(resolve,0));
      });
      await expect(output).toBeEmpty();
      await expect(status).toContainText('Could not verify');
      console.log('PASS superseded valid HTTP response cannot repopulate rejected evidence');
    }
    assert.equal(await page.getByRole('button',{name:/start|execute|run comparison/i}).count(),0);
    for (const [method,url] of requests) {
      const u = new URL(url);
      assert.equal(u.origin,origin);
      if (method === 'GET' && u.protocol === 'blob:') continue; // In-page validated profile download.
      assert.ok(method === 'POST' ? (u.pathname === '/saved-pair' ||
        number === 1 && ['/validate','/preflight'].includes(u.pathname))
        : method === 'GET' && ['/','/editor.js','/favicon.ico'].includes(u.pathname));
    }
    console.log(JSON.stringify({session:number,browser:browser.version(),uploadPosts:requests.filter(([m,u])=>m==='POST' && new URL(u).pathname==='/saved-pair').length,
      startRequests:0,modelRequests:0,externalPageRequests:0}));
  } finally {
    try { if (browser) await browser.close(); }
    finally {
      if (server.exitCode === null && server.signalCode === null) server.kill('SIGTERM');
      assert.deepEqual(await bounded(closed,'shutdown'),[0,null]);
      assert.ok(shutdown);
      console.log('Owned listener closed',number);
    }
  }
}
await checkInputs();
await session(1);
await session(2);
await checkInputs();
