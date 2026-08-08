/**
 * Procedural low-poly car built from primitives — no glTF assets, so the bundle
 * stays tiny and a new car is pure data.
 *
 * Per car: one chassis mesh, one InstancedMesh for the four wheels, one driver
 * mesh, one shadow quad. Four draw calls, and the mega aura only exists while
 * mega mode is running.
 */
import {
  BackSide,
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  SphereGeometry,
  type BufferGeometry,
} from 'three';
import { ELEMENTS, type VehicleDef } from '../vehicles/VehicleDef';
import { mergeParts, type GeometryPart } from './geometry';

const WHEEL_POSITIONS: [number, number][] = [
  [-0.78, -1.15], // [x, z] — front left
  [0.78, -1.15], // front right
  [-0.82, 1.25], // rear left
  [0.82, 1.25], // rear right
];

function t(x: number, y: number, z: number): Matrix4 {
  return new Matrix4().makeTranslation(x, y, z);
}

function trs(
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  ry = 0,
  rz = 0,
): Matrix4 {
  return new Matrix4()
    .makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationY(ry))
    .multiply(new Matrix4().makeRotationZ(rz))
    .multiply(new Matrix4().makeScale(sx, sy, sz));
}

/** Body silhouettes, so the four cars differ at a glance and not just in paint. */
function bodyParts(def: VehicleDef, paint: number, accent: number): GeometryPart[] {
  const parts: GeometryPart[] = [];

  switch (def.visual.body) {
    case 'wedge':
      // Low and pointy: reads as "fastest".
      parts.push({ geometry: new BoxGeometry(1.7, 0.5, 3.5), matrix: t(0, 0.42, 0), color: paint });
      parts.push({
        geometry: new ConeGeometry(0.85, 1.3, 4),
        matrix: trs(0, 0.42, -2.1, 1, 1, 1, Math.PI / 4, Math.PI / 2),
        color: paint,
      });
      parts.push({ geometry: new BoxGeometry(1.1, 0.5, 1.1), matrix: t(0, 0.86, 0.35), color: accent });
      break;

    case 'muscle':
      // Chunky with a big rear wing.
      parts.push({ geometry: new BoxGeometry(1.9, 0.62, 3.4), matrix: t(0, 0.46, 0), color: paint });
      parts.push({ geometry: new BoxGeometry(1.5, 0.55, 1.4), matrix: t(0, 0.98, 0.4), color: accent });
      parts.push({ geometry: new BoxGeometry(2.0, 0.12, 0.6), matrix: t(0, 1.25, 1.7), color: accent });
      parts.push({ geometry: new BoxGeometry(0.14, 0.42, 0.5), matrix: t(-0.85, 1.02, 1.7), color: accent });
      parts.push({ geometry: new BoxGeometry(0.14, 0.42, 0.5), matrix: t(0.85, 1.02, 1.7), color: accent });
      break;

    case 'blob':
      // Rounded and heavy.
      parts.push({
        geometry: new SphereGeometry(1.15, 8, 6),
        matrix: trs(0, 0.62, 0, 0.85, 0.62, 1.55),
        color: paint,
      });
      parts.push({
        geometry: new SphereGeometry(0.72, 7, 5),
        matrix: trs(0, 1.05, 0.3, 1, 0.8, 1),
        color: accent,
      });
      break;

    case 'boat':
      // Hull shape with an upturned nose.
      parts.push({ geometry: new BoxGeometry(1.75, 0.45, 3.3), matrix: t(0, 0.44, 0), color: paint });
      parts.push({
        geometry: new BoxGeometry(1.6, 0.42, 1.1),
        matrix: trs(0, 0.6, -1.75, 1, 1, 1, 0, 0.22),
        color: paint,
      });
      parts.push({ geometry: new BoxGeometry(1.15, 0.5, 1.2), matrix: t(0, 0.9, 0.3), color: accent });
      break;
  }

  return parts;
}

/** Roof decoration that says which element this is, even from behind. */
function topperParts(def: VehicleDef, fx: number): GeometryPart[] {
  const parts: GeometryPart[] = [];

  switch (def.visual.topper) {
    case 'bolts':
      for (const side of [-1, 1]) {
        parts.push({
          geometry: new BoxGeometry(0.16, 0.7, 0.16),
          matrix: trs(side * 0.62, 1.28, -0.15, 1, 1, 1, 0, side * 0.5),
          color: fx,
        });
        parts.push({
          geometry: new BoxGeometry(0.16, 0.6, 0.16),
          matrix: trs(side * 0.75, 1.62, -0.4, 1, 1, 1, 0, -side * 0.5),
          color: fx,
        });
      }
      break;

    case 'flames':
      for (let i = 0; i < 3; i++) {
        parts.push({
          geometry: new ConeGeometry(0.3, 0.95 - i * 0.14, 5),
          matrix: t((i - 1) * 0.55, 1.45, -0.2 + i * 0.15),
          color: i % 2 === 0 ? fx : 0xffe066,
        });
      }
      break;

    case 'bubbles':
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        parts.push({
          geometry: new IcosahedronGeometry(0.3 + (i % 2) * 0.12, 0),
          matrix: t(Math.cos(a) * 0.6, 1.35 + (i % 2) * 0.2, Math.sin(a) * 0.75),
          color: fx,
        });
      }
      break;

    case 'waves':
      for (let i = 0; i < 3; i++) {
        parts.push({
          geometry: new CylinderGeometry(0.42 - i * 0.06, 0.42 - i * 0.06, 0.14, 6, 1, false, 0, Math.PI),
          matrix: trs((i - 1) * 0.55, 1.32, 0.1, 1, 1, 1, Math.PI / 2, Math.PI / 2),
          color: fx,
        });
      }
      break;
  }

  return parts;
}

function buildChassis(def: VehicleDef): BufferGeometry {
  const el = ELEMENTS[def.element];
  const parts = [...bodyParts(def, el.color, el.accent), ...topperParts(def, el.fx)];

  // Exhaust nozzles: the element's "drive".
  for (const side of [-1, 1]) {
    parts.push({
      geometry: new CylinderGeometry(0.22, 0.28, 0.5, 6),
      matrix: trs(side * 0.5, 0.48, 1.85, 1, 1, 1, 0, Math.PI / 2),
      color: el.fx,
    });
  }

  return mergeParts(parts);
}

function buildDriver(def: VehicleDef): BufferGeometry {
  const el = ELEMENTS[def.element];
  return mergeParts([
    { geometry: new CylinderGeometry(0.24, 0.3, 0.55, 6), matrix: t(0, 0.15, 0), color: el.fx },
    { geometry: new SphereGeometry(0.27, 7, 5), matrix: t(0, 0.6, 0), color: 0xf5cfa8 },
    // Helmet in the element colour, so you can tell drivers apart mid-air.
    {
      geometry: new SphereGeometry(0.31, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.62),
      matrix: t(0, 0.62, 0),
      color: el.color,
    },
  ]);
}

export interface CarViewHandle {
  root: Object3D;
  /** The driver, so destruction can eject them and repair can put them back. */
  driver: Object3D;
  setMega(active: boolean): void;
  setVisible(visible: boolean): void;
  /** Blink while invulnerable after a repair. */
  setBlink(active: boolean, time: number): void;
  /** Spins the wheels and steers the front pair. */
  updateWheels(speed: number, steer: number, dt: number): void;
  dispose(): void;
}

export function createCarView(def: VehicleDef): CarViewHandle {
  const el = ELEMENTS[def.element];
  const root = new Object3D();
  root.scale.setScalar(def.visual.scale);

  const chassisGeo = buildChassis(def);
  const normalMat = new MeshLambertMaterial({ vertexColors: true });
  // Mega: unlit and blazing. Basic ignores the vertex-colour attribute, so the
  // whole car reads as being made of its element.
  const megaMat = new MeshBasicMaterial({ color: el.megaColor });
  // Typed as the base Mesh so the material can be swapped for the mega look.
  const chassis: Mesh = new Mesh(chassisGeo, normalMat);
  root.add(chassis);

  const driverGeo = buildDriver(def);
  const driverMat = new MeshLambertMaterial({ vertexColors: true });
  const driver = new Mesh(driverGeo, driverMat);
  driver.position.set(0, 0.78, 0.3);
  root.add(driver);

  // Wheels: one InstancedMesh, so all four cost a single draw call.
  const r = def.visual.wheelRadius;
  const wheelGeo = new CylinderGeometry(r, r, 0.34, 8);
  const wheelMat = new MeshLambertMaterial({ color: 0x1a1a1f });
  const wheels = new InstancedMesh(wheelGeo, wheelMat, 4);
  wheels.frustumCulled = false;
  root.add(wheels);

  // Mega aura: an inverted, slightly larger shell. Only added while mega runs.
  const auraGeo = new IcosahedronGeometry(2.4, 1);
  const auraMat = new MeshBasicMaterial({
    color: el.megaColor,
    transparent: true,
    opacity: 0.24,
    side: BackSide,
    depthWrite: false,
  });
  const aura = new Mesh(auraGeo, auraMat);
  aura.position.y = 0.7;

  const dummy = new Object3D();
  let spin = 0;

  const updateWheels = (speed: number, steer: number, dt: number) => {
    spin += (speed / Math.max(0.1, r)) * dt;
    for (let i = 0; i < 4; i++) {
      const [x, z] = WHEEL_POSITIONS[i]!;
      dummy.position.set(x, r, z);
      // Cylinder's axis is +Y, so lay it on its side, then steer and spin.
      dummy.rotation.set(0, 0, 0);
      dummy.rotateY(i < 2 ? steer * 0.5 : 0);
      dummy.rotateZ(Math.PI / 2);
      dummy.rotateY(spin);
      dummy.updateMatrix();
      wheels.setMatrixAt(i, dummy.matrix);
    }
    wheels.instanceMatrix.needsUpdate = true;
  };

  updateWheels(0, 0, 0);

  let megaActive = false;

  return {
    root,
    driver,

    setMega(active) {
      if (active === megaActive) return;
      megaActive = active;
      chassis.material = active ? megaMat : normalMat;
      if (active) root.add(aura);
      else root.remove(aura);
    },

    setVisible(visible) {
      root.visible = visible;
    },

    setBlink(active, time) {
      if (!active) {
        chassis.visible = true;
        driver.visible = true;
        return;
      }
      const on = Math.floor(time * 12) % 2 === 0;
      chassis.visible = on;
      driver.visible = on;
    },

    updateWheels,

    dispose() {
      chassisGeo.dispose();
      driverGeo.dispose();
      wheelGeo.dispose();
      auraGeo.dispose();
      normalMat.dispose();
      megaMat.dispose();
      driverMat.dispose();
      wheelMat.dispose();
      auraMat.dispose();
    },
  };
}
