import { createContext, useContext, useMemo } from 'react';
import type { AppSettings } from '../utils/storage';
import { useMedia } from './ui';

/** `off` also stands for: less motion or high contrast was chosen, which always wins. */
export type Effects = AppSettings['effects'];

export const EffectsContext = createContext<Effects>('off');

/** Applies the choices that matter more than looks. */
export function useAllowedEffects(settings: AppSettings): Effects {
  const calm = useMedia('(prefers-reduced-motion: reduce)');
  return calm || settings.motion === 'reduced' || settings.contrast === 'high' ? 'off' : settings.effects;
}

const known = new Map<Effects, boolean>();

/** Whether this browser can draw 3D pictures. `auto` also asks for a real graphics chip and enough memory. */
export function canDraw3d(effects: Effects): boolean {
  if (effects === 'off') return false;
  if (!known.has(effects)) known.set(effects, probe(effects === 'auto'));
  return known.get(effects)!;
}

function probe(careful: boolean): boolean {
  if (careful) {
    const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    if ((n.deviceMemory ?? 8) < 4 || (n.hardwareConcurrency ?? 8) < 4 || n.connection?.saveData) return false;
  }
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: careful });
    if (!gl) return false;
    // Some browsers draw 3D in software without saying so. That would slow the whole page down.
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const chip = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !careful || !/swiftshader|llvmpipe|software|basic render/i.test(chip);
  } catch {
    return false;
  }
}

/** `[possible, chosen]` for the current settings. */
export function use3d(): boolean {
  const effects = useContext(EffectsContext);
  return useMemo(() => canDraw3d(effects), [effects]);
}
