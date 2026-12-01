import { contextBridge, ipcRenderer } from 'electron';
import type { MusicState, TodiApi } from './api';

const api: TodiApi = {
  signIn: (email, password) => ipcRenderer.invoke('todi:sign-in', email, password),
  saveCheckin: (text) => ipcRenderer.invoke('todi:save-checkin', text),
  snooze: () => ipcRenderer.send('todi:snooze'),
  close: () => ipcRenderer.send('todi:close-checkin'),
  openHelpline: () => ipcRenderer.send('todi:open-helpline'),
  checkInNow: () => ipcRenderer.send('todi:check-in-now'),
  listCheckins: () => ipcRenderer.invoke('todi:list-checkins'),
  getSettings: () => ipcRenderer.invoke('todi:get-settings'),
  updateSettings: (patch) => ipcRenderer.invoke('todi:update-settings', patch),
  pause: (minutes) => ipcRenderer.send('todi:pause', minutes),
  resume: () => ipcRenderer.send('todi:resume'),
  pauseState: () => ipcRenderer.invoke('todi:pause-state'),
  spotifyStatus: () => ipcRenderer.invoke('todi:spotify-status'),
  connectSpotify: () => ipcRenderer.invoke('todi:spotify-connect'),
  disconnectSpotify: () => ipcRenderer.invoke('todi:spotify-disconnect'),
  setPlaylistLink: (link) => ipcRenderer.invoke('todi:spotify-playlist', link),
  setMusicEnabled: (on) => ipcRenderer.invoke('todi:music-enabled', on),
  stopMusic: () => ipcRenderer.send('todi:music-stop'),
  onMusicState: (cb) => {
    ipcRenderer.on('todi:music-state', (_e, s: MusicState) => cb(s));
  },
};

contextBridge.exposeInMainWorld('todi', api);
