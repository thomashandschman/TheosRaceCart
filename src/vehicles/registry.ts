/**
 * Vehicle registry, populated by a glob over `defs/`.
 *
 * Adding a fifth car is ONE new file in `src/vehicles/defs/` — no code change
 * anywhere else. That is the brief's data-driven requirement made literal.
 */
import type { ElementId, VehicleDef } from './VehicleDef';
import { ELEMENT_ORDER } from './VehicleDef';

const modules = import.meta.glob<{ default: VehicleDef }>('./defs/*.ts', { eager: true });

const byId = new Map<string, VehicleDef>();
for (const mod of Object.values(modules)) {
  byId.set(mod.default.id, mod.default);
}

/** Stable, designed order for the car-select screen. */
export const VEHICLES: VehicleDef[] = ELEMENT_ORDER.map((id) => byId.get(id)).filter(
  (v): v is VehicleDef => v !== undefined,
);

// Anything not covered by ELEMENT_ORDER (i.e. a new car) still shows up.
for (const def of byId.values()) {
  if (!VEHICLES.includes(def)) VEHICLES.push(def);
}

export function getVehicle(id: ElementId | string): VehicleDef {
  const def = byId.get(id) ?? VEHICLES[0];
  if (!def) throw new Error('no vehicle definitions registered');
  return def;
}
