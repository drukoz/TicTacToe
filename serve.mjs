/**
 * Zero-dependency static file server for the Snake page.
 *
 * ES modules cannot be imported over file://, so the folder has to be served
 * over HTTP. `npm start` runs this; `python3 -m http.server 8000` works too.
 *
 *   node serve.mjs            # http://localhost:8000
 *   node serve.mjs 3000       # another port (or PORT=3000 node serve.mjs)
 *
 * `GET /healthz` answers 200 "ok" so a tester can check the server is up.
 */

import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 8000);
// All interfaces, like `python3 -m http.server`: a tester running in another
// container must be able to reach it. Set HOST=127.0.0.1 to keep it local.
const HOST = process.env.HOST ?? '0.0.0.0';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/**
 * Map a request path to a file inside ROOT.
 *
 * @param {string} urlPath request path, e.g. "/main.js"
 * @returns {Promise<string|null>} the file to serve, or null when it is missing
 *                                 or escapes the served folder
 */
export async function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  let target = resolve(ROOT, `.${normalize(decoded)}`);
  if (target !== ROOT && !target.startsWith(ROOT + sep)) return null;

  const info = await stat(target).catch(() => null);
  if (info?.isDirectory()) target = join(target, 'index.html');
  const file = await stat(target).catch(() => null);
  return file?.isFile() ? target : null;
}

export const server = createServer(async (request, response) => {
  if (request.method === 'GET' && (request.url ?? '/').split('?')[0] === '/healthz') {
    response.writeHead(200, {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-cache',
    });
    response.end('ok');
    return;
  }

  const file = await resolveFile(request.url ?? '/');
  if (file === null) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('404 Not Found\n');
    return;
  }

  const info = await stat(file);
  response.writeHead(200, {
    'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': String(info.size),
    'cache-control': 'no-cache',
  });
  createReadStream(file).pipe(response);
});

// Only listen when this file is run directly, so tests can import it.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(PORT, HOST, () => {
    const { port } = server.address();
    console.log(`Snake served from ${ROOT}`);
    console.log(`Open http://localhost:${port}`);
  });
}
