/**
 * Steering factory: builds the controller for a mode and shows/hides the DOM
 * belonging to it.
 */
import type { InputState } from '../../physics/types';
import { ButtonSteering } from './ButtonSteering';
import { DragSteering } from './DragSteering';
import {
  loadSteeringInvert,
  type SteeringController,
  type SteeringMode,
} from './SteeringController';
import { TiltSteering } from './TiltSteering';

export interface SteeringElements {
  /** Wrapper around all three; carries a `steer-mode-*` class. */
  root: HTMLElement;
  leftButton: HTMLElement;
  rightButton: HTMLElement;
  dragZone: HTMLElement;
  dragKnob: HTMLElement;
  tiltPanel: HTMLElement;
  tiltButton: HTMLElement;
  tiltStatus: HTMLElement;
}

export interface SteeringHandle {
  controller: SteeringController;
  mode: SteeringMode;
  dispose(): void;
}

export function createSteering(
  mode: SteeringMode,
  state: InputState,
  el: SteeringElements,
): SteeringHandle {
  el.root.classList.remove('steer-mode-buttons', 'steer-mode-tilt', 'steer-mode-drag');
  el.root.classList.add(`steer-mode-${mode}`);

  let controller: SteeringController;
  const cleanups: (() => void)[] = [];

  if (mode === 'buttons') {
    controller = new ButtonSteering(state, el.leftButton, el.rightButton);
  } else if (mode === 'drag') {
    controller = new DragSteering(state, el.dragZone, el.dragKnob);
  } else {
    const tilt = new TiltSteering(
      state,
      (permission) => {
        // The panel has to say what is actually going on: on iOS the sensor is
        // silent until permission is granted, and a silent dead control is the
        // worst possible outcome for a kid.
        el.tiltButton.classList.toggle('hidden', permission !== 'needed');
        el.tiltStatus.textContent =
          permission === 'granted'
            ? 'Handy kippen zum Lenken'
            : permission === 'needed'
              ? 'Neigung muss einmal erlaubt werden'
              : permission === 'denied'
                ? 'Neigung wurde abgelehnt — in den Safari-Einstellungen erlauben'
                : 'Dieses Gerät hat keinen Neigungssensor';
      },
      loadSteeringInvert(),
    );

    const onTiltPermission = (e: Event) => {
      e.preventDefault();
      void tilt.requestPermission();
    };
    el.tiltButton.addEventListener('pointerup', onTiltPermission);
    cleanups.push(() => el.tiltButton.removeEventListener('pointerup', onTiltPermission));

    // Tapping the panel re-centres: the neutral pose changes when a kid shifts
    // from sitting up to lying on the sofa.
    const onCalibrate = (e: Event) => {
      e.preventDefault();
      tilt.calibrate();
      el.tiltStatus.textContent = 'Mitte gesetzt ✓';
      window.setTimeout(() => {
        if (!tilt.blocked()) el.tiltStatus.textContent = 'Handy kippen zum Lenken';
      }, 1200);
    };
    el.tiltPanel.addEventListener('pointerup', onCalibrate);
    cleanups.push(() => el.tiltPanel.removeEventListener('pointerup', onCalibrate));

    controller = tilt;
  }

  return {
    controller,
    mode,
    dispose() {
      for (const cleanup of cleanups) cleanup();
      controller.dispose();
    },
  };
}

export * from './SteeringController';
