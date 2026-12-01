import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const cfg = parse(readFileSync(path.join(__dirname, '../electron-builder.yml'), 'utf8'));

describe('electron-builder config', () => {
  it('names the app Todi', () => {
    expect(cfg.productName).toBe('Todi');
    expect(cfg.appId).toBe('app.todi.desktop');
  });

  it('builds a Windows NSIS installer', () => {
    const targets = [cfg.win.target].flat().map((t: string | { target: string }) => (typeof t === 'string' ? t : t.target));
    expect(targets).toContain('nsis');
  });

  it('creates desktop and Start menu shortcuts named Todi', () => {
    expect(cfg.nsis.createDesktopShortcut).toBe('always');
    expect(cfg.nsis.createStartMenuShortcut).toBe(true);
    expect(cfg.nsis.shortcutName).toBe('Todi');
  });

  it('pins an exact Electron version (workspaces hoist electron, so electron-builder cannot resolve a range)', () => {
    const pkg = JSON.parse(readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
    expect(pkg.devDependencies.electron).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('ships the icon and assets the app loads at runtime', () => {
    expect(cfg.files).toEqual(expect.arrayContaining(['dist/**', 'assets/**', 'package.json']));
  });
});
