/**
 * Track picker. Sits between the main menu and the car picker, and is also
 * where the pause menu and the results screen send you to change worlds.
 *
 * The tiles are built straight from the registry, so adding a file to
 * `src/track/tracks/` puts a new world on this screen with no code change here.
 */
import { saveTrackId } from '../prefs';
import { TRACKS } from '../../track/registry';
import {
  bigButton,
  createScreen,
  cssRgba,
  heading,
  paragraph,
  type ScreenHandle,
} from '../../ui/screens';
import type { GameContext } from '../Game';
import type { GameState } from '../StateMachine';
import { CarSelectState } from './CarSelectState';
import { MenuState } from './MenuState';

export class TrackSelectState implements GameState {
  readonly name = 'trackSelect';
  private screen: ScreenHandle | null = null;

  constructor(private readonly ctx: GameContext) {}

  enter(): void {
    this.ctx.hud.setVisible(false);
    this.screen = createScreen(this.ctx.screens);
    const el = this.screen.el;

    el.append(heading('Wähle die Strecke'));

    const blurb = paragraph('');
    blurb.classList.add('blurb');
    const grid = document.createElement('div');
    grid.className = 'track-grid';

    const tiles: HTMLElement[] = [];

    const select = (index: number) => {
      const def = TRACKS[index];
      if (!def) return;
      this.ctx.session.trackId = def.id;
      saveTrackId(def.id);
      blurb.textContent = def.blurbDe;
      tiles.forEach((tile, i) => tile.classList.toggle('selected', i === index));
    };

    TRACKS.forEach((def, index) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'track-tile';
      // Each tile is a postcard of its world: the track's own sky and ground
      // colours become the tile gradient, and --i staggers the entrance.
      tile.style.setProperty('--tile-sky', cssRgba(def.ambient?.sky ?? 0x1e78ff, 0.45));
      tile.style.setProperty('--tile-ground', cssRgba(def.ambient?.ground ?? 0x0b2b3d, 0.55));
      tile.style.setProperty('--i', String(index));

      const emoji = document.createElement('span');
      emoji.className = 'track-emoji';
      emoji.textContent = def.emoji;

      const name = document.createElement('span');
      name.className = 'track-name';
      name.textContent = def.nameDe;

      tile.append(emoji, name);
      tile.addEventListener('pointerup', (e) => {
        e.preventDefault();
        select(index);
      });

      tiles.push(tile);
      grid.appendChild(tile);
    });

    el.append(
      grid,
      blurb,
      bigButton('WEITER', () => {
        this.ctx.go((c) => new CarSelectState(c));
      }),
      bigButton(
        'Zurück',
        () => {
          this.ctx.go((c) => new MenuState(c));
        },
        true,
      ),
    );

    // Restore whatever was picked last time.
    const current = Math.max(
      0,
      TRACKS.findIndex((t) => t.id === this.ctx.session.trackId),
    );
    select(current);
  }

  exit(): void {
    this.screen?.remove();
    this.screen = null;
  }
}
