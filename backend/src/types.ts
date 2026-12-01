export type PlayerColor = 'white' | 'black' | 'green' | 'yellow' | 'red';

export const CellType = { EMPTY: 0, WALL: 1, BLOCK: 2 } as const;

export type Direction = 'up' | 'down' | 'left' | 'right';
export type PowerUpType = 'skates' | 'fire' | 'push';

export interface Position {
  x: number;
  y: number;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = <T = never>(error: string): Result<T> => ({ ok: false, error });

// ---------- Sala ----------

export interface RoomConfig {
  shrinkMinutes: number; // 1-5: minutos antes de que el mapa empiece a cerrarse
  rounds: number; // 1-3
  maxPlayers: number; // 2-5
}

export type RoomPhase = 'lobby' | 'playing' | 'round_over' | 'game_over';

export interface RoomPlayerInfo {
  id: string;
  nickname: string;
  color: PlayerColor;
  connected: boolean;
  wins: number;
}

export interface RoomInfo {
  id: string; // código de sala
  config: RoomConfig;
  hostId: string;
  phase: RoomPhase;
  round: number;
  startRequested: boolean; // el host ya presionó "Jugar" y se espera a completar jugadores
  players: RoomPlayerInfo[];
}

// ---------- Estado del juego (lo que ve el front) ----------

export interface PlayerSnapshot {
  id: string;
  nickname: string;
  color: PlayerColor;
  x: number;
  y: number;
  alive: boolean; // false = espectador hasta que acabe la ronda
  facing: Direction;
  skates: number;
  range: number;
  canPush: boolean;
}

export interface BombSnapshot {
  id: number;
  x: number;
  y: number;
  ownerId: string;
  explodeAt: number;
}

export interface PowerUpSnapshot extends Position {
  type: PowerUpType;
}

export interface GameSnapshot {
  now: number;
  startsAt: number; // la ronda arranca en este timestamp (cuenta regresiva)
  shrinkStartsAt: number; // el mapa empieza a cerrarse en este timestamp
  width: number;
  height: number;
  grid: number[][]; // grid[y][x] -> CellType
  players: PlayerSnapshot[];
  bombs: BombSnapshot[];
  flames: Position[];
  powerUps: PowerUpSnapshot[];
  over: boolean;
  winnerId: string | null;
}
