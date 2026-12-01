import type { TodiApi } from '../preload/api';
import { mountMusicSettings } from './music-settings-view';

declare global {
  interface Window { todi: TodiApi }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const list = $<HTMLUListElement>('checkins');
const interval = $<HTMLInputElement>('interval');
const status = $('settings-status');
const pause = $<HTMLButtonElement>('pause');
const resume = $<HTMLButtonElement>('resume');

async function loadCheckins() {
  try {
    const items = await window.todi.listCheckins();
    list.replaceChildren(
      ...(items.length
        ? items.map((c) => {
            const li = document.createElement('li');
            const t = document.createElement('time');
            t.dateTime = c.createdAt;
            t.textContent = new Date(c.createdAt).toLocaleString();
            li.append(t, document.createTextNode(c.text.length > 140 ? `${c.text.slice(0, 140)}…` : c.text));
            return li;
          })
        : [Object.assign(document.createElement('li'), { textContent: 'No check-ins yet.' })]),
    );
  } catch {
    list.replaceChildren(Object.assign(document.createElement('li'), { textContent: "Couldn't load check-ins." }));
  }
}

async function loadSettings() {
  try {
    interval.value = String((await window.todi.getSettings()).checkinIntervalMinutes);
  } catch {
    status.textContent = "Couldn't load settings.";
  }
  const { paused } = await window.todi.pauseState();
  pause.hidden = paused;
  resume.hidden = !paused;
}

interval.addEventListener('change', async () => {
  const res = await window.todi.updateSettings({ checkinIntervalMinutes: Number(interval.value) });
  status.textContent = res.ok ? 'Saved.' : res.message;
  if (res.ok) interval.value = String(res.settings.checkinIntervalMinutes);
});
$('checkin-now').addEventListener('click', () => window.todi.checkInNow());
pause.addEventListener('click', () => {
  window.todi.pause(60);
  void loadSettings();
});
resume.addEventListener('click', () => {
  window.todi.resume();
  void loadSettings();
});
window.addEventListener('focus', () => void loadCheckins());

void loadCheckins();
void loadSettings();
void mountMusicSettings(document, window.todi);
