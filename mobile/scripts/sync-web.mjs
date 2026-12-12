#!/usr/bin/env node
/**
 * The app speaks the LIVE web's words and wears its colours, and the live web
 * is `dev`, not this branch's `frontend/` (owner, 24 Nov 2026: the app lives
 * on main and must not touch frontend/ or backend/). So the files the app
 * needs are taken from a git ref — never edited by hand — into
 * `vendor/web/`, with the commit they came from in `SOURCE.json`.
 *
 *   node scripts/sync-web.mjs                 take them from origin/dev
 *   node scripts/sync-web.mjs --ref=<ref>     from another ref
 *   node scripts/sync-web.mjs --check         exit 1 if origin/dev has moved on
 *
 * Then `npm run tokens` regenerates the colours from the new CSS.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(here, '../vendor/web');
const ref = /--ref=(\S+)/.exec(process.argv.join(' '))?.[1] ?? 'origin/dev';

/** Every file the app reads from the web, at its path in the web's tree. */
export const FILES = [
  'frontend/locales/en.json',
  'frontend/locales/hi.json',
  ...['auth', 'moneybook', 'validation', 'parties', 'partyBooks', 'sales', 'shopSettlement', 'exports', 'inventory', 'imports', 'items', 'calendar', 'tenant', 'onboarding'].flatMap((c) => [
    `frontend/locales/catalogues/${c}.en.json`,
    `frontend/locales/catalogues/${c}.hi.json`,
  ]),
  'frontend/src/styles/tokens/primitives.css',
  'frontend/src/styles/tokens/light.css',
  'frontend/src/styles/tokens/dark.css',
];

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 << 20 });
const local = (path) => resolve(OUT, path.replace(/^frontend\//, ''));

const commit = git('rev-parse', ref).trim();

if (process.argv.includes('--check')) {
  const stale = FILES.filter((path) => {
    try {
      return readFileSync(local(path), 'utf8') !== git('show', `${commit}:${path}`);
    } catch {
      return true;
    }
  });
  if (stale.length) {
    console.error(`vendor/web is behind ${ref} (${commit.slice(0, 9)}): ${stale.join(', ')}\nRun npm run sync:web && npm run tokens.`);
    process.exit(1);
  }
  console.log(`vendor/web matches ${ref} (${commit.slice(0, 9)})`);
} else {
  for (const path of FILES) {
    mkdirSync(dirname(local(path)), { recursive: true });
    writeFileSync(local(path), git('show', `${commit}:${path}`));
  }
  writeFileSync(resolve(OUT, 'SOURCE.json'), `${JSON.stringify({ ref, commit, files: FILES }, null, 2)}\n`);
  console.log(`vendor/web ← ${ref} ${commit.slice(0, 9)} (${FILES.length} files)`);
}
