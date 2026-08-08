/**
 * Track registry, populated by a glob over `tracks/`.
 *
 * A new world is one new file here plus (optionally) one theme module — no code
 * change anywhere else.
 */
import type { TrackDef } from './TrackDef';

const modules = import.meta.glob<{ default: TrackDef }>('./tracks/*.ts', { eager: true });

export const TRACKS: TrackDef[] = Object.values(modules)
  .map((m) => m.default)
  .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.id.localeCompare(b.id));

export function hasTrack(id: string): boolean {
  return TRACKS.some((t) => t.id === id);
}

export function getTrack(id: string): TrackDef {
  const def = TRACKS.find((t) => t.id === id) ?? TRACKS[0];
  if (!def) throw new Error('no track definitions registered');
  return def;
}
