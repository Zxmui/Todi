import { describe, expect, it } from 'vitest';
import { CHECKIN_MAX_LENGTH, DEFAULT_SETTINGS } from '../src/index.js';

describe('core types', () => {
  it('defaults the check-in interval to 180 minutes', () => {
    expect(DEFAULT_SETTINGS.checkinIntervalMinutes).toBe(180);
  });

  it('caps check-in text at 20000 characters', () => {
    expect(CHECKIN_MAX_LENGTH).toBe(20000);
  });
});
