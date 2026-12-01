/**
 * Juego del cliente
 */
import type { GameSnapshot } from '../shared/types';
import { store } from '../store';

let info: HTMLElement | null = null;

export function mountGame(container: HTMLElement) {
  const box = document.createElement('main');
  box.className = 'card';
  box.innerHTML = '<h2 class="title">Juego</h2><p class="status" id="game-stub"></p>';
  container.append(box);
  info = box.querySelector('#game-stub');
  if (store.game) onGameState(store.game);
}

export function onGameState(state: GameSnapshot) {
  if (!info) return;
  const alive = state.players.filter((p) => p.alive).length;
  info.textContent = `Ronda ${store.room?.round ?? '?'} · jugadores vivos: ${alive}/${state.players.length}`;
}

export function unmountGame() {
  info = null;
}
