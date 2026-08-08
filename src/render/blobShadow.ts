/**
 * Fake car shadows.
 *
 * No shadow maps anywhere in this game. A single alpha quad positioned by the
 * ground ray we already cast is cheaper AND reads better: it stays visible for
 * the whole jump, which is exactly how a kid judges where they will land.
 *
 * All shadows share one geometry, one material and one texture.
 */
import {
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Object3D,
} from 'three';
import { makeBlobTexture } from './geometry';

export interface ShadowPool {
  create(): Object3D;
  /** @param height metres between the car and the ground below it */
  place(shadow: Object3D, x: number, y: number, z: number, height: number): void;
  dispose(): void;
}

export function createShadowPool(): ShadowPool {
  const texture = new CanvasTexture(makeBlobTexture(64));
  const geometry = new PlaneGeometry(3.4, 4.4);
  const material = new MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });

  const shadows: Mesh[] = [];

  return {
    create() {
      const mesh = new Mesh(geometry, material.clone());
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 1;
      shadows.push(mesh);
      return mesh;
    },

    place(shadow, x, y, z, height) {
      shadow.position.set(x, y + 0.04, z);
      // Grow and fade with altitude, so height is readable at a glance.
      const k = 1 / (1 + height * 0.18);
      shadow.scale.setScalar(1 + height * 0.06);
      const mat = (shadow as Mesh).material as MeshBasicMaterial;
      mat.opacity = Math.max(0, k);
      shadow.visible = height < 26;
    },

    dispose() {
      for (const s of shadows) (s.material as MeshBasicMaterial).dispose();
      shadows.length = 0;
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
