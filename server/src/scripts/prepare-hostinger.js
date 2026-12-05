#!/usr/bin/env node
/**
 * Builds the Hostinger upload bundle:
 *
 *   hostinger-deploy.tar.gz  the archive to upload in hPanel (Website -> Web app)
 *   hostinger-upload/        the same files unpacked, for inspection
 *   hostinger-env/.env       variables to import under Environment variables
 *
 * The bundle ships the already-built client (client/dist), so the site serves
 * even if the panel's build step is skipped, and it keeps the client sources
 * and lockfile so a panel rebuild (`npm run build`) works too.
 *
 * Usage: npm run build && npm run hostinger:prepare
 * SITE_URL overrides the public origin written into CLIENT_ORIGIN / APP_URL.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { create } from 'tar';
import { mongoUriIsLocal, mongoUriProblem } from '../config/env.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const UPLOAD = path.join(ROOT, 'hostinger-upload');
const ENV_DIR = path.join(ROOT, 'hostinger-env');
const ARCHIVE = path.join(ROOT, 'hostinger-deploy.tar.gz');

const SITE = (process.env.SITE_URL || 'https://uniquecomputersthebestone.com').replace(/\/+$/, '');
const HOST = SITE.replace(/^https?:\/\//, '');

/** What the app needs at runtime, relative to the project root. */
const COPY = [
  'package.json',
  'package-lock.json',
  'server/src',
  'client/package.json',
  'client/package-lock.json',
  'client/index.html',
  'client/vite.config.js',
  'client/tailwind.config.js',
  'client/postcss.config.js',
  'client/src',
  'client/dist',
  // Guide.jsx imports this at build time, so a panel rebuild needs it.
  'docs/AI_TRAINING_GUIDE.md',
];

const REQUIRED = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];

/** Values the live app needs regardless of what the local .env says. */
const OVERRIDES = {
  NODE_ENV: 'production',
  USE_IN_MEMORY_DB: '0',
  ALLOW_SUPER_ADMIN_BOOTSTRAP: 'false',
  CLIENT_ORIGIN: `https://${HOST},https://www.${HOST}`,
  APP_URL: `https://${HOST}`,
};

const OPTIONAL = ['OPENAI_API_KEY', 'RESEND_API_KEY', 'TWILIO_AUTH_TOKEN', 'WHATSAPP_APP_SECRET'];

const fail = (message) => {
  console.error(`\n  ✗ ${message}\n`);
  process.exit(1);
};

const countFiles = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .reduce((total, entry) => total + (entry.isDirectory() ? countFiles(path.join(dir, entry.name)) : 1), 0);

/**
 * Gzipped tar of `dir`. node-tar writes the POSIX (`/`) paths and the long-name
 * headers for us; `portable` drops uid/gid and other host-specific fields, so
 * any extractor (including Hostinger's Linux build servers) can read it.
 * A Windows-built .zip would store backslashes and extract as one flat file.
 */
async function writeArchive(dir, target) {
  fs.rmSync(target, { force: true });
  const entries = fs.readdirSync(dir).filter((name) => !name.startsWith('.'));
  await create({ cwd: dir, file: target, gzip: true, portable: true }, entries);
}

// ---------------------------------------------------------------------------
// 1. Validate what the live app cannot start without
// ---------------------------------------------------------------------------
const envPath = path.join(ROOT, '.env');
if (!fs.existsSync(envPath)) fail('No .env found. Copy .env.example to .env and fill in MONGODB_URI and the JWT secrets.');

const local = dotenv.parse(fs.readFileSync(envPath));
const missing = REQUIRED.filter((key) => !String(local[key] || '').trim());
if (missing.length) fail(`.env is missing: ${missing.join(', ')}`);
if (!fs.existsSync(path.join(ROOT, 'client', 'dist', 'index.html'))) fail('client/dist is missing. Run `npm run build` first.');

const uriProblem =
  mongoUriProblem(local.MONGODB_URI) ||
  (mongoUriIsLocal(local.MONGODB_URI)
    ? 'MONGODB_URI points at a local mongod, which Hostinger cannot reach. Use the Atlas mongodb+srv:// string.'
    : null);
if (uriProblem) fail(uriProblem);

// ---------------------------------------------------------------------------
// 2. Assemble the bundle and archive it
// ---------------------------------------------------------------------------
fs.rmSync(UPLOAD, { recursive: true, force: true });
for (const item of COPY) {
  const from = path.join(ROOT, item);
  if (!fs.existsSync(from)) fail(`Expected file or folder is missing: ${item}`);
  const to = path.join(UPLOAD, item);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true, dereference: true });
}

await writeArchive(UPLOAD, ARCHIVE);
const archiveMb = (fs.statSync(ARCHIVE).size / 1024 / 1024).toFixed(1);
console.log(`  ✓ hostinger-deploy.tar.gz — ${countFiles(UPLOAD)} files, ${archiveMb} MB`);

// ---------------------------------------------------------------------------
// 3. Write the production .env for hPanel's "Import .env"
// ---------------------------------------------------------------------------
const vars = Object.entries({ ...local, ...OVERRIDES }).filter(
  ([key, value]) => key !== 'PORT' && !key.startsWith('VERCEL') && String(value).trim(),
);
fs.rmSync(ENV_DIR, { recursive: true, force: true });
fs.mkdirSync(ENV_DIR, { recursive: true });
fs.writeFileSync(path.join(ENV_DIR, '.env'), `${vars.map(([key, value]) => `${key}=${value}`).join('\n')}\n`);
console.log(`  ✓ hostinger-env/.env — ${vars.length} variables for ${SITE}`);

const empty = OPTIONAL.filter((key) => !String(local[key] || '').trim());
if (empty.length) console.log(`  ! Empty optional: ${empty.join(', ')}`);

console.log('\n  Next: upload hostinger-deploy.tar.gz — entry file server/src/index.js — docs/DEPLOY_HOSTINGER.md\n');
