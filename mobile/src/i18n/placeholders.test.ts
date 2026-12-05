import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

import en from './app/en.json';

/**
 * Every value a sentence asks for is passed where the sentence is used.
 *
 * Dev's "expenses.saved" gained `{number}` and the phone kept calling it
 * with amount and category only: react-intl threw FORMAT_ERROR and the
 * merchant saw "[@formatjs/intl Error FORMAT_ERROR] Error fo…" in the
 * snackbar after saving an expense (emulator, 5 Dec). Words are copied
 * from the website, so this is the check that a copy did not change a
 * sentence's arguments under a caller.
 */
const words = en as Record<string, string>;

/** The top-level arguments of an ICU message: `{name}` and `{count, plural, …}`. */
const holders = (message: string): Set<string> => {
  const out = new Set<string>();
  let depth = 0;
  for (let i = 0; i < message.length; i += 1) {
    if (message[i] === '{') {
      if (depth === 0) {
        const m = /^\{\s*(\w+)\s*[,}]/.exec(message.slice(i));
        if (m) out.add(m[1]);
      }
      depth += 1;
    } else if (message[i] === '}') depth -= 1;
  }
  return out;
};

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });

it('passes every value each sentence asks for', () => {
  const missing: string[] = [];
  for (const file of sources(join(__dirname, '..'))) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bt\(\s*'([\w.]+)'\s*(?:,\s*\{([^}]*)\})?\s*\)/g)) {
      const id = m[1];
      if (!(id in words)) continue;
      const args = m[2] ?? '';
      const have = new Set([...args.matchAll(/(\w+)\s*(?=[:,]|$)/g)].map((x) => x[1]));
      for (const need of holders(words[id])) if (!have.has(need)) missing.push(`${file.split('/src/')[1]}: ${id} needs {${need}}`);
    }
  }
  expect(missing).toEqual([]);
});
