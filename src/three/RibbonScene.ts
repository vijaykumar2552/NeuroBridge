import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, LineBasicMaterial, LineSegments, Mesh, ShaderMaterial } from 'three';
import { CYAN, Stage3d, StageOptions, VIOLET } from './Stage3d';

/** Points along each ribbon. */
export const PARTS = 480;
const DEPTH = 7;
const HEIGHT = 0.85;
const WIDTH = 0.78;

export interface RibbonSignal {
  samples: ReadonlyArray<{ timeMs: number; h: number; v: number }>;
  windowMs: number;
  showH: boolean;
  showV: boolean;
  /** Detection limits from the resting level: right, left, blink. */
  limits: [number, number, number] | null;
}

/**
 * Puts samples into equal steps of time, newest first. Each step is the average of its samples;
 * a step without one is NaN, which is shown as a gap. The steps are much shorter than a blink.
 */
export function inSteps(samples: RibbonSignal['samples'], key: 'h' | 'v', windowMs: number, parts: number, out: Float32Array): number {
  out.fill(NaN);
  const width = windowMs / parts;
  const newest = Math.floor((samples[samples.length - 1]?.timeMs ?? 0) / width);
  let at = -1;
  let count = 0;
  for (const s of samples) {
    const k = newest - Math.floor(s.timeMs / width);
    if (k < 0 || k >= parts) continue;
    if (k !== at) count = 0;
    at = k;
    count++;
    out[k] = count === 1 ? s[key] : out[k] + (s[key] - out[k]) / count;
  }
  return newest;
}

const VERTEX = /* glsl */ `
  attribute float side;
  attribute float value;
  attribute float shown;
  uniform float depth;
  varying float vSide;
  varying float vValue;
  varying float vShown;
  varying float vAway;
  void main() {
    vSide = side;
    vValue = value;
    vShown = shown;
    vAway = -position.z / depth;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const FRAGMENT = /* glsl */ `
  uniform vec3 hue;
  varying float vSide;
  varying float vValue;
  varying float vShown;
  varying float vAway;
  void main() {
    if (vShown < 0.99) discard;
    float edge = smoothstep(0.8, 1.0, abs(vSide));
    float strength = min(1.0, abs(vValue) * 1.3);
    vec3 c = hue * (0.05 + 0.32 * strength * strength + edge * 0.8);
    c = mix(c, vec3(1.0), 0.25 * strength * edge);
    // The oldest part fades out, the newest edge is bright.
    float fade = 1.0 - smoothstep(0.55, 1.0, vAway);
    c += hue * exp(-vAway * 90.0);
    gl_FragColor = vec4(c, fade * (0.35 + 0.65 * max(edge, strength)));
    #include <colorspace_fragment>
  }`;

/** The last seconds of both channels as two ribbons that run away from the viewer. */
export class RibbonScene extends Stage3d {
  private ribbons = (['h', 'v'] as const).map((key, i) => ({ key, x: i ? 0.98 : -0.98, ...ribbon(key === 'h' ? CYAN : VIOLET), values: new Float32Array(PARTS) }));
  private seconds = lines(16, 0x4f7de0, 0.5);
  private limits = lines(3, 0xf7c65c, 0.6);
  private scale = 200;
  private sway = 0;
  private tilt = { x: 0, y: 0, atX: 0, atY: 0 };

  constructor(o: StageOptions & { read: () => RibbonSignal }) {
    super(o, 0.36);
    this.read = o.read;
    const floor: number[] = [];
    for (let i = -8; i <= 8; i++) floor.push(i * 0.4, -HEIGHT - 0.12, 0, i * 0.4, -HEIGHT - 0.12, -DEPTH);
    this.scene.add(new LineSegments(geometry(floor), new LineBasicMaterial({ color: 0x24406f, transparent: true, opacity: 0.5 })));
    this.scene.add(new LineSegments(geometry([-0.98, 0, 0, -0.98, 0, -DEPTH, 0.98, 0, 0, 0.98, 0, -DEPTH]), new LineBasicMaterial({ color: 0x5b78b8, transparent: true, opacity: 0.5 })));
    this.scene.add(this.seconds, this.limits, ...this.ribbons.map((r) => r.mesh));
    o.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.tilt.x = e.offsetX / this.size.w - 0.5;
      this.tilt.y = e.offsetY / this.size.h - 0.5;
    }, { signal: this.listeners.signal, passive: true });
  }
  private read: () => RibbonSignal;

  protected frameUp(w: number, h: number) {
    this.camera.fov = w / h > 1.4 ? 34 : 46;
  }

  protected update(_now: number, dt: number) {
    const s = this.read();
    let peak = 60;
    for (const l of s.limits ?? []) peak = Math.max(peak, Math.abs(l));
    for (const p of s.samples) peak = Math.max(peak, s.showH ? Math.abs(p.h) : 0, s.showV ? Math.abs(p.v) : 0);
    this.scale = peak * 1.1 > this.scale ? peak * 1.1 : this.scale + (peak * 1.1 - this.scale) * Math.min(1, dt * 1.5);

    for (const r of this.ribbons) {
      r.mesh.visible = r.key === 'h' ? s.showH : s.showV;
      if (!r.mesh.visible) continue;
      inSteps(s.samples, r.key, s.windowMs, PARTS, r.values);
      const at = r.mesh.geometry.getAttribute('position') as BufferAttribute;
      const value = r.mesh.geometry.getAttribute('value') as BufferAttribute;
      const shown = r.mesh.geometry.getAttribute('shown') as BufferAttribute;
      for (let i = 0; i < PARTS; i++) {
        const raw = r.values[i];
        const there = Number.isNaN(raw) ? 0 : 1;
        const y = there ? raw / this.scale : 0;
        const z = (-i / (PARTS - 1)) * DEPTH;
        for (const [k, side] of [[2 * i, -1], [2 * i + 1, 1]]) {
          at.setXYZ(k, r.x + side * WIDTH, y * HEIGHT, z);
          value.setX(k, y);
          shown.setX(k, there);
        }
      }
      at.needsUpdate = value.needsUpdate = shown.needsUpdate = true;
    }

    // One line for every full second of the signal's own clock. They travel with the signal.
    const now = s.samples[s.samples.length - 1]?.timeMs ?? 0;
    const marks = this.seconds.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < 16; i++) {
      const ago = now - (Math.floor(now / 1000) - i) * 1000;
      const z = ago <= s.windowMs ? (-ago / s.windowMs) * DEPTH : 999;
      marks.setXYZ(2 * i, -3.2, -HEIGHT - 0.12, z);
      marks.setXYZ(2 * i + 1, 3.2, -HEIGHT - 0.12, z);
    }
    marks.needsUpdate = true;
    this.limits.visible = s.limits !== null;
    if (s.limits) {
      const l = this.limits.geometry.getAttribute('position') as BufferAttribute;
      s.limits.forEach((limit, i) => {
        const x = i < 2 ? -0.98 : 0.98;
        l.setXYZ(2 * i, x + WIDTH, (limit / this.scale) * HEIGHT, 0);
        l.setXYZ(2 * i + 1, x + WIDTH, (limit / this.scale) * HEIGHT, -DEPTH);
      });
      l.needsUpdate = true;
    }

    this.sway += dt * 0.22;
    const near = 1 - Math.exp(-dt * 4);
    this.tilt.atX += (this.tilt.x - this.tilt.atX) * near;
    this.tilt.atY += (this.tilt.y - this.tilt.atY) * near;
    this.camera.position.set(Math.sin(this.sway) * 0.35 + this.tilt.atX * 1.6, 1.5 - this.tilt.atY * 1.1, 2.7);
    this.camera.lookAt(0, -0.15, -1.6);
  }
}

function geometry(at: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3));
  return g;
}

function lines(count: number, color: number, opacity: number) {
  const l = new LineSegments(geometry(new Array(count * 6).fill(0)), new LineBasicMaterial({ color, transparent: true, opacity }));
  l.frustumCulled = false;
  return l;
}

function ribbon(hue: Color) {
  const g = geometry(new Array(PARTS * 6).fill(0));
  const side = new Float32Array(PARTS * 2).map((_, i) => (i % 2 ? 1 : -1));
  g.setAttribute('side', new BufferAttribute(side, 1));
  g.setAttribute('value', new BufferAttribute(new Float32Array(PARTS * 2), 1));
  g.setAttribute('shown', new BufferAttribute(new Float32Array(PARTS * 2), 1));
  for (const name of ['position', 'value', 'shown']) (g.getAttribute(name) as BufferAttribute).setUsage(DynamicDrawUsage);
  const index: number[] = [];
  for (let i = 0; i < PARTS - 1; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  g.setIndex(index);
  const mesh = new Mesh(
    g,
    new ShaderMaterial({ uniforms: { hue: { value: hue }, depth: { value: DEPTH } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, side: DoubleSide, depthWrite: false, blending: AdditiveBlending })
  );
  mesh.frustumCulled = false;
  return { mesh };
}
