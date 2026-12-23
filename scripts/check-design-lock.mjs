#!/usr/bin/env node
// Fails if the vendored useful-design files differ from useful-design.lock.
// Usage: node scripts/check-design-lock.mjs
// To upgrade on purpose: copy the new dist/useful.css and dist/useful.js, then run with --update.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lockPath = join(root, 'useful-design.lock');
const names = ['useful.css', 'useful.js'];
const sha = (name) => createHash('sha256').update(readFileSync(join(root, name))).digest('hex');
const banner = (name) => readFileSync(join(root, name), 'utf8').slice(0, 300).match(/useful-design v(\d+\.\d+\.\d+)/)?.[1];

if (process.argv.includes('--update')) {
  const version = banner('useful.css');
  if (!version) { console.error('No "useful-design vX.Y.Z" banner in useful.css'); process.exit(2); }
  const files = Object.fromEntries(names.map((n) => [n, sha(n)]));
  writeFileSync(lockPath, JSON.stringify({ version, files }, null, 2) + '\n');
  console.log(`Lock updated to useful-design ${version}`);
  process.exit(0);
}

const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
let failed = false;
for (const n of names) {
  if (sha(n) !== lock.files[n]) { console.error(`${n} differs from useful-design.lock (edited by accident?)`); failed = true; }
}
for (const n of names) {
  const v = banner(n);
  if (v !== lock.version) { console.error(`${n} banner says ${v ?? 'nothing'}, lock says ${lock.version}`); failed = true; }
}
if (failed) process.exit(1);
console.log(`useful-design ${lock.version}: files match the lock`);
