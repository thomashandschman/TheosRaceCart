/**
 * HUD. Plain DOM rather than in-canvas text: zero draw calls, crisp at any DPR,
 * and far easier to make legible for a seven-year-old.
 *
 * All strings are simple German.
 */
import type { VehicleState } from '../physics/types';

export interface HudHandle {
  setVisible(visible: boolean): void;
  update(car: VehicleState, laps: number, position: number, fieldSize: number): void;
  /** Big centred callout: "MEGA SPRUNG!", "BONK!", "RUNDE 2". */
  toast(text: string, color?: string): void;
  setAirtime(active: boolean): void;
  setAttackReady(ready: boolean, ammo: number): void;
  setMegaReady(ready: boolean): void;
  countdown(text: string | null): void;
  dispose(): void;
}

export function createHud(hudRoot: HTMLElement): HudHandle {
  const q = <T extends HTMLElement>(id: string): T => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`missing #${id}`);
    return el as T;
  };

  const speedNum = q('speed-num');
  const lapVal = q('lap-val');
  const placeVal = q('place-val');
  const healthFill = q('health-fill');
  const airtime = q('airtime');
  const toastEl = q('toast');
  const btnAttack = q('btn-attack');
  const btnMega = q('btn-mega');

  let countdownEl: HTMLElement | null = null;
  let toastTimer = 0;
  let lastHealthClass = '';

  return {
    setVisible(visible) {
      hudRoot.classList.toggle('hidden', !visible);
    },

    update(car, laps, position, fieldSize) {
      const fwdX = -Math.sin(car.yaw);
      const fwdZ = -Math.cos(car.yaw);
      const speed = Math.abs(car.vel.x * fwdX + car.vel.z * fwdZ);
      speedNum.textContent = String(Math.round(speed * 3.6));

      lapVal.textContent = `${Math.min(car.lap + 1, laps)}/${laps}`;
      placeVal.textContent = `${position}/${fieldSize}`;

      const frac = Math.max(0, Math.min(1, car.health / car.maxHealth));
      healthFill.style.width = `${frac * 100}%`;
      const cls = frac < 0.25 ? 'critical' : frac < 0.55 ? 'hurt' : '';
      if (cls !== lastHealthClass) {
        healthFill.classList.remove('hurt', 'critical');
        if (cls) healthFill.classList.add(cls);
        lastHealthClass = cls;
      }
    },

    toast(text, color = '#ffc21a') {
      toastEl.textContent = text;
      toastEl.style.color = color;
      // Restart the animation: removing the class and forcing a reflow is the
      // only reliable way to replay a CSS animation.
      toastEl.classList.remove('show');
      void toastEl.offsetWidth;
      toastEl.classList.add('show');
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 1000);
    },

    setAirtime(active) {
      airtime.classList.toggle('hidden', !active);
    },

    setAttackReady(ready, ammo) {
      btnAttack.classList.toggle('locked', !ready);
      btnAttack.textContent = ammo > 0 ? `ANGRIFF ${ammo}` : 'ANGRIFF';
    },

    setMegaReady(ready) {
      btnMega.classList.toggle('locked', !ready);
      btnMega.classList.toggle('ready', ready);
    },

    countdown(text) {
      if (text === null) {
        countdownEl?.remove();
        countdownEl = null;
        return;
      }
      if (!countdownEl) {
        countdownEl = document.createElement('div');
        countdownEl.id = 'countdown';
        hudRoot.appendChild(countdownEl);
      }
      countdownEl.textContent = text;
      // Replay the pop for each new number.
      countdownEl.style.animation = 'none';
      void countdownEl.offsetWidth;
      countdownEl.style.animation = 'toast-pop 0.9s ease-out';
    },

    dispose() {
      window.clearTimeout(toastTimer);
      countdownEl?.remove();
      countdownEl = null;
      toastEl.classList.remove('show');
      airtime.classList.add('hidden');
    },
  };
}
