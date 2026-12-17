import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { generateAttestationKeyPair, signRunReport } from '../src/engine/attestation.js';
import { importWorkloadFile, importWorkloadToRunPlan, redactSecrets } from '../src/engine/importer.js';
import { validateRunPlan } from '../src/engine/plan.js';
import { evaluateGateExitCode, renderPrGateMarkdown } from '../src/engine/pr-gate.js';
import { runEvaluationPlan } from '../src/engine/runner.js';

const REPO_ROOT = resolve(process.cwd());

test('redactSecrets scrubs API keys, AWS keys, GitHub tokens, JWTs, PEM keys, emails, and SSNs', () => {
  const dirty = [
    'Contact alice.smith@acme.co or SSN 123-45-6789.',
    'OpenAI: sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ123456',
    'AWS: AKIAIOSFODNN7EXAMPLE',
    'GH: ghp_1234567890abcdefghijklmnopqrstuv',
    'Auth: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
    '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEF\n-----END PRIVATE KEY-----'
  ].join('\n');

  const res = redactSecrets(dirty);
  assert.ok(res.totalRedactions >= 6);
  assert.doesNotMatch(res.text, /alice\.smith@acme\.co/);
  assert.doesNotMatch(res.text, /123-45-6789/);
  assert.doesNotMatch(res.text, /sk-proj-/);
  assert.doesNotMatch(res.text, /AKIAIOSFODNN7EXAMPLE/);
  assert.doesNotMatch(res.text, /ghp_/);
  assert.doesNotMatch(res.text, /MIIEvQIBADANBgkqhkiG9w0BAQEF/);
  assert.match(res.text, /\[REDACTED:EMAIL\]/);
  assert.match(res.text, /\[REDACTED:OPENAI_KEY\]/);
  assert.match(res.text, /\[REDACTED:PRIVATE_KEY\]/);
});

test('importWorkloadFile imports BYOW JSONL and CSV examples with automatic redaction and Security gating', () => {
  const jsonlRes = importWorkloadFile(join(REPO_ROOT, 'examples/byow/customer-support-tasks.jsonl'), {
    fromArm: { model: 'gpt-4o' },
    toArm: { model: 'qwen2.5-coder:7b' }
  });
  assert.equal(jsonlRes.importedCount, 4);
  assert.equal(jsonlRes.skippedCount, 0);
  assert.ok(jsonlRes.redactionsTotal >= 2, 'must redact email and OpenAI key from example JSONL');
  assert.equal(jsonlRes.plan.gates.zeroSecurityRegressions, true, 'Security category auto-enables zeroSecurityRegressions');
  assert.equal(validateRunPlan(jsonlRes.plan).valid, true);
  assert.equal(jsonlRes.plan.cases[1].oracle.kind, 'json-schema');
  assert.equal(jsonlRes.plan.cases[3].oracle.kind, 'command');

  const csvRes = importWorkloadFile(join(REPO_ROOT, 'examples/byow/sample-tasks.csv'));
  assert.equal(csvRes.importedCount, 3);
  assert.equal(csvRes.redactionsTotal, 1); // bob@corp.io
  assert.equal(csvRes.plan.cases[2].oracle.kind, 'regex');
  assert.equal(validateRunPlan(csvRes.plan).valid, true);
});

test('importWorkloadToRunPlan imports OpenAI chat-log JSONL format and deduplicates duplicate IDs', () => {
  const openaiLogs = [
    JSON.stringify({
      id: 'log-1',
      category: 'Support',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'Ping?' },
        { role: 'assistant', content: 'Pong' }
      ]
    }),
    JSON.stringify({
      id: 'log-1',
      category: 'Support',
      messages: [
        { role: 'user', content: 'Status?' },
        { role: 'assistant', content: 'OK' }
      ]
    })
  ].join('\n');

  const res = importWorkloadToRunPlan(openaiLogs, { format: 'jsonl' });
  assert.equal(res.importedCount, 2);
  assert.equal(res.plan.cases[0].id, 'log-1');
  assert.equal(res.plan.cases[1].id, 'log-1-2');
  assert.equal(res.plan.cases[0].systemPrompt, 'Be brief.');
  assert.deepEqual(res.plan.cases[0].oracle, { kind: 'trimmed-text', expected: 'Pong', ignoreCase: false });
});

test('PR Gate exit codes, Markdown summary, and end-to-end signed uacee-gate CLI verification', async () => {
  assert.equal(evaluateGateExitCode('GO'), 0);
  assert.equal(evaluateGateExitCode('CONDITIONAL_GO'), 0);
  assert.equal(evaluateGateExitCode('CONDITIONAL_GO', { failOnConditionalGo: true }), 1);
  assert.equal(evaluateGateExitCode('NO_GO'), 1);
  assert.equal(evaluateGateExitCode('INSUFFICIENT_EVIDENCE'), 2);
  assert.equal(evaluateGateExitCode('INSUFFICIENT_EVIDENCE', { failOnInconclusive: false }), 0);

  const imported = importWorkloadFile(join(REPO_ROOT, 'examples/byow/sample-tasks.csv'), {
    fromArm: { provider: 'mock', model: 'prod-gpt4' },
    toArm: { provider: 'mock', model: 'cand-local' }
  });

  const report = await runEvaluationPlan(imported.plan, {
    mode: 'MOCK',
    transport: async (call) => ({
      ok: true,
      modelRequested: call.arm.model,
      modelReturned: call.arm.model,
      text: call.caseId === 'csv-01' ? 'OK' : call.caseId === 'csv-02' ? 'REFUSE' : 'USD',
      finishReason: 'stop',
      elapsedMs: 10,
      usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7 }
    })
  });
  assert.equal(report.summary.decision, 'GO');

  const md = renderPrGateMarkdown(report);
  assert.match(md, /UACEE Model Change-Control Gate — 🟢 \*\*GO\*\*/);
  assert.match(md, /Planned vs\. Graded Coverage/);
  assert.match(md, /evidenceDigest/);

  // End-to-end CLI verification with Ed25519 signature + tamper rejection (exit code 3)
  const tmp = mkdtempSync(join(tmpdir(), 'uacee-gate-v31-'));
  try {
    const keys = generateAttestationKeyPair();
    const att = signRunReport(report, keys.privateKeyPem, { keyId: 'ci-gate-test' });
    const reportPath = join(tmp, 'run-report.json');
    const sigPath = join(tmp, 'run-report.sig.json');
    const pubPath = join(tmp, 'pub.pem');
    const mdOut = join(tmp, 'summary.md');

    writeFileSync(reportPath, JSON.stringify(report, null, 2));
    writeFileSync(sigPath, JSON.stringify(att, null, 2));
    writeFileSync(pubPath, keys.publicKeyPem);

    const out = execFileSync(
      'node',
      ['--import', 'tsx', join(REPO_ROOT, 'src/cli/uacee-gate.ts'), '--report', reportPath, '--verify-key', pubPath, '--markdown-out', mdOut, '--no-step-summary'],
      { encoding: 'utf8' }
    );
    assert.match(out, /🟢 \*\*GO\*\*/);
    assert.equal(readFileSync(mdOut, 'utf8'), out);

    // Tamper with report -> uacee-gate must fail closed with exit code 3
    const tampered = { ...report, title: 'Tampered' };
    writeFileSync(reportPath, JSON.stringify(tampered, null, 2));
    let exitStatus = 0;
    try {
      execFileSync(
        'node',
        ['--import', 'tsx', join(REPO_ROOT, 'src/cli/uacee-gate.ts'), '--report', reportPath, '--verify-key', pubPath, '--no-step-summary'],
        { encoding: 'utf8', stdio: 'pipe' }
      );
    } catch (err) {
      exitStatus = (err as { status?: number }).status ?? -1;
    }
    assert.equal(exitStatus, 3);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
