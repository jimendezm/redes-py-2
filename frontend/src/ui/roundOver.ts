import { store } from '../store';
import { colorDot, el } from './dom';
import { type Screen } from './screens';
import { scoreboard } from './scoreboard';

/** Pantalla entre rondas. El servidor avanza solo tras ROUND_END_DELAY_MS (4 s). */
export const roundOverScreen: Screen = {
  mount(c) {
    const data = store.roundOver;
    if (!data) return;
    const isLast = data.round >= data.totalRounds;

    const card = el('main', 'card round-over');
    card.append(el('p', 'eyebrow', `Ronda ${data.round} de ${data.totalRounds}`));

    const winner = data.winnerId ? store.room?.players.find((p) => p.id === data.winnerId) : undefined;
    if (data.winnerNickname) {
      const h = el('h2', 'title big');
      if (winner) h.append(colorDot(winner.color));
      h.append(document.createTextNode(` ${data.winnerNickname} gana la ronda`));
      card.append(h);
    } else {
      card.append(el('h2', 'title big', 'Empate: nadie ganó la ronda'));
    }

    card.append(scoreboard(data.scores));

    const next = el('p', 'status', '');
    card.append(next);
    c.append(card);

    let left = 4;
    const render = () => {
      next.textContent = isLast
        ? 'Calculando el resultado final…'
        : `Siguiente ronda en ${Math.max(left, 0)}…`;
    };
    render();
    const timer = window.setInterval(() => {
      left--;
      render();
    }, 1000);
    return () => clearInterval(timer);
  },
};
