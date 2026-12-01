import type { SpotifyStatus, TodiApi } from '../preload/api';

export type MusicSettingsApi = Pick<TodiApi, 'spotifyStatus' | 'connectSpotify' | 'disconnectSpotify' | 'setPlaylistLink' | 'setMusicEnabled'>;

function describe(s: SpotifyStatus): string {
  if (!s.configured) return "Spotify isn't set up yet.";
  if (s.needsReconnect) return 'Spotify needs reconnecting.';
  if (!s.connected) return 'Not connected';
  return s.playlistName ? `Connected — ♪ ${s.playlistName}` : 'Connected — paste a playlist link below';
}

export async function mountMusicSettings(doc: Document, api: MusicSettingsApi): Promise<void> {
  const $ = <T extends HTMLElement>(id: string) => doc.getElementById(id) as T;
  const enabled = $<HTMLInputElement>('music-enabled');
  const status = $('spotify-status');
  const connect = $<HTMLButtonElement>('spotify-connect');
  const disconnect = $<HTMLButtonElement>('spotify-disconnect');
  const link = $<HTMLInputElement>('playlist-link');
  const use = $<HTMLButtonElement>('playlist-use');
  const message = $('music-message');

  async function render() {
    const s = await api.spotifyStatus();
    enabled.checked = s.musicEnabled;
    status.textContent = describe(s);
    connect.disabled = !s.configured;
    connect.hidden = s.connected && !s.needsReconnect;
    connect.textContent = s.needsReconnect ? 'Reconnect Spotify' : 'Connect Spotify';
    disconnect.hidden = !s.connected;
    link.disabled = use.disabled = !s.connected;
  }

  enabled.addEventListener('change', async () => {
    const wanted = enabled.checked;
    const res = await api.setMusicEnabled(wanted);
    if (!res.ok) {
      enabled.checked = !wanted;
      message.textContent = res.message;
    } else {
      message.textContent = '';
    }
  });
  doc.defaultView?.addEventListener('focus', () => void render());
  connect.addEventListener('click', async () => {
    connect.disabled = true;
    message.textContent = 'Finish connecting in your browser…';
    const res = await api.connectSpotify();
    message.textContent = res.ok ? '' : res.message;
    await render();
  });
  disconnect.addEventListener('click', async () => {
    await api.disconnectSpotify();
    message.textContent = '';
    await render();
  });
  use.addEventListener('click', async () => {
    const res = await api.setPlaylistLink(link.value);
    message.textContent = res.ok ? `Using ♪ ${res.name}` : res.message;
    if (res.ok) link.value = '';
    await render();
  });

  await render();
}
