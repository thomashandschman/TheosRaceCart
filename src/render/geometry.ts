/**
 * Small geometry helpers.
 *
 * Merging is hand-rolled rather than pulling in `BufferGeometryUtils` from
 * three's examples: it is 40 lines, we own it, and every compound prop then
 * costs exactly one draw call as an InstancedMesh.
 */
import { BufferAttribute, BufferGeometry, Color, Matrix4 } from 'three';

export interface GeometryPart {
  geometry: BufferGeometry;
  matrix?: Matrix4;
  /** Baked into a vertex-colour attribute, so one material covers the whole prop. */
  color?: number;
  /**
   * Replaces every normal with this fixed direction.
   *
   * The use case is things that must not be shaded like solid objects — a cloud
   * with real normals gets its underside lit by the hemisphere light's GROUND
   * colour and comes out green. Pointing every normal at the sky makes the
   * whole puff read as bright and lit from above, with no second material and
   * therefore no second draw call.
   */
  normal?: [number, number, number];
}

/**
 * Merges parts into one non-indexed BufferGeometry with position, normal and
 * colour attributes. Source geometries are disposed.
 */
export function mergeParts(parts: GeometryPart[]): BufferGeometry {
  const normalMatrix = new Matrix4();
  const tmpColor = new Color();

  let vertexCount = 0;
  const prepared = parts.map((part) => {
    const geo = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    if (geo !== part.geometry) part.geometry.dispose();
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    vertexCount += geo.getAttribute('position').count;
    return { geo, matrix: part.matrix, color: part.color ?? 0xffffff, normal: part.normal };
  });

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);

  let offset = 0;
  for (const { geo, matrix, color, normal: fixedNormal } of prepared) {
    const pos = geo.getAttribute('position');
    const nrm = geo.getAttribute('normal');
    const count = pos.count;

    if (matrix) {
      normalMatrix.copy(matrix).invert().transpose();
    }
    tmpColor.setHex(color);

    for (let i = 0; i < count; i++) {
      let px = pos.getX(i);
      let py = pos.getY(i);
      let pz = pos.getZ(i);
      let nx = nrm.getX(i);
      let ny = nrm.getY(i);
      let nz = nrm.getZ(i);

      if (matrix) {
        const e = matrix.elements;
        const w = 1 / (e[3]! * px + e[7]! * py + e[11]! * pz + e[15]! || 1);
        const tx = (e[0]! * px + e[4]! * py + e[8]! * pz + e[12]!) * w;
        const ty = (e[1]! * px + e[5]! * py + e[9]! * pz + e[13]!) * w;
        const tz = (e[2]! * px + e[6]! * py + e[10]! * pz + e[14]!) * w;
        px = tx;
        py = ty;
        pz = tz;

        const m = normalMatrix.elements;
        const ax = m[0]! * nx + m[4]! * ny + m[8]! * nz;
        const ay = m[1]! * nx + m[5]! * ny + m[9]! * nz;
        const az = m[2]! * nx + m[6]! * ny + m[10]! * nz;
        const len = Math.hypot(ax, ay, az) || 1;
        nx = ax / len;
        ny = ay / len;
        nz = az / len;
      }

      if (fixedNormal) {
        nx = fixedNormal[0];
        ny = fixedNormal[1];
        nz = fixedNormal[2];
      }

      const j = (offset + i) * 3;
      positions[j] = px;
      positions[j + 1] = py;
      positions[j + 2] = pz;
      normals[j] = nx;
      normals[j + 1] = ny;
      normals[j + 2] = nz;
      colors[j] = tmpColor.r;
      colors[j + 1] = tmpColor.g;
      colors[j + 2] = tmpColor.b;
    }

    offset += count;
    geo.dispose();
  }

  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(positions, 3));
  merged.setAttribute('normal', new BufferAttribute(normals, 3));
  merged.setAttribute('color', new BufferAttribute(colors, 3));
  return merged;
}

/** Radial-gradient blob used for car shadows. Drawn in code — no image assets. */
export function makeBlobTexture(size = 64): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.32)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** Start/finish chequerboard, also drawn in code. */
export function makeCheckerTexture(size = 64, squares = 8): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const cell = size / squares;
  for (let y = 0; y < squares; y++) {
    for (let x = 0; x < squares; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#141414';
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  return canvas;
}
