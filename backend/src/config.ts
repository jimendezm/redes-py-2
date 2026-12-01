import { PlayerColor } from './types';

export const CONFIG = {
  PORT: Number(process.env.PORT) || 8081,

  // Game loop
  TICK_MS: 50, // 20 ticks por segundo

  // Mapa (impares para que funcione el patrón de pilares)
  MAP_WIDTH: 15,
  MAP_HEIGHT: 13,
  BLOCK_DENSITY: 0.65, // probabilidad de bloque destructible en celdas libres
  POWERUP_DROP_CHANCE: 0.35,

  // Bombas
  BOMB_FUSE_MS: 2500,
  FLAME_DURATION_MS: 500,
  BOMB_SLIDE_MS: 100, // tiempo por celda cuando una bomba es empujada
  START_BOMBS: 1,
  START_RANGE: 1,
  MAX_RANGE: 8,

  // Movimiento (ms por celda)
  BASE_MOVE_MS: 220,
  MOVE_MS_PER_SKATE: 30,
  MIN_MOVE_MS: 90,
  MAX_SKATES: 5,

  // Cierre del mapa
  SHRINK_STEP_MS: 300, // cada cuánto se cierra una celda una vez iniciado

  // Flujo de rondas
  COUNTDOWN_MS: 3000, // cuenta regresiva antes de empezar cada ronda
  ROUND_END_DELAY_MS: 4000, // pausa mostrando ganador de la ronda

  // Capa de red (WebSocket)
  NETWORK: {
    HEARTBEAT_MS: 15_000, // ping cada 15 s; si no responde con pong antes del siguiente ping, se cierra
    MAX_PAYLOAD_BYTES: 4096, // los mensajes del cliente pesan ~30 bytes; más que esto es anómalo
    MAX_MSGS_PER_SEC: 120, // límite por conexión (una persona jugando envía unos pocos por segundo)
    MAX_BUFFERED_BYTES: 64 * 1024, // si un cliente lento acumula más que esto, se omiten game_state (el siguiente lo reemplaza)
  },

  // Límites de configuración de sala
  LIMITS: {
    SHRINK_MINUTES: { min: 1, max: 5 },
    ROUNDS: { min: 1, max: 3 },
    PLAYERS: { min: 2, max: 5 },
    NICKNAME_MAX: 12,
  },

  // Color según orden de entrada a la sala
  COLORS: ['white', 'black', 'green', 'yellow', 'red'] as PlayerColor[],
};
