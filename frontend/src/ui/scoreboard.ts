import { store, type ScoreEntry } from '../store';
import { colorDot, el } from './dom';

/** Tabla de puntajes ordenada por rondas ganadas. Marca al jugador local y a los desconectados. */
export function scoreboard(scores: ScoreEntry[]): HTMLElement {
  const list = el('ol', 'scoreboard');
  const sorted = [...scores].sort((a, b) => b.wins - a.wins);
  for (const s of sorted) {
    const info = store.room?.players.find((p) => p.id === s.id);
    const li = el('li', 'score' + (info && !info.connected ? ' offline' : ''));
    if (info) li.append(colorDot(info.color));
    li.append(el('span', 'name', s.nickname));
    if (s.id === store.playerId) li.append(el('span', 'badge you', 'Tú'));
    if (info && !info.connected) li.append(el('span', 'badge', 'Desconectado'));
    li.append(el('span', 'wins', `${s.wins} ${s.wins === 1 ? 'victoria' : 'victorias'}`));
    list.append(li);
  }
  return list;
}
