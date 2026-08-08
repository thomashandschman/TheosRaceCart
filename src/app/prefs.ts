/**
 * Remembered menu choices.
 *
 * A seven-year-old should not have to re-pick the track, the car and the
 * difficulty every time the app is opened — and on an installed PWA the app IS
 * closed constantly. Same shape as the steering preferences: read through a
 * validator, never trust what came out of storage, and swallow every failure
 * (Safari private mode throws on `localStorage`).
 */
import { DIFFICULTIES, type DifficultyId } from '../config/difficulty';
import { hasTrack, TRACKS } from '../track/registry';
import { VEHICLES } from '../vehicles/registry';
import type { ElementId } from '../vehicles/VehicleDef';

const TRACK_KEY = 'megaracers.track.v1';
const VEHICLE_KEY = 'megaracers.vehicle.v1';
const DIFFICULTY_KEY = 'megaracers.difficulty.v1';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

export function loadTrackId(): string {
  const raw = read(TRACK_KEY);
  if (raw && hasTrack(raw)) return raw;
  return TRACKS[0]?.id ?? 'jungle01';
}

export function saveTrackId(id: string): void {
  write(TRACK_KEY, id);
}

export function loadVehicleId(): ElementId {
  const raw = read(VEHICLE_KEY);
  const found = VEHICLES.find((v) => v.id === raw);
  return found?.id ?? VEHICLES[0]?.id ?? 'lightning';
}

export function saveVehicleId(id: ElementId): void {
  write(VEHICLE_KEY, id);
}

export function loadDifficulty(): DifficultyId {
  const raw = read(DIFFICULTY_KEY);
  const found = DIFFICULTIES.find((d) => d.id === raw);
  return found?.id ?? 'mittel';
}

export function saveDifficulty(id: DifficultyId): void {
  write(DIFFICULTY_KEY, id);
}
