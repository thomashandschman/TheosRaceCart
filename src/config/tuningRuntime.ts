/**
 * Layered tuning resolution:
 *
 *   DEFAULT_TUNING  <-  public/tuning.json  <-  DIFFICULTY[level]  <-  localStorage
 *
 * `public/tuning.json` is fetched at runtime and excluded from the service
 * worker precache, so a committed tuning change reaches every installed app
 * WITHOUT a rebuild and without a service-worker update cycle. That is what
 * makes the no-build iteration loop for the game director possible: it is a
 * data problem, not a bundler problem.
 */
import { DEFAULT_TUNING, resetTuning, T, type Tuning, type TuningPatch } from './tuning';

const STORAGE_KEY = 'megaracers.tuning.v1';
const PRESETS_KEY = 'megaracers.presets.v1';

/** The patch loaded from public/tuning.json, kept so layers can be re-applied. */
let filePatch: TuningPatch | null = null;

/** Recursively merges a partial patch into a target, in place. */
export function mergePatch(target: Record<string, unknown>, patch: unknown): void {
  if (!patch || typeof patch !== 'object') return;
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    const current = target[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (current && typeof current === 'object') {
        mergePatch(current as Record<string, unknown>, value);
      }
    } else if (typeof value === typeof current && current !== undefined) {
      target[key] = value;
    }
  }
}

export function applyPatch(patch: TuningPatch | null | undefined): void {
  if (!patch) return;
  mergePatch(T as unknown as Record<string, unknown>, patch);
}

/** Diff of the live tuning against the defaults — what the dev panel exports. */
export function currentOverrides(): TuningPatch {
  const diff = (base: Record<string, unknown>, live: Record<string, unknown>) => {
    const out: Record<string, unknown> = {};
    for (const [key, baseVal] of Object.entries(base)) {
      const liveVal = live[key];
      if (baseVal && typeof baseVal === 'object') {
        const sub = diff(baseVal as Record<string, unknown>, (liveVal ?? {}) as Record<string, unknown>);
        if (Object.keys(sub).length > 0) out[key] = sub;
      } else if (liveVal !== baseVal) {
        out[key] = liveVal;
      }
    }
    return out;
  };

  return diff(
    DEFAULT_TUNING as unknown as Record<string, unknown>,
    T as unknown as Record<string, unknown>,
  ) as TuningPatch;
}

/* --------------------------------------------------------- persistence --- */

export function saveOverrides(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentOverrides()));
  } catch {
    // Private mode / quota. Losing tuning is annoying, not fatal.
  }
}

export function loadStoredOverrides(): TuningPatch | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as TuningPatch) : null;
  } catch {
    return null;
  }
}

export function clearStoredOverrides(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/* -------------------------------------------------------------- presets --- */

export interface PresetMap {
  [name: string]: TuningPatch;
}

export function loadPresets(): PresetMap {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    return raw ? (JSON.parse(raw) as PresetMap) : {};
  } catch {
    return {};
  }
}

export function savePreset(name: string): void {
  const presets = loadPresets();
  presets[name] = currentOverrides();
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch {
    /* ignore */
  }
}

export function deletePreset(name: string): void {
  const presets = loadPresets();
  delete presets[name];
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------ bootstrap --- */

/**
 * Fetches `tuning.json` and applies it, then the stored local overrides.
 * Never throws: a missing or malformed file must not stop the game starting.
 */
export async function bootstrapTuning(baseUrl: string): Promise<void> {
  try {
    const res = await fetch(`${baseUrl}tuning.json?v=${Date.now()}`, { cache: 'no-cache' });
    if (res.ok) filePatch = (await res.json()) as TuningPatch;
  } catch {
    // Offline, or the file is not deployed yet. Defaults are fine.
  }

  applyLayers(null);
}

/**
 * Rebuilds `T` from scratch through every layer.
 *
 * Difficulty has to be applied this way rather than patched on top of whatever
 * is currently live, or starting three races in a row would compound the
 * difficulty patch three times.
 */
export function applyLayers(difficulty: TuningPatch | null): void {
  resetTuning();
  applyPatch(filePatch);
  applyPatch(difficulty);
  applyPatch(loadStoredOverrides());
}

export type { Tuning };
