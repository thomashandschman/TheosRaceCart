/**
 * The four difficulty levels, expressed as patches over the base tuning.
 *
 * They only ever touch AI and hazard values — never the player's car — so the
 * game director's handling tweaks stay meaningful at every level.
 */
import type { TuningPatch } from './tuning';

export type DifficultyId = 'leicht' | 'mittel' | 'schwer' | 'ganzschwer';

export interface DifficultyDef {
  id: DifficultyId;
  labelDe: string;
  patch: TuningPatch;
}

export const DIFFICULTIES: DifficultyDef[] = [
  {
    id: 'leicht',
    labelDe: 'Leicht',
    patch: {
      ai: {
        speedMul: 0.82,
        throttleSkill: 0.72,
        steerSkill: 0.72,
        corneringCaution: 0.8,
        attackAggression: 0.2,
        shoveAggression: 0.2,
        mistakeChance: 0.16,
        reactionDelay: 0.35,
      },
      race: { rubberband: 0.2 },
      crash: { damagePerImpulse: 1.0 },
    },
  },
  {
    id: 'mittel',
    labelDe: 'Mittel',
    patch: {
      ai: {
        speedMul: 0.93,
        throttleSkill: 0.85,
        steerSkill: 0.88,
        corneringCaution: 1.0,
        attackAggression: 0.45,
        shoveAggression: 0.4,
        mistakeChance: 0.08,
        reactionDelay: 0.22,
      },
      race: { rubberband: 0.12 },
    },
  },
  {
    id: 'schwer',
    labelDe: 'Schwer',
    patch: {
      ai: {
        speedMul: 1.0,
        throttleSkill: 0.95,
        steerSkill: 0.95,
        corneringCaution: 1.15,
        attackAggression: 0.7,
        shoveAggression: 0.65,
        mistakeChance: 0.03,
        reactionDelay: 0.14,
      },
      race: { rubberband: 0.08 },
      crash: { damagePerImpulse: 1.9 },
    },
  },
  {
    id: 'ganzschwer',
    labelDe: 'Ganz schwer',
    patch: {
      ai: {
        speedMul: 1.06,
        throttleSkill: 1.0,
        steerSkill: 1.0,
        corneringCaution: 1.25,
        attackAggression: 0.9,
        shoveAggression: 0.85,
        mistakeChance: 0.0,
        reactionDelay: 0.08,
      },
      race: { rubberband: 0.04 },
      crash: { damagePerImpulse: 2.3 },
      attack: { cooldown: 1.2 },
    },
  },
];

export function getDifficulty(id: DifficultyId): DifficultyDef {
  return DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[1]!;
}
