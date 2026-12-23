import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * In the browser, metro.config.js replaces react-native-firebase with the Firebase JS SDK. TypeScript only checks the
 * imports against the native package, so a function that is missing in the browser would only fail when it is called.
 */

const src = path.resolve(__dirname, '../../src');

/** Files with a `.web` version next to them are not part of the web app. */
function webFiles(): string[] {
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file));
  return files.filter((file) => !files.includes(file.replace(/(\.tsx?)$/, '.web$1')));
}

function importsByPackage(): Map<string, Set<string>> {
  const imports = new Map<string, Set<string>>();
  for (const file of webFiles()) {
    const code = readFileSync(path.join(src, file), 'utf8');
    for (const [, names, name] of code.matchAll(/import \{([^}]*)\} from '@react-native-firebase\/(\w+)'/g)) {
      const known = imports.get(name) ?? new Set();
      imports.set(name, known);
      names
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry && !entry.startsWith('type '))
        .forEach((entry) => known.add(entry.split(' as ')[0]));
    }
  }
  return imports;
}

const sdk: Record<string, () => Promise<object>> = {
  auth: () => import('firebase/auth'),
  firestore: () => import('firebase/firestore'),
};

describe('Firebase in the browser', () => {
  it.each([...importsByPackage()])('has everything the app uses from %s', async (name, used) => {
    const available = Object.keys(await sdk[name]());
    expect([...used].filter((entry) => !available.includes(entry))).toEqual([]);
  });
});
