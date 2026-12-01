import { describe, expect, it } from 'vitest';
import { CRISIS_MESSAGE, detectCrisis } from '../src/index.js';

describe('detectCrisis', () => {
  it.each(['I want to die', 'thinking about SUICIDE', 'i keep wanting to   hurt myself', 'self harm again', 'self-harm', 'Better off dead'])(
    'flags %j',
    (text) => expect(detectCrisis(text)).toBe(true),
  );

  it.each(['this deadline is killing me', 'I could die laughing', 'dead tired', '', 'selfharmony playlist'])(
    'does not flag %j',
    (text) => expect(detectCrisis(text)).toBe(false),
  );
});

describe('CRISIS_MESSAGE', () => {
  it('has the exact copy and link', () => {
    expect(CRISIS_MESSAGE).toEqual({
      body: "It sounds like things are really heavy right now. You don't have to carry this alone — you can talk to someone today, for free.",
      linkText: 'Find a helpline near you',
      url: 'https://findahelpline.com',
    });
  });
});
