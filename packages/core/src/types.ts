export type CheckinTrigger = 'login' | 'unlock' | 'resume' | 'interval' | 'manual';

export interface Checkin {
  id: string;
  createdAt: string;
  trigger: CheckinTrigger;
  text: string;
}

export interface Settings {
  checkinIntervalMinutes: number;
}

export const DEFAULT_SETTINGS: Settings = { checkinIntervalMinutes: 180 };

export const CHECKIN_MAX_LENGTH = 20000;
