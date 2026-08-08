/**
 * The scene shell: two lights, fog, sky colour.
 *
 * Deliberately only TWO lights and no shadow maps. Materials are Lambert or
 * Basic — never MeshStandardMaterial: PBR runs a much heavier fragment shader
 * and, without an environment map, actually looks *worse* (flat and dull) in a
 * bright low-poly game. It also compiles more shader permutations, which on iOS
 * shows up as a hitch on the first frame — exactly when the race starts.
 *
 * Everything is built through factory functions so the whole scene can be
 * rebuilt after a WebGL context loss.
 */
import { Color, DirectionalLight, Fog, HemisphereLight, Scene } from 'three';

export interface Ambient {
  sky: number;
  ground: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  sunDir: [number, number, number];
  sunIntensity?: number;
  hemiIntensity?: number;
}

export const DEFAULT_AMBIENT: Ambient = {
  sky: 0x8fc9e8,
  ground: 0x3f7d34,
  fogColor: 0x8fc9e8,
  fogNear: 90,
  fogFar: 300,
  sunDir: [0.45, 0.82, 0.35],
  // Hemisphere carries most of the light so faces pointing away from the sun
  // stay colourful instead of going muddy — the whole art direction depends on
  // the four elements being distinguishable at a glance while moving.
  sunIntensity: 1.1,
  hemiIntensity: 2.4,
};

export interface SceneBundle {
  scene: Scene;
  applyAmbient(ambient: Ambient): void;
}

export function createScene(ambient: Ambient = DEFAULT_AMBIENT): SceneBundle {
  const scene = new Scene();

  const hemi = new HemisphereLight(ambient.sky, ambient.ground, ambient.hemiIntensity ?? 1.6);
  scene.add(hemi);

  const sun = new DirectionalLight(0xffffff, ambient.sunIntensity ?? 1.5);
  sun.castShadow = false;
  scene.add(sun);

  const applyAmbient = (a: Ambient) => {
    hemi.color.setHex(a.sky);
    hemi.groundColor.setHex(a.ground);
    hemi.intensity = a.hemiIntensity ?? 1.6;

    sun.position.set(a.sunDir[0], a.sunDir[1], a.sunDir[2]).normalize().multiplyScalar(100);
    sun.intensity = a.sunIntensity ?? 1.5;

    // Background colour == fog colour makes the horizon vanish with no skybox
    // texture at all. Combined with camera.far this halves what survives the
    // depth test for free.
    scene.background = new Color(a.fogColor);
    scene.fog = new Fog(a.fogColor, a.fogNear, a.fogFar);
  };

  applyAmbient(ambient);

  return { scene, applyAmbient };
}
