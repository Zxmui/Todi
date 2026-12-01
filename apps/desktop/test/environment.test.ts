import { describe, expect, it } from 'vitest';
import { createEnvironmentProbe, type Rect } from '../src/main/environment-probe';

const display125 = { bounds: { x: 0, y: 0, width: 1536, height: 864 }, scaleFactor: 1.25 };
const display100 = { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 };

function probe(windowPhysical: Rect | null, display: typeof display125, owner = 'chrome.exe') {
  return createEnvironmentProbe({
    idleSeconds: () => 42,
    activeWindow: async () => (windowPhysical ? { bounds: windowPhysical, owner: { name: owner, path: `C:\\Apps\\${owner}` } } : undefined),
    // Electron's screen.screenToDipRect for a single display at the origin.
    toDip: (r) => ({ x: r.x / display.scaleFactor, y: r.y / display.scaleFactor, width: r.width / display.scaleFactor, height: r.height / display.scaleFactor }),
    displayFor: () => display,
  });
}

describe('environment probe', () => {
  it('reports idle seconds', async () => {
    expect((await probe(null, display100)()).idleSeconds).toBe(42);
  });

  it('a maximized window at 125% scaling is not full screen', async () => {
    // Physical bounds of a maximized window on a 1920x1080 panel with a 40px taskbar.
    const env = await probe({ x: -8, y: -8, width: 1936, height: 1048 }, display125)();
    expect(env.fullscreen).toBe(false);
  });

  it('a true full-screen window at 125% scaling is full screen', async () => {
    const env = await probe({ x: 0, y: 0, width: 1920, height: 1080 }, display125)();
    expect(env.fullscreen).toBe(true);
  });

  it('a maximized window at 100% is not full screen; a full-screen one is', async () => {
    expect((await probe({ x: -8, y: -8, width: 1936, height: 1048 }, display100)()).fullscreen).toBe(false);
    expect((await probe({ x: 0, y: 0, width: 1920, height: 1080 }, display100)()).fullscreen).toBe(true);
  });

  it('ignores the desktop shell and Todi itself', async () => {
    expect((await probe({ x: 0, y: 0, width: 1920, height: 1080 }, display100, 'explorer.exe')()).fullscreen).toBe(false);
    expect((await probe({ x: 0, y: 0, width: 1920, height: 1080 }, display100, 'Todi.exe')()).fullscreen).toBe(false);
  });

  it('a failing window lookup reports not full screen', async () => {
    const p = createEnvironmentProbe({
      idleSeconds: () => 0,
      activeWindow: async () => {
        throw new Error('native module missing');
      },
      toDip: (r) => r,
      displayFor: () => display100,
    });
    expect((await p()).fullscreen).toBe(false);
  });
});
