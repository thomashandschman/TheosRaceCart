/**
 * Vehicle data schema.
 *
 * The critical rule: handling values are MULTIPLIERS on the global tuning in
 * `config/tuning.ts`, never absolutes. That way the game director's global
 * "speed" slider moves all four cars together while each car keeps its own
 * character — which is the coupling that makes §18 of the brief usable at all.
 */

export type ElementId = 'lightning' | 'fire' | 'slime' | 'water';

export interface ElementDef {
  id: ElementId;
  /** German label shown to the player. */
  nameDe: string;
  driverDe: string;
  emoji: string;
  /** Main body paint. */
  color: number;
  /** Trim, wheels, glow. */
  accent: number;
  /** Particles, projectiles, mega aura. */
  fx: number;
  /** The mega star takes the colour of the chosen element. */
  megaColor: number;
  attackNameDe: string;
}

/**
 * Accents are deliberately mid-tone rather than near-black. Lambert shading
 * already darkens every face that is not pointing at the sun, so a dark accent
 * colour turns muddy on a moving car — and §16 of the brief asks for colourful,
 * friendly and above all LEGIBLE.
 */
export const ELEMENTS: Record<ElementId, ElementDef> = {
  lightning: {
    id: 'lightning',
    nameDe: 'Blitzauto',
    driverDe: 'Blitzfahrer',
    emoji: '⚡',
    color: 0xffd400,
    accent: 0x4a4a8c,
    fx: 0xfff28a,
    megaColor: 0xfff6a0,
    attackNameDe: 'Blitz',
  },
  fire: {
    id: 'fire',
    nameDe: 'Feuerauto',
    driverDe: 'Feuerfahrer',
    emoji: '🔥',
    color: 0xf2521f,
    accent: 0xffc247,
    fx: 0xff8c1a,
    megaColor: 0xffb524,
    attackNameDe: 'Feuerball',
  },
  slime: {
    id: 'slime',
    nameDe: 'Schleimauto',
    driverDe: 'Schleimfahrer',
    emoji: '🟢',
    color: 0x4ee02e,
    accent: 0x1f7a3a,
    fx: 0x9dff5e,
    megaColor: 0x8bff45,
    attackNameDe: 'Schleimbombe',
  },
  water: {
    id: 'water',
    nameDe: 'Wasserauto',
    driverDe: 'Wasserfahrer',
    emoji: '🌊',
    color: 0x1eb6f5,
    accent: 0x2a5f8c,
    fx: 0x7fe4ff,
    megaColor: 0x6fdcff,
    attackNameDe: 'Wasserball',
  },
};

export const ELEMENT_ORDER: ElementId[] = ['lightning', 'fire', 'slime', 'water'];

/** Body silhouettes, so the four cars differ at a glance and not just in paint. */
export type BodyShape = 'wedge' | 'muscle' | 'blob' | 'boat';

export interface VehicleHandling {
  maxSpeedMul: number;
  accelMul: number;
  brakeMul: number;
  gripMul: number;
  driftGripMul: number;
  steerMul: number;
  jumpMul: number;
  massMul: number;
  healthMul: number;
}

export interface VehicleVisual {
  body: BodyShape;
  /** Roof/spoiler decoration that says which element this is from behind. */
  topper: 'bolts' | 'flames' | 'bubbles' | 'waves';
  wheelRadius: number;
  scale: number;
}

export interface VehicleDef {
  id: ElementId;
  nameDe: string;
  driverDe: string;
  element: ElementId;
  handling: VehicleHandling;
  visual: VehicleVisual;
  /** One-line character description for the car-select screen. */
  blurbDe: string;
}
