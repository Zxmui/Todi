import { describe, expect, it } from 'vitest';
import { parsePlaylistLink } from '../src/index.js';

const URI = 'spotify:playlist:37i9dQZF1DX8NTLI2TtZa6';

describe('parsePlaylistLink', () => {
  it.each([
    'https://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6?si=abc123',
    'https://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6',
    'https://open.spotify.com/intl-de/playlist/37i9dQZF1DX8NTLI2TtZa6',
    'spotify:playlist:37i9dQZF1DX8NTLI2TtZa6',
    '  https://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6?si=x  ',
  ])('reads %j', (input) => expect(parsePlaylistLink(input)).toBe(URI));

  it.each([
    'https://open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo',
    'spotify:track:4uLU6hMCjMI75M1A2tKUQC',
    'not a link',
    '',
    'https://evil.example/playlist/37i9dQZF1DX8NTLI2TtZa6',
    'https://open.spotify.com/playlist/tooShort',
  ])('rejects %j', (input) => expect(parsePlaylistLink(input)).toBeNull());
});
