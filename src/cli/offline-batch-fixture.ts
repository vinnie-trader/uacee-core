import { fork } from 'node:child_process';
import { once } from 'node:events';
import { lstat, mkdir, mkdtemp, open, rmdir } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { runOwnedCases, type OwnedWorker } from '../evaluation/owned-worker-policy.js';

const fixture = 'Harbour Bell Syn';
const origin = 'SYNTHETIC_TEST';
class UncertainSend extends Error {}

function submit(socketPath: string, id: string): Promise<'completed' | 'sent-read-timeout'> {
  return new Promise((resolveOutcome, reject) => {
    // Only a filesystem socket created for this worker can be selected.
    const socket = createConnection({ path: socketPath });
    let received = '';
    const timer = setTimeout(() => {
      socket.destroy();
      if (received === 'accepted\n') resolveOutcome('sent-read-timeout');
      else reject(new UncertainSend());
    }, 1000);
    socket.setEncoding('utf8');
    socket.once('connect', () => socket.write(id + '\n'));
    socket.on('data', chunk => {
      received += chunk;
      if (received === 'completed\n') {
        clearTimeout(timer);
        resolveOutcome('completed');
        socket.destroy();
      }
    });
    socket.once('error', reject);
    socket.once('close', () => {
      clearTimeout(timer);
      reject(new UncertainSend());
    });
  });
}

async function batch(scenario: string, directory: string) {
  // A spent or interrupted fixture directory cannot be opened for a second batch.
  await mkdir(directory, { mode: 0o700 });
  const socketDirectory = await mkdtemp(join(tmpdir(), 'u7-'));
  const log = await open(join(directory, 'journal.jsonl'), 'wx', 0o600);
  async function syncDirectory(path: string) {
    const handle = await open(path, 'r');
    try { await handle.sync(); } finally { await handle.close(); }
  }
  async function record(event: string, generation: string, details: Record<string, unknown> = {}) {
    await log.writeFile(JSON.stringify({ origin, event, generation, ...details }) + '\n');
    await log.sync();
  }
  let sequence = 0;
  async function start(): Promise<OwnedWorker> {
    const generation = String(++sequence);
    const endpoint = join(socketDirectory, generation + '.sock');
    const child = fork(new URL('./offline-batch-worker.mjs', import.meta.url),
      [endpoint, join(directory, 'worker-received.jsonl')], {
        detached: true, execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
    // Register termination observation before any startup event can arrive.
    const exited = new Promise<void>((resolveExit, reject) => {
      child.once('exit', (code, signal) => code === 0 && !signal ? resolveExit() : reject(new Error('Worker exit unverified')));
      child.once('error', reject);
    });
    void exited.catch(() => {}); // Also observed on startup or retirement.
    async function disconnectOwned() {
      if (child.connected) child.disconnect();
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([exited, new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Worker retirement timed out')), 5000);
        })]);
      } finally {
        clearTimeout(timer);
      }
    }
    try {
      const [ready] = await Promise.race([
        once(child, 'message', { signal: AbortSignal.timeout(5000) }),
        exited.then(() => { throw new Error('Worker exited during startup'); }),
      ]);
      const pid = child.pid;
      if (!pid || ready.pid !== pid || ready.address !== endpoint || ready.fixture !== fixture) {
        throw new Error('Fixture identity mismatch');
      }
      const identity = await lstat(endpoint);
      async function verifyReady() {
        const current = await lstat(endpoint);
        if (!child.connected || !current.isSocket() || current.dev !== identity.dev || current.ino !== identity.ino) {
          throw new Error('Fixture listener changed');
        }
        process.kill(-ready.pid, 0);
      }
      await verifyReady();
      await record('ready', generation, { pid, endpoint, fixture });
      return {
        generation, endpoint, configuration: fixture, verifyReady,
        submitOnce: id => submit(endpoint, id),
        async stopOwned() {
          await record('retiring', generation);
          await disconnectOwned();
          try {
            process.kill(-pid, 0);
            throw new Error('Fixture group still present');
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
          }
          try {
            await lstat(endpoint);
            throw new Error('Fixture listener still present');
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          }
          await record('retired', generation, { pid, groupExited: true, listenerClosed: true });
          return { generation, endpoint, groupExited: true, listenerClosed: true };
        },
      };
    } catch (error) {
      await disconnectOwned();
      throw error;
    }
  }
  try {
    await syncDirectory(dirname(directory));
    await syncDirectory(directory);
    const first = scenario === 'confirmed' ? 'Confirmed Syn' : 'Uncertain Syn';
    await runOwnedCases([first, 'Next Syn'], fixture, start, {
      reserve: (id, generation) => record('reserved', generation, { id }),
      record: (id, generation, outcome) => record('outcome', generation, { id, outcome }),
    });
    return 'COMPLETE';
  } catch (error) {
    if (!(error instanceof UncertainSend)) throw error;
    await record('held', String(sequence), { reason: 'SEND_UNVERIFIED' });
    return 'HELD';
  } finally {
    await log.close();
    await rmdir(socketDirectory);
  }
}

const [scenario, output, ...extra] = process.argv.slice(2);
if (!['confirmed','uncertain'].includes(scenario) || !output || extra.length) {
  console.error('Usage: npm run fixture:offline-batch -- confirmed|uncertain NEW_RECEIPT_DIRECTORY');
  process.exitCode = 64;
} else {
  try {
    const status = await batch(scenario, resolve(output));
    console.log(JSON.stringify({ origin, fixture, status }));
    process.exitCode = status === 'COMPLETE' ? 0 : 2;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    console.error(JSON.stringify({ origin, fixture, status: 'BLOCKED', reason: code ?? 'FIXTURE_ERROR' }));
    process.exitCode = 1;
  }
}
