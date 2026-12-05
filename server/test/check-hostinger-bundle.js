/**
 * Verifies the upload archive produced by `npm run hostinger:prepare`.
 *
 *   npm run hostinger:verify                       # hostinger-deploy.tar.gz
 *   node server/test/check-hostinger-bundle.js other.tar.gz
 *
 * CI prepares the bundle with throwaway credentials and then runs this, so
 * packaging that would fail on Hostinger (missing built client, a leaked .env,
 * Windows backslash paths) turns the build red. Needs `npm run build` first.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extract, t } from 'tar';
import { createChecker } from './helpers.js';

const { check, summary, exitCode } = createChecker();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ARCHIVE = path.resolve(process.argv[2] || path.join(ROOT, 'hostinger-deploy.tar.gz'));
const DIST_INDEX = path.join(ROOT, 'client', 'dist', 'index.html');

/** Files the app cannot start or serve the site without. */
const REQUIRED = [
  'package.json',
  'package-lock.json',
  'server/src/index.js',
  'server/src/app.js',
  'client/package.json',
  'client/package-lock.json',
  'client/dist/index.html',
  // Guide.jsx imports this at build time.
  'docs/AI_TRAINING_GUIDE.md',
];

console.log('\n  Hostinger upload bundle');

check('archive exists', fs.existsSync(ARCHIVE), ARCHIVE);

if (fs.existsSync(ARCHIVE)) {
  const entries = [];
  let readError = null;
  await t({ file: ARCHIVE, onentry: (entry) => entries.push(entry.path) }).catch((error) => {
    readError = error;
  });

  check('archive is a readable gzip tar', !readError, readError?.message || '');
  const names = new Set(entries);
  const missing = REQUIRED.filter((name) => !names.has(name));
  check('carries everything the app needs', missing.length === 0, missing.join(', '));
  check('carries a built JS and CSS asset', (() => {
    const assets = entries.filter((name) => name.startsWith('client/dist/assets/'));
    return assets.some((name) => name.endsWith('.js')) && assets.some((name) => name.endsWith('.css'));
  })());

  // Hostinger's Linux build servers extract backslashes as one flat file, and
  // absolute or parent paths would write outside the app directory.
  const badPath = entries.find((name) => name.includes('\\') || name.startsWith('/') || name.split('/').includes('..'));
  check('every entry uses a safe relative POSIX path', !badPath, badPath || '');

  const leaked = entries.filter((name) => name.split('/').includes('node_modules') || name.split('/').some((part) => part.startsWith('.')));
  check('no .env, dotfiles or node_modules inside', leaked.length === 0, leaked.slice(0, 3).join(', '));
  check('no nested upload folders', !entries.some((name) => /^hostinger-(upload|deploy)\//.test(name)));
  check('bundle is not suspiciously empty', entries.filter((name) => !name.endsWith('/')).length > 100, `${entries.length} entries`);

  // The archived SPA must be the build the archive was made from.
  if (names.has('client/dist/index.html') && fs.existsSync(DIST_INDEX)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hostinger-check-'));
    try {
      await extract({ file: ARCHIVE, cwd: tmp, filter: (name) => name === 'client/dist/index.html' });
      check(
        'archived index.html matches the current client build',
        fs.readFileSync(path.join(tmp, 'client/dist/index.html'), 'utf8') === fs.readFileSync(DIST_INDEX, 'utf8'),
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

console.log(summary());
process.exit(exitCode());
