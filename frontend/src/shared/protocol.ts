import type { Direction, GameSnapshot, RoomConfig, RoomInfo } from './types';

/**
 * Contrato de mensajes entre front y back (cuando se implementen los sockets).
 * Todos los mensajes viajan como JSON: { "type": "...", ...datos }
 */

// ---------- Front -> Back ----------
export type ClientMessage =
  | { type: 'create_room'; nickname: string; config: RoomConfig }
  | { type: 'join_room'; code: string; nickname: string }
  | { type: 'start' } // el host presiona "Jugar"
  | { type: 'input'; dir: Direction | null } // dirección mantenida (null = soltó la tecla)
  | { type: 'place_bomb' }
  | { type: 'play_again' } // solo host, en game_over
  | { type: 'close_room' } // solo host ("Terminar sala")
  | { type: 'leave' };

// ---------- Back -> Front ----------
export interface ScoreEntry {
  id: string;
  nickname: string;
  wins: number;
}

export type ServerMessage =
  | { type: 'joined'; playerId: string; room: RoomInfo } // respuesta a create_room / join_room (solo al que entró)
  | { type: 'room_state'; room: RoomInfo } // lobby y cambios de fase
  | { type: 'game_state'; state: GameSnapshot } // ~20 veces por segundo durante la ronda
  | {
      type: 'round_over';
      round: number;
      totalRounds: number;
      winnerId: string | null; // null = empate
      winnerNickname: string | null;
      scores: ScoreEntry[];
    }
  | {
      type: 'game_over';
      winners: { id: string; nickname: string }[]; // varios = empate; vacío = nadie ganó rondas
      scores: ScoreEntry[];
    }
  | { type: 'room_closed'; reason: string }
  | { type: 'error'; message: string };
