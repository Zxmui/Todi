// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CRISIS_MESSAGE } from '@todi/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountCheckin, type CheckinApi } from '../src/renderer/checkin-view';

const html = readFileSync(path.join(__dirname, '../src/renderer/checkin.html'), 'utf8');
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const flush = () => new Promise((r) => setTimeout(r, 0));

function api(over: Partial<CheckinApi> = {}): CheckinApi {
  return {
    saveCheckin: vi.fn(async () => ({ ok: true as const, crisis: false })),
    snooze: vi.fn(),
    close: vi.fn(),
    openHelpline: vi.fn(),
    ...over,
  };
}
function type(text: string) {
  const t = $<HTMLTextAreaElement>('text');
  t.value = text;
  t.dispatchEvent(new Event('input'));
}
async function save() {
  $<HTMLFormElement>('form').dispatchEvent(new Event('submit', { cancelable: true }));
  await flush();
}

beforeEach(() => {
  document.documentElement.innerHTML = html.replace(/<script[^>]*><\/script>/, '');
});

describe('check-in window', () => {
  it('greets with the time', () => {
    mountCheckin(document, api(), new Date(2026, 11, 1, 14, 15));
    expect($('greeting').textContent).toBe("Hey — it's 2:15 PM.");
  });

  it('Save is disabled for whitespace and enabled for text', () => {
    mountCheckin(document, api(), new Date());
    type('   ');
    expect($<HTMLButtonElement>('save').disabled).toBe(true);
    type('tired but ok');
    expect($<HTMLButtonElement>('save').disabled).toBe(false);
  });

  it('offline failure keeps the text and shows the message', async () => {
    const a = api({ saveCheckin: vi.fn(async () => ({ ok: false as const, crisis: false, message: "Couldn't save — check your connection. Your words are still here." })) });
    mountCheckin(document, a, new Date());
    type('a long day');
    await save();
    expect($<HTMLTextAreaElement>('text').value).toBe('a long day');
    expect($('status').textContent).toBe("Couldn't save — check your connection. Your words are still here.");
    expect(a.close).not.toHaveBeenCalled();
    expect($<HTMLButtonElement>('save').disabled).toBe(false);
  });

  it('success without crisis closes the window', async () => {
    const a = api();
    mountCheckin(document, a, new Date());
    type('all good');
    await save();
    expect(a.saveCheckin).toHaveBeenCalledWith('all good');
    expect(a.close).toHaveBeenCalled();
  });

  it('success with crisis shows the crisis message and helpline link', async () => {
    const a = api({ saveCheckin: vi.fn(async () => ({ ok: true as const, crisis: true })) });
    mountCheckin(document, a, new Date());
    type('I want to die');
    await save();
    expect(a.close).not.toHaveBeenCalled();
    expect($('crisis').hidden).toBe(false);
    expect($('form').hidden).toBe(true);
    expect($('crisis-body').textContent).toBe(CRISIS_MESSAGE.body);
    expect($('crisis-link').textContent).toBe(CRISIS_MESSAGE.linkText);
    $('crisis-link').click();
    expect(a.openHelpline).toHaveBeenCalled();
    $('crisis-close').click();
    expect(a.close).toHaveBeenCalled();
  });

  it('a failed save with crisis text still shows the helpline and keeps the words', async () => {
    const a = api({ saveCheckin: vi.fn(async () => ({ ok: false as const, crisis: true, message: "Couldn't save — check your connection. Your words are still here." })) });
    mountCheckin(document, a, new Date());
    type('I want to die');
    await save();
    expect($('crisis').hidden).toBe(false);
    expect($('crisis-body').textContent).toBe(CRISIS_MESSAGE.body);
    expect($('form').hidden).toBe(false);
    expect($<HTMLTextAreaElement>('text').value).toBe('I want to die');
    expect($('status').textContent).toBe("Couldn't save — check your connection. Your words are still here.");
  });

  it('snooze calls snooze', () => {
    const a = api();
    mountCheckin(document, a, new Date());
    $('snooze').click();
    expect(a.snooze).toHaveBeenCalled();
  });
});
