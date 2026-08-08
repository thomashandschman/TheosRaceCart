import { formatTime } from '../../core/math';
import { bigButton, createScreen, heading, row, subheading, type ScreenHandle } from '../../ui/screens';
import type { GameContext } from '../Game';
import type { GameState } from '../StateMachine';
import { CarSelectState } from './CarSelectState';
import { RaceState } from './RaceState';
import { TrackSelectState } from './TrackSelectState';

export interface RaceResult {
  nameDe: string;
  driverDe: string;
  emoji: string;
  position: number;
  /** 0 if they never crossed the line. */
  totalTime: number;
  bestLap: number;
  isPlayer: boolean;
}

const PRAISE = ['SUPER!', 'STARK!', 'GUT GEFAHREN!', 'NOCHMAL!'];

export class ResultsState implements GameState {
  readonly name = 'results';
  private screen: ScreenHandle | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly results: RaceResult[],
  ) {}

  enter(): void {
    this.ctx.hud.setVisible(false);
    this.screen = createScreen(this.ctx.screens);
    const el = this.screen.el;

    const player = this.results.find((r) => r.isPlayer);
    const place = player?.position ?? this.results.length;

    el.append(heading(`PLATZ ${place}`), subheading(PRAISE[Math.min(place - 1, PRAISE.length - 1)] ?? 'NOCHMAL!'));

    const list = document.createElement('div');
    list.className = 'result-list';

    for (const result of this.results) {
      const row = document.createElement('div');
      row.className = result.isPlayer ? 'result-row is-player' : 'result-row';

      const pos = document.createElement('span');
      pos.className = 'pos';
      pos.textContent = `${result.position}.`;

      const emoji = document.createElement('span');
      emoji.textContent = result.emoji;

      const name = document.createElement('span');
      name.textContent = result.driverDe;

      const time = document.createElement('span');
      time.className = 'time';
      // A car that never crossed the line has no total; show its best lap.
      time.textContent =
        result.totalTime > 0
          ? formatTime(result.totalTime)
          : result.bestLap > 0
            ? `beste Runde ${formatTime(result.bestLap)}`
            : '—';

      row.append(pos, emoji, name, time);
      list.appendChild(row);
    }

    el.append(
      list,
      bigButton('NOCHMAL FAHREN', () => {
        this.ctx.go((c) => new RaceState(c));
      }),
      row(
        bigButton(
          'Anderes Auto',
          () => {
            this.ctx.go((c) => new CarSelectState(c));
          },
          true,
        ),
        bigButton(
          'Andere Strecke',
          () => {
            this.ctx.go((c) => new TrackSelectState(c));
          },
          true,
        ),
      ),
    );
  }

  exit(): void {
    this.screen?.remove();
    this.screen = null;
  }
}
