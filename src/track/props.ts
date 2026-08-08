/**
 * Prop geometry factories.
 *
 * Repo rule: if there will ever be more than eight of a thing, it is an
 * InstancedMesh from day one. Each prop type is therefore ONE merged geometry
 * with baked vertex colours, so the whole scattering costs one draw call.
 *
 * Per-instance variety comes from `PropPlacement.tint`, which rides along on
 * `InstancedMesh.instanceColor` and MULTIPLIES the baked vertex colour. That is
 * why every palette entry here is a fairly bright colour: a tint of 0xffffff is
 * "as authored", and everything else darkens or shifts it. One geometry, one
 * draw call, and no two trees in the forest quite the same shade.
 *
 * SEGMENT COUNTS ARE A BUDGET, not a detail setting. A batch covers the whole
 * lap and is drawn with culling off, so every triangle here is multiplied by a
 * few hundred and paid for on every single frame — including the ones behind
 * the camera. A sphere at (6, 4) reads exactly the same at racing speed as one
 * at (12, 8) and costs a quarter as much, so the low numbers below are load
 * bearing. `tests/…` and the smoke test hold the total to 90k triangles.
 */
import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  Matrix4,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { mergeParts, type GeometryPart } from '../render/geometry';
import type { PropId } from './TrackDef';

const t = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);

const scaled = (sx: number, sy: number, sz: number, x = 0, y = 0, z = 0) =>
  new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeScale(sx, sy, sz));

/** Translate, then yaw, then roll, then pitch, then scale. */
function trs(
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  ry = 0,
  rz = 0,
  rx = 0,
): Matrix4 {
  return new Matrix4()
    .makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationY(ry))
    .multiply(new Matrix4().makeRotationZ(rz))
    .multiply(new Matrix4().makeRotationX(rx))
    .multiply(new Matrix4().makeScale(sx, sy, sz));
}

/* ------------------------------------------------------------- forest ----- */

/** Broadleaf tree: tapered trunk, a forked limb, three canopy blobs. */
function tree(): BufferGeometry {
  const parts: GeometryPart[] = [
    { geometry: new CylinderGeometry(0.3, 0.62, 3.6, 5, 1, true), matrix: t(0, 1.8, 0), color: 0x6b4a2a },
    // A stubby limb, so the silhouette is not a lollipop.
    {
      geometry: new CylinderGeometry(0.14, 0.24, 1.9, 4, 1, true),
      matrix: trs(-0.55, 3.3, 0.2, 1, 1, 1, 0, 0.6),
      color: 0x76522e,
    },
    // Canopy: overlapping blobs rather than one cone. Three shades of green,
    // and the tint then varies the whole thing per instance.
    { geometry: new SphereGeometry(1.9, 6, 4), matrix: scaled(1, 0.82, 1, 0, 4.7, 0), color: 0x3d9440 },
    { geometry: new SphereGeometry(1.35, 5, 3), matrix: scaled(1, 0.85, 1, -1.35, 4.1, 0.5), color: 0x2f7d33 },
    { geometry: new SphereGeometry(1.2, 5, 3), matrix: scaled(1, 0.9, 1, 0.5, 5.6, -0.4), color: 0x56c25a },
  ];
  return mergeParts(parts);
}

/** Conifer: straight trunk, four stacked skirts. Reads instantly as "forest". */
function pine(): BufferGeometry {
  const parts: GeometryPart[] = [
    { geometry: new CylinderGeometry(0.22, 0.4, 2.4, 5, 1, true), matrix: t(0, 1.2, 0), color: 0x5d3f24 },
  ];
  const greens = [0x246b2c, 0x2c7d33, 0x35913b, 0x3ea344];
  for (let i = 0; i < 4; i++) {
    parts.push({
      geometry: new ConeGeometry(2.1 - i * 0.42, 2.2 - i * 0.28, 6, 1, true),
      matrix: t(0, 2.3 + i * 1.35, 0),
      color: greens[i] ?? 0x2f7d33,
    });
  }
  return mergeParts(parts);
}

/**
 * Jungle giant: a tall buttressed trunk with a wide flat crown and hanging
 * vines. Deliberately much bigger than the rest so the forest has a canopy
 * layer instead of being one uniform height.
 */
function jungleTree(): BufferGeometry {
  const parts: GeometryPart[] = [
    { geometry: new CylinderGeometry(0.55, 1.0, 9.5, 6, 1, true), matrix: t(0, 4.75, 0), color: 0x6f5133 },
  ];

  // Buttress roots.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    parts.push({
      geometry: new BoxGeometry(1, 1, 1),
      matrix: trs(Math.cos(a) * 0.9, 0.9, Math.sin(a) * 0.9, 1.5, 1.8, 0.45, -a, 0.2),
      color: 0x5e4429,
    });
  }

  // Flat spreading crown.
  parts.push({
    geometry: new SphereGeometry(4.2, 7, 4),
    matrix: scaled(1, 0.42, 1, 0, 10.2, 0),
    color: 0x2c8433,
  });
  parts.push({
    geometry: new SphereGeometry(2.6, 5, 3),
    matrix: scaled(1, 0.5, 1, -2.6, 9.4, 1.4),
    color: 0x21702a,
  });
  parts.push({
    geometry: new SphereGeometry(2.4, 5, 3),
    matrix: scaled(1, 0.5, 1, 2.5, 9.6, -1.5),
    color: 0x3ba342,
  });

  // Vines: thin boxes dangling out of the crown.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 1.1;
    parts.push({
      geometry: new BoxGeometry(0.16, 3.4 + (i % 3) * 1.2, 0.16),
      matrix: t(Math.cos(a) * 3.1, 8.2 - (i % 3) * 0.6, Math.sin(a) * 3.1),
      color: 0x3f8f36,
    });
  }

  return mergeParts(parts);
}

/** Palm: a curved trunk built from stacked segments, fronds and coconuts. */
function palm(): BufferGeometry {
  const parts: GeometryPart[] = [];

  // Trunk leans and curves — five short segments walking along an arc. Open
  // ended: the caps are inside the neighbouring segment and never visible.
  const SEGMENTS = 5;
  let x = 0;
  let y = 0;
  let lean = 0.16;
  for (let i = 0; i < SEGMENTS; i++) {
    const h = 1.5;
    parts.push({
      geometry: new CylinderGeometry(0.26 - i * 0.026, 0.34 - i * 0.026, h * 1.06, 5, 1, true),
      matrix: trs(x + Math.sin(lean) * h * 0.5, y + Math.cos(lean) * h * 0.5, 0, 1, 1, 1, 0, -lean),
      color: i % 2 === 0 ? 0x8a6a3c : 0x977745,
    });
    x += Math.sin(lean) * h;
    y += Math.cos(lean) * h;
    lean += 0.07;
  }

  // Seven fronds fanned around the top, each drooping.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    parts.push({
      geometry: new BoxGeometry(1, 1, 1),
      matrix: trs(
        x + Math.cos(a) * 1.7,
        y + 0.35,
        Math.sin(a) * 1.7,
        3.6,
        0.14,
        0.95,
        -a,
        0.5,
      ),
      color: i % 2 === 0 ? 0x35a03a : 0x46b84a,
    });
  }

  // Coconuts.
  for (let i = 0; i < 2; i++) {
    const a = (i / 2) * Math.PI * 2 + 0.5;
    parts.push({
      geometry: new IcosahedronGeometry(0.3, 0),
      matrix: t(x + Math.cos(a) * 0.5, y - 0.1, Math.sin(a) * 0.5),
      color: 0x5b3f22,
    });
  }

  return mergeParts(parts);
}

/* ------------------------------------------------------ fun undergrowth --- */

/** Giant fly-agaric mushroom — the headline "this is not a real forest" prop. */
function mushroom(): BufferGeometry {
  const parts: GeometryPart[] = [
    // Fat stem with a skirt.
    { geometry: new CylinderGeometry(0.62, 0.95, 3.4, 7, 1, true), matrix: t(0, 1.7, 0), color: 0xf3ece0 },
    { geometry: new ConeGeometry(1.15, 0.5, 7), matrix: t(0, 2.55, 0), color: 0xe4d8c4 },
    // Dome cap: a squashed half sphere.
    {
      geometry: new SphereGeometry(2.6, 9, 4, 0, Math.PI * 2, 0, Math.PI * 0.55),
      matrix: scaled(1, 0.85, 1, 0, 3.3, 0),
      color: 0xd8231f,
    },
    // Gills under the cap.
    { geometry: new CylinderGeometry(2.35, 2.1, 0.3, 9), matrix: t(0, 3.4, 0), color: 0xf6e9d2 },
  ];

  // White spots, pressed onto the dome. Icosahedra rather than spheres: at this
  // size the facets are invisible and it is a fifth of the triangles.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.7;
    const r = 1.1 + (i % 3) * 0.5;
    const h = 4.35 - (r / 2.6) * (r / 2.6) * 1.5;
    parts.push({
      geometry: new IcosahedronGeometry(0.34 + (i % 2) * 0.1, 0),
      matrix: scaled(1, 0.55, 1, Math.cos(a) * r, h, Math.sin(a) * r),
      color: 0xfff6ee,
    });
  }

  return mergeParts(parts);
}

/** Arching fern, for the jungle floor. */
function fern(): BufferGeometry {
  const parts: GeometryPart[] = [
    { geometry: new IcosahedronGeometry(0.45, 0), matrix: scaled(1, 0.6, 1, 0, 0.2, 0), color: 0x2b6b26 },
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push({
      geometry: new BoxGeometry(1, 1, 1),
      matrix: trs(Math.cos(a) * 0.9, 0.85, Math.sin(a) * 0.9, 2.0, 0.1, 0.42, -a, 0.75),
      color: i % 2 === 0 ? 0x3f9c39 : 0x54b84c,
    });
  }
  return mergeParts(parts);
}

/** Oversized cartoon flower. Colour comes from the per-instance tint. */
function flower(): BufferGeometry {
  const parts: GeometryPart[] = [
    { geometry: new CylinderGeometry(0.1, 0.13, 2.2, 4, 1, true), matrix: t(0, 1.1, 0), color: 0x3f9c39 },
    // Two leaves partway up.
    {
      geometry: new IcosahedronGeometry(0.55, 0),
      matrix: trs(0.45, 0.9, 0, 1, 0.28, 0.55, 0, 0.5),
      color: 0x4bbb4f,
    },
    {
      geometry: new IcosahedronGeometry(0.5, 0),
      matrix: trs(-0.4, 1.35, 0.15, 1, 0.28, 0.55, 0, -0.5),
      color: 0x54b84c,
    },
    { geometry: new IcosahedronGeometry(0.44, 0), matrix: t(0, 2.35, 0), color: 0xffd84a },
  ];
  // Petals as flat five-sided cones: the same cartoon silhouette as squashed
  // spheres for a sixth of the triangles.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push({
      geometry: new ConeGeometry(0.36, 0.9, 4),
      matrix: trs(Math.cos(a) * 0.6, 2.32, Math.sin(a) * 0.6, 1, 1, 0.5, -a, -Math.PI / 2),
      color: 0xff5f8d,
    });
  }
  return mergeParts(parts);
}

function bush(): BufferGeometry {
  return mergeParts([
    { geometry: new SphereGeometry(1.15, 6, 4), matrix: scaled(1.3, 0.8, 1.2, 0, 0.75, 0), color: 0x3aa03e },
    { geometry: new SphereGeometry(0.85, 5, 3), matrix: t(0.95, 0.62, -0.5), color: 0x4bbb4f },
    { geometry: new SphereGeometry(0.7, 5, 3), matrix: t(-0.75, 0.55, 0.6), color: 0x2f8c33 },
    // A couple of berries, so it is not just a green ball.
    { geometry: new IcosahedronGeometry(0.18, 0), matrix: t(0.3, 1.35, 0.4), color: 0xff5f5f },
  ]);
}

/* --------------------------------------------------------------- stone ---- */

function rock(): BufferGeometry {
  return mergeParts([
    { geometry: new IcosahedronGeometry(1.5, 0), matrix: scaled(1.3, 0.85, 1.1, 0, 0.7, 0), color: 0x7d7f83 },
    { geometry: new IcosahedronGeometry(0.9, 0), matrix: scaled(1, 0.8, 1, 1.2, 0.4, 0.6), color: 0x92959a },
    { geometry: new IcosahedronGeometry(0.6, 0), matrix: scaled(1, 0.8, 1, -1.1, 0.3, -0.5), color: 0x6c6f74 },
  ]);
}

/** Layered mesa boulder — a landmark, not scatter. */
function boulder(): BufferGeometry {
  return mergeParts([
    { geometry: new CylinderGeometry(3.4, 4.2, 2.6, 7), matrix: t(0, 1.3, 0), color: 0xb4713f },
    { geometry: new CylinderGeometry(2.6, 3.3, 2.2, 7), matrix: trs(0.3, 3.6, -0.2, 1, 1, 1, 0.5), color: 0xc98a4f },
    { geometry: new CylinderGeometry(1.5, 2.5, 2.0, 6), matrix: trs(-0.3, 5.6, 0.3, 1, 1, 1, 1.1), color: 0xa96336 },
    { geometry: new IcosahedronGeometry(1.1, 0), matrix: scaled(1, 0.8, 1, 0.2, 7.0, 0), color: 0xd39a63 },
  ]);
}

/* -------------------------------------------------------------- desert ---- */

/** Saguaro cactus: trunk, two raised arms, a flower on top. */
function cactus(): BufferGeometry {
  const body = 0x3f8f4c;
  const parts: GeometryPart[] = [
    { geometry: new CylinderGeometry(0.62, 0.75, 5.6, 6, 1, true), matrix: t(0, 2.8, 0), color: body },
    { geometry: new SphereGeometry(0.62, 6, 4), matrix: t(0, 5.6, 0), color: body },
  ];

  // Arms: a horizontal elbow plus a vertical forearm, on both sides.
  const arm = (side: number, elbowY: number, len: number) => {
    parts.push({
      geometry: new CylinderGeometry(0.36, 0.4, len, 6, 1, true),
      matrix: trs(side * (0.55 + len * 0.35), elbowY, 0, 1, 1, 1, 0, Math.PI / 2),
      color: body,
    });
    parts.push({
      geometry: new CylinderGeometry(0.34, 0.4, 1.9, 6, 1, true),
      matrix: t(side * (0.55 + len * 0.7), elbowY + 0.9, 0),
      color: body,
    });
    parts.push({
      geometry: new SphereGeometry(0.34, 6, 4),
      matrix: t(side * (0.55 + len * 0.7), elbowY + 1.85, 0),
      color: body,
    });
  };
  arm(1, 3.2, 1.5);
  arm(-1, 2.2, 1.2);

  // Blossoms.
  parts.push({ geometry: new IcosahedronGeometry(0.32, 0), matrix: scaled(1, 0.6, 1, 0, 6.1, 0), color: 0xffe066 });
  parts.push({ geometry: new IcosahedronGeometry(0.26, 0), matrix: scaled(1, 0.6, 1, 1.6, 5.2, 0), color: 0xff8fb3 });

  return mergeParts(parts);
}

/** Barrel cactus: a ribbed ball with a pink crown. */
function cactusBall(): BufferGeometry {
  const parts: GeometryPart[] = [
    { geometry: new SphereGeometry(1.0, 7, 5), matrix: scaled(1, 1.15, 1, 0, 1.0, 0), color: 0x47a055 },
  ];
  // Ribs.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    parts.push({
      geometry: new BoxGeometry(0.1, 1.9, 0.16),
      matrix: trs(Math.cos(a) * 0.92, 1.0, Math.sin(a) * 0.92, 1, 1, 1, -a),
      color: 0x66bd6f,
    });
  }
  parts.push({ geometry: new IcosahedronGeometry(0.38, 0), matrix: scaled(1, 0.55, 1, 0, 2.15, 0), color: 0xff6f9c });
  return mergeParts(parts);
}

/* -------------------------------------------------------- built things ---- */

/** Thatched hut. Village dressing for the jungle and the beach. */
function hut(): BufferGeometry {
  const parts: GeometryPart[] = [
    { geometry: new CylinderGeometry(2.2, 2.4, 2.4, 7, 1, true), matrix: t(0, 1.2, 0), color: 0xd9c08a },
    { geometry: new ConeGeometry(3.2, 2.6, 7), matrix: t(0, 3.5, 0), color: 0x9a6b34 },
    { geometry: new ConeGeometry(1.7, 1.2, 7), matrix: t(0, 5.0, 0), color: 0xb07d3e },
    // Doorway, plus two window squares.
    { geometry: new BoxGeometry(1.0, 1.6, 0.3), matrix: t(0, 0.8, 2.3), color: 0x3d2a18 },
    { geometry: new BoxGeometry(0.6, 0.6, 0.3), matrix: t(-1.7, 1.5, 1.6), color: 0x3d2a18 },
    { geometry: new BoxGeometry(0.3, 0.6, 0.6), matrix: t(2.2, 1.5, -0.6), color: 0x3d2a18 },
  ];
  return mergeParts(parts);
}

/** Tiki totem: stacked carved faces with wings. */
function totem(): BufferGeometry {
  const parts: GeometryPart[] = [];
  const woods = [0x8a5a2f, 0xa06c38, 0x744a26];
  for (let i = 0; i < 3; i++) {
    parts.push({
      geometry: new BoxGeometry(1.5, 1.5, 1.5),
      matrix: t(0, 0.75 + i * 1.5, 0),
      color: woods[i] ?? 0x8a5a2f,
    });
    // Eyes.
    for (const side of [-0.4, 0.4]) {
      parts.push({
        geometry: new BoxGeometry(0.28, 0.28, 0.16),
        matrix: t(side, 1.1 + i * 1.5, 0.78),
        color: 0xf3ece0,
      });
    }
    // Mouth.
    parts.push({
      geometry: new BoxGeometry(0.9, 0.2, 0.14),
      matrix: t(0, 0.5 + i * 1.5, 0.78),
      color: 0x2a1a0e,
    });
  }
  // Wings on the top block.
  for (const side of [-1, 1]) {
    parts.push({
      geometry: new BoxGeometry(1.2, 0.5, 0.2),
      matrix: trs(side * 1.25, 4.4, 0, 1, 1, 1, 0, side * 0.35),
      color: 0xcb0f13,
    });
  }
  parts.push({ geometry: new ConeGeometry(1.0, 1.0, 6), matrix: t(0, 5.0, 0), color: 0xffc21a });
  return mergeParts(parts);
}

/** Beach parasol: pole plus a striped canopy. */
function parasol(): BufferGeometry {
  const parts: GeometryPart[] = [
    { geometry: new CylinderGeometry(0.09, 0.09, 3.4, 4, 1, true), matrix: t(0, 1.7, 0), color: 0xe8e2d6 },
  ];
  // The canopy is six alternating wedges rather than one cone, because the
  // stripes are the whole point of a parasol.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push({
      geometry: new ConeGeometry(1.15, 0.7, 3),
      matrix: trs(Math.cos(a) * 1.15, 3.2, Math.sin(a) * 1.15, 1, 1, 1, -a, 0.35),
      color: i % 2 === 0 ? 0xcb0f13 : 0xf7f7f7,
    });
  }
  parts.push({ geometry: new IcosahedronGeometry(0.24, 0), matrix: t(0, 3.7, 0), color: 0xffc21a });
  return mergeParts(parts);
}

/** Flag on a pole — cheap movement-free "this place is busy" dressing. */
function banner(): BufferGeometry {
  return mergeParts([
    { geometry: new CylinderGeometry(0.11, 0.13, 6.5, 5), matrix: t(0, 3.25, 0), color: 0xe8e2d6 },
    { geometry: new BoxGeometry(2.4, 1.5, 0.1), matrix: t(1.25, 5.6, 0), color: 0xcb0f13 },
    { geometry: new BoxGeometry(2.4, 0.45, 0.14), matrix: t(1.25, 5.6, 0), color: 0xf7f7f7 },
    { geometry: new SphereGeometry(0.24, 6, 4), matrix: t(0, 6.6, 0), color: 0xffc21a },
  ]);
}

/** Crystal cluster, for the colder / stranger worlds. */
function crystal(): BufferGeometry {
  const parts: GeometryPart[] = [];
  const shards: [number, number, number, number][] = [
    [0, 0, 2.6, 0],
    [0.9, 0.5, 1.7, 0.4],
    [-0.8, -0.6, 1.9, -0.35],
    [0.2, -1.0, 1.2, 0.25],
  ];
  for (let i = 0; i < shards.length; i++) {
    const [x, z, h, lean] = shards[i]!;
    parts.push({
      geometry: new OctahedronGeometry(0.8, 0),
      matrix: trs(x, h * 0.5, z, 0.55, h / 1.6, 0.55, i, lean),
      color: i % 2 === 0 ? 0x7ce4ff : 0xb9f2ff,
    });
  }
  return mergeParts(parts);
}

/**
 * Hot-air balloon. The geometry is authored FLOATING — it sits 26 m above its
 * placement point with nothing underneath — which is how a prop gets into the
 * sky without the placement schema needing a height axis.
 */
function balloon(): BufferGeometry {
  const Y = 26;
  const parts: GeometryPart[] = [
    { geometry: new SphereGeometry(3.2, 8, 6), matrix: scaled(1, 1.25, 1, 0, Y + 4, 0), color: 0xcb0f13 },
    { geometry: new SphereGeometry(3.0, 8, 3, 0, Math.PI * 2, 0, 0.9), matrix: scaled(1, 1.25, 1, 0, Y + 4.4, 0), color: 0xffc21a },
    { geometry: new ConeGeometry(1.6, 1.8, 7), matrix: trs(0, Y + 0.4, 0, 1, 1, 1, 0, Math.PI), color: 0xf7f7f7 },
    { geometry: new BoxGeometry(1.5, 1.2, 1.5), matrix: t(0, Y - 1.1, 0), color: 0x8a5a2f },
  ];
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]] as const) {
    parts.push({
      geometry: new BoxGeometry(0.08, 1.2, 0.08),
      matrix: t(x, Y - 0.2, z),
      color: 0x3d2a18,
    });
  }
  return mergeParts(parts);
}

/* ------------------------------------------------------- track furniture -- */

function post(): BufferGeometry {
  return mergeParts([
    { geometry: new BoxGeometry(0.25, 0.95, 0.25), matrix: t(0, 0.48, 0), color: 0xcb0f13 },
    { geometry: new BoxGeometry(0.3, 0.2, 0.3), matrix: t(0, 1.0, 0), color: 0xf2f2f2 },
  ]);
}

function sign(): BufferGeometry {
  return mergeParts([
    { geometry: new CylinderGeometry(0.13, 0.13, 3, 5), matrix: t(0, 1.5, 0), color: 0x555a60 },
    { geometry: new BoxGeometry(2.4, 1.2, 0.18), matrix: t(0, 3.2, 0), color: 0xffc21a },
    { geometry: new BoxGeometry(2.0, 0.28, 0.24), matrix: t(0, 3.2, 0), color: 0xcb0f13 },
  ]);
}

/**
 * Full gateway arch spanning the track. Local +X is track-right, so the two
 * legs sit at x = ±LEG and the beam runs across.
 *
 * One prop rather than two half-arches: same look, half the draw calls.
 */
function arch(): BufferGeometry {
  const LEG = 9.6;
  const H = 9.2;
  const parts: GeometryPart[] = [];

  for (const side of [-1, 1]) {
    parts.push({
      geometry: new BoxGeometry(0.8, H, 0.8),
      matrix: trs(side * LEG, H / 2, 0, 1, 1, 1, 0, side * 0.06),
      color: 0xcb0f13,
    });
    // Footing block, so the leg does not float on uneven ground.
    parts.push({
      geometry: new BoxGeometry(1.5, 0.7, 1.5),
      matrix: t(side * LEG, 0.3, 0),
      color: 0x2a2f36,
    });
  }

  parts.push({
    geometry: new BoxGeometry(LEG * 2 + 1.4, 1.3, 1.1),
    matrix: t(0, H + 0.5, 0),
    color: 0xf7f7f7,
  });
  parts.push({
    geometry: new BoxGeometry(LEG * 2 + 1.4, 0.4, 1.2),
    matrix: t(0, H + 0.5, 0),
    color: 0xcb0f13,
  });
  // Pennants along the beam.
  for (let i = -3; i <= 3; i++) {
    parts.push({
      geometry: new ConeGeometry(0.42, 1.0, 3),
      matrix: trs(i * 2.6, H + 1.6, 0, 1, 1, 1, 0, 0, Math.PI),
      color: i % 2 === 0 ? 0xffc21a : 0x16a8e8,
    });
  }

  return mergeParts(parts);
}

/** Flat ring of stones, used to break up big empty patches of ground. */
function stoneRing(): BufferGeometry {
  return mergeParts([
    { geometry: new TorusGeometry(2.4, 0.42, 5, 9), matrix: trs(0, 0.3, 0, 1, 1, 1, 0, 0, Math.PI / 2), color: 0x8d8f94 },
    { geometry: new IcosahedronGeometry(0.7, 0), matrix: scaled(1, 0.6, 1, 0, 0.3, 0), color: 0x6c6f74 },
  ]);
}

const FACTORIES: Record<PropId, () => BufferGeometry> = {
  tree,
  pine,
  jungleTree,
  palm,
  mushroom,
  fern,
  flower,
  bush,
  rock,
  boulder,
  cactus,
  cactusBall,
  hut,
  totem,
  parasol,
  banner,
  crystal,
  balloon,
  stoneRing,
  post,
  sign,
  arch,
};

export function propGeometry(id: PropId): BufferGeometry {
  return FACTORIES[id]();
}
