import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  Group,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { BrainShape, EYES, brainNet, lightPaths, seeded } from './brain';
import { CYAN, Stage3d, StageOptions, VIOLET } from './Stage3d';

/** What the picture shows of the app. All of it is measured, nothing is made up here. */
export interface StageSignal {
  /** Filtered samples of the last two seconds, oldest first. */
  h: number[];
  v: number[];
  /** Detection limits, which are full brightness. */
  limitH: number;
  limitV: number;
}

export interface BrainSceneOptions extends StageOptions {
  shape: BrainShape;
  read: () => StageSignal;
}

const POINT_VERTEX = /* glsl */ `
  attribute float size;
  attribute float phase;
  attribute vec3 tint;
  uniform float time;
  uniform float scale;
  uniform float drift;
  varying vec3 vTint;
  varying float vGlow;
  void main() {
    vec3 p = position;
    p.y += drift * sin(time * 0.24 + phase * 6.283);
    p.x += drift * cos(time * 0.17 + phase * 9.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = size * scale / -mv.z;
    vTint = tint;
    vGlow = 0.55 + 0.45 * sin(time * 1.1 + phase * 6.283);
  }`;
const POINT_FRAGMENT = /* glsl */ `
  varying vec3 vTint;
  varying float vGlow;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.0, d);
    gl_FragColor = vec4(vTint * vGlow, a * a);
    #include <colorspace_fragment>
  }`;

const BRAIN_VERTEX = /* glsl */ `
  attribute float fold;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vAt;
  varying float vFold;
  void main() {
    vAt = position;
    vFold = fold;
    vNormal = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const BRAIN_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float pulse;
  uniform float side;
  uniform vec2 activity;
  uniform vec3 cyan;
  uniform vec3 violet;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vAt;
  varying float vFold;
  void main() {
    vec3 n = normalize(vNormal);
    float facing = abs(dot(n, vView));
    float rim = pow(1.0 - facing, 2.4);
    vec3 hue = mix(cyan, violet, smoothstep(-0.75, 0.85, -vAt.z + vAt.y * 0.5));
    float ridge = 1.0 - vFold;
    float light = 0.5 + 0.5 * dot(n, normalize(vec3(-0.45, 0.85, 0.5)));
    // Dark glass, lit from above, with light collecting on the ridges and at the edge.
    vec3 c = mix(vec3(0.003, 0.007, 0.022), vec3(0.016, 0.042, 0.14), light * light * ridge);
    c += hue * rim * (0.12 + 0.62 * ridge);
    c += hue * ridge * pow(light, 5.0) * 0.13;
    // A quiet band of light travels from front to back.
    float band = exp(-pow((vAt.z - 1.4 + mod(time * 0.32, 3.6)) * 7.0, 2.0));
    c += hue * band * (0.03 + 0.4 * vFold);
    // The two channels: brighter while the measured signal is away from rest.
    c += cyan * activity.x * 0.34 * vFold * smoothstep(0.2, 1.0, vAt.z + 0.6);
    c += violet * activity.y * 0.4 * vFold * smoothstep(-0.2, 0.9, vAt.y + 0.4);
    // One wave for a recognised movement, on the side of the look or on both.
    float reach = distance(vAt, vec3(side * 0.3, -0.1, 1.15));
    float front = exp(-pow((reach - pulse * 3.0) * 5.0, 2.0)) * (1.0 - pulse);
    float where = side == 0.0 ? 1.0 : smoothstep(-0.25, 0.35, vAt.x * side);
    c += mix(cyan, vec3(1.0), 0.35) * front * where * (0.35 + 0.9 * vFold);
    gl_FragColor = vec4(c, 0.96 * smoothstep(-1.1, -0.62, vAt.y));
    #include <colorspace_fragment>
  }`;

const LINK_VERTEX = /* glsl */ `
  attribute float along;
  attribute float phase;
  varying float vAlong;
  varying float vPhase;
  void main() {
    vAlong = along;
    vPhase = phase;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const LINK_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float energy;
  uniform vec3 cyan;
  uniform vec3 violet;
  varying float vAlong;
  varying float vPhase;
  void main() {
    // Each connection sends one light now and then.
    float t = fract(time * 0.16 + vPhase) * 3.0;
    float spark = exp(-pow((vAlong - t) * 6.0, 2.0));
    vec3 hue = mix(cyan, violet, fract(vPhase * 7.0));
    gl_FragColor = vec4(hue * (0.05 + spark * (0.7 + energy)), 1.0);
    #include <colorspace_fragment>
  }`;

/** A small screen that floats in the picture and shows one real channel. */
class ChannelPanel {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private canvas = document.createElement('canvas');
  private texture: CanvasTexture;

  constructor(private name: string, private color: string) {
    this.canvas.width = 384;
    this.canvas.height = 176;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.mesh = new Mesh(new PlaneGeometry(0.78, 0.357), new MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false }));
  }

  draw(values: number[], limit: number) {
    const c = this.canvas.getContext('2d')!;
    const { width: w, height: h } = this.canvas;
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(13, 24, 52, 0.72)';
    c.strokeStyle = 'rgba(130, 170, 255, 0.4)';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(2, 2, w - 4, h - 4, 18);
    c.fill();
    c.stroke();
    c.fillStyle = this.color;
    c.fillRect(20, 27, 16, 6);
    c.fillStyle = '#dbe7ff';
    c.font = '600 30px "Plus Jakarta Sans", sans-serif';
    c.fillText(this.name, 46, 40);
    const mid = 114;
    const y = (v: number) => mid - Math.max(-1.35, Math.min(1.35, v / limit)) * 38;
    c.strokeStyle = 'rgba(130, 170, 255, 0.22)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(20, mid);
    c.lineTo(w - 20, mid);
    c.stroke();
    if (values.length > 1) {
      c.beginPath();
      values.forEach((v, i) => c.lineTo(20 + (i / (values.length - 1)) * (w - 40), y(v)));
      c.strokeStyle = this.color;
      c.lineJoin = 'round';
      c.globalAlpha = 0.25;
      c.lineWidth = 9;
      c.stroke();
      c.globalAlpha = 1;
      c.lineWidth = 3;
      c.stroke();
    }
    this.texture.needsUpdate = true;
  }
}

export class BrainScene extends Stage3d {
  private model = new Group();
  private uniforms = {
    time: { value: 0 },
    pulse: { value: 1 },
    side: { value: 0 },
    activity: { value: new Vector2() },
    cyan: { value: CYAN },
    violet: { value: VIOLET },
    energy: { value: 0 },
    scale: { value: 1 },
  };
  /** The way of each light path in 240 steps, so that nothing is calculated for each picture. */
  private flows: Array<{ way: Vector3[]; channel: 'h' | 'v'; first: number }> = [];
  private flowPoints!: Points<BufferGeometry, ShaderMaterial>;
  private panels = { h: new ChannelPanel('Horizontal', '#2ad4f5'), v: new ChannelPanel('Vertical', '#b49bff') };
  private rings = new Group();
  private pointer = new Vector2();
  private look = new Vector2();
  private turn = 0;
  private spin = 0;
  private dragging: { x: number; id: number } | null = null;
  private lastPanel = 0;
  private started = performance.now();
  private target = new Vector2();
  private scratch = new Vector3();
  private read: () => StageSignal;
  private shape: BrainShape;

  constructor(o: BrainSceneOptions) {
    super(o);
    this.read = o.read;
    this.shape = o.shape;
    this.build();
    const { signal } = this.listeners;
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
      if (this.dragging?.id === e.pointerId) {
        this.spin += (e.clientX - this.dragging.x) * 0.007;
        this.dragging.x = e.clientX;
      }
    }, { signal, passive: true });
    o.canvas.addEventListener('pointerdown', (e) => (this.dragging = { x: e.clientX, id: e.pointerId }), { signal });
    for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => (this.dragging = null), { signal });
  }

  private build() {
    const u = this.uniforms;
    const shape = this.shape;
    const brain = new BufferGeometry();
    brain.setAttribute('position', new BufferAttribute(shape.positions, 3));
    brain.setAttribute('fold', new BufferAttribute(shape.folds, 1));
    brain.setIndex(new BufferAttribute(shape.indices, 1));
    brain.computeVertexNormals();
    this.model.add(new Mesh(brain, new ShaderMaterial({ uniforms: u, vertexShader: BRAIN_VERTEX, fragmentShader: BRAIN_FRAGMENT, transparent: true, side: 2 })));

    const random = seeded(5);
    const net = brainNet();
    const nodes = this.points(net.nodes.flat(), net.nodes.map(() => 0.035 + random() * 0.05), net.nodes.map(() => (random() < 0.6 ? CYAN : VIOLET)), 0);
    this.model.add(nodes);

    const ends: number[] = [];
    const along: number[] = [];
    const phase: number[] = [];
    for (const [a, b] of net.links) {
      const p = random();
      ends.push(...net.nodes[a], ...net.nodes[b]);
      along.push(0, 1);
      phase.push(p, p);
    }
    const links = new BufferGeometry();
    links.setAttribute('position', new BufferAttribute(Float32Array.from(ends), 3));
    links.setAttribute('along', new BufferAttribute(Float32Array.from(along), 1));
    links.setAttribute('phase', new BufferAttribute(Float32Array.from(phase), 1));
    this.model.add(new LineSegments(links, new ShaderMaterial({ uniforms: u, vertexShader: LINK_VERTEX, fragmentShader: LINK_FRAGMENT, transparent: true, blending: AdditiveBlending, depthWrite: false })));

    // Light paths from the eyes, with particles that run along them.
    const perPath = 26;
    lightPaths().forEach(({ channel, points }, i) => {
      const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
      this.flows.push({ way: curve.getPoints(240), channel, first: i * perPath });
      const tube = new TubeGeometry(curve, 60, 0.0055, 5);
      this.model.add(new Mesh(tube, new MeshBasicMaterial({ color: channel === 'h' ? CYAN : VIOLET, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false, depthTest: false })));
    });
    const total = this.flows.length * perPath;
    this.flowPoints = this.points(
      new Array(total * 3).fill(0),
      new Array(total).fill(0.07),
      Array.from({ length: total }, (_, i) => (this.flows[Math.floor(i / perPath)].channel === 'h' ? CYAN : VIOLET)),
      0
    );
    this.flowPoints.material.depthTest = false;
    this.flowPoints.frustumCulled = false;
    this.model.add(this.flowPoints);

    for (const eye of EYES) {
      for (const [radius, opacity] of [[0.1, 0.9], [0.145, 0.4]]) {
        const ring = new LineLoop(circle(radius, 48), new LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity }));
        ring.position.set(...eye);
        this.model.add(ring);
      }
    }
    this.scene.add(this.model);

    // The stand: rings and marks under the brain.
    for (const [radius, opacity] of [[1.12, 0.55], [1.3, 0.22], [1.72, 0.3]]) this.rings.add(new LineLoop(circle(radius, 128, true), new LineBasicMaterial({ color: 0x4f8dff, transparent: true, opacity })));
    const marks: number[] = [];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const r = i % 6 ? 1.66 : 1.56;
      marks.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(a) * 1.72, 0, Math.sin(a) * 1.72);
    }
    const ticks = new BufferGeometry();
    ticks.setAttribute('position', new BufferAttribute(Float32Array.from(marks), 3));
    this.rings.add(new LineSegments(ticks, new LineBasicMaterial({ color: 0x6aa5ff, transparent: true, opacity: 0.42 })));
    this.rings.position.y = -1.12;
    this.scene.add(this.rings);

    const dust: number[] = [];
    const sizes: number[] = [];
    const tints: Color[] = [];
    for (let i = 0; i < 420; i++) {
      dust.push((random() - 0.62) * 12, (random() - 0.5) * 5, (random() - 0.75) * 8);
      sizes.push(0.012 + random() * 0.032);
      tints.push(random() < 0.7 ? new Color(0x3f74d8) : VIOLET);
    }
    this.scene.add(this.points(dust, sizes, tints, 0.16));

    this.panels.h.mesh.position.set(1.34, 0.5, 0.6);
    this.panels.v.mesh.position.set(1.44, -0.66, 0.5);
    for (const { mesh } of Object.values(this.panels)) {
      mesh.rotation.y = -0.34;
      this.scene.add(mesh);
    }
  }

  private points(at: number[], sizes: number[], tints: Color[], drift: number): Points<BufferGeometry, ShaderMaterial> {
    const random = seeded(at.length);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3));
    g.setAttribute('size', new BufferAttribute(Float32Array.from(sizes), 1));
    g.setAttribute('phase', new BufferAttribute(Float32Array.from(sizes, () => random()), 1));
    g.setAttribute('tint', new BufferAttribute(Float32Array.from(tints.flatMap((t) => [t.r, t.g, t.b])), 3));
    return new Points(
      g,
      new ShaderMaterial({ uniforms: { ...this.uniforms, drift: { value: drift } }, vertexShader: POINT_VERTEX, fragmentShader: POINT_FRAGMENT, transparent: true, blending: AdditiveBlending, depthWrite: false })
    );
  }

  protected frameUp(w: number, h: number) {
    // The brain stands right of the text. On a phone it stands above it.
    const wide = w > 900;
    this.camera.position.set(0, 0.35, wide ? 6.9 : w > 560 ? 8.6 : 7.2);
    this.camera.lookAt(0, -0.05, 0);
    const [x, y] = wide ? [0.17, 0.17] : w > 560 ? [0.24, 0.24] : [0, 0.12];
    this.camera.setViewOffset(w, h, -w * x, h * y, w, h);
    this.panels.h.mesh.visible = this.panels.v.mesh.visible = wide;
    // Right edge of the picture, seen from the middle of the brain at the depth of the panels. They stay inside it in a narrow window.
    const edge = (Math.tan((this.camera.fov * Math.PI) / 360) * (this.camera.position.z - 0.6) * w * (1 - 2 * x)) / h;
    this.panels.h.mesh.position.x = Math.min(1.34, edge - 0.46);
    this.panels.v.mesh.position.x = Math.min(1.44, edge - 0.46);
    this.uniforms.scale.value = (this.pixelRatio * h) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
  }

  /** A movement was recognised: one wave from the eyes. */
  react(side: -1 | 0 | 1) {
    this.uniforms.side.value = side;
    this.uniforms.pulse.value = 0;
  }

  protected update(now: number, dt: number) {
    const u = this.uniforms;
    u.time.value += dt;
    u.pulse.value = Math.min(1, u.pulse.value + dt / 1.5);

    if (now - this.lastPanel > 80) {
      this.lastPanel = now;
      const s = this.read();
      // The largest value of the last 0.2 s against the detection limit.
      const recent = (list: number[], limit: number) => Math.min(1.2, list.slice(-Math.max(1, Math.round(list.length / 10))).reduce((m, x) => Math.max(m, Math.abs(x)), 0) / limit);
      this.target.set(recent(s.h, s.limitH), recent(s.v, s.limitV));
      if (this.panels.h.mesh.visible) {
        this.panels.h.draw(s.h, s.limitH);
        this.panels.v.draw(s.v, s.limitV);
      }
    }
    u.activity.value.lerp(this.target, 1 - Math.exp(-dt * 9));
    u.energy.value = u.activity.value.x + u.activity.value.y;

    // The camera follows the pointer a little and arrives from further away.
    const arrive = 1 - Math.pow(1 - Math.min(1, (now - this.started) / 1600), 3);
    this.look.lerp(this.pointer, 1 - Math.exp(-dt * 3));
    if (!this.dragging) this.spin *= Math.exp(-dt * 0.5);
    this.turn += dt * 0.13;
    this.model.rotation.set(0.14 + this.look.y * 0.08, 0.92 + Math.sin(this.turn) * 0.32 + this.look.x * 0.16 + this.spin + (1 - arrive) * 1.3, 0);
    this.model.position.y = Math.sin(u.time.value * 0.7) * 0.025;
    this.model.scale.setScalar(0.86 + 0.14 * arrive);
    this.rings.rotation.y = u.time.value * 0.06;
    this.panels.h.mesh.position.y = 0.5 + Math.sin(u.time.value * 0.8) * 0.03;
    this.panels.v.mesh.position.y = -0.66 + Math.sin(u.time.value * 0.8 + 1.4) * 0.03;

    const at = this.flowPoints.geometry.getAttribute('position') as BufferAttribute;
    const size = this.flowPoints.geometry.getAttribute('size') as BufferAttribute;
    const point = this.scratch;
    for (const { way, channel, first } of this.flows) {
      const strength = channel === 'h' ? u.activity.value.x : u.activity.value.y;
      for (let i = 0; i < 26; i++) {
        const t = ((i / 26 + u.time.value * 0.11) % 1) * 240;
        point.copy(way[Math.floor(t)]).lerp(way[Math.floor(t) + 1], t % 1);
        at.setXYZ(first + i, point.x, point.y, point.z);
        size.setX(first + i, 0.028 + 0.075 * strength);
      }
    }
    at.needsUpdate = size.needsUpdate = true;

  }
}

function circle(radius: number, parts: number, flat = false): BufferGeometry {
  const at: number[] = [];
  for (let i = 0; i < parts; i++) {
    const a = (i / parts) * Math.PI * 2;
    at.push(Math.cos(a) * radius, flat ? 0 : Math.sin(a) * radius, flat ? Math.sin(a) * radius : 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3));
  return g;
}
