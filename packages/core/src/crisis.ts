/**
 * Interim crisis check: whole-phrase match on a short list. M3 replaces this
 * with a model check and keeps the list as a fallback.
 */
const PHRASES = [
  'kill myself',
  'killing myself',
  'end my life',
  'ending my life',
  'suicide',
  'suicidal',
  'want to die',
  'wanna die',
  'self harm',
  'hurt myself',
  'hurting myself',
  'no reason to live',
  'better off dead',
];

const PATTERNS = PHRASES.map(
  (p) => new RegExp(`\\b${p.split(' ').join('[\\s-]+')}\\b`, 'i'),
);

export function detectCrisis(text: string): boolean {
  return PATTERNS.some((re) => re.test(text));
}

export const CRISIS_MESSAGE = {
  body: "It sounds like things are really heavy right now. You don't have to carry this alone — you can talk to someone today, for free.",
  linkText: 'Find a helpline near you',
  url: 'https://findahelpline.com',
} as const;
