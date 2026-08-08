/**
 * Steering factory: builds the controller for a mode and shows/hides the DOM
 * belonging to it.
 */
import type { InputState } from '../../physics/types';
import { ButtonSteering } from './ButtonSteering';
import { DragSteering } from './DragSteering';
import {
  loadSteeringInvert,
  TILT_STATUS,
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
    // The panel is a status line and nothing else. Both of the things that used
    // to live on it were fiddly mid-race jobs, and both moved somewhere calmer:
    // permission is asked for on the car-select screen, before the countdown
    // ever starts, and re-centring is in the pause menu. What stays is saying
    // what is going on — on iOS the sensor is silent until permission is
    // granted, and a silently dead control is the worst outcome for a kid.
    controller = new TiltSteering(
      state,
      (permission) => {
        el.tiltStatus.textContent = TILT_STATUS[permission];
      },
      loadSteeringInvert(),
    );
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
