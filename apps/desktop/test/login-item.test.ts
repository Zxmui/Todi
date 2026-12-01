import { describe, expect, it } from 'vitest';
import { shouldRegisterLoginItem } from '../src/main/login-item';

describe('shouldRegisterLoginItem', () => {
  it('registers the installed app on first run', () => {
    expect(shouldRegisterLoginItem(true, { openAtLogin: false })).toBe(true);
  });

  it('leaves an existing entry alone, so turning Todi off in Task Manager → Startup sticks', () => {
    expect(shouldRegisterLoginItem(true, { openAtLogin: true })).toBe(false);
  });

  it('never registers a development build', () => {
    expect(shouldRegisterLoginItem(false, { openAtLogin: false })).toBe(false);
  });
});
