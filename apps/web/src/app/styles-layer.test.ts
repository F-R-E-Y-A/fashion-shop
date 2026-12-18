import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('CSS cascade layer order in index.html', () => {
  it('declares @layer base, storekit before the module entry so Vite CSS chunk order cannot invert layers', () => {
    const html = readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const layerPos = html.search(/@layer\s+base\s*,\s*storekit\s*;/);
    const entryPos = html.indexOf('src="/src/main.tsx"');
    expect(layerPos).toBeGreaterThan(-1);
    expect(entryPos).toBeGreaterThan(layerPos);
  });
});
