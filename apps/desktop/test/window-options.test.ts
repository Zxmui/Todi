import { describe, expect, it } from 'vitest';
import { CHECKIN_WINDOW, SIGNIN_WINDOW } from '../src/main/window-options';

describe('window options', () => {
  it('the check-in window stays on top', () => {
    expect(CHECKIN_WINDOW.alwaysOnTop).toBe(true);
  });

  it('the sign-in window can never be hidden behind the check-in window', () => {
    expect(SIGNIN_WINDOW.alwaysOnTop).toBe(true);
  });
});
