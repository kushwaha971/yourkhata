/// <reference types="node" />
import { execSync } from 'child_process';
import { readFileSync } from 'fs';
import { resolve } from 'path';

import { MESSAGES } from './messages';

/**
 * Every word id the app's source asks for exists in English AND Hindi. A
 * missing id renders as the id itself ("moneybook.people.title") on a phone —
 * the web shipped `ledger.entry.type.manual_got` that way once.
 */
const SRC = resolve(__dirname, '..');

const usedIds = (): string[] => {
  const files = execSync(`grep -rlE "t\\(['\\\`]" ${SRC} --include=*.tsx --include=*.ts`).toString().trim().split('\n');
  const ids = new Set<string>();
  for (const file of files) {
    if (file.endsWith('.test.ts') || file.endsWith('.test.tsx')) continue;
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/\bt\(\s*'([a-z][\w.]+)'/g)) ids.add(m[1]);
    // `t(\`moneybook.people.show.${value}\`)` — expand against the values the file lists.
    for (const m of text.matchAll(/\bt\(\s*`([a-z][\w.]+)\.\$\{\w+\}`/g)) {
      Object.keys(MESSAGES.en)
        .filter((id) => id.startsWith(`${m[1]}.`))
        .forEach((id) => ids.add(id));
    }
  }
  return [...ids];
};

describe('messages', () => {
  const ids = usedIds();

  it('finds the ids it is checking', () => {
    expect(ids.length).toBeGreaterThan(30);
  });

  it.each(['en', 'hi'] as const)('has every id the app uses in %s', (locale) => {
    expect(ids.filter((id) => !(id in MESSAGES[locale]))).toEqual([]);
  });

  /** Hindi falling back to English is allowed; Hindi being English everywhere is a broken import. */
  it('really is Hindi in Hindi', () => {
    expect(MESSAGES.hi['moneybook.people.title']).not.toBe(MESSAGES.en['moneybook.people.title']);
    expect(MESSAGES.hi['auth.otp.send']).not.toBe(MESSAGES.en['auth.otp.send']);
  });

  /** Owner: YourKhata is always written in Latin script, in Hindi too. */
  it('writes YourKhata in Latin script in Hindi', () => {
    expect(Object.values(MESSAGES.hi).filter((s) => /योरखाता|यौरखाता/.test(s))).toEqual([]);
  });
});
