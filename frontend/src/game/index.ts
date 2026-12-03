import { leaveRoom } from '../session';
import type { GameSnapshot } from '../shared/types';
import { store } from '../store';
import { button, el } from '../ui/dom';
import { createHud, type HudView } from './hud';
import { createInputController, type InputController } from './input';
import { createRenderer, type GameRenderer } from './renderer';

let hud: HudView | null = null;
let renderer: GameRenderer | null = null;
let input: InputController | null = null;
let rafId: number | null = null;
let lastFrameTime = 0;
let latestState: GameSnapshot | null = null;

export function mountGame(container: HTMLElement) {
  unmountGame();

  const stage = el('main', 'game-stage');
  hud = createHud();
  renderer = createRenderer();
  input = createInputController();

  const boardWrap = el('div', 'game-board');
  boardWrap.append(renderer.canvas);

  const footer = el('div', 'game-footer');
  footer.append(
    el('span', 'game-hint', 'Mover: WASD / Flechas · Bomba: Espacio'),
    button('Abandonar', 'btn-small btn-ghost', leaveRoom)
  );

  stage.append(hud.root, boardWrap, footer);
  container.append(stage);

  window.dispatchEvent(new Event('resize'));

  if (store.game) onGameState(store.game);

  lastFrameTime = performance.now();
  const loop = (now: number) => {
    const dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    if (renderer && hud && latestState) {
      const estNow = renderer.render(dt, now);
      hud.update(latestState, estNow);
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
}

export function onGameState(state: GameSnapshot) {
  latestState = state;
  hud?.update(state);
  renderer?.pushState(state);

  const me = state.players.find((p) => p.id === store.playerId);
  const canAct = !!me && me.alive && !state.over && state.now >= state.startsAt;
  input?.setEnabled(canAct);
}

export function unmountGame() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  input?.destroy();
  renderer?.destroy();
  input = null;
  renderer = null;
  hud = null;
  latestState = null;
}