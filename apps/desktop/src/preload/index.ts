import { contextBridge, ipcRenderer } from 'electron';
import type { TodiApi } from './api';

const api: TodiApi = {
  signIn: (email, password) => ipcRenderer.invoke('todi:sign-in', email, password),
  checkinContext: () => ipcRenderer.invoke('todi:checkin-context'),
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
};

contextBridge.exposeInMainWorld('todi', api);
