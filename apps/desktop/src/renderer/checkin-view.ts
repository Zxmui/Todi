import { CRISIS_MESSAGE } from '@todi/core';
import type { TodiApi } from '../preload/api';

export type CheckinApi = Pick<TodiApi, 'saveCheckin' | 'snooze' | 'close' | 'openHelpline' | 'stopMusic' | 'onMusicState'>;

export function mountCheckin(doc: Document, api: CheckinApi, now: Date): void {
  const $ = <T extends HTMLElement>(id: string) => doc.getElementById(id) as T;
  const form = $<HTMLFormElement>('form');
  const text = $<HTMLTextAreaElement>('text');
  const save = $<HTMLButtonElement>('save');
  const status = $('status');
  const crisis = $('crisis');
  const link = $<HTMLAnchorElement>('crisis-link');

  const time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  $('greeting').textContent = `Hey — it's ${time}.`;
  $('crisis-body').textContent = CRISIS_MESSAGE.body;
  link.textContent = CRISIS_MESSAGE.linkText;

  const refresh = () => {
    save.disabled = text.value.trim().length === 0;
  };
  text.addEventListener('input', refresh);
  refresh();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (text.value.trim().length === 0) return;
    save.disabled = true;
    status.textContent = '';
    const res = await api.saveCheckin(text.value);
    if (!res.ok) {
      status.textContent = res.message;
      // Show support even when the save didn't go through; the words stay for a retry.
      if (res.crisis) crisis.hidden = false;
      refresh();
      return;
    }
    if (res.crisis) {
      form.hidden = true;
      crisis.hidden = false;
      return;
    }
    api.close();
  });

  $('snooze').addEventListener('click', () => api.snooze());
  link.addEventListener('click', (e) => {
    e.preventDefault();
    api.openHelpline();
  });
  $('crisis-close').addEventListener('click', () => api.close());

  const music = $('music');
  const musicLabel = $('music-label');
  const musicStop = $<HTMLButtonElement>('music-stop');
  api.onMusicState((m) => {
    music.hidden = m.state === 'off';
    musicStop.hidden = m.state !== 'playing';
    musicLabel.textContent = m.state === 'playing' ? `♪ ${m.name}` : m.state === 'failed' ? "Music couldn't start" : '';
  });
  musicStop.addEventListener('click', () => {
    api.stopMusic();
    music.hidden = true;
  });
  text.focus();
}
