import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {handleProfile as handle} from '../../src/cli/serve-preflight.ts';
import {readSavedPair} from '../../src/cli/read-saved-pair.ts';
const assets = new Map([['/', ['index.html','text/html']], ['/editor.js',['editor.js','text/javascript']]]);

export function listenProfileEditor(probes) {
  const server = createServer((req,res) => {
    const origin = 'http://127.0.0.1:' + server.address().port;
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    res.setHeader('X-Content-Type-Options','nosniff');
    if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)) {
      res.writeHead(403); return res.end();
    }
    const asset=assets.get(req.url);
    if (asset && req.method === 'GET') {
      res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8','Cache-Control':'no-store'});
      return res.end(readFileSync(new URL(asset[0],import.meta.url)));
    }
    return handle(req,res,readSavedPair,probes);
  });
  return server.listen(0,'127.0.0.1');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = listenProfileEditor();
  server.once('listening',()=>console.log('http://127.0.0.1:'+server.address().port));
  for(const sig of ['SIGTERM','SIGINT']) process.once(sig,()=>{server.close(()=>console.log('listener closed')); server.closeAllConnections();});
}
