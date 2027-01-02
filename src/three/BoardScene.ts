import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Path,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { Stage3d, StageOptions } from './Stage3d';

export interface BoardLook {
  /** 0: only an outline, because no device is known to be there. 1: solid. */
  solid: number;
  /** Colour of the lamp and of the USB plug. */
  tone: string;
  /** Windows is being watched for a new device. */
  searching: boolean;
  /** Readable samples arrive. Only then does anything move along the lines. */
  flowing: boolean;
  /** Colour of every input that the board has reported. Empty while it has not. */
  inputs: string[];
}
export type Anchor = 'usb' | 'chip' | 'inputs';

const L = 3.5;
const W = 2.1;
const T = 0.07;
const PLACES = 6;
const DOTS = 4;

const inputZ = (i: number, count: number) => (i - (count - 1) / 2) * Math.min(0.3, 1.7 / count);

/** A circuit board as an illustration: chip, plug, inputs and the lines between them. Not the exact layout of the NPG Lite. */
export class BoardScene extends Stage3d {
  private board = new Group();
  private solids: MeshStandardMaterial[] = [];
  private outline: LineBasicMaterial;
  private lamp: MeshBasicMaterial;
  private plug: LineBasicMaterial;
  private scan: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private inputs: Array<{ curve: CatmullRomCurve3; line: Mesh<TubeGeometry, MeshBasicMaterial>; pad: Mesh<BoxGeometry, MeshBasicMaterial> }> = [];
  private dots: InstancedMesh<SphereGeometry, MeshBasicMaterial>;
  private helper = new Object3D();
  private solid = 0;
  private flow = 0;
  private time = 0;
  private tilt = { x: 0, y: 0, atX: 0, atY: 0 };
  /** Height the camera looks at. More of it moves the board down. */
  private lift = 0.14;
  private anchors: Record<Anchor, Vector3> = { usb: new Vector3(-L / 2, 0.15, 0), chip: new Vector3(-0.45, 0.2, -0.3), inputs: new Vector3(L / 2 - 0.15, 0.2, -0.55) };
  private read: () => BoardLook;
  private onPlace: (place: Record<Anchor, [number, number]>) => void;

  constructor(o: StageOptions & { read: () => BoardLook; onPlace: (place: Record<Anchor, [number, number]>) => void }) {
    super(o, 0.32);
    this.read = o.read;
    this.onPlace = o.onPlace;
    this.scene.add(new HemisphereLight(0x9db8ee, 0x070d22, 1.05));
    const key = new DirectionalLight(0xffffff, 1.9);
    key.position.set(-2, 4, 3);
    const rim = new DirectionalLight(0x5b8cff, 2.2);
    rim.position.set(3, 1.5, -4);
    this.scene.add(key, rim, this.board);

    this.outline = new LineBasicMaterial({ color: 0x5b93ff, transparent: true, opacity: 0.8 });
    const outline = shape(L, W, 0.16);
    for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) outline.holes.push(new Path().absarc(x * (L / 2 - 0.17), z * (W / 2 - 0.17), 0.065, 0, Math.PI * 2, true));
    const slab = new ExtrudeGeometry(outline, { depth: T, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2);
    this.part(slab, 0x0a2250, { roughness: 0.6, edge: 28 });

    // Metal cover of the radio chip, with a printed antenna beside it.
    this.box(0.86, 0.1, 0.74, -0.45, -0.3, 0x8c9bb8, { metalness: 0.55, roughness: 0.34 });
    this.box(0.26, 0.025, 0.74, 0.12, -0.3, 0x1b2f57);
    const antenna: number[] = [];
    for (let i = 0; i < 6; i++) {
      const z = -0.6 + i * 0.11;
      antenna.push(0.04, T + 0.03, z, 0.2, T + 0.03, z, i % 2 ? 0.04 : 0.2, T + 0.03, z, i % 2 ? 0.04 : 0.2, T + 0.03, z + 0.11);
    }
    this.board.add(new LineSegments(points(antenna), new LineBasicMaterial({ color: 0xe0b25a, transparent: true, opacity: 0.8 })));
    this.box(0.42, 0.16, 0.42, -L / 2 + 0.13, 0, 0xc3cee0, { metalness: 0.4, roughness: 0.3 });
    this.plug = new LineBasicMaterial({ color: 0x5b93ff, transparent: true });
    const mouth = new LineSegments(new EdgesGeometry(new BoxGeometry(0.44, 0.18, 0.44)), this.plug);
    mouth.position.set(-L / 2 + 0.13, T + 0.08, 0);
    this.board.add(mouth);
    for (const z of [-0.62, 0, 0.62]) this.box(0.3, 0.07, 0.3, 0.82, z, 0x0a1020, { roughness: 0.4 });
    for (const z of [0.5, 0.78]) {
      this.box(0.2, 0.05, 0.16, -1.1, z, 0xb9c4d8, { metalness: 0.3 });
      this.box(0.09, 0.05, 0.09, -1.1, z, 0x0b1226, {}, 0.05);
    }
    this.box(0.3, 0.17, 0.24, -0.3, 0.8, 0xe9edf5, { roughness: 0.7 });
    this.lamp = new MeshBasicMaterial({ color: 0x5b93ff });
    const lamp = new Mesh(new BoxGeometry(0.09, 0.045, 0.09), this.lamp);
    lamp.position.set(-1.1, T + 0.022, 0.24);
    this.board.add(lamp);

    // Small parts. Their places are fixed, not random at every start.
    const small = this.metal(0x8a97b0, {});
    const parts = new InstancedMesh(new BoxGeometry(0.07, 0.035, 0.04), small, 34);
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 34; i++) {
      this.helper.position.set(0.42 + (i % 2) * 0.75 + next() * 0.12, T + 0.018, -0.88 + (i / 34) * 1.76);
      this.helper.rotation.set(0, next() > 0.5 ? Math.PI / 2 : 0, 0);
      this.helper.updateMatrix();
      parts.setMatrixAt(i, this.helper.matrix);
    }
    this.helper.rotation.set(0, 0, 0);
    this.board.add(parts);

    for (let i = 0; i < PLACES; i++) {
      const pad = new Mesh(new BoxGeometry(0.22, 0.07, 0.13), new MeshBasicMaterial({ color: 0x5b93ff, transparent: true }));
      pad.position.y = T + 0.035;
      const line = new Mesh(new TubeGeometry(), new MeshBasicMaterial({ color: 0x5b93ff, transparent: true }));
      this.inputs.push({ curve: new CatmullRomCurve3(), line, pad });
      this.board.add(pad, line);
    }
    this.dots = new InstancedMesh(new SphereGeometry(0.036, 10, 8), new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false }), PLACES * DOTS);
    this.dots.frustumCulled = false;
    this.board.add(this.dots);
    this.wire(PLACES);

    this.scan = new Mesh(new PlaneGeometry(0.9, W + 0.5), new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
    // Bright at its leading edge and nothing at the other.
    this.scan.geometry.setAttribute('color', new BufferAttribute(new Float32Array([0, 0, 0, 0.16, 0.83, 0.96, 0, 0, 0, 0.16, 0.83, 0.96]), 3));
    this.scan.geometry.translate(-0.45, 0, 0);
    this.scan.rotation.x = -Math.PI / 2;
    this.scan.position.y = T + 0.24;
    this.board.add(this.scan);

    const floor: number[] = [];
    for (let i = -14; i <= 14; i++) floor.push(i * 0.4, -0.5, -4, i * 0.4, -0.5, 4, -5.6, -0.5, i * 0.29, 5.6, -0.5, i * 0.29);
    this.scene.add(new LineSegments(points(floor), new LineBasicMaterial({ color: 0x1c3260, transparent: true, opacity: 0.5 })));

    this.solid = this.read().solid;
    o.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.tilt.x = e.offsetX / this.size.w - 0.5;
      this.tilt.y = e.offsetY / this.size.h - 0.5;
    }, { signal: this.listeners.signal, passive: true });
    o.canvas.addEventListener('pointerleave', () => (this.tilt.x = this.tilt.y = 0), { signal: this.listeners.signal });
  }

  private metal(color: number, look: { metalness?: number; roughness?: number }) {
    const m = new MeshStandardMaterial({ color, metalness: 0.1, roughness: 0.6, ...look, transparent: true });
    this.solids.push(m);
    return m;
  }
  private part(g: BufferGeometry, color: number, { edge = 20, ...look }: { metalness?: number; roughness?: number; edge?: number }): Mesh {
    const mesh = new Mesh(g, this.metal(color, look));
    mesh.add(new LineSegments(new EdgesGeometry(g, edge), this.outline));
    this.board.add(mesh);
    return mesh;
  }
  private box(x: number, y: number, z: number, atX: number, atZ: number, color: number, look: { metalness?: number; roughness?: number } = {}, above = 0): void {
    this.part(new BoxGeometry(x, y, z), color, look).position.set(atX, T + above + y / 2, atZ);
  }

  private wired = 0;
  /** Lines from each input over its amplifier to the chip and on to the plug. */
  private wire(count: number): void {
    if (count === this.wired) return;
    this.wired = count;
    this.inputs.forEach((input, i) => {
      const on = i < count;
      input.pad.visible = input.line.visible = on;
      if (!on) return;
      const z = inputZ(i, count);
      input.pad.position.setZ(z).setX(L / 2 - 0.16);
      const amp = [-0.62, 0, 0.62][Math.min(2, Math.floor((i * 3) / count))] + (i % 2 ? 0.07 : -0.07) * (count > 3 ? 1 : 0);
      const lane = (i - (count - 1) / 2) * 0.05;
      const y = T + 0.012;
      input.curve = new CatmullRomCurve3([[L / 2 - 0.24, z], [1.2, z], [1.02, amp], [0.62, amp], [0.4, -0.3 + lane * 2], [0, -0.3 + lane * 2], [-0.8, -0.3 + lane * 2], [-1.1, lane], [-L / 2 + 0.3, lane]].map(([a, b]) => new Vector3(a, y, b)), false, 'catmullrom', 0.12);
      input.line.geometry.dispose();
      input.line.geometry = new TubeGeometry(input.curve, 90, 0.009, 5);
    });
  }

  protected frameUp(w: number, h: number) {
    // The whole board stays in the picture, however narrow it is.
    // On a narrow stage the three labels take a third of the height, so the board stands lower.
    this.lift = w < 480 ? 0.5 : 0.14;
    this.camera.fov = Math.min(62, Math.max(21, (2 * Math.atan(Math.tan((22 * Math.PI) / 180) * (h / w) * 1.08) * 180) / Math.PI));
  }

  protected update(_now: number, dt: number) {
    const look = this.read();
    const near = dt ? 1 - Math.exp(-dt * 5) : 1;
    this.time += dt;
    this.solid += (look.solid - this.solid) * near;
    this.flow += ((look.flowing ? 1 : 0) - this.flow) * near;
    this.wire(look.inputs.length || PLACES);

    for (const m of this.solids) {
      m.opacity = 0.05 + 0.95 * this.solid;
      m.depthWrite = this.solid > 0.6;
    }
    this.outline.opacity = 0.75 - 0.5 * this.solid;
    this.lamp.color.set(look.tone);
    this.plug.color.set(look.tone);
    this.inputs.forEach(({ line, pad }, i) => {
      const own = look.inputs[i];
      line.material.color.set(own ?? '#5b93ff');
      line.material.opacity = own ? 0.32 + 0.4 * this.flow : 0.16 + 0.12 * this.solid;
      pad.material.color.set(own ?? '#5b93ff');
      pad.material.opacity = own ? 0.95 : 0.22;
    });

    // Light runs from the inputs to the plug while samples arrive, and only then.
    this.dots.visible = this.flow > 0.02;
    if (this.dots.visible) {
      const color = new Color();
      for (let i = 0; i < PLACES * DOTS; i++) {
        const n = Math.floor(i / DOTS);
        const own = look.inputs[n];
        const at = (this.time * 0.34 + (i % DOTS) / DOTS + n * 0.13) % 1;
        if (own) this.inputs[n].curve.getPoint(at, this.helper.position);
        this.helper.scale.setScalar(own ? this.flow * (0.55 + 0.45 * Math.sin(Math.PI * at)) : 0);
        this.helper.updateMatrix();
        this.dots.setMatrixAt(i, this.helper.matrix);
        this.dots.setColorAt(i, color.set(own ?? '#000000'));
      }
      this.helper.scale.setScalar(1);
      this.dots.instanceMatrix.needsUpdate = true;
      if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;
    }
    this.scan.material.opacity += ((look.searching ? 0.4 : 0) - this.scan.material.opacity) * near;
    this.scan.position.x = -Math.cos(this.time * 0.7) * (L / 2 + 0.1);
    this.scan.scale.x = Math.sin(this.time * 0.7) >= 0 ? 1 : -1;

    this.tilt.atX += (this.tilt.x - this.tilt.atX) * near;
    this.tilt.atY += (this.tilt.y - this.tilt.atY) * near;
    this.board.rotation.y = -0.24 + Math.sin(this.time * 0.25) * 0.09 + this.tilt.atX * 0.4;
    this.camera.position.set(0, 3.3 - this.tilt.atY * 1.2, 5.4);
    this.camera.lookAt(0, this.lift, 0);
    this.camera.updateMatrixWorld();
    this.board.updateMatrixWorld();
    const place = {} as Record<Anchor, [number, number]>;
    for (const name of Object.keys(this.anchors) as Anchor[]) {
      const p = this.anchors[name].clone().applyMatrix4(this.board.matrixWorld).project(this.camera);
      place[name] = [((p.x + 1) / 2) * this.size.w, ((1 - p.y) / 2) * this.size.h];
    }
    this.onPlace(place);
  }
}

function shape(l: number, w: number, r: number): Shape {
  const s = new Shape();
  const [x, y] = [l / 2, w / 2];
  s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}
function points(at: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3));
  return g;
}
