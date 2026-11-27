import { CONFIG } from '../config';
import { createGrid, spiralOrder } from './map';
import {
  CellType,
  Direction,
  GameSnapshot,
  PlayerColor,
  Position,
  PowerUpType,
} from '../types';

const DIRS: Record<Direction, Position> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const POWERUP_TYPES: PowerUpType[] = ['skates', 'fire', 'push'];

export interface Participant {
  id: string;
  nickname: string;
  color: PlayerColor;
}

interface GamePlayer extends Participant {
  x: number;
  y: number;
  alive: boolean;
  facing: Direction;
  skates: number;
  range: number;
  canPush: boolean;
  maxBombs: number;
  activeBombs: number;
  input: Direction | null;
  nextMoveAt: number;
}

interface Bomb {
  id: number;
  x: number;
  y: number;
  ownerId: string;
  range: number;
  explodeAt: number;
  slideDir: Direction | null;
  nextSlideAt: number;
}

interface Flame extends Position {
  expiresAt: number;
}

interface PowerUp extends Position {
  type: PowerUpType;
}

const key = (x: number, y: number) => `${x},${y}`;

/**
 * Una ronda de Bomberman. Es pura lógica: no sabe nada de sockets ni de salas.
 * La Room la crea, le manda inputs y llama tick() periódicamente.
 */
export class Game {
  private grid: number[][];
  private players = new Map<string, GamePlayer>();
  private bombs: Bomb[] = [];
  private flames = new Map<string, Flame>();
  private powerUps: PowerUp[] = [];
  private nextBombId = 1;

  private shrinkOrder = spiralOrder();
  private shrinkIndex = 0;
  private nextShrinkAt: number;

  readonly startsAt: number;
  readonly shrinkStartsAt: number;
  over = false;
  winnerId: string | null = null;

  constructor(participants: Participant[], shrinkAfterMs: number, now: number) {
    const { grid, spawns } = createGrid(participants.length);
    this.grid = grid;
    participants.forEach((p, i) => {
      this.players.set(p.id, {
        ...p,
        x: spawns[i].x,
        y: spawns[i].y,
        alive: true,
        facing: 'down',
        skates: 0,
        range: CONFIG.START_RANGE,
        canPush: false,
        maxBombs: CONFIG.START_BOMBS,
        activeBombs: 0,
        input: null,
        nextMoveAt: 0,
      });
    });
    this.startsAt = now + CONFIG.COUNTDOWN_MS;
    this.shrinkStartsAt = this.startsAt + shrinkAfterMs;
    this.nextShrinkAt = this.shrinkStartsAt;
  }

  // ---------------- Inputs (los llama la Room) ----------------

  setInput(playerId: string, dir: Direction | null) {
    const p = this.players.get(playerId);
    if (!p || !p.alive) return;
    p.input = dir && DIRS[dir] ? dir : null;
  }

  placeBomb(playerId: string, now: number) {
    const p = this.players.get(playerId);
    if (!p || !p.alive || this.over || now < this.startsAt) return;
    if (p.activeBombs >= p.maxBombs) return;
    if (this.bombAt(p.x, p.y)) return;
    this.bombs.push({
      id: this.nextBombId++,
      x: p.x,
      y: p.y,
      ownerId: p.id,
      range: p.range,
      explodeAt: now + CONFIG.BOMB_FUSE_MS,
      slideDir: null,
      nextSlideAt: 0,
    });
    p.activeBombs++;
  }

  markDisconnected(playerId: string) {
    const p = this.players.get(playerId);
    if (p) this.kill(p);
  }

  // ---------------- Loop ----------------

  tick(now: number) {
    if (this.over || now < this.startsAt) return;

    this.processShrink(now);
    this.processSlidingBombs(now);
    this.processExplosions(now);
    this.processMovement(now);
    this.processFlameDamage();
    this.expireFlames(now);
    this.checkRoundEnd();
  }

  private processShrink(now: number) {
    if (now < this.shrinkStartsAt || now < this.nextShrinkAt) return;
    this.nextShrinkAt = now + CONFIG.SHRINK_STEP_MS;

    while (this.shrinkIndex < this.shrinkOrder.length) {
      const { x, y } = this.shrinkOrder[this.shrinkIndex++];
      if (this.grid[y][x] === CellType.WALL) continue; // ya era pared, pasar a la siguiente
      this.closeCell(x, y);
      return;
    }
  }

  private closeCell(x: number, y: number) {
    this.grid[y][x] = CellType.WALL;
    this.flames.delete(key(x, y));
    this.powerUps = this.powerUps.filter((u) => !(u.x === x && u.y === y));
    this.bombs = this.bombs.filter((b) => {
      if (b.x === x && b.y === y) {
        const owner = this.players.get(b.ownerId);
        if (owner) owner.activeBombs--;
        return false;
      }
      return true;
    });
    for (const p of this.players.values()) {
      if (p.alive && p.x === x && p.y === y) this.kill(p);
    }
  }

  private processSlidingBombs(now: number) {
    for (const b of this.bombs) {
      if (!b.slideDir || now < b.nextSlideAt) continue;
      const d = DIRS[b.slideDir];
      const nx = b.x + d.x;
      const ny = b.y + d.y;
      if (this.blockedForBomb(nx, ny)) {
        b.slideDir = null;
      } else {
        b.x = nx;
        b.y = ny;
        b.nextSlideAt = now + CONFIG.BOMB_SLIDE_MS;
      }
    }
  }

  private processExplosions(now: number) {
    const due = this.bombs.filter((b) => now >= b.explodeAt);
    if (due.length) this.detonate(due, now);
  }

  /** Explota las bombas dadas, con reacción en cadena. */
  private detonate(initial: Bomb[], now: number) {
    const queue = [...initial];
    const exploded = new Set<number>();
    const destroyedBlocks: Position[] = [];

    while (queue.length) {
      const b = queue.shift()!;
      if (exploded.has(b.id)) continue;
      exploded.add(b.id);

      const owner = this.players.get(b.ownerId);
      if (owner) owner.activeBombs--;

      this.addFlame(b.x, b.y, now);

      for (const d of Object.values(DIRS)) {
        for (let i = 1; i <= b.range; i++) {
          const x = b.x + d.x * i;
          const y = b.y + d.y * i;
          const cell = this.grid[y][x];

          if (cell === CellType.WALL) break;

          if (cell === CellType.BLOCK) {
            this.grid[y][x] = CellType.EMPTY;
            destroyedBlocks.push({ x, y });
            this.addFlame(x, y, now);
            break; // la llama se detiene en el primer bloque
          }

          this.addFlame(x, y, now);
          this.powerUps = this.powerUps.filter((u) => !(u.x === x && u.y === y));

          const other = this.bombs.find((o) => o.x === x && o.y === y && !exploded.has(o.id));
          if (other) {
            queue.push(other); // reacción en cadena
            break;
          }
        }
      }
    }

    this.bombs = this.bombs.filter((b) => !exploded.has(b.id));

    // Los power-ups aparecen al final, para que no los destruya la misma explosión
    for (const pos of destroyedBlocks) {
      if (Math.random() < CONFIG.POWERUP_DROP_CHANCE) {
        const type = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
        this.powerUps.push({ ...pos, type });
      }
    }
  }

  private addFlame(x: number, y: number, now: number) {
    this.flames.set(key(x, y), { x, y, expiresAt: now + CONFIG.FLAME_DURATION_MS });
  }

  private processMovement(now: number) {
    for (const p of this.players.values()) {
      if (!p.alive || !p.input || now < p.nextMoveAt) continue;

      const dir = p.input;
      p.facing = dir;
      const d = DIRS[dir];
      const nx = p.x + d.x;
      const ny = p.y + d.y;

      const bomb = this.bombAt(nx, ny);
      if (bomb) {
        // Empujar bomba (solo con el power-up)
        if (p.canPush && !bomb.slideDir) {
          const bx = nx + d.x;
          const by = ny + d.y;
          if (!this.blockedForBomb(bx, by)) {
            bomb.slideDir = dir;
            bomb.nextSlideAt = now;
            p.nextMoveAt = now + this.moveDelay(p);
          }
        }
        continue;
      }

      if (this.grid[ny][nx] !== CellType.EMPTY) continue;

      p.x = nx;
      p.y = ny;
      p.nextMoveAt = now + this.moveDelay(p);
      this.pickUp(p);
    }
  }

  private moveDelay(p: GamePlayer) {
    return Math.max(CONFIG.MIN_MOVE_MS, CONFIG.BASE_MOVE_MS - p.skates * CONFIG.MOVE_MS_PER_SKATE);
  }

  private pickUp(p: GamePlayer) {
    const idx = this.powerUps.findIndex((u) => u.x === p.x && u.y === p.y);
    if (idx === -1) return;
    const [u] = this.powerUps.splice(idx, 1);
    if (u.type === 'skates') p.skates = Math.min(CONFIG.MAX_SKATES, p.skates + 1);
    else if (u.type === 'fire') p.range = Math.min(CONFIG.MAX_RANGE, p.range + 1);
    else if (u.type === 'push') p.canPush = true;
  }

  private processFlameDamage() {
    for (const p of this.players.values()) {
      if (p.alive && this.flames.has(key(p.x, p.y))) this.kill(p);
    }
  }

  private expireFlames(now: number) {
    for (const [k, f] of this.flames) {
      if (now >= f.expiresAt) this.flames.delete(k);
    }
  }

  private kill(p: GamePlayer) {
    p.alive = false;
    p.input = null;
  }

  private checkRoundEnd() {
    const alive = [...this.players.values()].filter((p) => p.alive);
    if (alive.length <= 1) {
      this.over = true;
      this.winnerId = alive.length === 1 ? alive[0].id : null; // null = empate
    }
  }

  // ---------------- Helpers ----------------

  private bombAt(x: number, y: number) {
    return this.bombs.find((b) => b.x === x && b.y === y);
  }

  private blockedForBomb(x: number, y: number) {
    if (this.grid[y][x] !== CellType.EMPTY) return true;
    if (this.bombAt(x, y)) return true;
    for (const p of this.players.values()) {
      if (p.alive && p.x === x && p.y === y) return true;
    }
    return false;
  }

  // ---------------- Estado para el front ----------------

  snapshot(now: number): GameSnapshot {
    return {
      now,
      startsAt: this.startsAt,
      shrinkStartsAt: this.shrinkStartsAt,
      width: CONFIG.MAP_WIDTH,
      height: CONFIG.MAP_HEIGHT,
      grid: this.grid,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        nickname: p.nickname,
        color: p.color,
        x: p.x,
        y: p.y,
        alive: p.alive,
        facing: p.facing,
        skates: p.skates,
        range: p.range,
        canPush: p.canPush,
      })),
      bombs: this.bombs.map((b) => ({
        id: b.id,
        x: b.x,
        y: b.y,
        ownerId: b.ownerId,
        explodeAt: b.explodeAt,
      })),
      flames: [...this.flames.values()].map((f) => ({ x: f.x, y: f.y })),
      powerUps: this.powerUps.map((u) => ({ ...u })),
      over: this.over,
      winnerId: this.winnerId,
    };
  }
}
