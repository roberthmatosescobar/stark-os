// La versión que informa el servidor (/api/public/health) debe ser la misma de package.json.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('versión', () => {
  it('APP_VERSION de wrangler.jsonc coincide con package.json', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')).version;
    const m = /"APP_VERSION":\s*"([^"]+)"/.exec(readFileSync('wrangler.jsonc', 'utf8'));
    expect(m?.[1]).toBe(pkg);
  });
});
