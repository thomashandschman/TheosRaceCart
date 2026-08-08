/**
 * Prop geometry factories.
 *
 * Repo rule: if there will ever be more than eight of a thing, it is an
 * InstancedMesh from day one. Each prop type is therefore ONE merged geometry
 * with baked vertex colours, so the whole scattering costs one draw call.
 */
import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  Matrix4,
  SphereGeometry,
  type BufferGeometry,
} from 'three';
import { mergeParts, type GeometryPart } from '../render/geometry';
import type { PropId } from './TrackDef';

const t = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);

const scaled = (sx: number, sy: number, sz: number, x = 0, y = 0, z = 0) =>
  new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeScale(sx, sy, sz));

function tree(): BufferGeometry {
  return mergeParts([
    { geometry: new CylinderGeometry(0.34, 0.5, 3.2, 6), matrix: t(0, 1.6, 0), color: 0x6b4a2a },
    { geometry: new ConeGeometry(2.3, 3.6, 7), matrix: t(0, 4.4, 0), color: 0x2f7d33 },
    { geometry: new ConeGeometry(1.7, 2.8, 7), matrix: t(0, 6.2, 0), color: 0x3d9440 },
  ]);
}

function palm(): BufferGeometry {
  const parts: GeometryPart[] = [
    { geometry: new CylinderGeometry(0.26, 0.42, 6.2, 6), matrix: t(0, 3.1, 0), color: 0x8a6a3c },
  ];
  // Six fronds fanned around the top.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const m = new Matrix4()
      .makeTranslation(Math.cos(a) * 1.5, 6.3, Math.sin(a) * 1.5)
      .multiply(new Matrix4().makeRotationY(-a))
      .multiply(new Matrix4().makeRotationZ(0.55))
      .multiply(new Matrix4().makeScale(3.2, 0.16, 0.9));
    parts.push({ geometry: new BoxGeometry(1, 1, 1), matrix: m, color: 0x35a03a });
  }
  return mergeParts(parts);
}

function rock(): BufferGeometry {
  return mergeParts([
    { geometry: new IcosahedronGeometry(1.5, 0), matrix: scaled(1.3, 0.85, 1.1, 0, 0.7, 0), color: 0x7d7f83 },
    { geometry: new IcosahedronGeometry(0.9, 0), matrix: scaled(1, 0.8, 1, 1.2, 0.4, 0.6), color: 0x92959a },
  ]);
}

function bush(): BufferGeometry {
  return mergeParts([
    { geometry: new SphereGeometry(1.1, 7, 5), matrix: scaled(1.3, 0.8, 1.2, 0, 0.75, 0), color: 0x3aa03e },
    { geometry: new SphereGeometry(0.8, 6, 4), matrix: t(0.9, 0.6, -0.5), color: 0x4bbb4f },
  ]);
}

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
  ]);
}

/** Half of a gateway arch; the two halves lean toward each other. */
function archHalf(lean: number): BufferGeometry {
  return mergeParts([
    {
      geometry: new BoxGeometry(0.7, 9, 0.7),
      matrix: new Matrix4().makeTranslation(0, 4.5, 0).multiply(new Matrix4().makeRotationZ(lean)),
      color: 0xcb0f13,
    },
    {
      geometry: new BoxGeometry(1.4, 1.0, 1.4),
      matrix: t(0, 9.2, 0),
      color: 0xffc21a,
    },
  ]);
}

const FACTORIES: Record<PropId, () => BufferGeometry> = {
  tree,
  palm,
  rock,
  bush,
  post,
  sign,
  archLeft: () => archHalf(-0.12),
  archRight: () => archHalf(0.12),
};

export function propGeometry(id: PropId): BufferGeometry {
  return FACTORIES[id]();
}
