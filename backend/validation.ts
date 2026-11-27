import { CONFIG } from '../config';
import { fail, ok, Result, RoomConfig } from '../types';

export function validateNickname(raw: unknown): Result<string> {
  if (typeof raw !== 'string') return fail('Nickname inválido');
  const nick = raw.trim();
  if (nick.length < 1) return fail('Escribe un nickname');
  if (nick.length > CONFIG.LIMITS.NICKNAME_MAX) {
    return fail(`El nickname puede tener máximo ${CONFIG.LIMITS.NICKNAME_MAX} caracteres`);
  }
  return ok(nick);
}

function inRange(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

export function validateConfig(raw: any): Result<RoomConfig> {
  const L = CONFIG.LIMITS;
  if (!raw || typeof raw !== 'object') return fail('Configuración inválida');
  if (!inRange(raw.shrinkMinutes, L.SHRINK_MINUTES.min, L.SHRINK_MINUTES.max)) {
    return fail(`Los minutos deben estar entre ${L.SHRINK_MINUTES.min} y ${L.SHRINK_MINUTES.max}`);
  }
  if (!inRange(raw.rounds, L.ROUNDS.min, L.ROUNDS.max)) {
    return fail(`Las rondas deben estar entre ${L.ROUNDS.min} y ${L.ROUNDS.max}`);
  }
  if (!inRange(raw.maxPlayers, L.PLAYERS.min, L.PLAYERS.max)) {
    return fail(`Los jugadores deben estar entre ${L.PLAYERS.min} y ${L.PLAYERS.max}`);
  }
  return ok({
    shrinkMinutes: raw.shrinkMinutes,
    rounds: raw.rounds,
    maxPlayers: raw.maxPlayers,
  });
}
