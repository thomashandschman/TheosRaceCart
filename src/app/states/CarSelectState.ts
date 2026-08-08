import { DIFFICULTIES, type DifficultyId } from '../../config/difficulty';
import { STEERING_HINTS, STEERING_LABELS, type SteeringMode } from '../../input/steering';
import { ELEMENTS } from '../../vehicles/VehicleDef';
import { VEHICLES } from '../../vehicles/registry';
import {
  bigButton,
  createScreen,
  heading,
  paragraph,
  subheading,
  type ScreenHandle,
} from '../../ui/screens';
import { saveDifficulty, saveVehicleId } from '../prefs';
import { getTrack } from '../../track/registry';
import type { GameContext } from '../Game';
import type { GameState } from '../StateMachine';
import { RaceState } from './RaceState';
import { TrackSelectState } from './TrackSelectState';

export class CarSelectState implements GameState {
  readonly name = 'carSelect';
  private screen: ScreenHandle | null = null;

  constructor(private readonly ctx: GameContext) {}

  enter(): void {
    this.ctx.hud.setVisible(false);
    this.screen = createScreen(this.ctx.screens);
    const el = this.screen.el;

    const track = getTrack(this.ctx.session.trackId);
    el.append(heading('Wähle dein Auto'), subheading(`${track.emoji} ${track.nameDe}`));

    const blurb = paragraph('');
    const grid = document.createElement('div');
    grid.className = 'car-grid';

    const tiles: HTMLElement[] = [];

    const select = (index: number) => {
      const def = VEHICLES[index];
      if (!def) return;
      this.ctx.session.vehicleId = def.id;
      saveVehicleId(def.id);
      blurb.textContent = def.blurbDe;
      tiles.forEach((tile, i) => tile.classList.toggle('selected', i === index));
    };

    VEHICLES.forEach((def, index) => {
      const element = ELEMENTS[def.element];
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'car-tile';
      tile.style.setProperty('--tile-color', `#${element.color.toString(16).padStart(6, '0')}`);

      const emoji = document.createElement('span');
      emoji.className = 'car-emoji';
      emoji.textContent = element.emoji;

      const name = document.createElement('span');
      name.className = 'car-name';
      name.textContent = def.nameDe;

      const driver = document.createElement('span');
      driver.className = 'car-driver';
      driver.textContent = def.driverDe;

      tile.append(emoji, name, driver);
      tile.addEventListener('pointerup', (e) => {
        e.preventDefault();
        select(index);
      });

      tiles.push(tile);
      grid.appendChild(tile);
    });

    el.append(grid, blurb, subheading('Wie schwer?'));

    const diffRow = document.createElement('div');
    diffRow.className = 'diff-row';
    const diffButtons = new Map<DifficultyId, HTMLElement>();

    const selectDifficulty = (id: DifficultyId) => {
      this.ctx.session.difficulty = id;
      saveDifficulty(id);
      for (const [key, button] of diffButtons) button.classList.toggle('selected', key === id);
    };

    for (const diff of DIFFICULTIES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'diff-btn';
      button.textContent = diff.labelDe;
      button.addEventListener('pointerup', (e) => {
        e.preventDefault();
        selectDifficulty(diff.id);
      });
      diffButtons.set(diff.id, button);
      diffRow.appendChild(button);
    }

    el.append(diffRow, subheading('Wie lenken?'));

    const steerRow = document.createElement('div');
    steerRow.className = 'diff-row';
    const steerHint = paragraph('');
    const steerButtons = new Map<SteeringMode, HTMLElement>();

    // Only tilt has an axis that can read backwards, and which way round it
    // feels right depends on the grip and the device — so it stays adjustable
    // by the player rather than being something to report and wait for a fix.
    const invertButton = document.createElement('button');
    invertButton.type = 'button';
    invertButton.className = 'diff-btn invert-btn';
    invertButton.textContent = '↔ Lenkung umkehren';
    invertButton.addEventListener('pointerup', (e) => {
      e.preventDefault();
      const next = !this.ctx.steeringInvert();
      this.ctx.setSteeringInvert(next);
      invertButton.classList.toggle('selected', next);
    });
    invertButton.classList.toggle('selected', this.ctx.steeringInvert());

    const selectSteering = (mode: SteeringMode) => {
      this.ctx.setSteeringMode(mode);
      steerHint.textContent = STEERING_HINTS[mode];
      for (const [key, button] of steerButtons) button.classList.toggle('selected', key === mode);
      invertButton.classList.toggle('hidden', mode !== 'tilt');
    };

    for (const mode of ['buttons', 'tilt', 'drag'] as SteeringMode[]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'diff-btn';
      button.textContent = STEERING_LABELS[mode];
      button.addEventListener('pointerup', (e) => {
        e.preventDefault();
        selectSteering(mode);
      });
      steerButtons.set(mode, button);
      steerRow.appendChild(button);
    }
    steerRow.appendChild(invertButton);

    el.append(
      steerRow,
      steerHint,
      bigButton('RENNEN STARTEN', () => {
        this.ctx.go((c) => new RaceState(c));
      }),
      bigButton(
        'Andere Strecke',
        () => {
          this.ctx.go((c) => new TrackSelectState(c));
        },
        true,
      ),
    );

    // Restore whatever was picked last time.
    const currentIndex = Math.max(
      0,
      VEHICLES.findIndex((v) => v.id === this.ctx.session.vehicleId),
    );
    select(currentIndex);
    selectDifficulty(this.ctx.session.difficulty);
    selectSteering(this.ctx.steeringMode());
  }

  exit(): void {
    this.screen?.remove();
    this.screen = null;
  }
}
