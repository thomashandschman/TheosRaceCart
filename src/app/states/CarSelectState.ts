import { DIFFICULTIES, type DifficultyId } from '../../config/difficulty';
import { STEERING_HINTS, STEERING_LABELS, type SteeringMode } from '../../input/steering';
import { ELEMENTS } from '../../vehicles/VehicleDef';
import { VEHICLES } from '../../vehicles/registry';
import {
  bigButton,
  createScreen,
  cssHex,
  cssRgba,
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
  private unsubscribePad: (() => void) | null = null;

  constructor(private readonly ctx: GameContext) {}

  enter(): void {
    this.ctx.hud.setVisible(false);
    this.screen = createScreen(this.ctx.screens);
    const el = this.screen.el;

    const track = getTrack(this.ctx.session.trackId);
    el.append(heading('Wähle dein Auto'), subheading(`${track.emoji} ${track.nameDe}`));

    const blurb = paragraph('');
    blurb.classList.add('blurb');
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
      // Full-strength colour for the selection ring, a low-alpha wash so the
      // car wears its element all the time, and --i staggers the entrance.
      tile.style.setProperty('--tile-color', cssHex(element.color));
      tile.style.setProperty('--tile-tint', cssRgba(element.color, 0.26));
      tile.style.setProperty('--i', String(index));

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

    /**
     * Tilt permission is asked for HERE, on the way in, and never during a
     * race. It used to sit on the in-race panel, which meant the iOS dialog
     * landed on top of a running countdown: the lights go out while a kid reads
     * a system prompt, and the race is already lost by the time it is answered.
     *
     * iOS only honours `requestPermission()` from inside a user gesture, so
     * every path to it below is a tap: picking "Neigen", this button, or the
     * start button as a last catch for a remembered choice.
     */
    const permissionButton = document.createElement('button');
    permissionButton.type = 'button';
    permissionButton.className = 'diff-btn';
    permissionButton.textContent = '📱 Neigung erlauben';
    permissionButton.addEventListener('pointerup', (e) => {
      e.preventDefault();
      void this.ctx.touch.requestSteeringPermission().then(refreshTilt);
    });

    /** Reflects the sensor state into the row. Cheap; called after every ask. */
    const refreshTilt = () => {
      const isTilt = this.ctx.steeringMode() === 'tilt';
      const permission = this.ctx.touch.steeringPermission();
      permissionButton.classList.toggle('hidden', !isTilt || permission !== 'needed');

      if (!isTilt) return;
      steerHint.textContent =
        permission === 'needed'
          ? 'Neigung muss einmal erlaubt werden — tippe auf „Neigung erlauben".'
          : permission === 'denied'
            ? 'Neigung wurde abgelehnt. In den Safari-Einstellungen erlauben, dann neu laden.'
            : permission === 'unsupported'
              ? 'Dieses Gerät hat keinen Neigungssensor — nimm Tasten oder Wischen.'
              : STEERING_HINTS.tilt;
    };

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

    /**
     * `fromTap` matters: restoring the remembered mode on entry is NOT a user
     * gesture, and asking for the sensor outside one is rejected on iOS without
     * ever showing a dialog. Only a real tap may ask.
     */
    const selectSteering = (mode: SteeringMode, fromTap: boolean) => {
      this.ctx.setSteeringMode(mode);
      steerHint.textContent = STEERING_HINTS[mode];
      for (const [key, button] of steerButtons) button.classList.toggle('selected', key === mode);
      invertButton.classList.toggle('hidden', mode !== 'tilt');

      // Picking "Neigen" asks straight away — that tap is the gesture, and one
      // prompt right where the choice was made beats a button to hunt for.
      if (fromTap && mode === 'tilt' && this.ctx.touch.steeringPermission() === 'needed') {
        void this.ctx.touch.requestSteeringPermission().then(refreshTilt);
      }
      refreshTilt();
    };

    for (const mode of ['buttons', 'tilt', 'drag'] as SteeringMode[]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'diff-btn';
      button.textContent = STEERING_LABELS[mode];
      button.addEventListener('pointerup', (e) => {
        e.preventDefault();
        selectSteering(mode, true);
      });
      steerButtons.set(mode, button);
      steerRow.appendChild(button);
    }
    steerRow.appendChild(invertButton);
    steerRow.appendChild(permissionButton);

    /**
     * A controller cannot be offered as a fourth mode next to Tasten / Neigen /
     * Wischen, however much it belongs there: the browser hides a pad until it
     * has been pressed, so at the moment this screen is built the game genuinely
     * cannot know whether one exists. Saying so once it does is the most that
     * can honestly be shown — and it is worth showing, because the three
     * on-screen modes stop meaning anything as soon as a pad takes over.
     */
    const padHint = paragraph('🎮 Controller erkannt! Stick lenkt, rechter Trigger gibt Gas.');
    padHint.classList.add('pad-hint');
    const syncPadHint = () => padHint.classList.toggle('hidden', !this.ctx.gamepad.engaged());
    this.unsubscribePad = this.ctx.gamepad.onEngage(syncPadHint);
    syncPadHint();

    el.append(
      steerRow,
      steerHint,
      padHint,
      bigButton('RENNEN STARTEN', () => {
        // Last catch: a returning player whose tilt choice was remembered never
        // taps a steering button, so this is the only gesture left to ask from.
        // The race is entered only once the dialog has been answered — starting
        // behind it is exactly the countdown-under-a-prompt problem again.
        if (this.ctx.steeringMode() === 'tilt' && this.ctx.touch.steeringPermission() === 'needed') {
          void this.ctx.touch
            .requestSteeringPermission()
            .then(() => this.ctx.go((c) => new RaceState(c)));
          return;
        }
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
    selectSteering(this.ctx.steeringMode(), false);
  }

  exit(): void {
    this.unsubscribePad?.();
    this.unsubscribePad = null;
    this.screen?.remove();
    this.screen = null;
  }
}
