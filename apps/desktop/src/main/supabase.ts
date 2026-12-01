import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import config from '../../todi.config.json';
import { classifySession } from './auth-state';
import { bus } from './bus';
import { createSecureStorage, type SecureStorage } from './session';
import { closeSignInWindow, showSignInWindow } from './windows';

let storage: SecureStorage | null = null;
let db: SupabaseClient | null = null;

function getStorage(): SecureStorage {
  storage ??= createSecureStorage({
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (s) => safeStorage.encryptString(s),
    decrypt: (b) => safeStorage.decryptString(b),
    filePath: path.join(app.getPath('userData'), 'session.bin'),
    fs,
  });
  return storage;
}

export function getDb(): SupabaseClient {
  db ??= createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: { storage: getStorage(), persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return db;
}

/**
 * True if the owner is signed in (including "signed in but offline right now").
 * When signed out, opens the sign-in window if `prompt` is true, and returns false.
 */
export async function ensureSignedIn(prompt = true): Promise<boolean> {
  let state;
  try {
    state = classifySession(await getDb().auth.getSession());
  } catch {
    state = 'offline' as const;
  }
  if (state !== 'signed-out') return true;
  if (prompt) showSignInWindow();
  return false;
}

/** Keeps the tray and sign-in window in step with the real auth state. */
export function watchAuth(): void {
  getDb().auth.onAuthStateChange((event, session) => {
    // Don't call back into supabase from inside this callback.
    setTimeout(() => {
      if (session && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION')) {
        closeSignInWindow();
        bus.emit('todi:auth', true);
      } else if (event === 'SIGNED_OUT') {
        bus.emit('todi:auth', false);
      }
    }, 0);
  });
}

export type SignInResult = { ok: true } | { ok: false; message: string };

export async function signIn(email: string, password: string): Promise<SignInResult> {
  try {
    const { error } = await getDb().auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return { ok: true };
    if (error.status === 0 || /fetch|network/i.test(error.message)) {
      return { ok: false, message: "Can't reach Todi's server — check your connection." };
    }
    return { ok: false, message: 'Wrong email or password.' };
  } catch {
    return { ok: false, message: "Can't reach Todi's server — check your connection." };
  }
}

/** Local sign-out: supabase-js removes the stored session without a network call. */
export async function signOut(): Promise<void> {
  await getDb().auth.signOut({ scope: 'local' });
}
