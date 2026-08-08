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

    // Re-centring used to live here, as a tap on the panel. It does not any
    // more: the panel sits exactly where the thumb rests, so mid-corner a
    // brushed thumb would silently redefine "straight ahead" as whatever angle
    // the phone happened to be at — the car then pulls to one side for the rest
    // of the race and nothing on screen says why. It is in the pause menu
    // instead, where re-centring is a deliberate act. See RaceState.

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
