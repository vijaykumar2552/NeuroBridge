import { BufferGeometry, Color, Material, Mesh, PerspectiveCamera, Scene, Vector2, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Pace } from './pace';

export const GROUND = 0x101b30;
export const CYAN = new Color(0x2ad4f5);
export const VIOLET = new Color(0x9a78ff);

export interface StageOptions {
  canvas: HTMLCanvasElement;
  /** This computer is too slow for the picture, or the graphics memory was taken away. */
  onGiveUp: () => void;
  onReady: () => void;
}

/** What every 3D picture needs: size, glow, one loop that can stop, less work when slow, and a clean end. */
export abstract class Stage3d {
  protected renderer: WebGLRenderer;
  protected scene = new Scene();
  protected camera = new PerspectiveCamera(30, 1, 0.1, 60);
  protected listeners = new AbortController();
  protected size = { w: 0, h: 0 };
  private composer: EffectComposer | null = null;
  private pace: Pace;
  private frame = 0;
  private last = 0;
  private running = false;
  private shown = false;
  private disposed = false;

  constructor(private o: StageOptions, private glow = 0.5) {
    // Asked for here, because Three.js writes an error into the console when the browser refuses. The still picture is enough then.
    const context = o.canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'default' });
    if (!context) throw new Error('The browser gives no 3D graphics.');
    this.renderer = new WebGLRenderer({ canvas: o.canvas, context });
    this.scene.background = new Color(GROUND);
    // Asking for errors would make the page wait for the graphics chip.
    this.renderer.debug.checkShaderErrors = false;
    this.pace = new Pace((level) => {
      // Less work for the graphics chip, step by step, until the still picture takes over.
      if (level === 1) {
        this.endGlow();
        this.resize(this.size.w, this.size.h);
      } else if (level >= 3) o.onGiveUp();
    });
    o.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (!this.disposed) o.onGiveUp();
    }, { signal: this.listeners.signal });
  }

  /** Lets the graphics chip prepare its programs beside the page. Call it once, before the first picture. */
  async prepare(): Promise<void> {
    await this.renderer.compileAsync(this.scene, this.camera);
  }

  /** Moves everything. `dt` is in seconds and 0 for a picture that stands still. */
  protected abstract update(now: number, dt: number): void;
  /** Places the camera after the size has changed. */
  protected abstract frameUp(w: number, h: number): void;

  protected get pixelRatio(): number {
    return this.renderer.getPixelRatio();
  }

  resize(w: number, h: number): void {
    if (w < 2 || h < 2 || this.disposed) return;
    this.size = { w, h };
    const simple = this.pace.level > 0;
    this.renderer.setPixelRatio(simple ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.frameUp(w, h);
    this.camera.updateProjectionMatrix();
    if (!simple) {
      if (!this.composer) {
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.composer.addPass(new UnrealBloomPass(new Vector2(w / 2, h / 2), this.glow, 0.6, 0.35));
        this.composer.addPass(new OutputPass());
      }
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
    if (!this.running) this.draw(performance.now());
  }

  setRunning(on: boolean): void {
    if (on === this.running || this.disposed) return;
    this.running = on;
    cancelAnimationFrame(this.frame);
    if (!on) return;
    this.last = 0;
    this.pace.pause();
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      // At most about 60 pictures a second, also on faster screens; 30 on slow computers.
      if (now - this.last < (this.pace.level >= 2 ? 30 : 14)) return;
      const from = performance.now();
      this.draw(now);
      this.pace.frame(now, performance.now() - from);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private draw(now: number): void {
    if (this.disposed || this.size.w < 2) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    this.update(now, dt);
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    if (!this.shown) {
      this.shown = true;
      this.o.onReady();
    }
  }

  private endGlow(): void {
    this.composer?.passes.forEach((p) => p.dispose());
    this.composer?.dispose();
    this.composer = null;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.listeners.abort();
    this.scene.traverse((e) => {
      const { geometry, material } = e as Partial<Mesh<BufferGeometry, Material & { map?: { dispose(): void } }>>;
      geometry?.dispose();
      material?.map?.dispose();
      material?.dispose();
    });
    this.endGlow();
    this.renderer.dispose();
    // Browsers allow only a few pictures of this kind at a time, so this one is given back at once.
    this.renderer.forceContextLoss();
  }
}
