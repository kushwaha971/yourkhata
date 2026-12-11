#!/usr/bin/env node
/**
 * Writes src/config/posthog.ts from the environment, before a release build:
 *
 *   POSTHOG_KEY=phc_… node scripts/gen-posthog.mjs
 *
 * The PostHog project key is public by design (it ships inside the app, as it
 * ships in the website's page), but it is the BUILD's choice which project a
 * build reports to, or none: with no POSTHOG_KEY the app sends nothing.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const key = (process.env.POSTHOG_KEY ?? '').trim();
const host = (process.env.POSTHOG_HOST ?? 'https://us.i.posthog.com').trim().replace(/\/$/, '');
if (key && !/^phc_[A-Za-z0-9]+$/.test(key)) throw new Error('POSTHOG_KEY should look like phc_…');
const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
const appVersion = gradle.match(/versionName "([^"]+)"/)?.[1] ?? '0';
writeFileSync(
  join(root, 'src/config/posthog.ts'),
  `// Written by scripts/gen-posthog.mjs. Empty key = analytics off.\nexport const POSTHOG = { key: ${JSON.stringify(key)}, host: ${JSON.stringify(host)}, appVersion: ${JSON.stringify(appVersion)} } as const;\n`,
);
console.log(key ? `PostHog on (${host}), app ${appVersion}` : 'PostHog off (no POSTHOG_KEY)');
