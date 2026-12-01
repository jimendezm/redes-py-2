import { randomUUID } from 'crypto';
import { CONFIG } from '../config';
import { Game } from '../game/Game';
import { ScoreEntry, ServerMessage } from '../network/protocol';
import {
  Direction,
  fail,
  ok,
  Result,
  RoomConfig,
  RoomInfo,
  RoomPhase,
  RoomPlayerInfo,
} from '../types';
import { validateNickname } from './validation';

type Emit = (msg: ServerMessage) => void;

/**
 * Una sala: jugadores, rondas, puntajes y el ciclo
 * lobby -> playing -> round_over -> (siguiente ronda) ... -> game_over
 *
 * No sabe de sockets: cuando algo cambia llama a `emit(...)`,
 * y la capa de red decide cómo mandarlo a los clientes de la sala.
 */
export class Room {
  readonly players: RoomPlayerInfo[] = [];
  hostId = '';
  phase: RoomPhase = 'lobby';
  round = 0;
  startRequested = false;

  private game: Game | null = null;
  private tickTimer: NodeJS.Timeout | null = null;
  private nextRoundTimer: NodeJS.Timeout | null = null;

  constructor(
    readonly id: string,
    readonly config: RoomConfig,
    private emit: Emit,
    private onDestroy: () => void
  ) {}

  // ---------------- Info ----------------

  info(): RoomInfo {
    return {
      id: this.id,
      config: this.config,
      hostId: this.hostId,
      phase: this.phase,
      round: this.round,
      startRequested: this.startRequested,
      players: this.players.map((p) => ({ ...p })),
    };
  }

  private emitRoomState() {
    this.emit({ type: 'room_state', room: this.info() });
  }

  // ---------------- Lobby ----------------

  addPlayer(rawNickname: unknown): Result<RoomPlayerInfo> {
    const nick = validateNickname(rawNickname);
    if (!nick.ok) return nick;
    if (this.phase !== 'lobby') return fail('La partida ya comenzó');
    if (this.players.length >= this.config.maxPlayers) return fail('La sala está llena');
    if (this.players.some((p) => p.nickname.toLowerCase() === nick.value.toLowerCase())) {
      return fail('Ese nickname ya está en uso en la sala');
    }

    const player: RoomPlayerInfo = {
      id: randomUUID(),
      nickname: nick.value,
      color: CONFIG.COLORS[this.players.length], // color por orden de entrada
      connected: true,
      wins: 0,
    };
    this.players.push(player);
    if (this.players.length === 1) this.hostId = player.id;

    // Si el host ya había presionado "Jugar" y con este jugador se completa la sala, arranca
    if (this.startRequested && this.players.length === this.config.maxPlayers) {
      this.startGame();
    } else {
      this.emitRoomState();
    }
    return ok(player);
  }

  /** El host presiona "Jugar": se espera a que entren todos los jugadores configurados. */
  requestStart(playerId: string): Result<null> {
    if (playerId !== this.hostId) return fail('Solo el creador de la sala puede iniciar');
    if (this.phase !== 'lobby') return fail('La partida ya comenzó');
    this.startRequested = true;
    if (this.players.length === this.config.maxPlayers) this.startGame();
    else this.emitRoomState();
    return ok(null);
  }

  /** Jugador sale o se desconecta. */
  removePlayer(playerId: string) {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return;

    if (this.phase === 'lobby') {
      this.players.splice(this.players.indexOf(player), 1);
      this.recolor();
    } else {
      player.connected = false;
      this.game?.markDisconnected(playerId); // cuenta como eliminado en la ronda actual
    }

    const nextHost = this.players.find((p) => p.connected);
    if (!nextHost) {
      this.destroy();
      return;
    }
    if (this.hostId === playerId) {
      this.hostId = nextHost.id;
      // El "Jugar" lo presionó el host anterior: el nuevo host debe decidir cuándo empezar
      if (this.phase === 'lobby') this.startRequested = false;
    }
    this.emitRoomState();
  }

  private recolor() {
    this.players.forEach((p, i) => (p.color = CONFIG.COLORS[i]));
  }

  // ---------------- Partida y rondas ----------------

  private startGame() {
    this.round = 0;
    this.players.forEach((p) => (p.wins = 0));
    this.startRound();
  }

  private startRound() {
    const participants = this.players.filter((p) => p.connected);
    if (participants.length < 2) {
      this.finishGame();
      return;
    }

    this.round++;
    this.phase = 'playing';
    this.game = new Game(
      participants.map((p) => ({ id: p.id, nickname: p.nickname, color: p.color })),
      this.config.shrinkMinutes * 60_000,
      Date.now()
    );

    this.emitRoomState();
    this.emit({ type: 'game_state', state: this.game.snapshot(Date.now()) });
    this.tickTimer = setInterval(() => this.tick(), CONFIG.TICK_MS);
  }

  private tick() {
    if (!this.game) return;
    const now = Date.now();
    this.game.tick(now);
    this.emit({ type: 'game_state', state: this.game.snapshot(now) });
    if (this.game.over) this.endRound();
  }

  private endRound() {
    this.stopTick();
    const winnerId = this.game?.winnerId ?? null;
    const winner = this.players.find((p) => p.id === winnerId);
    if (winner) winner.wins++;

    this.phase = 'round_over';
    this.emit({
      type: 'round_over',
      round: this.round,
      totalRounds: this.config.rounds,
      winnerId,
      winnerNickname: winner?.nickname ?? null,
      scores: this.scores(),
    });
    this.emitRoomState();

    this.nextRoundTimer = setTimeout(() => {
      this.nextRoundTimer = null;
      if (this.round < this.config.rounds) this.startRound();
      else this.finishGame();
    }, CONFIG.ROUND_END_DELAY_MS);
  }

  private finishGame() {
    this.stopTick();
    this.game = null;
    this.phase = 'game_over';

    // Gana quien tenga más rondas ganadas; si empatan, se declaran todos los empatados.
    const best = Math.max(0, ...this.players.map((p) => p.wins));
    const winners =
      best > 0
        ? this.players.filter((p) => p.wins === best).map((p) => ({ id: p.id, nickname: p.nickname }))
        : [];

    this.emit({ type: 'game_over', winners, scores: this.scores() });
    this.emitRoomState();
  }

  private scores(): ScoreEntry[] {
    return this.players.map((p) => ({ id: p.id, nickname: p.nickname, wins: p.wins }));
  }

  // ---------------- Acciones del jugador ----------------

  handleInput(playerId: string, dir: Direction | null) {
    if (this.phase !== 'playing') return;
    this.game?.setInput(playerId, dir);
  }

  handlePlaceBomb(playerId: string) {
    if (this.phase !== 'playing') return;
    this.game?.placeBomb(playerId, Date.now());
  }

  /** "Jugar de nuevo" (solo host, al terminar la partida). */
  playAgain(playerId: string): Result<null> {
    if (playerId !== this.hostId) return fail('Solo el creador de la sala puede reiniciar');
    if (this.phase !== 'game_over') return fail('La partida aún no termina');

    // Los que se desconectaron salen de la sala; los demás conservan su orden
    for (let i = this.players.length - 1; i >= 0; i--) {
      if (!this.players[i].connected) this.players.splice(i, 1);
    }
    this.recolor();
    if (this.players.length < 2) return fail('No hay suficientes jugadores para jugar de nuevo');

    this.startGame();
    return ok(null);
  }

  /** "Terminar sala" (solo host). */
  close(playerId: string): Result<null> {
    if (playerId !== this.hostId) return fail('Solo el creador de la sala puede cerrarla');
    this.emit({ type: 'room_closed', reason: 'El creador cerró la sala' });
    this.destroy();
    return ok(null);
  }

  // ---------------- Limpieza ----------------

  private stopTick() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = null;
  }

  private destroy() {
    this.stopTick();
    if (this.nextRoundTimer) clearTimeout(this.nextRoundTimer);
    this.nextRoundTimer = null;
    this.game = null;
    this.onDestroy();
  }
}
