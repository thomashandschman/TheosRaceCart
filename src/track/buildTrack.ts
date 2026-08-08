/**
 * Turns a TrackRuntime into meshes.
 *
 * Draw-call budget for the whole static world: terrain (verge + apron) + road +
 * kerbs + rails + start line + backdrop + one merged mesh for all the static
 * ramps + one InstancedMesh per prop type. That is roughly a dozen calls, which
 * is the performance budget won at design time rather than optimised for
 * afterwards.
 *
 * Two consolidations are load-bearing and easy to undo by accident:
 *   - Ribbons that share a material are built into ONE geometry (both kerbs in
 *     one mesh, verge and apron in one mesh), not one mesh per side.
 *   - Static ramps are baked into world space and merged. Only MOVING ramps
 *     need their own transform, so only they get their own mesh.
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
import { createBackdrop, type BackdropHandle } from '../render/Backdrop';
import { makeCheckerTexture } from '../render/geometry';
import { propGeometry } from './props';
import { rampProfile } from './rampProfile';
import type { PropId, SurfaceId } from './TrackDef';
import type { RampRuntime, TrackRuntime } from './TrackRuntime';

const KERB_WIDTH = 0.9;
const KERB_STRIPE = 5; // samples per stripe
/** Flat verge either side of the track, at road level. Per-track override. */
const SKIRT_WIDTH = 70;
/** Slope from the verge down to the far ground, so the map has no cliff edge. */
const APRON_WIDTH = 110;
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
  /** Horizon ring; must be told where the camera is once per frame. */
  backdrop: BackdropHandle;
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
  const groundColor = ambient.ground ?? 0x2f6d2a;
  const scenery = track.def.scenery ?? {};

  const n = track.spline.sampleCount;

  // The flat world sits just under the lowest point of the track.
  let lowestY = Infinity;
  for (let i = 0; i < n; i++) lowestY = Math.min(lowestY, track.spline.sampleAt(i).y);
  const baseY = lowestY - 1.6;

  /* --------------------------------------------------------------- road --- */

  const roadGeo = buildRibbons(track, n, [
    {
      edges: (s) => {
        const halfW = track.halfWidthAt(s);
        return [-halfW, halfW];
      },
      colorAt: (s) => {
        const surface = track.surfaceAt(s);
        return surface === 'normal' ? roadBase : SURFACE_COLOR[surface];
      },
    },
  ]);

  const roadMat = new MeshLambertMaterial({ vertexColors: true });
  const road = new Mesh(roadGeo, roadMat);
  // The verge sits just below the road; the offset stops z-fighting at the seam.
  roadMat.polygonOffset = true;
  roadMat.polygonOffsetFactor = -2;
  roadMat.polygonOffsetUnits = -2;
  road.frustumCulled = false;
  root.add(road);
  disposables.push(roadGeo, roadMat);

  /* -------------------------------------------------------------- kerbs --- */

  const kerbGeo = buildRibbons(
    track,
    n,
    ([-1, 1] as const).map((side) => ({
      edges: (s: number): [number, number] => {
        const halfW = track.halfWidthAt(s);
        return side < 0 ? [-halfW - KERB_WIDTH, -halfW] : [halfW, halfW + KERB_WIDTH];
      },
      colorAt: (_s: number, i: number) => (Math.floor(i / KERB_STRIPE) % 2 === 0 ? kerbA : kerbB),
    })),
  );
  const kerbMat = new MeshLambertMaterial({ vertexColors: true });
  const kerbs = new Mesh(kerbGeo, kerbMat);
  kerbs.frustumCulled = false;
  root.add(kerbs);
  disposables.push(kerbGeo, kerbMat);

  /* ------------------------------------------------------------ terrain --- */

  // Verge, then apron, both sides — one geometry, one draw call. The verge is
  // half a metre below road level, matching the physics; the apron then slopes
  // away to the flat world so the map never ends in mid air.
  const grass = new Color(groundColor);
  const shade = (i: number) => {
    // Deterministic patchiness, so a hundred metres of verge is not one flat
    // sheet of green. Cheap: it is only a vertex colour.
    const wave = Math.sin(i * 0.21) * 0.5 + Math.sin(i * 0.073 + 1.3) * 0.5;
    const k = 1 + wave * 0.09;
    return new Color(grass.r * k, grass.g * k, grass.b * k).getHex();
  };

  const vergeWidth = scenery.vergeWidth ?? SKIRT_WIDTH;
  const apronWidth = scenery.apronWidth ?? APRON_WIDTH;

  const terrainSpecs: RibbonSpec[] = [];
  for (const side of [-1, 1] as const) {
    // Both strips level off against the same `u` — the verge's inner edge — so
    // the seam where they meet is exactly the same height on both sides.
    const vergeInner = (s: number) => side * (track.halfWidthAt(s) + KERB_WIDTH);

    terrainSpecs.push({
      edges: (s) => {
        const halfW = track.halfWidthAt(s) + KERB_WIDTH;
        return side < 0 ? [-halfW - vergeWidth, -halfW] : [halfW, halfW + vergeWidth];
      },
      colorAt: (_s, i) => shade(i),
      yOffset: -0.5,
      levelU: vergeInner,
    });
    terrainSpecs.push({
      edges: (s) => {
        const halfW = track.halfWidthAt(s) + KERB_WIDTH + vergeWidth;
        return side < 0 ? [-halfW - apronWidth, -halfW] : [halfW, halfW + apronWidth];
      },
      colorAt: (_s, i) => shade(i + 37),
      yOffset: -0.5,
      levelU: vergeInner,
      // Outer rim lands exactly on the flat world, so the two never disagree.
      outerY: baseY,
    });
  }

  const terrainGeo = buildRibbons(track, n, terrainSpecs);
  const terrainMat = new MeshLambertMaterial({ vertexColors: true });
  const terrain = new Mesh(terrainGeo, terrainMat);
  terrain.frustumCulled = false;
  root.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  /* ----------------------------------------------------------- backdrop --- */

  const backdrop = createBackdrop({
    ...scenery,
    groundFar: scenery.groundFar ?? groundColor,
    baseY,
    seed: hashString(track.def.id),
  });
  root.add(backdrop.object);
  disposables.push(backdrop);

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

  const tint = new Color();
  for (const [type, list] of byType) {
    if (!list || list.length === 0) continue;
    const geo = propGeometry(type);
    const mat = new MeshLambertMaterial({ vertexColors: true });
    const mesh = new InstancedMesh(geo, mat, list.length);
    let tinted = false;
    for (let i = 0; i < list.length; i++) {
      const prop = list[i]!;
      const p = track.worldAt(prop.s, prop.u);
      const scale = prop.scale ?? 1;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, track.spline.headingAt(prop.s) + (prop.yaw ?? 0), 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // instanceColor MULTIPLIES the baked vertex colour, so one geometry can
      // still give a forest a hundred shades — for free, in the same batch.
      if (prop.tint !== undefined) {
        mesh.setColorAt(i, tint.setHex(prop.tint));
        tinted = true;
      }
    }
    dummy.scale.setScalar(1);
    mesh.instanceMatrix.needsUpdate = true;
    if (tinted && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    disposables.push(geo, mat);
  }

  /* ---------------------------------------------------------------- ramps -- */

  const staticRamps = track.ramps.filter((r) => r.def.kind !== 'moving');
  if (staticRamps.length > 0) {
    const geo = buildRampGeometry(staticRamps, true);
    const mat = new MeshLambertMaterial({ vertexColors: true });
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    root.add(mesh);
    disposables.push(geo, mat);
  }

  for (const ramp of track.ramps) {
    if (ramp.def.kind !== 'moving') continue;
    const geo = buildRampGeometry([ramp], false);
    const mat = new MeshLambertMaterial({ vertexColors: true });
    const mesh = new Mesh(geo, mat);
    mesh.position.set(ramp.x, ramp.y, ramp.z);
    // Local +X must map to the world direction (ramp.ax, 0, ramp.az). A yaw of
    // theta sends local +X to (cos t, 0, -sin t), hence the negated az.
    mesh.rotation.y = Math.atan2(-ramp.az, ramp.ax);
    root.add(mesh);
    disposables.push(geo, mat);
    movingRamps.push({ mesh, runtime: ramp });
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
    backdrop,
    dispose() {
      for (const d of disposables) d.dispose();
      root.clear();
    },
  };
}

/* ------------------------------------------------------------- helpers ---- */

interface RibbonSpec {
  /** [inner u, outer u] at a given `s`; the sign decides which side it is on. */
  edges(s: number): [number, number];
  /** Vertex colour for that ring. */
  colorAt(s: number, i: number): number;
  /** Constant vertical offset from road level. */
  yOffset?: number;
  /**
   * If set, BOTH vertices take their banking height from this `u` rather than
   * from their own. That is what makes the verge flat instead of banked outward
   * to infinity — and, just as importantly, it is how two neighbouring strips
   * are made to agree: give them the same `levelU` and their shared edge lands
   * on exactly the same height, with no crack between them.
   */
  levelU?(s: number): number;
  /** Absolute world Y for the outer edge, overriding everything else. */
  outerY?: number;
}

/**
 * Builds one or more ribbons along the whole spline into a SINGLE geometry.
 *
 * Batching matters: two kerbs and four terrain strips would otherwise be six
 * draw calls for six things made of the same material.
 */
function buildRibbons(track: TrackRuntime, n: number, specs: RibbonSpec[]): BufferGeometry {
  const rings = n + 1; // repeat the first ring to close the loop
  const vertsPerSpec = rings * 2;
  const positions = new Float32Array(specs.length * vertsPerSpec * 3);
  const colors = new Float32Array(specs.length * vertsPerSpec * 3);
  const indices: number[] = [];
  const tmp = new Color();

  for (let spec = 0; spec < specs.length; spec++) {
    const { edges, colorAt, yOffset = 0, levelU, outerY } = specs[spec]!;
    const base = spec * vertsPerSpec;

    for (let i = 0; i < rings; i++) {
      const idx = i % n;
      const s = idx / n;
      const [a, b] = edges(s);
      const bank = track.bankAt(s);
      const sample = track.spline.sample(s);
      const nLen = Math.hypot(sample.nx, sample.nz) || 1;
      const rx = sample.nx / nLen;
      const rz = sample.nz / nLen;
      // Which of the two edges is further from the centreline; only that one
      // may be pinned to `outerY`.
      const outerK = Math.abs(a) >= Math.abs(b) ? 0 : 1;
      const level = levelU?.(s);

      tmp.setHex(colorAt(s, idx));

      for (let k = 0; k < 2; k++) {
        const u = k === 0 ? a : b;
        const heightU = level ?? u;
        const j = (base + i * 2 + k) * 3;
        positions[j] = sample.x + rx * u;
        positions[j + 1] =
          k === outerK && outerY !== undefined ? outerY : sample.y + heightU * bank + yOffset;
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
    for (let i = 0; i < n; i++) {
      const a = base + i * 2; // inner edge, ring i
      const b = a + 1; // outer edge, ring i
      const c = a + 2; // inner edge, ring i+1
      const d = a + 3; // outer edge, ring i+1
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Ramp wedges. Only the top surface matters for driving; the sides and back are
 * decoration. Local +X runs along travel, +Y up, +Z lateral.
 *
 * @param toWorld bake each ramp's world transform into the vertices, so several
 *                static ramps can share one mesh. Moving ramps pass `false` and
 *                keep their own transform.
 */
function buildRampGeometry(ramps: RampRuntime[], toWorld: boolean): BufferGeometry {
  const SPANS = 12;

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const surfaceA = new Color(0xcb0f13);
  const surfaceB = new Color(0xf7f7f7);
  const sideColor = new Color(0x2a2f36);

  for (const ramp of ramps) {
    const w = ramp.halfWidth;
    // Local +X -> (ax, az), local +Z -> (-az, ax). Baking this here is what
    // lets every static ramp on the track live in one draw call.
    const push = (lx: number, ly: number, lz: number, c: Color) => {
      if (toWorld) {
        positions.push(ramp.x + lx * ramp.ax - lz * ramp.az, ramp.y + ly, ramp.z + lx * ramp.az + lz * ramp.ax);
      } else {
        positions.push(lx, ly, lz);
      }
      colors.push(c.r, c.g, c.b);
    };

    // Top surface: a chevron-striped strip. The profile comes from the shared
    // module so the mesh can never drift away from what the physics probes.
    const topBase = positions.length / 3;
    for (let i = 0; i <= SPANS; i++) {
      const t = i / SPANS;
      const x = t * ramp.len;
      const y = ramp.height * rampProfile(t);
      const c = i % 2 === 0 ? surfaceA : surfaceB;
      for (const z of [-w, w]) push(x, y, z, c);
    }
    // Same winding rule as the road ribbon: these must face up.
    for (let i = 0; i < SPANS; i++) {
      const a = topBase + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }

    // Two side skirts down to the base, so the wedge reads as solid.
    for (const z of [-w, w]) {
      const base = positions.length / 3;
      for (let i = 0; i <= SPANS; i++) {
        const t = i / SPANS;
        const x = t * ramp.len;
        const y = ramp.height * rampProfile(t);
        push(x, y, z, sideColor);
        push(x, -0.4, z, sideColor);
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
      push(x, y, -w, sideColor);
      push(x, -0.4, -w, sideColor);
      push(x, y, w, sideColor);
      push(x, -0.4, w, sideColor);
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Stable seed per track id, so a world lays itself out the same way every run. */
function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
