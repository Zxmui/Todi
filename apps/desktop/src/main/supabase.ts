import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import config from '../../todi.config.json';
import { createSecureStorage, type SecureStorage } from './session';
import { showSignInWindow } from './windows';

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

/** True if a usable session exists; otherwise opens the sign-in window and returns false. */
export async function ensureSignedIn(): Promise<boolean> {
  try {
    const { data } = await getDb().auth.getSession();
    if (data.session) return true;
  } catch {
    // fall through to sign-in
  }
  showSignInWindow();
  return false;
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

export async function isSignedIn(): Promise<boolean> {
  const { data } = await getDb().auth.getSession();
  return data.session !== null;
}
