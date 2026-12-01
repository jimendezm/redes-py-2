import { net } from '../net';
import { closeRoom, leaveRoom } from '../session';
import { isHost, store } from '../store';
import { button, colorDot, el } from './dom';
import { toast, type Screen } from './screens';

/** Se vuelve a dibujar con cada room_state (main.ts llama a showScreen('lobby', true)). */
export const lobbyScreen: Screen = {
  mount(c) {
    const room = store.room;
    if (!room) return;
    const host = isHost();
    const full = room.players.length >= room.config.maxPlayers;

    const card = el('main', 'card lobby');
    card.append(el('p', 'eyebrow', 'Código de sala'));

    const codeRow = el('div', 'code-row');
    codeRow.append(el('div', 'room-code', room.id));
    const copy = button('Copiar', 'btn-small btn-ghost', async () => {
      try {
        await navigator.clipboard.writeText(room.id);
        copy.textContent = '¡Copiado!';
        setTimeout(() => (copy.textContent = 'Copiar'), 1500);
      } catch {
        toast('No se pudo copiar. Compartí el código a mano.');
      }
    });
    codeRow.append(copy);
    card.append(codeRow);

    card.append(
      el(
        'p',
        'subtitle',
        `${room.config.rounds} ${room.config.rounds === 1 ? 'ronda' : 'rondas'} · cierre del mapa a los ${room.config.shrinkMinutes} min`
      )
    );

    // Jugadores
    const head = el('div', 'list-head');
    head.append(el('strong', '', 'Jugadores'), el('span', 'count', `${room.players.length}/${room.config.maxPlayers}`));
    card.append(head);

    const list = el('ul', 'players');
    for (let i = 0; i < room.config.maxPlayers; i++) {
      const p = room.players[i];
      const li = el('li', 'player' + (p ? '' : ' empty') + (p && !p.connected ? ' offline' : ''));
      if (p) {
        li.append(colorDot(p.color), el('span', 'name', p.nickname));
        if (p.id === room.hostId) li.append(el('span', 'badge', 'Anfitrión'));
        if (p.id === store.playerId) li.append(el('span', 'badge you', 'Tú'));
      } else {
        li.append(el('span', 'dot ghost'), el('span', 'name', 'Esperando jugador…'));
      }
      list.append(li);
    }
    card.append(list);

    // Estado + acciones
    const status = el('p', 'status');
    const actions = el('div', 'actions');

    if (host) {
      if (room.startRequested) {
        status.textContent = `Todo listo. Esperando jugadores (${room.players.length}/${room.config.maxPlayers})… la partida inicia al llenarse la sala.`;
      } else if (full) {
        status.textContent = 'La sala está llena. ¡Presiona Jugar!';
      } else {
        status.textContent = 'Presiona Jugar cuando estés listo; la partida inicia al llenarse la sala.';
      }
      const play = button(room.startRequested ? 'Esperando…' : 'Jugar', 'btn-primary', () => {
        if (!net.send({ type: 'start' })) toast('No hay conexión con el servidor');
      });
      play.disabled = room.startRequested;
      actions.append(button('Terminar sala', 'btn-danger', closeRoom), play);
    } else {
      status.textContent = room.startRequested
        ? `El anfitrión ya presionó Jugar. Esperando jugadores (${room.players.length}/${room.config.maxPlayers})…`
        : 'Esperando a que el anfitrión inicie la partida…';
      actions.append(button('Salir', 'btn-ghost', leaveRoom));
    }

    card.append(status, actions);
    c.append(card);
  },
};
