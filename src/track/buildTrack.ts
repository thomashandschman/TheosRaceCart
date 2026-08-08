/**
 * Turns a TrackRuntime into meshes.
 *
 * Draw-call budget for the whole static world: ground + road + kerbs + skirt +
 * start line + one InstancedMesh per prop type + one mesh per ramp. That lands
 * around ten calls, which is the performance budget won at design time rather
 * than optimised for afterwards.
 *
 * Materials are Lambert or Basic only — never MeshStandardMaterial.
 */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { makeCheckerTexture } from '../render/geometry';
import { propGeometry } from './props';
import { rampProfile } from './rampProfile';
import type { PropId, SurfaceId } from './TrackDef';
import type { RampRuntime, TrackRuntime } from './TrackRuntime';

const KERB_WIDTH = 0.9;
const KERB_STRIPE = 5; // samples per stripe
const SKIRT_WIDTH = 60;
const RAIL_SPACING = 6; // samples between posts

const SURFACE_COLOR: Record<SurfaceId, number> = {
  normal: 0x4a4a52,
  sand: 0xd8bd7c,
  ice: 0xbfe6f2,
  slime: 0x4f9c3a,
  boost: 0x2b6bd6,
};

export interface TrackMeshes {
  root: Group;
  /** Moving ramps that need their transform refreshed each frame. */
  movingRamps: { mesh: Object3D; runtime: RampRuntime }[];
  dispose(): void;
}

export function buildTrack(track: TrackRuntime): TrackMeshes {
  const root = new Group();
  const disposables: { dispose(): void }[] = [];
  const movingRamps: { mesh: Object3D; runtime: RampRuntime }[] = [];

  const ambient = track.def.ambient ?? {};
  const roadBase = ambient.roadColor ?? 0x4a4a52;
  const kerbA = ambient.kerbA ?? 0xcb0f13;
  const kerbB = ambient.kerbB ?? 0xf2f2f2;

  const n = track.spline.sampleCount;

  /* --------------------------------------------------------------- road --- */

  const roadGeo = buildRibbon(track, n, (s) => {
    const halfW = track.halfWidthAt(s);
    return [-halfW, halfW];
  }, (s) => {
    const surface = track.surfaceAt(s);
    return surface === 'normal' ? roadBase : SURFACE_COLOR[surface];
  });

  const roadMat = new MeshLambertMaterial({ vertexColors: true });
  const road = new Mesh(roadGeo, roadMat);
  // The skirt sits just below the road; the offset stops z-fighting at the seam.
  roadMat.polygonOffset = true;
  roadMat.polygonOffsetFactor = -2;
  roadMat.polygonOffsetUnits = -2;
  road.frustumCulled = false;
  root.add(road);
  disposables.push(roadGeo, roadMat);

  /* -------------------------------------------------------------- kerbs --- */

  for (const side of [-1, 1] as const) {
    const geo = buildRibbon(
      track,
      n,
      (s) => {
        const halfW = track.halfWidthAt(s);
        return side < 0 ? [-halfW - KERB_WIDTH, -halfW] : [halfW, halfW + KERB_WIDTH];
      },
      (_s, i) => (Math.floor(i / KERB_STRIPE) % 2 === 0 ? kerbA : kerbB),
    );
    const mat = new MeshLambertMaterial({ vertexColors: true });
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    root.add(mesh);
    disposables.push(geo, mat);
  }

  /* -------------------------------------------------------- ground skirt --- */

  for (const side of [-1, 1] as const) {
    const geo = buildRibbon(
      track,
      n,
      (s) => {
        const halfW = track.halfWidthAt(s) + KERB_WIDTH;
        return side < 0 ? [-halfW - SKIRT_WIDTH, -halfW] : [halfW, halfW + SKIRT_WIDTH];
      },
      () => ambient.ground ?? 0x2f6d2a,
      // The verge sits half a metre below road level, matching the physics.
      -0.5,
      true,
    );
    const mat = new MeshLambertMaterial({ vertexColors: true });
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    root.add(mesh);
    disposables.push(geo, mat);
  }

  /* ---------------------------------------------------------------- rails -- */

  const postGeo = propGeometry('post');
  const postCount = Math.floor(n / RAIL_SPACING) * 2;
  const posts = new InstancedMesh(
    postGeo,
    new MeshLambertMaterial({ vertexColors: true }),
    postCount,
  );
  const dummy = new Object3D();
  let postIdx = 0;
  for (let i = 0; i < n; i += RAIL_SPACING) {
    const s = i / n;
    const halfW = track.halfWidthAt(s) + KERB_WIDTH + 0.5;
    for (const side of [-1, 1] as const) {
      if (postIdx >= postCount) break;
      const p = track.worldAt(s, side * halfW);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, track.spline.headingAt(s), 0);
      dummy.updateMatrix();
      posts.setMatrixAt(postIdx++, dummy.matrix);
    }
  }
  posts.count = postIdx;
  posts.instanceMatrix.needsUpdate = true;
  posts.frustumCulled = false;
  root.add(posts);
  disposables.push(postGeo, posts.material as MeshLambertMaterial);

  /* ---------------------------------------------------------------- props -- */

  const byType = new Map<PropId, typeof track.def.props>();
  for (const prop of track.def.props ?? []) {
    const list = byType.get(prop.type) ?? [];
    list.push(prop);
    byType.set(prop.type, list);
  }

  for (const [type, list] of byType) {
    if (!list || list.length === 0) continue;
    const geo = propGeometry(type);
    const mat = new MeshLambertMaterial({ vertexColors: true });
    const mesh = new InstancedMesh(geo, mat, list.length);
    for (let i = 0; i < list.length; i++) {
      const prop = list[i]!;
      const p = track.worldAt(prop.s, prop.u);
      const scale = prop.scale ?? 1;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, track.spline.headingAt(prop.s) + (prop.yaw ?? 0), 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    dummy.scale.setScalar(1);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    disposables.push(geo, mat);
  }

  /* ---------------------------------------------------------------- ramps -- */

  for (const ramp of track.ramps) {
    const geo = buildRampGeometry(ramp);
    const mat = new MeshLambertMaterial({ vertexColors: true });
    const mesh = new Mesh(geo, mat);
    mesh.position.set(ramp.x, ramp.y, ramp.z);
    // Local +X must map to the world direction (ramp.ax, 0, ramp.az). A yaw of
    // theta sends local +X to (cos t, 0, -sin t), hence the negated az.
    mesh.rotation.y = Math.atan2(-ramp.az, ramp.ax);
    root.add(mesh);
    disposables.push(geo, mat);

    if (ramp.def.kind === 'moving') movingRamps.push({ mesh, runtime: ramp });
  }

  /* ---------------------------------------------------------- start line --- */

  const checkerTex = new CanvasTexture(makeCheckerTexture(64, 8));
  checkerTex.colorSpace = SRGBColorSpace;
  const lineHalfW = track.halfWidthAt(track.def.finishS);
  const lineGeo = new PlaneGeometry(lineHalfW * 2, 3);
  const lineMat = new MeshBasicMaterial({ map: checkerTex, side: DoubleSide });
  const line = new Mesh(lineGeo, lineMat);
  const linePos = track.worldAt(track.def.finishS, 0);
  line.position.set(linePos.x, linePos.y + 0.03, linePos.z);
  // YXZ order: yaw first, then lay the plane flat. With the default XYZ order
  // the two rotations interact and the line ends up skewed across the track.
  line.rotation.order = 'YXZ';
  line.rotation.set(-Math.PI / 2, track.spline.headingAt(track.def.finishS), 0);
  root.add(line);
  disposables.push(lineGeo, lineMat, checkerTex);

  return {
    root,
    movingRamps,
    dispose() {
      for (const d of disposables) d.dispose();
      root.clear();
    },
  };
}

/* ------------------------------------------------------------- helpers ---- */

/**
 * Builds a ribbon along the whole spline between two lateral offsets.
 *
 * @param edges       returns [innerU, outerU] at a given `s`
 * @param colorAt     vertex colour for that ring
 * @param yOffset     constant vertical offset
 * @param flatOuter   if true the outer edge stays at the inner edge's height,
 *                    which is what makes the verge flat rather than banked
 *                    outward to infinity
 */
function buildRibbon(
  track: TrackRuntime,
  n: number,
  edges: (s: number) => [number, number],
  colorAt: (s: number, i: number) => number,
  yOffset = 0,
  flatOuter = false,
): BufferGeometry {
  const rings = n + 1; // repeat the first ring to close the loop
  const positions = new Float32Array(rings * 2 * 3);
  const colors = new Float32Array(rings * 2 * 3);
  const tmp = new Color();

  for (let i = 0; i < rings; i++) {
    const idx = i % n;
    const s = idx / n;
    const [a, b] = edges(s);
    const bank = track.bankAt(s);
    const sample = track.spline.sample(s);
    const nLen = Math.hypot(sample.nx, sample.nz) || 1;
    const rx = sample.nx / nLen;
    const rz = sample.nz / nLen;

    tmp.setHex(colorAt(s, idx));

    for (let k = 0; k < 2; k++) {
      const u = k === 0 ? a : b;
      const heightU = flatOuter ? (Math.abs(a) < Math.abs(b) ? a : b) : u;
      const j = (i * 2 + k) * 3;
      positions[j] = sample.x + rx * u;
      positions[j + 1] = sample.y + heightU * bank + yOffset;
      positions[j + 2] = sample.z + rz * u;
      colors[j] = tmp.r;
      colors[j + 1] = tmp.g;
      colors[j + 2] = tmp.b;
    }
  }

  // Winding matters: a ribbon wound the other way faces DOWN, gets backface
  // culled, and the whole road is invisible from above while everything on it
  // still renders — which looks like the road failed to build rather than like
  // a winding bug.
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2; // inner edge, ring i
    const b = a + 1; // outer edge, ring i
    const c = a + 2; // inner edge, ring i+1
    const d = a + 3; // outer edge, ring i+1
    indices.push(a, b, c, b, d, c);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * A ramp wedge. Only the top surface matters for driving; the sides and back
 * are decoration. Local +X runs along travel, +Y up, +Z lateral.
 */
function buildRampGeometry(ramp: RampRuntime): BufferGeometry {
  const SPANS = 12;
  const w = ramp.halfWidth;

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const surfaceA = new Color(0xcb0f13);
  const surfaceB = new Color(0xf7f7f7);
  const sideColor = new Color(0x2a2f36);

  // Top surface: a chevron-striped strip. The profile comes from the shared
  // module so the mesh can never drift away from what the physics probes.
  for (let i = 0; i <= SPANS; i++) {
    const t = i / SPANS;
    const x = t * ramp.len;
    const y = ramp.height * rampProfile(t);
    const c = i % 2 === 0 ? surfaceA : surfaceB;
    for (const z of [-w, w]) {
      positions.push(x, y, z);
      colors.push(c.r, c.g, c.b);
    }
  }
  // Same winding rule as the road ribbon: these must face up.
  for (let i = 0; i < SPANS; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }

  // Two side skirts down to the base, so the wedge reads as solid.
  for (const z of [-w, w]) {
    const base = positions.length / 3;
    for (let i = 0; i <= SPANS; i++) {
      const t = i / SPANS;
      const x = t * ramp.len;
      const y = ramp.height * rampProfile(t);
      positions.push(x, y, z, x, -0.4, z);
      colors.push(sideColor.r, sideColor.g, sideColor.b);
      colors.push(sideColor.r, sideColor.g, sideColor.b);
    }
    for (let i = 0; i < SPANS; i++) {
      const a = base + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  // Back face at the lip.
  {
    const base = positions.length / 3;
    const x = ramp.len;
    const y = ramp.height;
    positions.push(x, y, -w, x, -0.4, -w, x, y, w, x, -0.4, w);
    for (let i = 0; i < 4; i++) colors.push(sideColor.r, sideColor.g, sideColor.b);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
