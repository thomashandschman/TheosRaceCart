import { describe, expect, it } from 'vitest';
import { readPad, shapeStick, shapeTrigger, type PadSnapshot } from '../src/input/Gamepad';
import { T } from '../src/config/tuning';

/**
 * The controller mapping is the one part of the input layer that cannot be
 * checked by playing on a desk: it needs a physical pad, and every way it can be
 * wrong is silent. An inverted stick, throttle and brake swapped, a digital
 * trigger read as always-off — all of those ship looking fine.
 *
 * So the mapping is a pure function over a snapshot, and this pins it.
 */

/** Builds a pad with everything at rest, then applies the overrides. */
function pad(over: { axes?: number[]; buttons?: Record<number, number | boolean> } = {}): PadSnapshot {
  const axes = [0, 0, 0, 0];
  for (const [i, v] of (over.axes ?? []).entries()) axes[i] = v;

  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const [index, raw] of Object.entries(over.buttons ?? {})) {
    const value = typeof raw === 'boolean' ? (raw ? 1 : 0) : raw;
    buttons[Number(index)] = { pressed: value > 0, value };
  }

  return { axes, buttons, connected: true };
}

const A = 0;
const B = 1;
const X = 2;
const Y = 3;
const LB = 4;
const RB = 5;
const LT = 6;
const RT = 7;
const SELECT = 8;
const START = 9;
const UP = 12;
const DOWN = 13;
const LEFT = 14;
const RIGHT = 15;

describe('stick shaping', () => {
  it('ignores a centred stick', () => {
    expect(shapeStick(0)).toBe(0);
  });

  it('steers left for negative and right for positive', () => {
    expect(shapeStick(-1)).toBeLessThan(0);
    expect(shapeStick(1)).toBeGreaterThan(0);
  });

  it('reaches full lock at the rim', () => {
    expect(shapeStick(-1)).toBe(-1);
    expect(shapeStick(1)).toBe(1);
  });

  it('has a dead band, so a drifting stick does not pull the car', () => {
    expect(shapeStick(T.input.padStickDeadzone * 0.5)).toBe(0);
  });

  it('saturates before the rim, so shoving it over always gives full lock', () => {
    expect(shapeStick(T.input.padStickFullLock + 0.01)).toBe(1);
  });

  it('is analog in between', () => {
    const mid = (T.input.padStickDeadzone + T.input.padStickFullLock) / 2;
    expect(shapeStick(mid)).toBeGreaterThan(0.3);
    expect(shapeStick(mid)).toBeLessThan(0.7);
  });

  it('clamps a pad that overshoots its own range', () => {
    expect(shapeStick(1.4)).toBe(1);
    expect(shapeStick(-1.4)).toBe(-1);
  });

  it('survives a pad reporting nonsense', () => {
    expect(shapeStick(NaN)).toBe(0);
    expect(shapeStick(Infinity)).toBe(0);
  });
});

describe('trigger shaping', () => {
  it('is zero at rest and one at the stop', () => {
    expect(shapeTrigger(0)).toBe(0);
    expect(shapeTrigger(1)).toBe(1);
  });

  it('has a dead band for a resting finger', () => {
    expect(shapeTrigger(T.input.padTriggerDeadzone * 0.5)).toBe(0);
  });

  it('is analog in between, so half a trigger is half throttle', () => {
    expect(shapeTrigger(0.5)).toBeGreaterThan(0.3);
    expect(shapeTrigger(0.5)).toBeLessThan(0.7);
  });

  it('never goes negative or past one', () => {
    expect(shapeTrigger(-1)).toBe(0);
    expect(shapeTrigger(3)).toBe(1);
  });
});

describe('pad mapping', () => {
  it('reports nothing at all for a pad at rest', () => {
    const intent = readPad(pad());
    expect(intent).toEqual({
      stick: 0,
      dpad: 0,
      drive: 0,
      jump: false,
      attack: false,
      mega: false,
      pause: false,
      used: false,
    });
  });

  it('steers with the left stick, in the same direction as the screen arrows', () => {
    expect(readPad(pad({ axes: [-1] })).stick).toBe(-1);
    expect(readPad(pad({ axes: [1] })).stick).toBe(1);
  });

  it('ignores the right stick, so a resting thumb cannot steer', () => {
    expect(readPad(pad({ axes: [0, 0, 1, 1] })).stick).toBe(0);
  });

  it('steers with the d-pad as a digital want', () => {
    expect(readPad(pad({ buttons: { [LEFT]: true } })).dpad).toBe(-1);
    expect(readPad(pad({ buttons: { [RIGHT]: true } })).dpad).toBe(1);
    // Both at once cancels, rather than one winning by index.
    expect(readPad(pad({ buttons: { [LEFT]: true, [RIGHT]: true } })).dpad).toBe(0);
  });

  it('drives forwards on the right trigger and back on the left', () => {
    expect(readPad(pad({ buttons: { [RT]: 1 } })).drive).toBe(1);
    expect(readPad(pad({ buttons: { [LT]: 1 } })).drive).toBe(-1);
  });

  it('keeps the trigger analog, like the drive lever it replaces', () => {
    const half = readPad(pad({ buttons: { [RT]: 0.5 } })).drive;
    expect(half).toBeGreaterThan(0.3);
    expect(half).toBeLessThan(0.7);
  });

  it('brakes when both triggers are held, rather than coasting', () => {
    // Two index fingers down is a kid, not a mistake. Brake has to win: it is
    // also reverse, and a control that does nothing reads as broken.
    expect(readPad(pad({ buttons: { [RT]: 1, [LT]: 1 } })).drive).toBe(-1);
  });

  it('drives a pad whose triggers are digital, which many MFi pads are', () => {
    // `pressed` true with `value` still 0. Reading only `value` makes these
    // controllers silently undrivable.
    const digital: PadSnapshot = {
      axes: [0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === RT, value: 0 })),
    };
    expect(readPad(digital).drive).toBe(1);
  });

  it('offers the d-pad as a second way to drive', () => {
    expect(readPad(pad({ buttons: { [UP]: true } })).drive).toBe(1);
    expect(readPad(pad({ buttons: { [DOWN]: true } })).drive).toBe(-1);
    expect(readPad(pad({ buttons: { [B]: true } })).drive).toBe(-1);
  });

  it('maps the actions to the face buttons', () => {
    expect(readPad(pad({ buttons: { [A]: true } })).jump).toBe(true);
    expect(readPad(pad({ buttons: { [X]: true } })).attack).toBe(true);
    expect(readPad(pad({ buttons: { [Y]: true } })).mega).toBe(true);
  });

  it('gives jump and attack a shoulder button too', () => {
    expect(readPad(pad({ buttons: { [RB]: true } })).jump).toBe(true);
    expect(readPad(pad({ buttons: { [LB]: true } })).attack).toBe(true);
  });

  it('pauses on either menu button, whichever a pad happens to have', () => {
    expect(readPad(pad({ buttons: { [START]: true } })).pause).toBe(true);
    expect(readPad(pad({ buttons: { [SELECT]: true } })).pause).toBe(true);
  });

  it('does not confuse the actions with each other', () => {
    const jumping = readPad(pad({ buttons: { [A]: true } }));
    expect(jumping.attack).toBe(false);
    expect(jumping.mega).toBe(false);
    expect(jumping.pause).toBe(false);
    expect(jumping.drive).toBe(0);
    expect(jumping.stick).toBe(0);
  });

  it('counts any input as use, including a button it does not map', () => {
    // This is what hands the car over and hides the touch HUD, so it has to be
    // generous: a kid finding out what the buttons do is still telling us the
    // pad is what they are holding.
    expect(readPad(pad()).used).toBe(false);
    expect(readPad(pad({ axes: [1] })).used).toBe(true);
    expect(readPad(pad({ buttons: { [A]: true } })).used).toBe(true);
    expect(readPad(pad({ buttons: { 16: true } })).used).toBe(true);
  });

  it('does not count a stick inside its dead band as use', () => {
    expect(readPad(pad({ axes: [T.input.padStickDeadzone * 0.5] })).used).toBe(false);
  });

  it('survives a pad that reports no buttons or axes at all', () => {
    const empty: PadSnapshot = { axes: [], buttons: [] };
    expect(() => readPad(empty)).not.toThrow();
    expect(readPad(empty).used).toBe(false);
  });
});
