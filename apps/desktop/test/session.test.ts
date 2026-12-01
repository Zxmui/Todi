import { describe, expect, it } from 'vitest';
import { createSecureStorage } from '../src/main/session';

function memFs() {
  const files = new Map<string, Buffer>();
  return {
    files,
    fs: {
      existsSync: (p: string) => files.has(p),
      readFileSync: (p: string) => {
        const b = files.get(p);
        if (!b) throw new Error('ENOENT');
        return b;
      },
      writeFileSync: (p: string, d: Buffer) => void files.set(p, Buffer.from(d)),
      rmSync: (p: string) => void files.delete(p),
    },
  };
}
const fakeCrypto = (available = true) => ({
  isAvailable: () => available,
  encrypt: (s: string) => Buffer.from(`enc:${Buffer.from(s).toString('base64')}`),
  decrypt: (b: Buffer) => Buffer.from(b.toString().slice(4), 'base64').toString(),
});

describe('createSecureStorage', () => {
  it('round-trips items and persists them across instances', () => {
    const m = memFs();
    const a = createSecureStorage({ ...fakeCrypto(), filePath: '/u/session.bin', fs: m.fs as never });
    a.setItem('sb-token', '{"access_token":"secret-value"}');
    expect(a.getItem('sb-token')).toBe('{"access_token":"secret-value"}');
    const b = createSecureStorage({ ...fakeCrypto(), filePath: '/u/session.bin', fs: m.fs as never });
    expect(b.getItem('sb-token')).toBe('{"access_token":"secret-value"}');
  });

  it('never writes plaintext to disk', () => {
    const m = memFs();
    const s = createSecureStorage({ ...fakeCrypto(), filePath: '/u/session.bin', fs: m.fs as never });
    s.setItem('sb-token', 'secret-value');
    expect(m.files.get('/u/session.bin')!.toString()).not.toContain('secret-value');
  });

  it('keeps items in memory only when encryption is unavailable', () => {
    const m = memFs();
    const s = createSecureStorage({ ...fakeCrypto(false), filePath: '/u/session.bin', fs: m.fs as never });
    s.setItem('sb-token', 'secret-value');
    expect(m.files.size).toBe(0);
    expect(s.getItem('sb-token')).toBe('secret-value');
  });

  it('removeItem deletes the key', () => {
    const m = memFs();
    const s = createSecureStorage({ ...fakeCrypto(), filePath: '/u/session.bin', fs: m.fs as never });
    s.setItem('a', '1');
    s.removeItem('a');
    expect(s.getItem('a')).toBeNull();
    expect(createSecureStorage({ ...fakeCrypto(), filePath: '/u/session.bin', fs: m.fs as never }).getItem('a')).toBeNull();
  });

  it('treats an unreadable file as empty', () => {
    const m = memFs();
    m.files.set('/u/session.bin', Buffer.from('garbage'));
    const s = createSecureStorage({ ...fakeCrypto(), filePath: '/u/session.bin', fs: m.fs as never });
    expect(s.getItem('a')).toBeNull();
  });
});
