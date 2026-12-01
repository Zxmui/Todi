export interface SecureStorageDeps {
  encrypt(s: string): Buffer;
  decrypt(b: Buffer): string;
  isAvailable(): boolean;
  filePath: string;
  fs: {
    readFileSync(p: string): Buffer;
    writeFileSync(p: string, d: Buffer): void;
    existsSync(p: string): boolean;
    rmSync(p: string, opts?: { force?: boolean }): void;
  };
}

export interface SecureStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/**
 * Key-value storage for the Supabase session. Persisted encrypted (Electron
 * safeStorage → Windows DPAPI); if encryption isn't available, kept in memory
 * only so tokens never touch the disk in plaintext.
 */
export function createSecureStorage(deps: SecureStorageDeps): SecureStorage {
  const persist = deps.isAvailable();
  let items: Record<string, string> = {};
  if (persist && deps.fs.existsSync(deps.filePath)) {
    try {
      const parsed: unknown = JSON.parse(deps.decrypt(deps.fs.readFileSync(deps.filePath)));
      if (parsed && typeof parsed === 'object') items = parsed as Record<string, string>;
    } catch {
      items = {};
    }
  }
  const save = () => {
    if (!persist) return;
    if (Object.keys(items).length === 0) deps.fs.rmSync(deps.filePath, { force: true });
    else deps.fs.writeFileSync(deps.filePath, deps.encrypt(JSON.stringify(items)));
  };
  return {
    getItem: (k) => (Object.hasOwn(items, k) ? items[k]! : null),
    setItem: (k, v) => {
      items[k] = v;
      save();
    },
    removeItem: (k) => {
      delete items[k];
      save();
    },
  };
}
