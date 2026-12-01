import { mountGame, unmountGame } from '../game';
import type { Screen } from './screens';

/** Adaptador entre el gestor de pantallas y el juego de la Persona 3 (src/game). */
export const gameScreen: Screen = {
  mount(c) {
    mountGame(c);
    return unmountGame;
  },
};
