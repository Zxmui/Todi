import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { waitForRedirect } from '../src/main/spotify/redirect-listener';

let port = 43900;
const nextPort = () => ++port;
const blockers: http.Server[] = [];
afterEach(() => {
  for (const b of blockers.splice(0)) b.close();
});

async function hit(p: number, path: string) {
  const res = await fetch(`http://127.0.0.1:${p}${path}`);
  return { status: res.status, text: await res.text() };
}
const listening = () => new Promise((r) => setTimeout(r, 30));

describe('waitForRedirect', () => {
  it('resolves with the code for the right state', async () => {
    const p = nextPort();
    const done = waitForRedirect({ port: p, state: 'S1', timeoutMs: 5000 });
    await listening();
    const res = await hit(p, '/callback?code=CODE1&state=S1');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Spotify is connected to Todi. You can close this tab.');
    await expect(done).resolves.toBe('CODE1');
  });

  it('wrong state is ignored, then right state resolves', async () => {
    const p = nextPort();
    const done = waitForRedirect({ port: p, state: 'GOOD', timeoutMs: 5000 });
    await listening();
    expect((await hit(p, '/callback?code=X&state=BAD')).status).toBe(400);
    expect((await hit(p, '/other')).status).toBe(404);
    await hit(p, '/callback?code=REAL&state=GOOD');
    await expect(done).resolves.toBe('REAL');
  });

  it('access_denied rejects with denied', async () => {
    const p = nextPort();
    const done = waitForRedirect({ port: p, state: 'S', timeoutMs: 5000 });
    const caught = done.catch((e) => e);
    await listening();
    const res = await hit(p, '/callback?error=access_denied&state=S');
    expect(res.text).toContain("Spotify wasn't connected. You can close this tab.");
    expect(await caught).toMatchObject({ kind: 'denied' });
  });

  it('times out', async () => {
    await expect(waitForRedirect({ port: nextPort(), state: 'S', timeoutMs: 50 })).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('port in use rejects with port-busy', async () => {
    const p = nextPort();
    const blocker = http.createServer().listen(p, '127.0.0.1');
    blockers.push(blocker);
    await listening();
    await expect(waitForRedirect({ port: p, state: 'S', timeoutMs: 5000 })).rejects.toMatchObject({ kind: 'port-busy' });
  });

  it('server is closed afterwards', async () => {
    const p = nextPort();
    const done = waitForRedirect({ port: p, state: 'S', timeoutMs: 5000 });
    await listening();
    await hit(p, '/callback?code=C&state=S');
    await done;
    await new Promise((r) => setTimeout(r, 30));
    await expect(fetch(`http://127.0.0.1:${p}/callback`)).rejects.toThrow();
  });
});
