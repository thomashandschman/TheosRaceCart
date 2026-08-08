/**
 * WebGL renderer setup, resize handling and context-loss recovery.
 *
 * Every option here is a decision, not a default — see the comments. The
 * performance budget is won at construction time, not retrofitted later.
 */
import { PerspectiveCamera, WebGLRenderer } from 'three';
import { attachRenderer } from '../core/debug';

export interface RendererBundle {
  renderer: WebGLRenderer;
  camera: PerspectiveCamera;
  /** Re-reads the viewport and resizes. Safe to call often. */
  resize(): void;
  setPixelRatioCap(cap: number): void;
  pixelRatioCap(): number;
  onContextLost(cb: () => void): void;
  onContextRestored(cb: () => void): void;
  isContextLost(): boolean;
}

export function createRenderer(canvas: HTMLCanvasElement, dprCap: number): RendererBundle {
  const renderer = new WebGLRenderer({
    canvas,
    // OFF. At dpr 2 on a ~460 ppi screen MSAA is invisible and costs 15-25%
    // fill rate. We buy edge quality with pixel ratio instead.
    antialias: false,
    // Opaque canvas: no per-frame compositing blend.
    alpha: false,
    stencil: false,
    depth: true,
    powerPreference: 'high-performance',
    // Never refuse to run on the kid's phone.
    failIfMajorPerformanceCaveat: false,
    preserveDrawingBuffer: false,
  });

  // No shadow maps, ever. Car shadows are a blob quad positioned by the ground
  // ray we already cast — and it reads better because it stays visible mid-jump.
  renderer.shadowMap.enabled = false;
  attachRenderer(renderer);

  // Far plane has to swallow the whole backdrop disc (700 m, camera-relative),
  // or the horizon gets sliced off. Near moves out to 0.5 to buy back some of
  // the depth precision that costs — nothing is ever drawn closer than the
  // player's own car, which the chase camera keeps metres away.
  const camera = new PerspectiveCamera(62, 1, 0.5, 900);

  let cap = dprCap;
  let contextLost = false;
  const lostCbs: (() => void)[] = [];
  const restoredCbs: (() => void)[] = [];

  const resize = () => {
    // visualViewport is the honest size on iOS; innerWidth lies while the URL
    // bar animates.
    const vv = window.visualViewport;
    const w = Math.max(1, Math.round(vv?.width ?? window.innerWidth));
    const h = Math.max(1, Math.round(vv?.height ?? window.innerHeight));

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    // `false`: CSS sizes the canvas, we only set the drawing buffer.
    renderer.setSize(w, h, false);

    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  resize();

  // iOS reports stale dimensions for a frame or two after orientationchange.
  // Sizing the renderer from those gives a permanently wrong aspect ratio.
  let resizeTimer = 0;
  const scheduleResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resize, 150);
  };

  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', scheduleResize);
  window.visualViewport?.addEventListener('resize', scheduleResize);

  // Context loss is real on iOS: backgrounding, memory pressure, too many tabs.
  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault(); // without this the context is never restored
      contextLost = true;
      for (const cb of lostCbs) cb();
    },
    false,
  );

  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      contextLost = false;
      resize();
      for (const cb of restoredCbs) cb();
    },
    false,
  );

  return {
    renderer,
    camera,
    resize,
    setPixelRatioCap(next) {
      if (next === cap) return;
      cap = next;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    },
    pixelRatioCap: () => cap,
    onContextLost: (cb) => lostCbs.push(cb),
    onContextRestored: (cb) => restoredCbs.push(cb),
    isContextLost: () => contextLost,
  };
}
