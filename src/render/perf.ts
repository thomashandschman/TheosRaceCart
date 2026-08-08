/**
 * Adaptive quality ladder.
 *
 * The budget is designed for the THROTTLED state: iPhones throttle hard after
 * roughly five to ten minutes of sustained 3D, which is exactly when a kid is
 * properly into race three. So rather than picking one quality level, we watch
 * the rolling frame time and step down when it slips.
 *
 * Stepping down is fast (2 s) and stepping back up is slow (10 s), on purpose —
 * asymmetric hysteresis is what stops it oscillating between two levels.
 */
import { T } from '../config/tuning';
import { averageFrameMs, resetFrameSamples } from '../core/debug';
import type { RendererBundle } from './Renderer';

const LADDER = [2, 1.75, 1.5, 1.25, 1.0];

export interface PerfGovernor {
  update(dt: number): void;
  /** Current index into the ladder; 0 is best quality. */
  level(): number;
  reset(): void;
}

export function createPerfGovernor(bundle: RendererBundle): PerfGovernor {
  let index = 0;
  let badTime = 0;
  let goodTime = 0;

  // Respect the configured cap: never step above what tuning allows.
  const clampIndex = (i: number) => {
    const cap = T.perf.dprCap;
    const floor = T.perf.dprFloor;
    let out = i;
    while (out < LADDER.length - 1 && (LADDER[out] ?? 1) > cap) out++;
    while (out > 0 && (LADDER[out] ?? 1) < floor) out--;
    return Math.min(Math.max(out, 0), LADDER.length - 1);
  };

  const apply = () => {
    index = clampIndex(index);
    bundle.setPixelRatioCap(LADDER[index] ?? 1);
    resetFrameSamples();
    badTime = 0;
    goodTime = 0;
  };

  apply();

  return {
    update(dt) {
      const avg = averageFrameMs();

      if (avg > T.perf.targetFrameMs && index < LADDER.length - 1) {
        badTime += dt;
        goodTime = 0;
        if (badTime >= T.perf.downgradeAfter) {
          index++;
          apply();
        }
      } else if (avg < T.perf.goodFrameMs && index > 0) {
        goodTime += dt;
        badTime = 0;
        if (goodTime >= T.perf.upgradeAfter) {
          index--;
          apply();
        }
      } else {
        badTime = 0;
        goodTime = 0;
      }
    },
    level: () => index,
    reset() {
      index = 0;
      apply();
    },
  };
}
