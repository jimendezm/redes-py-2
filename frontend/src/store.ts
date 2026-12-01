import type { ScoreEntry, ServerMessage } from './shared/protocol';
import type { GameSnapshot, RoomInfo } from './shared/types';

export type RoundOverData = Extract<ServerMessage, { type: 'round_over' }>;
export type GameOverData = Extract<ServerMessage, { type: 'game_over' }>;

/** Estado compartido del cliente. Lo escribe main.ts; las pantallas y el juego solo lo leen. */
export const store = {
  playerId: '',
  room: null as RoomInfo | null,
  game: null as GameSnapshot | null,
  roundOver: null as RoundOverData | null,
  gameOver: null as GameOverData | null,
};

export function resetStore() {
  store.playerId = '';
  store.room = null;
  store.game = null;
  store.roundOver = null;
  store.gameOver = null;
}

export function isHost(): boolean {
  return !!store.room && store.room.hostId === store.playerId;
}

export type { ScoreEntry };
