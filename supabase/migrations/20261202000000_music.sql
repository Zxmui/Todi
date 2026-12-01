-- Todi M2: music on check-ins (Spotify playback runs in the desktop app;
-- Spotify tokens never come here).

alter table public.settings
  add column music_enabled boolean not null default true,
  add column spotify_playlist_uri text
    check (spotify_playlist_uri ~ '^spotify:playlist:[A-Za-z0-9]{22}$'),
  add column spotify_playlist_name text
    check (char_length(spotify_playlist_name) <= 200);

alter table public.checkins
  add column music_started boolean not null default false;
