import { ipcMain } from 'electron';
import { bus } from './bus';
import { signIn } from './supabase';
import { closeSignInWindow } from './windows';

export function registerAuthIpc(): void {
  ipcMain.handle('todi:sign-in', async (_e, email: unknown, password: unknown) => {
    if (typeof email !== 'string' || typeof password !== 'string') return { ok: false, message: 'Wrong email or password.' };
    const res = await signIn(email, password);
    if (res.ok) {
      closeSignInWindow();
      bus.emit('todi:signed-in');
    }
    return res;
  });
}
