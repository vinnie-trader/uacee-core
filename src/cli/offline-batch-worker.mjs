// Private child of the offline fixture CLI. Its only listener is a Unix-domain socket.
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:net';

if (!process.send) throw new Error('Fixture requires its parent IPC channel');
const [socketPath, witness] = process.argv.slice(2);
const sockets = new Set();
const server = createServer(socket => {
  sockets.add(socket);
  socket.on('close', () => sockets.delete(socket));
  socket.on('error', () => socket.destroy());
  let input = '';
  socket.setEncoding('utf8');
  socket.on('data', chunk => {
    input += chunk;
    if (!input.endsWith('\n') && input.length < 64) return;
    socket.removeAllListeners('data');
    const id = input.trimEnd();
    if (!['Confirmed Syn', 'Uncertain Syn', 'Next Syn'].includes(id)) {
      socket.destroy();
      return;
    }
    // This independent observation is for the reviewer. The adapter cannot use it to continue.
    appendFileSync(witness, JSON.stringify({ id, pid: process.pid }) + '\n', { mode: 0o600, flush: true });
    if (id === 'Confirmed Syn') socket.write('accepted\n');
    if (id === 'Next Syn') socket.end('completed\n');
  });
});
process.on('disconnect', () => {
  for (const socket of sockets) socket.destroy();
  server.close();
});
server.listen(socketPath, () => {
  process.send({ pid: process.pid, address: server.address(), fixture: 'Harbour Bell Syn' });
});
