/**
 * The race. Ties the physics, AI, items, attacks, mega mode, destruction,
 * camera, HUD and audio together.
 */
import { getDifficulty } from '../../config/difficulty';
import { T } from '../../config/tuning';
import { applyLayers } from '../../config/tuningRuntime';
import { addDebugLine, clearDebugLines } from '../../core/debug';
import { clearEvents, emit, on } from '../../core/events';
import { clamp } from '../../core/math';
import { consumeFreeze, resetFreeze } from '../../core/time';
import { AiDriver } from '../../ai/AiDriver';
import { createAudio, type AudioHandle } from '../../audio/Audio';
import { createProjectiles, type ProjectileSystem } from '../../abilities/projectiles';
import { createItemField, type ItemFieldHandle } from '../../items/ItemField';
import { activateMega, canActivateMega, updateMega } from '../../modes/MegaMode';
import { applyDestructionVisuals, updateDestruction } from '../../modes/Destruction';
import { resolveCollisions } from '../../physics/collision';
import { createInput, resetInput, saveSnapshot, type InputState, type VehicleState } from '../../physics/types';
import { vehicleStep } from '../../physics/vehicleStep';
import { ChaseCamera } from '../../render/ChaseCamera';
import { createParticles, type ParticleSystem } from '../../render/Particles';
import { createShadowPool, type ShadowPool } from '../../render/blobShadow';
import { DEFAULT_AMBIENT } from '../../render/SceneRoot';
import { buildTrack, type TrackMeshes } from '../../track/buildTrack';
import { getTrack } from '../../track/registry';
import { TrackRuntime } from '../../track/TrackRuntime';
import { ELEMENTS } from '../../vehicles/VehicleDef';
import { getVehicle, VEHICLES } from '../../vehicles/registry';
import { Vehicle } from '../../vehicles/Vehicle';
import { createDevPanel, type DevPanelHandle } from '../../ui/devPanel';
import {
  bigButton,
  createScreen,
  heading,
  paragraph,
  row,
  subheading,
  type ScreenHandle,
} from '../../ui/screens';
import type { GameContext } from '../Game';
import type { GameState } from '../StateMachine';
import { CarSelectState } from './CarSelectState';
import { MenuState } from './MenuState';
import { ResultsState, type RaceResult } from './ResultsState';
import { TrackSelectState } from './TrackSelectState';

type Phase = 'countdown' | 'racing' | 'finished';

export class RaceState implements GameState {
  readonly name = 'race';

  private track!: TrackRuntime;
  private meshes!: TrackMeshes;
  private vehicles: Vehicle[] = [];
  private states: VehicleState[] = [];
  private ai: AiDriver[] = [];
  private aiInputs: InputState[] = [];
  private camera!: ChaseCamera;
  private particles!: ParticleSystem;
  private shadows!: ShadowPool;
  private items!: ItemFieldHandle;
  private projectiles!: ProjectileSystem;
  private audio!: AudioHandle;
  private devPanel: DevPanelHandle | null = null;
  private pauseScreen: ScreenHandle | null = null;

  /**
   * Paused from the HUD. Deliberately NOT `loop.setPaused`: that flag is owned
   * by the browser's visibility events, which would silently un-pause the race
   * the next time the window regained focus. Skipping `fixed()` freezes the
   * simulation while the world carries on rendering behind the menu.
   */
  private paused = false;
  private pauseButton: HTMLElement | null = null;
  /** Resets the re-centre button's label back from its confirmation. */
  private calibrateTimer = 0;

  private phase: Phase = 'countdown';
  private countdown = 0;
  private lastCountdownShown = -1;
  private raceTime = 0;
  private finishedCount = 0;
  private results: RaceResult[] = [];
  private playerPosition = 1;
  private bestAirTime = 0;
  private unsubscribes: (() => void)[] = [];
  /** Start / Select on a controller — the pad's equivalent of the ⏸ button. */
  private unsubscribePadPause: (() => void) | null = null;
  private unlockAudio = () => {
    this.audio.unlock();
  };

  private readonly onPauseTap = (e: Event) => {
    e.preventDefault();
    this.togglePause();
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.code !== 'Escape' && e.code !== 'KeyP') return;
    e.preventDefault();
    this.togglePause();
  };

  constructor(private readonly ctx: GameContext) {}

  /* -------------------------------------------------------------- enter --- */

  enter(): void {
    const ctx = this.ctx;

    // Rebuild tuning from scratch through every layer, so three races in a row
    // do not compound the difficulty patch three times.
    applyLayers(getDifficulty(ctx.session.difficulty).patch);

    const def = getTrack(ctx.session.trackId);
    this.track = new TrackRuntime(def, T.race.laps);
    this.meshes = buildTrack(this.track);
    ctx.scene.scene.add(this.meshes.root);

    const ambient = def.ambient ?? {};
    ctx.scene.applyAmbient({
      sky: ambient.sky ?? DEFAULT_AMBIENT.sky,
      ground: ambient.ground ?? DEFAULT_AMBIENT.ground,
      fogColor: ambient.fogColor ?? DEFAULT_AMBIENT.fogColor,
      fogNear: ambient.fogNear ?? DEFAULT_AMBIENT.fogNear,
      fogFar: ambient.fogFar ?? DEFAULT_AMBIENT.fogFar,
      sunDir: ambient.sunDir ?? DEFAULT_AMBIENT.sunDir,
      sunIntensity: ambient.sunIntensity ?? DEFAULT_AMBIENT.sunIntensity,
      hemiIntensity: ambient.hemiIntensity ?? DEFAULT_AMBIENT.hemiIntensity,
    });

    this.particles = createParticles();
    ctx.scene.scene.add(this.particles.object);

    this.shadows = createShadowPool();
    this.projectiles = createProjectiles(this.particles);
    ctx.scene.scene.add(this.projectiles.object);

    const playerDef = getVehicle(ctx.session.vehicleId);
    this.items = createItemField(this.track, ELEMENTS[playerDef.element].megaColor);
    ctx.scene.scene.add(this.items.object);

    this.spawnField(playerDef.id);

    this.camera = new ChaseCamera(ctx.renderer.camera);
    const player = this.states[0];
    if (player) this.camera.reset(player, player.pos.y);

    this.audio = createAudio();
    // WebAudio starts suspended on iOS and must be resumed synchronously inside
    // a gesture handler, so the first touch anywhere unlocks it.
    window.addEventListener('pointerdown', this.unlockAudio, { once: true });

    this.phase = 'countdown';
    this.paused = false;
    this.countdown = T.race.countdown + 1;
    this.lastCountdownShown = -1;
    this.raceTime = 0;
    this.finishedCount = 0;
    this.results = [];
    resetFreeze();

    // Getting back out of a race must never need a reload: the HUD's pause
    // button is the way to the menu, and Escape does the same at a desk.
    this.pauseButton = document.getElementById('btn-pause');
    this.pauseButton?.addEventListener('pointerup', this.onPauseTap);
    window.addEventListener('keydown', this.onKeyDown);

    // A phone clamped into a controller can still be tapped, but reaching past
    // a grip for the one button that leads out of a race is exactly the kind of
    // thing that ends in a reload. The pad is polled in `render`, which keeps
    // running while this state is paused, so Start closes the menu again too.
    this.unsubscribePadPause = ctx.gamepad.onPause(() => this.togglePause());

    ctx.hud.setVisible(true);
    ctx.hud.setAttackReady(false, 0);
    ctx.hud.setMegaReady(false);
    this.bindEvents();

    if (ctx.devFlag) this.devPanel = createDevPanel(ctx.screens);

    addDebugLine(() => {
      const p = this.states[0];
      if (!p) return '';
      const ctx = this.ctx;
      // `vf` is SIGNED, unlike the HUD's speed: it is the only readout that can
      // tell reversing from driving, which is what the drive lever needs.
      const vf = (p.vel.x * -Math.sin(p.yaw) + p.vel.z * -Math.cos(p.yaw)) * 3.6;
      return (
        `spd ${(Math.hypot(p.vel.x, p.vel.z) * 3.6).toFixed(0)} ` +
        `vf ${vf.toFixed(0)} ` +
        `s ${p.s.toFixed(3)} u ${p.u.toFixed(1)} ` +
        `${p.onGround ? 'ground' : 'AIR'}${p.drifting ? ' drift' : ''}` +
        `${p.mega ? ' MEGA' : ''}\n` +
        `steer ${ctx.input.steer.toFixed(2)} ` +
        `(${ctx.gamepad.engaged() ? 'pad' : ctx.steeringMode()})\n` +
        `y ${p.pos.y.toFixed(2)} gy ${p.groundY.toFixed(2)} vy ${p.vel.y.toFixed(2)}\n` +
        `lap ${p.lap + 1} cp ${p.nextCheckpoint} hp ${p.health.toFixed(0)}`
      );
    });
  }

  private spawnField(playerId: string): void {
    const grid = this.track.def.startGrid;
    const aiCount = clamp(T.race.aiCount, 0, 3);
    const rivals = VEHICLES.filter((v) => v.id !== playerId).slice(0, aiCount);
    const lineup = [getVehicle(playerId), ...rivals];

    lineup.forEach((def, slot) => {
      const vehicle = new Vehicle(def, slot, slot === 0);
      const spot = grid[slot] ?? grid[grid.length - 1] ?? { s: 0, u: 0 };
      const world = this.track.worldAt(spot.s, spot.u);
      vehicle.placeAt(world.x, world.y, world.z, this.track.spline.headingAt(spot.s));

      // Track-space position must be correct before the first physics step, or
      // the first frame's wall check fires against a stale projection.
      this.track.project(vehicle.state);
      vehicle.state.invuln = T.health.invulnAfterStart;
      // ?cheat=1 — hand the player a mega star and full ammo straight away, so
      // mega mode and the attacks can be tried without first hunting for items.
      if (slot === 0 && this.ctx.cheat) {
        vehicle.state.megaCharge = 1;
        vehicle.state.ammo = T.attack.maxAmmo;
      }

      const shadow = this.shadows.create();
      vehicle.shadow = shadow;
      this.ctx.scene.scene.add(shadow);
      this.ctx.scene.scene.add(vehicle.view.root);

      this.vehicles.push(vehicle);
      this.states.push(vehicle.state);

      if (slot > 0) {
        const driver = new AiDriver(vehicle.state, this.track, 1337 + slot * 7919);
        this.ai.push(driver);
        this.aiInputs.push(driver.input);
      } else {
        this.aiInputs.push(createInput());
      }
    });
  }

  private bindEvents(): void {
    const hud = this.ctx.hud;

    this.unsubscribes.push(
      on('crash', (e) => {
        this.camera.addShake(clamp(e.impulse / 26, 0.1, 1.2));
        this.particles.burst(e.x, e.y + 0.6, e.z, 0xffe066, 12, 8, 0.6);
        this.audio.blip('crash');
        if (e.aggressor && e.impulse > 14) hud.toast('BONK!', '#ffe066');
      }),
      on('pickup', (e) => {
        this.audio.blip(e.kind === 'megaStar' ? 'megaPickup' : 'pickup');
        if (e.kind === 'megaStar') hud.toast('MEGASTERN!', '#ffc21a');
      }),
      on('fire', () => this.audio.blip('fire')),
      on('hit', (e) => {
        this.audio.blip('hit');
        if (e.targetId.endsWith('-0')) hud.toast('AUTSCH!', '#ff6b6b');
      }),
      on('megaStart', () => {
        this.audio.blip('megaPickup');
        hud.toast('MEGA!', '#ffc21a');
      }),
      on('destroyed', (e) => {
        this.audio.blip('explode');
        this.camera.addShake(1.4);
        if (e.id.endsWith('-0')) hud.toast('AUA! GLEICH GEHT’S WEITER', '#ff6b6b');
      }),
      on('repaired', (e) => {
        this.audio.blip('repair');
        if (e.id.endsWith('-0')) hud.toast('REPARIERT!', '#7de23a');
      }),
      on('lap', (e) => {
        this.audio.blip('lap');
        hud.toast(`RUNDE ${Math.min(e.lap + 1, e.total)}`, '#ffffff');
      }),
    );
  }

  /* -------------------------------------------------------------- pause --- */

  private togglePause(): void {
    if (this.phase === 'finished') return;
    if (this.pauseScreen) this.closePause();
    else this.openPause();
  }

  private openPause(): void {
    if (this.pauseScreen) return;
    const ctx = this.ctx;

    this.paused = true;
    // Whatever fingers were on the pedals are not on them any more.
    ctx.touch.release();
    // A held trigger IS still held, so the pad re-asserts it on the next poll —
    // harmless while the simulation is frozen, and correct on the way out.
    ctx.gamepad.release();
    resetInput(ctx.input);
    this.audio.stopAll();

    const track = getTrack(ctx.session.trackId);
    this.pauseScreen = createScreen(ctx.screens, true);
    this.pauseScreen.el.append(
      heading('PAUSE'),
      subheading(`${track.emoji} ${track.nameDe}`),
      bigButton('WEITER FAHREN', () => this.closePause()),
      row(
        bigButton('Nochmal starten', () => ctx.go((c) => new RaceState(c)), true),
        bigButton('Anderes Auto', () => ctx.go((c) => new CarSelectState(c)), true),
      ),
      row(
        bigButton('Andere Strecke', () => ctx.go((c) => new TrackSelectState(c)), true),
        bigButton('Zum Menü', () => ctx.go((c) => new MenuState(c)), true),
      ),
    );

    for (const element of this.buildTiltSettings()) this.pauseScreen.el.appendChild(element);
  }

  /**
   * Everything about the tilt steering that a player may need mid-session. Both
   * of these used to sit on the in-race panel and both were wrong there:
   *
   *  - Re-centring was a tap on the panel, i.e. under the resting thumb. A
   *    brush mid-corner silently redefined "straight ahead" as whatever angle
   *    the phone was at, and the car pulled to one side for the rest of the
   *    race with nothing on screen to explain it.
   *  - Permission put the iOS dialog on top of a running countdown. It is asked
   *    for on the way in now (see CarSelectState); this is only the recovery
   *    path for someone who declined or skipped it there.
   *
   * Pausing costs a moment and neither can be triggered by accident. Returns
   * nothing at all for the schemes that have no neutral pose, so the pause menu
   * never grows an option that would do nothing.
   */
  private buildTiltSettings(): HTMLElement[] {
    const ctx = this.ctx;
    if (!ctx.touch.canCalibrateSteering()) return [];

    const permission = ctx.touch.steeringPermission();

    if (permission === 'needed') {
      // The pause menu is a real user gesture, so this genuinely works here.
      const ask = bigButton(
        '📱 Neigung erlauben',
        () => {
          void ctx.touch.requestSteeringPermission().then(() => {
            // Rebuild, so granting it turns this straight into the re-centre
            // option rather than leaving a button that now does nothing.
            if (this.pauseScreen) {
              this.pauseScreen.el.querySelectorAll('.tilt-settings').forEach((n) => n.remove());
              for (const element of this.buildTiltSettings()) this.pauseScreen.el.appendChild(element);
            }
          });
        },
        true,
      );
      return this.tagTiltSettings([
        subheading('Neigung'),
        paragraph('Die Neigungssteuerung braucht einmal deine Erlaubnis.'),
        ask,
      ]);
    }

    if (permission !== 'granted') {
      return this.tagTiltSettings([
        subheading('Neigung'),
        paragraph(
          permission === 'denied'
            ? 'Neigung wurde abgelehnt. In den Safari-Einstellungen erlauben und die Seite neu laden.'
            : 'Dieses Gerät hat keinen Neigungssensor.',
        ),
      ]);
    }

    if (ctx.touch.steeringBlocked()) {
      // Permission is there but no reading has arrived, so there is no pose to
      // take as centre. Saying so beats a button that appears to work.
      return this.tagTiltSettings([
        subheading('Neigung'),
        paragraph('Warte einen Moment — der Neigungssensor liefert noch keine Werte.'),
      ]);
    }

    const label = '🎯 Mitte neu setzen';
    const button = bigButton(
      label,
      () => {
        ctx.touch.calibrateSteering();
        button.textContent = 'Mitte gesetzt ✓';
        window.clearTimeout(this.calibrateTimer);
        this.calibrateTimer = window.setTimeout(() => {
          // The pause menu may be long gone by now.
          if (button.isConnected) button.textContent = label;
        }, 1200);
      },
      true,
    );

    return this.tagTiltSettings([
      subheading('Neigung'),
      paragraph('Halte das Handy so, wie du fahren willst, und tippe dann — das ist ab jetzt geradeaus.'),
      button,
    ]);
  }

  /** Marks the block so it can be swapped out in place after a permission ask. */
  private tagTiltSettings(elements: HTMLElement[]): HTMLElement[] {
    for (const element of elements) element.classList.add('tilt-settings');
    return elements;
  }

  private closePause(): void {
    this.pauseScreen?.remove();
    this.pauseScreen = null;
    this.paused = false;
    resetInput(this.ctx.input);
  }

  /* -------------------------------------------------------------- fixed --- */

  fixed(dt: number): void {
    if (this.ctx.portrait || this.paused) return;

    if (this.phase === 'countdown') {
      this.tickCountdown(dt);
      // Cars still need a physics step so they settle onto the grid.
      this.stepVehicles(dt, true);
      return;
    }

    // Hit-stop: freeze everything for a few frames on a big impact. This is
    // what makes a crash read as funny rather than punishing.
    if (consumeFreeze(dt)) return;

    this.raceTime += dt;
    this.stepVehicles(dt, false);

    resolveCollisions(this.states);

    this.items.update(dt, this.states);
    this.projectiles.update(dt, this.states);
    this.updateStandings();
  }

  private tickCountdown(dt: number): void {
    this.countdown -= dt;
    const shown = Math.ceil(this.countdown - 1);

    if (shown !== this.lastCountdownShown) {
      this.lastCountdownShown = shown;
      if (shown > 0) {
        this.ctx.hud.countdown(String(shown));
        this.audio.blip('countdown');
      } else if (shown === 0) {
        this.ctx.hud.countdown('LOS!');
        this.audio.blip('go');
      }
    }

    if (this.countdown <= 0) {
      this.phase = 'racing';
      this.ctx.hud.countdown(null);
      for (const state of this.states) state.lapStartTime = 0;
    }
  }

  private stepVehicles(dt: number, frozen: boolean): void {
    const T_ramp = T.ramp;
    this.track.update(dt, T_ramp.movingRise, T_ramp.movingHold, T_ramp.movingFall, T_ramp.movingHeight);

    // Latch input edges exactly once per fixed step, so a tap between two steps
    // produces exactly one jump. Touch goes first because it ASSIGNS the three
    // latches; the other two OR into them.
    this.ctx.touch.beginFixedStep();
    this.ctx.gamepad.beginFixedStep();
    this.ctx.keyboard.beginFixedStep();

    for (let i = 0; i < this.vehicles.length; i++) {
      const vehicle = this.vehicles[i]!;
      const state = vehicle.state;
      saveSnapshot(state);

      let input: InputState;
      if (i === 0) {
        input = this.ctx.input;
        if (frozen) {
          // Hold them on the grid but keep steering live, so a kid can wiggle.
          input.throttle = 0;
          input.brake = 0;
        }
      } else {
        const driver = this.ai[i - 1];
        if (driver && !frozen) driver.update(dt, this.states);
        input = this.aiInputs[i] ?? createInput();
        if (frozen) {
          input.throttle = 0;
          input.brake = 0;
          input.steer = 0;
        }
      }

      const element = vehicle.def.element;

      if (input.megaPressed && canActivateMega(state)) activateMega(state, element);
      if (input.attackPressed) this.projectiles.fire(state, element, this.states);

      const step = vehicleStep(state, vehicle.def.handling, input, this.track, dt);
      updateMega(state, element, this.particles, dt);
      updateDestruction(state, element, this.track, this.particles, dt);

      if (step.scraped > 4) {
        state.health -= T.health.wallDamage * dt * step.scraped;
        if (i === 0) this.camera.addShake(clamp(step.scraped / 40, 0, 0.4));
      }

      if (!frozen && !state.finished) {
        const lapTime = this.track.updateLap(state, this.raceTime);
        if (lapTime > 0) this.onLapComplete(vehicle, lapTime);
      }

      this.emitDriveEffects(vehicle, step.launched, step.landed, i === 0);
    }

    this.ctx.touch.endFixedStep();
    this.ctx.gamepad.endFixedStep();
    this.ctx.keyboard.endFixedStep();
  }

  private emitDriveEffects(
    vehicle: Vehicle,
    launched: number,
    landed: number,
    isPlayer: boolean,
  ): void {
    const state = vehicle.state;
    const fx = ELEMENTS[vehicle.def.element].fx;

    if (state.drifting && state.onGround) {
      // Sparks from the rear wheels, not the car's centre.
      const rx = Math.cos(state.yaw);
      const rz = -Math.sin(state.yaw);
      for (const side of [-1, 1]) {
        this.particles.spawn(
          state.pos.x + rx * side * 0.85,
          state.pos.y - 0.2,
          state.pos.z + rz * side * 0.85,
          rx * side * 3,
          2.2,
          rz * side * 3,
          state.driftCharge > 0.85 ? 0xffffff : fx,
          0.45,
          0.3,
        );
      }
    }

    if (launched > 0 && isPlayer) {
      this.audio.blip('jump');
      if (launched > 9) this.ctx.hud.toast('MEGA SPRUNG!', '#ffc21a');
    }

    if (landed > 0 && isPlayer) {
      this.audio.blip('land');
      this.particles.burst(state.pos.x, state.pos.y - 0.3, state.pos.z, 0xdddddd, 8, 5, 0.5);
      if (this.bestAirTime > 1.1) this.ctx.hud.toast('WOW!', '#7de23a');
      this.bestAirTime = 0;
    }

    if (isPlayer && !state.onGround) {
      this.bestAirTime = Math.max(this.bestAirTime, state.airTime);
    }
  }

  private onLapComplete(vehicle: Vehicle, lapTime: number): void {
    const state = vehicle.state;

    if (state.lap >= this.track.laps) {
      state.finished = true;
      state.finishTime = this.raceTime;
      state.finishPosition = ++this.finishedCount;
      this.results.push({
        nameDe: vehicle.def.nameDe,
        driverDe: vehicle.def.driverDe,
        emoji: ELEMENTS[vehicle.def.element].emoji,
        position: state.finishPosition,
        totalTime: state.finishTime,
        bestLap: state.bestLap,
        isPlayer: state.isPlayer,
      });

      if (state.isPlayer) {
        this.audio.blip('finish');
        this.ctx.hud.toast(`PLATZ ${state.finishPosition}!`, '#ffc21a');
        this.phase = 'finished';
        // Let the finish land before the results screen appears.
        window.setTimeout(() => this.showResults(), 1800);
      }
      return;
    }

    if (state.isPlayer) {
      emit('lap', { lap: state.lap, total: this.track.laps, lapTime });
    }
  }

  private updateStandings(): void {
    for (const state of this.states) state.progress = this.track.progressOf(state);

    const sorted = [...this.states].sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return a.finishPosition - b.finishPosition;
      return b.progress - a.progress;
    });

    const player = this.states[0];
    if (player) this.playerPosition = sorted.indexOf(player) + 1;
  }

  /* ------------------------------------------------------------- render --- */

  update(alpha: number, dt: number): void {
    const ctx = this.ctx;

    if (ctx.portrait) {
      this.audio.stopAll();
      return;
    }

    // The horizon has to be told where the camera is before anything else
    // reads the scene, or it lags a frame behind and visibly slides.
    this.meshes.backdrop.follow(ctx.renderer.camera.position.x, ctx.renderer.camera.position.z);

    // Paused: keep drawing the world behind the menu, but freeze everything
    // that would move, spin or make a noise.
    if (this.paused) return;

    for (const vehicle of this.vehicles) {
      vehicle.sync(alpha, dt);
      applyDestructionVisuals(vehicle.state, vehicle.view);

      if (vehicle.shadow) {
        const state = vehicle.state;
        const height = Math.max(0, state.pos.y - T.car.rideHeight - state.groundY);
        this.shadows.place(
          vehicle.shadow,
          vehicle.renderX(alpha),
          state.groundY,
          vehicle.renderZ(alpha),
          height,
        );
      }
    }

    for (const { mesh, runtime } of this.meshes.movingRamps) {
      mesh.position.y = runtime.y + runtime.lift;
    }

    this.particles.update(dt);

    const player = this.states[0];
    if (player) {
      this.camera.update(
        dt,
        player,
        this.vehicles[0]!.renderX(alpha),
        this.vehicles[0]!.renderY(alpha),
        this.vehicles[0]!.renderZ(alpha),
      );

      ctx.hud.update(player, this.track.laps, this.playerPosition, this.states.length);
      ctx.hud.setAirtime(!player.onGround && player.airTime > 0.45);
      ctx.hud.setAttackReady(player.ammo > 0 && player.attackCooldown <= 0, player.ammo);
      ctx.hud.setMegaReady(canActivateMega(player));

      const speed01 = clamp(Math.hypot(player.vel.x, player.vel.z) / T.car.maxSpeed, 0, 1);
      this.audio.engine(this.phase === 'countdown' ? 0.12 : speed01, player.mega);
      this.audio.skid(player.drifting && player.onGround);
    }

    this.devPanel?.refresh();
  }

  /* ------------------------------------------------------------ results --- */

  private showResults(): void {
    // Fill in anyone still driving, ordered by how far round they got.
    const remaining = this.states
      .filter((s) => !s.finished)
      .sort((a, b) => b.progress - a.progress);

    for (const state of remaining) {
      const vehicle = this.vehicles[state.slot];
      if (!vehicle) continue;
      this.results.push({
        nameDe: vehicle.def.nameDe,
        driverDe: vehicle.def.driverDe,
        emoji: ELEMENTS[vehicle.def.element].emoji,
        position: ++this.finishedCount,
        totalTime: 0,
        bestLap: state.bestLap,
        isPlayer: state.isPlayer,
      });
    }

    const results = [...this.results].sort((a, b) => a.position - b.position);
    this.ctx.go((c) => new ResultsState(c, results));
  }

  /* --------------------------------------------------------------- exit --- */

  exit(): void {
    const ctx = this.ctx;

    window.removeEventListener('pointerdown', this.unlockAudio);
    window.removeEventListener('keydown', this.onKeyDown);
    this.pauseButton?.removeEventListener('pointerup', this.onPauseTap);
    this.pauseButton = null;
    this.unsubscribePadPause?.();
    this.unsubscribePadPause = null;
    for (const unsubscribe of this.unsubscribes) unsubscribe();
    this.unsubscribes.length = 0;
    clearEvents();
    clearDebugLines();

    this.audio.stopAll();
    window.clearTimeout(this.calibrateTimer);
    this.pauseScreen?.remove();
    this.pauseScreen = null;
    this.devPanel?.dispose();

    for (const vehicle of this.vehicles) {
      ctx.scene.scene.remove(vehicle.view.root);
      if (vehicle.shadow) ctx.scene.scene.remove(vehicle.shadow);
      vehicle.dispose();
    }
    this.vehicles.length = 0;
    this.states.length = 0;
    this.ai.length = 0;
    this.aiInputs.length = 0;

    ctx.scene.scene.remove(this.meshes.root);
    this.meshes.dispose();

    ctx.scene.scene.remove(this.particles.object);
    this.particles.dispose();

    ctx.scene.scene.remove(this.projectiles.object);
    this.projectiles.dispose();

    ctx.scene.scene.remove(this.items.object);
    this.items.dispose();

    this.shadows.dispose();

    ctx.hud.dispose();
    ctx.hud.setVisible(false);
    resetInput(ctx.input);
  }
}
