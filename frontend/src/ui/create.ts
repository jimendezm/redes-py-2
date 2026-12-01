import { draft, enterRoom } from '../session';
import type { RoomConfig } from '../shared/types';
import { button, el, segmented } from './dom';
import { showScreen, toast, type Screen } from './screens';

export const createScreen: Screen = {
  mount(c) {
    const config: RoomConfig = { shrinkMinutes: 3, rounds: 3, maxPlayers: 4 };

    const card = el('main', 'card');
    card.append(el('h2', 'title', 'Nueva sala'));
    card.append(el('p', 'subtitle', `Anfitrión: ${draft.nickname.trim()}`));

    const row = (label: string, hint: string, control: HTMLElement) => {
      const r = el('div', 'config-row');
      const text = el('div', 'config-text');
      text.append(el('strong', '', label), el('small', '', hint));
      r.append(text, control);
      return r;
    };

    card.append(
      row(
        'Jugadores',
        'La partida inicia cuando la sala se llena',
        segmented([2, 3, 4, 5], config.maxPlayers, (v) => (config.maxPlayers = v))
      ),
      row(
        'Rondas',
        'Gana quien gane más rondas',
        segmented([1, 2, 3], config.rounds, (v) => (config.rounds = v))
      ),
      row(
        'Cierre del mapa',
        'Minutos antes de que el mapa empiece a cerrarse',
        segmented([1, 2, 3, 4, 5], config.shrinkMinutes, (v) => (config.shrinkMinutes = v), ' min')
      )
    );

    const error = el('p', 'form-error');
    error.setAttribute('role', 'alert');

    const actions = el('div', 'actions');
    const back = button('Volver', 'btn-ghost', () => showScreen('home'));
    const create = button('Crear sala', 'btn-primary', async () => {
      error.textContent = '';
      create.disabled = back.disabled = true;
      create.textContent = 'Conectando…';
      try {
        await enterRoom({ type: 'create_room', nickname: draft.nickname.trim(), config: { ...config } });
      } catch (e) {
        create.disabled = back.disabled = false;
        create.textContent = 'Crear sala';
        error.textContent = (e as Error).message;
        toast((e as Error).message);
      }
    });
    actions.append(back, create);
    card.append(error, actions);
    c.append(card);
  },
};
