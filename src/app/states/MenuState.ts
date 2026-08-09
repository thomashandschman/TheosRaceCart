import { isStandalone } from '../../pwa/ios';
import { bigButton, createScreen, heading, paragraph, subheading, type ScreenHandle } from '../../ui/screens';
import { ELEMENTS } from '../../vehicles/VehicleDef';
import type { GameContext } from '../Game';
import type { GameState } from '../StateMachine';
import { TrackSelectState } from './TrackSelectState';

export class MenuState implements GameState {
  readonly name = 'menu';
  private screen: ScreenHandle | null = null;

  constructor(private readonly ctx: GameContext) {}

  enter(): void {
    this.ctx.hud.setVisible(false);
    this.screen = createScreen(this.ctx.screens);
    const el = this.screen.el;

    el.append(
      heading('MEGA RACERS'),
      subheading('Landen auf einer Wolke'),
      mascots(),
      bigButton('LOS GEHT’S!', () => {
        this.ctx.go((c) => new TrackSelectState(c));
      }),
    );

    // iOS has no beforeinstallprompt, so we draw our own install hint.
    if (!isStandalone()) {
      el.append(installHint());
    }
  }

  exit(): void {
    this.screen?.remove();
    this.screen = null;
  }
}

/**
 * The four element emojis bobbing under the title, each on its own beat.
 * Built from the element registry, so a fifth element shows up here for free.
 */
function mascots(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'menu-mascots';
  Object.values(ELEMENTS).forEach((element, i) => {
    const span = document.createElement('span');
    span.textContent = element.emoji;
    span.style.animationDelay = `${i * 0.22}s`;
    wrap.appendChild(span);
  });
  return wrap;
}

function installHint(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'install-steps';
  wrap.append(
    paragraph('Tipp: So wird MEGA RACERS eine echte App auf dem iPhone —'),
    paragraph('1. Unten auf das Teilen-Symbol tippen'),
    paragraph('2. „Zum Home-Bildschirm“ wählen'),
    paragraph('3. Vom Home-Bildschirm starten: Vollbild, und es geht auch ohne Internet.'),
  );
  return wrap;
}
