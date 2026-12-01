import { net } from '../net';
import { closeRoom, leaveRoom } from '../session';
import { isHost, store } from '../store';
import { button, el } from './dom';
import { scoreboard } from './scoreboard';
import { toast, type Screen } from './screens';

/** Fin de partida: ganador(es) final(es), puntajes y acciones. Se redibuja con cada room_state. */
export const gameOverScreen: Screen = {
  mount(c) {
    const data = store.gameOver;
    if (!data) return;

    const card = el('main', 'card game-over');
    card.append(el('p', 'eyebrow', 'Fin de la partida'));

    const meWon = data.winners.some((w) => w.id === store.playerId);
    if (data.winners.length === 0) {
      card.append(el('h2', 'title big', 'Nadie ganó rondas'));
    } else if (data.winners.length === 1) {
      card.append(el('h2', 'title big', `${data.winners[0].nickname} gana la partida`));
    } else {
      card.append(el('h2', 'title big', `Empate entre ${data.winners.map((w) => w.nickname).join(' y ')}`));
    }
    if (meWon) card.append(el('p', 'subtitle', '¡Ganaste!'));

    card.append(scoreboard(data.scores));

    const connected = store.room?.players.filter((p) => p.connected).length ?? 0;
    const status = el('p', 'status');
    const actions = el('div', 'actions');

    if (isHost()) {
      const canReplay = connected >= 2;
      status.textContent = canReplay
        ? ''
        : 'Necesitas al menos 2 jugadores conectados para jugar de nuevo.';
      const again = button('Jugar de nuevo', 'btn-primary', () => {
        if (!net.send({ type: 'play_again' })) toast('No hay conexión con el servidor');
      });
      again.disabled = !canReplay;
      actions.append(button('Terminar sala', 'btn-danger', closeRoom), again);
    } else {
      status.textContent = 'Esperando a que el anfitrión decida…';
      actions.append(button('Salir', 'btn-ghost', leaveRoom));
    }

    card.append(status, actions);
    c.append(card);
  },
};
