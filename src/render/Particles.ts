/**
 * ONE pooled Points system for every particle in the game: drift sparks,
 * exhaust, hits, explosions, mega aura, repair sparkles.
 *
 * Additive, no texture, hard-capped. Per-particle meshes would be the single
 * fastest way to destroy the frame rate on a phone.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Points,
  ShaderMaterial,
  type Object3D,
} from 'three';
import { T } from '../config/tuning';

const VERT = /* glsl */ `
  attribute float size;
  attribute vec3 tint;
  attribute float alpha;
  varying vec3 vTint;
  varying float vAlpha;
  void main() {
    vTint = tint;
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // Perspective-correct scaling so distant sparks shrink.
    gl_PointSize = size * (300.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vTint;
  varying float vAlpha;
  void main() {
    // Round, soft-edged point without needing a texture upload.
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = dot(d, d);
    if (r > 0.25) discard;
    float falloff = 1.0 - smoothstep(0.0, 0.25, r);
    gl_FragColor = vec4(vTint, vAlpha * falloff);
  }
`;

export interface ParticleSystem {
  object: Object3D;
  /** Spawns one particle. Silently dropped once the cap is reached. */
  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: number,
    size: number,
    life: number,
  ): void;
  burst(x: number, y: number, z: number, color: number, count: number, speed: number, size?: number): void;
  update(dt: number): void;
  clear(): void;
  dispose(): void;
}

export function createParticles(): ParticleSystem {
  const cap = T.fx.maxParticles;

  const positions = new Float32Array(cap * 3);
  const sizes = new Float32Array(cap);
  const tints = new Float32Array(cap * 3);
  const alphas = new Float32Array(cap);

  // Simulation state, kept out of the GPU attributes.
  const vel = new Float32Array(cap * 3);
  const life = new Float32Array(cap);
  const maxLife = new Float32Array(cap);
  const baseSize = new Float32Array(cap);

  let alive = 0; // particles are kept compacted in [0, alive)

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('size', new BufferAttribute(sizes, 1));
  geometry.setAttribute('tint', new BufferAttribute(tints, 3));
  geometry.setAttribute('alpha', new BufferAttribute(alphas, 1));
  geometry.setDrawRange(0, 0);
  // Particles are everywhere; culling a single shared object is meaningless.
  geometry.boundingSphere = null;

  const material = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });

  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 2;

  const swap = (a: number, b: number) => {
    for (let k = 0; k < 3; k++) {
      const ia = a * 3 + k;
      const ib = b * 3 + k;
      [positions[ia], positions[ib]] = [positions[ib]!, positions[ia]!];
      [vel[ia], vel[ib]] = [vel[ib]!, vel[ia]!];
      [tints[ia], tints[ib]] = [tints[ib]!, tints[ia]!];
    }
    [sizes[a], sizes[b]] = [sizes[b]!, sizes[a]!];
    [alphas[a], alphas[b]] = [alphas[b]!, alphas[a]!];
    [life[a], life[b]] = [life[b]!, life[a]!];
    [maxLife[a], maxLife[b]] = [maxLife[b]!, maxLife[a]!];
    [baseSize[a], baseSize[b]] = [baseSize[b]!, baseSize[a]!];
  };

  return {
    object: points,

    spawn(x, y, z, vx, vy, vz, color, size, lifetime) {
      if (alive >= cap) return;
      const i = alive++;
      const j = i * 3;
      positions[j] = x;
      positions[j + 1] = y;
      positions[j + 2] = z;
      vel[j] = vx;
      vel[j + 1] = vy;
      vel[j + 2] = vz;
      tints[j] = ((color >> 16) & 0xff) / 255;
      tints[j + 1] = ((color >> 8) & 0xff) / 255;
      tints[j + 2] = (color & 0xff) / 255;
      sizes[i] = size;
      baseSize[i] = size;
      alphas[i] = 1;
      life[i] = lifetime;
      maxLife[i] = lifetime;
    },

    burst(x, y, z, color, count, speed, size = 0.5) {
      for (let i = 0; i < count; i++) {
        // Deterministic-ish spread; cheaper than Math.random and good enough.
        const a = (i / count) * Math.PI * 2;
        const b = Math.sin(i * 2.399) * 0.9;
        const r = speed * (0.4 + 0.6 * Math.abs(Math.cos(i * 1.61)));
        this.spawn(
          x,
          y,
          z,
          Math.cos(a) * r,
          Math.abs(b) * r * 0.9 + speed * 0.3,
          Math.sin(a) * r,
          color,
          size * (0.7 + 0.6 * Math.abs(b)),
          0.5 + Math.abs(b) * 0.7,
        );
      }
    },

    update(dt) {
      for (let i = 0; i < alive; ) {
        life[i]! -= dt;
        if (life[i]! <= 0) {
          // Swap-with-last keeps the buffer compact, so the draw range is
          // exactly the live count and nothing dead is uploaded.
          alive--;
          if (i !== alive) swap(i, alive);
          continue;
        }

        const j = i * 3;
        vel[j + 1]! -= 14 * dt; // light gravity: sparks arc, they do not float
        const drag = Math.exp(-1.6 * dt);
        vel[j]! *= drag;
        vel[j + 1]! *= drag;
        vel[j + 2]! *= drag;

        positions[j]! += vel[j]! * dt;
        positions[j + 1]! += vel[j + 1]! * dt;
        positions[j + 2]! += vel[j + 2]! * dt;

        const t = life[i]! / (maxLife[i] || 1);
        alphas[i] = t;
        sizes[i] = baseSize[i]! * (0.4 + 0.6 * t);
        i++;
      }

      geometry.setDrawRange(0, alive);
      if (alive > 0) {
        geometry.getAttribute('position').needsUpdate = true;
        geometry.getAttribute('size').needsUpdate = true;
        geometry.getAttribute('tint').needsUpdate = true;
        geometry.getAttribute('alpha').needsUpdate = true;
      }
    },

    clear() {
      alive = 0;
      geometry.setDrawRange(0, 0);
    },

    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
