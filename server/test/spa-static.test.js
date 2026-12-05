/**
 * Offline test for single-process SPA hosting.
 *
 *   npm run test:spa
 *
 * The Express app serves the built client (client/dist) next to the API, which
 * is how the Hostinger deployment runs, and it resolves that folder from
 * app.js instead of process.cwd(). This test starts the app with a different
 * working directory and asks it for the page, so a path that only works from
 * the repository root fails here.
 *
 * Needs a client build: CI builds the client before `npm test`.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createChecker, listen } from './helpers.js';

const { check, summary, exitCode } = createChecker();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'client', 'dist');
const INDEX = path.join(DIST, 'index.html');

console.log('\n  single-process SPA hosting');

check('client/dist/index.html exists (run `npm run build` first)', fs.existsSync(INDEX));

if (fs.existsSync(INDEX)) {
  const html = fs.readFileSync(INDEX, 'utf8');

  // A managed host may start the app from any directory; the served page must
  // not depend on where the process was launched.
  const originalCwd = process.cwd();
  let app;
  try {
    process.chdir(os.tmpdir());
    app = (await import('../src/app.js')).default;
  } finally {
    process.chdir(originalCwd);
  }

  const server = http.createServer(app);
  const base = await listen(server);

  try {
    const root = await fetch(`${base}/`);
    const rootBody = await root.text();
    check('GET / returns 200', root.status === 200, `status ${root.status}`);
    check('GET / is HTML', (root.headers.get('content-type') || '').includes('text/html'), root.headers.get('content-type') || '');
    check('GET / serves client/dist/index.html byte for byte', rootBody === html);
    check('GET / contains the React root element', rootBody.includes('id="root"'));

    const deep = await fetch(`${base}/login/business`);
    check(
      'a client route falls back to index.html',
      deep.status === 200 && (await deep.text()) === html,
      `status ${deep.status}`,
    );

    const asset = fs.readdirSync(path.join(DIST, 'assets')).find((name) => name.endsWith('.css'));
    if (asset) {
      const css = await fetch(`${base}/assets/${asset}`);
      check(
        'a built asset is served from client/dist',
        css.status === 200 && (css.headers.get('content-type') || '').includes('text/css'),
        `status ${css.status}`,
      );
    }
  } finally {
    server.close();
  }
}

console.log(summary());
process.exit(exitCode());
