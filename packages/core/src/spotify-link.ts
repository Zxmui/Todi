const ID = '([A-Za-z0-9]{22})';
const URI_RE = new RegExp(`^spotify:playlist:${ID}$`);
const URL_RE = new RegExp(`^https://open\\.spotify\\.com/(?:intl-[a-z]{2}(?:-[a-z]{2})?/)?playlist/${ID}(?:[?#].*)?$`, 'i');

/** Normalises a pasted Spotify playlist link or URI to `spotify:playlist:<id>`, or null. */
export function parsePlaylistLink(input: string): string | null {
  const s = input.trim();
  const m = URI_RE.exec(s) ?? URL_RE.exec(s);
  return m ? `spotify:playlist:${m[1]}` : null;
}
