import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const raw = readFileSync(path.join(__dirname, '../todi.config.json'), 'utf8');
const config = JSON.parse(raw) as Record<string, unknown>;

describe('todi.config.json', () => {
  it('spotifyClientId is empty or 32 lowercase hex chars', () => {
    expect(typeof config.spotifyClientId).toBe('string');
    expect(config.spotifyClientId).toMatch(/^(|[0-9a-f]{32})$/);
  });

  it('holds no secrets', () => {
    expect(Object.keys(config).filter((k) => /secret/i.test(k))).toEqual([]);
    expect(raw).not.toMatch(/sb_secret_|spak_/);
  });
});
