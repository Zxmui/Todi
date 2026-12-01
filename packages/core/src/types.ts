export type CheckinTrigger = 'login' | 'unlock' | 'resume' | 'interval' | 'manual';

export interface Checkin {
  id: string;
  createdAt: string;
  trigger: CheckinTrigger;
  text: string;
}

export interface Settings {
  checkinIntervalMinutes: number;
  musicEnabled: boolean;
  spotifyPlaylistUri: string | null;
  spotifyPlaylistName: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
  checkinIntervalMinutes: 180,
  musicEnabled: true,
  spotifyPlaylistUri: null,
  spotifyPlaylistName: null,
};

export const CHECKIN_MAX_LENGTH = 20000;
