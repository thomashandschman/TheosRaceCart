/**
 * On-screen debug overlay and crash trap.
 *
 * On a phone there is no console. A white screen with no visible error is
 * otherwise undiagnosable without a Mac attached, so both of these ship from
 * the first commit rather than being added when something breaks.
 */
import type { WebGLRenderer } from 'three';

type LineSource = () => string;

const sources: LineSource[] = [];
let el: HTMLElement | null = null;
let enabled = false;

// Rolling frame-time window for a stable fps read-out.
const SAMPLES = 60;
const frameMs = new Float32Array(SAMPLES);
let sampleIdx = 0;
let sampleCount = 0;
let sinceRefresh = 0;

let renderer: WebGLRenderer | null = null;
let lastCalls = 0;
let lastTriangles = 0;

export function initDebug(overlay: HTMLElement, startEnabled: boolean): void {
  el = overlay;
  setDebugEnabled(startEnabled);
}

export function attachRenderer(r: WebGLRenderer): void {
  renderer = r;
  // We read draw calls ourselves, so three must not clear them behind our back.
  r.info.autoReset = false;
}

export function setDebugEnabled(on: boolean): void {
  enabled = on;
  if (el) el.classList.toggle('hidden', !on);
}

export function toggleDebug(): boolean {
  setDebugEnabled(!enabled);
  return enabled;
}

export function isDebugEnabled(): boolean {
  return enabled;
}

/** Registers an extra line, e.g. car state from the race screen. */
export function addDebugLine(fn: LineSource): void {
  sources.push(fn);
}

export function clearDebugLines(): void {
  sources.length = 0;
}

/** Call once per rendered frame, after `renderer.render()`. */
export function tickDebug(dt: number): void {
  frameMs[sampleIdx] = dt * 1000;
  sampleIdx = (sampleIdx + 1) % SAMPLES;
  if (sampleCount < SAMPLES) sampleCount++;

  // Draw-call counters must be READ before they are reset, or the overlay
  // reports zero for everything.
  if (renderer) {
    lastCalls = renderer.info.render.calls;
    lastTriangles = renderer.info.render.triangles;
    renderer.info.reset();
  }

  if (!enabled || !el) return;

  // Refreshing text every frame is itself a cost; 5 Hz is plenty to read.
  sinceRefresh += dt;
  if (sinceRefresh < 0.2) return;
  sinceRefresh = 0;

  let total = 0;
  let worst = 0;
  for (let i = 0; i < sampleCount; i++) {
    const v = frameMs[i] ?? 0;
    total += v;
    if (v > worst) worst = v;
  }
  const avg = sampleCount ? total / sampleCount : 0;
  const fps = avg > 0 ? 1000 / avg : 0;

  const lines = [`${fps.toFixed(0)} fps   ${avg.toFixed(1)}ms  max ${worst.toFixed(1)}ms`];

  if (renderer) {
    const m = renderer.info.memory;
    lines.push(`calls ${lastCalls}  tris ${lastTriangles}`);
    lines.push(`geo ${m.geometries}  tex ${m.textures}  dpr ${renderer.getPixelRatio().toFixed(2)}`);
  }

  for (const fn of sources) {
    try {
      lines.push(fn());
    } catch {
      lines.push('<debug line failed>');
    }
  }

  el.textContent = lines.join('\n');
}

/** Rolling average frame time in ms, for the adaptive quality ladder. */
export function averageFrameMs(): number {
  if (sampleCount === 0) return 16.7;
  let total = 0;
  for (let i = 0; i < sampleCount; i++) total += frameMs[i] ?? 0;
  return total / sampleCount;
}

export function resetFrameSamples(): void {
  sampleIdx = 0;
  sampleCount = 0;
}

/* ------------------------------------------------------------- crash ----- */

export function installCrashTrap(target: HTMLElement): void {
  let shown = false;

  const show = (title: string, detail: string) => {
    // Only the first failure is useful; later ones are usually consequences.
    if (shown) return;
    shown = true;
    target.classList.remove('hidden');
    const h = document.createElement('h3');
    h.textContent = `⚠️ ${title}`;
    const pre = document.createElement('div');
    pre.textContent = detail;
    const hint = document.createElement('div');
    hint.style.marginTop = '12px';
    hint.style.opacity = '0.7';
    hint.textContent = 'Bitte diesen Text abfotografieren und Papa zeigen.';
    target.replaceChildren(h, pre, hint);
  };

  window.addEventListener('error', (e) => {
    const err = e.error as Error | undefined;
    show(e.message || 'Fehler', err?.stack ?? `${e.filename}:${e.lineno}:${e.colno}`);
  });

  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason as unknown;
    const detail =
      reason instanceof Error ? (reason.stack ?? reason.message) : String(reason ?? 'unknown');
    show('Unbehandelter Fehler', detail);
  });
}
