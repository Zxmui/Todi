import { describe, expect, it, vi } from 'vitest';
import { buildTrayMenu, type TrayActions } from '../src/main/tray';

const actions = (): TrayActions => ({
  checkInNow: vi.fn(),
  openTodi: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  signOut: vi.fn(),
  quit: vi.fn(),
});
const labels = (items: ReturnType<typeof buildTrayMenu>) => items.map((i) => (i.type === 'separator' ? '---' : i.label));
const click = (items: ReturnType<typeof buildTrayMenu>, label: string) =>
  (items.find((i) => i.label === label)?.click as () => void)();

describe('buildTrayMenu', () => {
  it('lists items in order when signed in and not paused', () => {
    expect(labels(buildTrayMenu({ paused: false, signedIn: true }, actions()))).toEqual([
      'Check in now', 'Open Todi', '---', 'Pause for 1 hour', 'Pause until I resume', '---', 'Sign out', 'Quit Todi',
    ]);
  });

  it('shows only Resume Todi when paused', () => {
    expect(labels(buildTrayMenu({ paused: true, signedIn: true }, actions()))).toEqual([
      'Check in now', 'Open Todi', '---', 'Resume Todi', '---', 'Sign out', 'Quit Todi',
    ]);
  });

  it('hides Sign out when signed out', () => {
    expect(labels(buildTrayMenu({ paused: false, signedIn: false }, actions()))).not.toContain('Sign out');
  });

  it('wires pause and other actions', () => {
    const a = actions();
    const items = buildTrayMenu({ paused: false, signedIn: true }, a);
    click(items, 'Pause for 1 hour');
    expect(a.pause).toHaveBeenCalledWith(60);
    click(items, 'Pause until I resume');
    expect(a.pause).toHaveBeenCalledWith(null);
    click(items, 'Check in now');
    expect(a.checkInNow).toHaveBeenCalled();
    click(items, 'Quit Todi');
    expect(a.quit).toHaveBeenCalled();
  });

  it('Resume Todi calls resume', () => {
    const a = actions();
    click(buildTrayMenu({ paused: true, signedIn: true }, a), 'Resume Todi');
    expect(a.resume).toHaveBeenCalled();
  });
});
