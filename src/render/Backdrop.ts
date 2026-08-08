/**
 * The world past the verge: ground to the horizon, a ring of hills and a few
 * clouds.
 *
 * Two decisions carry this file.
 *
 * 1. EVERYTHING is baked into one merged geometry with vertex colours, so the
 *    entire horizon is ONE draw call. The draw-call budget is the reason the
 *    game runs on a throttled iPhone, and "the world looks bigger" must not be
 *    paid for out of it.
 *
 * 2. The whole thing TRANSLATES WITH THE CAMERA in XZ. A static ring would run
 *    out — you would drive past the mountains and off the edge of the ground —
 *    and would need to be enormous to avoid it. Zero parallax is also what real
 *    distant scenery does, so it reads correctly while costing nothing.
 *
 * Y is deliberately NOT followed: the ground has to stay put vertically or the
 * horizon would bob every time the car crests a rise.
 */
import {
  CircleGeometry,
  ConeGeometry,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
  type Object3D,
} from 'three';
import { Rng } from '../core/rng';
import type { TrackScenery } from '../track/TrackDef';
import { mergeParts, type GeometryPart } from './geometry';

/**
 * Big enough that its edge is always deep inside the fog, small enough that the
 * far plane does not have to be pushed out to swallow it.
 */
const GROUND_RADIUS = 700;

export interface BackdropHandle {
  object: Object3D;
  /** Call once per rendered frame with the camera's world position. */
  follow(x: number, z: number): void;
  dispose(): void;
}

export interface BackdropOptions extends TrackScenery {
  /** Y the flat ground sits at — normally just below the track's lowest point. */
  baseY?: number;
  /** Deterministic layout per track. */
  seed?: number;
}

export function createBackdrop(options: BackdropOptions = {}): BackdropHandle {
  const {
    groundFar = 0x2f6d2a,
    hills = 26,
    hillColor = 0x3f7a4a,
    hillColorAlt = 0x2f5f3c,
    hillHeight = [26, 68],
    hillRadius = 300,
    clouds = 14,
    cloudColor = 0xffffff,
    mounds = 22,
    moundColor = 0x357a32,
    baseY = -1.6,
    seed = 0x5eed,
  } = options;

  const rng = new Rng(seed);
  const parts: GeometryPart[] = [];

  /* ---------------------------------------------------------- the ground -- */

  parts.push({
    geometry: new CircleGeometry(GROUND_RADIUS, 28),
    // CircleGeometry faces +Z, so lay it flat.
    matrix: new Matrix4().makeTranslation(0, baseY, 0).multiply(new Matrix4().makeRotationX(-Math.PI / 2)),
    color: groundFar,
  });

  /* ----------------------------------------------- mid-distance mounds ---- */

  // A layer between the verge and the mountains, so the ground is not a flat
  // green disc. Low and wide: these must never read as something to drive at.
  for (let i = 0; i < mounds; i++) {
    const a = (i / Math.max(1, mounds)) * Math.PI * 2 + rng.spread(0.12);
    const r = rng.range(120, 230);
    const h = rng.range(6, 18);
    const w = rng.range(24, 52);
    parts.push({
      geometry: new SphereGeometry(1, 6, 3),
      matrix: new Matrix4()
        .makeTranslation(Math.cos(a) * r, baseY - h * 0.35, Math.sin(a) * r)
        .multiply(new Matrix4().makeScale(w, h, w * rng.range(0.7, 1.2))),
      color: i % 3 === 0 ? moundColor : groundFar,
    });
  }

  /* ------------------------------------------------------------- hills ---- */

  for (let i = 0; i < hills; i++) {
    const a = (i / Math.max(1, hills)) * Math.PI * 2 + rng.spread(0.09);
    const r = hillRadius * rng.range(0.86, 1.22);
    const h = rng.range(hillHeight[0], hillHeight[1]);
    const w = h * rng.range(0.9, 1.7);
    const front = i % 2 === 0;

    parts.push({
      geometry: new ConeGeometry(1, 1, 6),
      matrix: new Matrix4()
        .makeTranslation(Math.cos(a) * r, baseY + h * 0.5 - 2, Math.sin(a) * r)
        .multiply(new Matrix4().makeRotationY(rng.range(0, Math.PI)))
        .multiply(new Matrix4().makeScale(w, h, w)),
      color: front ? hillColor : hillColorAlt,
    });

    // A smaller shoulder against every other peak, so the ridge is not a row
    // of identical triangles.
    if (i % 3 === 0) {
      const h2 = h * rng.range(0.4, 0.7);
      parts.push({
        geometry: new ConeGeometry(1, 1, 5),
        matrix: new Matrix4()
          .makeTranslation(
            Math.cos(a) * r + Math.cos(a + 1.5) * w * 0.9,
            baseY + h2 * 0.5 - 2,
            Math.sin(a) * r + Math.sin(a + 1.5) * w * 0.9,
          )
          .multiply(new Matrix4().makeScale(h2 * 1.3, h2, h2 * 1.3)),
        color: hillColorAlt,
      });
    }
  }

  /* ------------------------------------------------------------ clouds ---- */

  for (let i = 0; i < clouds; i++) {
    const a = (i / Math.max(1, clouds)) * Math.PI * 2 + rng.spread(0.4);
    const r = rng.range(70, 260);
    const y = rng.range(58, 104);
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const puffs = 3 + rng.int(2);
    const size = rng.range(8, 16);

    for (let p = 0; p < puffs; p++) {
      const s = size * rng.range(0.55, 1);
      parts.push({
        // Detail 0: from a hundred metres a twenty-triangle blob and an
        // eighty-triangle one are the same cloud.
        geometry: new IcosahedronGeometry(1, 0),
        matrix: new Matrix4()
          .makeTranslation(cx + (p - puffs / 2) * size * 0.9, y + rng.spread(size * 0.2), cz + rng.spread(size * 0.5))
          .multiply(new Matrix4().makeScale(s, s * 0.6, s)),
        color: cloudColor,
        // Clouds are seen from BELOW. With real normals the hemisphere light
        // paints their undersides in the ground colour and they come out green.
        normal: [0, 1, 0],
      });
    }
  }

  const geometry = mergeParts(parts);
  const material = new MeshLambertMaterial({ vertexColors: true });
  const mesh = new Mesh(geometry, material);
  // It is always around the camera, so culling it can only ever be wrong.
  mesh.frustumCulled = false;
  // Behind everything: the road, the props and the cars all overwrite it.
  mesh.renderOrder = -1;

  return {
    object: mesh,
    follow(x, z) {
      mesh.position.x = x;
      mesh.position.z = z;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
