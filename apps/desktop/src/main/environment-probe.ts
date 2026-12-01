import type { Environment } from '@todi/core';

export interface Rect { x: number; y: number; width: number; height: number }

export interface ProbeDeps {
  idleSeconds(): number;
  activeWindow(): Promise<{ bounds: Rect; owner: { name: string; path: string } } | undefined>;
  /** Physical screen pixels → device-independent pixels (Electron screen.screenToDipRect on Windows). */
  toDip(r: Rect): Rect;
  displayFor(r: Rect): { bounds: Rect };
}

const IGNORED_OWNERS = /^(todi|electron|explorer|shellexperiencehost|searchhost|startmenuexperiencehost)(\.exe)?$/i;

export function createEnvironmentProbe(deps: ProbeDeps): () => Promise<Environment> {
  return async () => {
    const idleSeconds = deps.idleSeconds();
    let fullscreen = false;
    try {
      const win = await deps.activeWindow();
      if (win && !IGNORED_OWNERS.test(win.owner.name) && !IGNORED_OWNERS.test(win.owner.path.split(/[\\/]/).pop() ?? '')) {
        // get-windows reports physical pixels; Electron's display bounds are DIPs.
        const b = deps.toDip(win.bounds);
        const display = deps.displayFor(b).bounds;
        fullscreen =
          b.x <= display.x &&
          b.y <= display.y &&
          b.x + b.width >= display.x + display.width &&
          b.y + b.height >= display.y + display.height;
      }
    } catch {
      fullscreen = false;
    }
    return { idleSeconds, fullscreen };
  };
}
