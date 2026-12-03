import { CellType, type GameSnapshot } from '../shared/types';
import { store } from '../store';
import { COLOR_HEX, el } from '../ui/dom';

export interface HudView {
  root: HTMLElement;
  update(state: GameSnapshot, estServerNow?: number): void;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function countOpenInteriorCells(state: GameSnapshot): number {
  let open = 0;
  for (let y = 1; y < state.height - 1; y++) {
    for (let x = 1; x < state.width - 1; x++) {
      if (state.grid[y]?.[x] !== CellType.WALL) open++;
    }
  }
  return open;
}

export function createHud(): HudView {
  const root = el('header', 'game-hud');

  const topRow = el('div', 'hud-top');
  const roundBadge = el('span', 'hud-pill hud-round', 'Ronda 1');
  const timerBadge = el('span', 'hud-pill hud-timer', 'Preparando…');
  const statsBadge = el('span', 'hud-pill hud-stats', 'Vel 1 · Fuego 1');
  topRow.append(roundBadge, timerBadge, statsBadge);

  const playersRow = el('ul', 'hud-players');
  const spectatorBanner = el('div', 'hud-spectator');
  spectatorBanner.hidden = true;

  root.append(topRow, playersRow, spectatorBanner);

  return {
    root,
    update(state: GameSnapshot, estServerNow = state.now) {
      const totalRounds = store.room?.config.rounds ?? '?';
      const round = store.room?.round ?? '?';
      roundBadge.textContent = `Ronda ${round}/${totalRounds}`;

      if (estServerNow < state.startsAt) {
        const secs = Math.max(1, Math.ceil((state.startsAt - estServerNow) / 1000));
        timerBadge.textContent = `Inicia en ${secs}s`;
        timerBadge.className = 'hud-pill hud-timer countdown';
      } else if (estServerNow < state.shrinkStartsAt) {
        timerBadge.textContent = `Cierre en ${formatMs(state.shrinkStartsAt - estServerNow)}`;
        timerBadge.className = 'hud-pill hud-timer';
      } else {
        const remainingCells = countOpenInteriorCells(state);
        timerBadge.textContent = remainingCells > 0
          ? `¡Cerrando! ${remainingCells} celdas`
          : '¡Mapa cerrado!';
        timerBadge.className = 'hud-pill hud-timer danger';
      }

      const me = state.players.find((p) => p.id === store.playerId);
      if (me) {
        const pushTxt = me.canPush ? ' · Empuje' : '';
        statsBadge.textContent = `Vel ${me.skates + 1} · Fuego ${me.range}${pushTxt}`;
        if (!me.alive && !state.over) {
          spectatorBanner.hidden = false;
          spectatorBanner.textContent = 'Fuiste eliminado · Modo espectador hasta el final de la ronda';
        } else {
          spectatorBanner.hidden = true;
        }
      } else {
        statsBadge.textContent = 'Espectador';
        spectatorBanner.hidden = true;
      }

      playersRow.replaceChildren();
      for (const p of state.players) {
        const li = el('li', 'hud-player' + (p.alive ? '' : ' dead') + (p.id === store.playerId ? ' me' : ''));
        const dot = el('span', 'hud-dot');
        dot.style.background = COLOR_HEX[p.color];
        const name = el('span', 'hud-name', p.nickname);
        const stateIcon = el('span', 'hud-state', p.alive ? '●' : '✕');
        li.append(dot, name, stateIcon);
        playersRow.append(li);
      }
    },
  };
}