/**
 * The shape of the brain on the Dashboard, calculated from formulas. It is an illustration:
 * no scan and no foreign 3D model, and nothing of it comes from a person or from the signal.
 * It does not depend on the 3D library, so the still picture can use it too.
 *
 * Axes: x to the person's left and right, y up, z to the front (towards the eyes).
 */

export type Vec = [number, number, number];

/** Repeatable pseudo-random numbers from 0 to 1, so that the picture is the same every time. */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Smooth noise from -1 to 1. Its zero lines wind like the furrows of a brain. */
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const u = ease(x - i);
  const v = ease(y - j);
  const w = ease(z - k);
  const plane = (dz: number) => mix(mix(hash(i, j, k + dz), hash(i + 1, j, k + dz), u), mix(hash(i, j + 1, k + dz), hash(i + 1, j + 1, k + dz), u), v);
  return mix(plane(0), plane(1), w);
}

/** 1 in the middle of a furrow, 0 on a ridge. */
function furrow(x: number, y: number, z: number): number {
  const wx = x + 0.16 * noise(x * 3 + 7, y * 3, z * 3);
  const wy = y + 0.16 * noise(x * 3, y * 3 + 19, z * 3);
  const wz = z + 0.16 * noise(x * 3, y * 3, z * 3 + 31);
  const n = noise(wx * 6.6, wy * 6.6, wz * 5.4) + 0.3 * noise(wx * 12, wy * 12, wz * 10.5);
  return 1 - step(0, 0.3, Math.abs(n));
}

/** Point on one half. `side` is -1 or 1, `a` runs around, `b` from top (0) to bottom (1). */
function halfPoint(side: number, a: number, b: number): { at: Vec; fold: number } {
  const dx = Math.sin(b * Math.PI) * Math.cos(a * 2 * Math.PI);
  const dy = Math.cos(b * Math.PI);
  const dz = Math.sin(b * Math.PI) * Math.sin(a * 2 * Math.PI);
  let x = dx * 0.6;
  let y = dy * 0.7;
  let z = dz;
  // Narrower at the front, flat where the halves meet and underneath.
  x *= 1 - 0.2 * Math.max(0, z) ** 2;
  if (x * side < 0) x *= 0.2;
  if (y < 0) y *= 0.62;
  y += 0.05 * Math.cos(z * 1.7) - 0.06 * Math.max(0, z - 0.4);
  // The temporal lobe, low on the outer side.
  const t = Math.exp(-((x - side * 0.42) ** 2 + (y + 0.34) ** 2 + (z - 0.22) ** 2) / 0.1);
  x += side * 0.07 * t;
  y -= 0.15 * t;
  z += 0.05 * t;
  const fold = furrow(x + side * 3, y, z);
  const depth = 1 - 0.075 * fold;
  return { at: [x * depth + side * 0.145, y * depth, z * depth], fold };
}

export interface BrainShape {
  positions: Float32Array;
  /** 1 in a furrow, 0 on a ridge, for each point. */
  folds: Float32Array;
  indices: Uint32Array;
}

/** Closed surface: both halves, the cerebellum and the stem. `detail` is the number of points around one half. */
export function brainShape(detail = 190): BrainShape {
  const positions: number[] = [];
  const folds: number[] = [];
  const indices: number[] = [];
  const patch = (around: number, down: number, pick: (a: number, b: number) => { at: Vec; fold: number }, flip: boolean) => {
    const first = positions.length / 3;
    for (let r = 0; r <= down; r++) {
      for (let c = 0; c <= around; c++) {
        const { at, fold } = pick(c / around, r / down);
        positions.push(...at);
        folds.push(fold);
      }
    }
    const wide = around + 1;
    for (let r = 0; r < down; r++) {
      for (let c = 0; c < around; c++) {
        const p = first + r * wide + c;
        const [q, s] = flip ? [p + wide, p + 1] : [p + 1, p + wide];
        indices.push(p, q, s, q, flip ? p + wide + 1 : p + wide + 1, s);
      }
    }
  };
  const down = Math.round(detail * 0.72);
  for (const side of [-1, 1]) patch(detail, down, (a, b) => halfPoint(side, a, b), false);
  const small = Math.round(detail * 0.5);
  patch(small, small, (a, b) => {
    const y = Math.cos(b * Math.PI);
    const x = Math.sin(b * Math.PI) * Math.cos(a * 2 * Math.PI);
    const z = Math.sin(b * Math.PI) * Math.sin(a * 2 * Math.PI);
    const fold = 1 - step(0.1, 0.7, Math.abs(Math.sin((y + 0.12 * Math.cos(x * 3)) * 17)));
    // Two bulges with a dent between them.
    const wide = 0.5 * (1 - 0.18 * Math.exp(-((x / 0.18) ** 2)));
    return { at: [x * 0.5 * (1 - 0.03 * fold), y * 0.25 * (1 - 0.04 * fold) - 0.52, z * wide * 0.66 * (1 - 0.03 * fold) - 0.62], fold };
  }, false);
  patch(20, 14, (a, b) => {
    const radius = mix(0.15, 0.085, b);
    return { at: [Math.cos(a * 2 * Math.PI) * radius, mix(-0.32, -1.08, b), Math.sin(a * 2 * Math.PI) * radius + mix(-0.18, -0.4, b)], fold: 0.25 };
  }, false);
  return { positions: Float32Array.from(positions), folds: Float32Array.from(folds), indices: Uint32Array.from(indices) };
}

export interface BrainNet {
  nodes: Vec[];
  /** Pairs of positions in `nodes`. */
  links: Array<[number, number]>;
}

/** Points on the ridges and connections between neighbours. Decoration, not anatomy. */
export function brainNet(count = 220): BrainNet {
  const random = seeded(11);
  const nodes: Vec[] = [];
  for (let tries = 0; nodes.length < count && tries < count * 40; tries++) {
    const side = nodes.length % 2 ? 1 : -1;
    const { at, fold } = halfPoint(side, random(), Math.acos(1 - 2 * random()) / Math.PI);
    if (fold > 0.05 || at[0] * side < 0.1) continue;
    if (nodes.some((n) => Math.hypot(n[0] - at[0], n[1] - at[1], n[2] - at[2]) < 0.085)) continue;
    nodes.push([at[0] * 1.015, at[1] * 1.015, at[2] * 1.015]);
  }
  const links: Array<[number, number]> = [];
  nodes.forEach((n, i) => {
    nodes
      .map((o, j) => [Math.hypot(o[0] - n[0], o[1] - n[1], o[2] - n[2]), j] as const)
      .filter(([d, j]) => j !== i && d < 0.34)
      .sort((a, b) => a[0] - b[0])
      .slice(0, 3)
      .forEach(([, j]) => {
        if (!links.some(([a, b]) => (a === j && b === i) || (a === i && b === j))) links.push([i, j]);
      });
  });
  return { nodes, links };
}

/** Where the two light paths begin. */
export const EYES: readonly Vec[] = [
  [-0.31, -0.2, 1.22],
  [0.31, -0.2, 1.22],
];

/** Corner points of the light paths from the eyes to the back, one for each channel and eye. */
export function lightPaths(): Array<{ channel: 'h' | 'v'; points: Vec[] }> {
  return EYES.flatMap(([x, y, z]) => {
    const side = Math.sign(x);
    return (['h', 'v'] as const).map((channel) => {
      const o = channel === 'h' ? 0.035 : -0.035;
      return {
        channel,
        points: [
          [x, y + o, z],
          [x * 0.6, y - 0.12 + o, 0.86],
          [side * (0.05 + o), -0.4 + o, 0.42],
          [side * 0.34, -0.24 + o * 2, 0],
          [side * 0.4, 0.02 + o * 3, -0.45],
          [side * 0.2, 0.06 + o * 2, -0.9],
        ] satisfies Vec[],
      };
    });
  });
}

/** Turns a point as the camera of the 3D picture sees it and drops the depth. */
export function flatten([x, y, z]: Vec, turn = 0.95, tilt = 0.22): Vec {
  const rx = x * Math.cos(turn) + z * Math.sin(turn);
  const rz = -x * Math.sin(turn) + z * Math.cos(turn);
  const ry = y * Math.cos(tilt) - rz * Math.sin(tilt);
  return [rx, ry, y * Math.sin(tilt) + rz * Math.cos(tilt)];
}
