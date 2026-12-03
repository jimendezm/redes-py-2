import { CellType, type GameSnapshot, type Position, type PowerUpType } from '../shared/types';
import { store } from '../store';
import { COLOR_HEX } from '../ui/dom';

const INK = '#181c2b';
const FLOOR_A = '#f4f3ef';
const FLOOR_B = '#eae8e1';
const WALL_BASE = '#262b40';
const WALL_TOP = '#38405c';
const BLOCK_BASE = '#d89b3c';
const BLOCK_LIGHT = '#ebc82b';
const FLAME_OUTER = '#dd4d4c';
const FLAME_INNER = '#ebc82b';

const POWERUP_STYLE: Record<PowerUpType, { bg: string; label: string }> = {
  skates: { bg: '#4bb0b1', label: 'V' },
  fire: { bg: '#dd4d4c', label: 'F' },
  push: { bg: '#ebc82b', label: 'E' },
};

interface Vec2 {
  x: number;
  y: number;
}

export interface GameRenderer {
  canvas: HTMLCanvasElement;
  pushState(state: GameSnapshot): void;
  render(dtSec: number, nowPerfMs: number): number;
  destroy(): void;
}

function buildSpiralOrder(width: number, height: number): Position[] {
  let top = 1;
  let left = 1;
  let bottom = height - 2;
  let right = width - 2;
  const out: Position[] = [];

  while (top <= bottom && left <= right) {
    for (let x = left; x <= right; x++) out.push({ x, y: top });
    top++;
    for (let y = top; y <= bottom; y++) out.push({ x: right, y });
    right--;
    if (top <= bottom) {
      for (let x = right; x >= left; x--) out.push({ x, y: bottom });
      bottom--;
    }
    if (left <= right) {
      for (let y = bottom; y >= top; y--) out.push({ x: left, y });
      left++;
    }
  }
  return out;
}

export function createRenderer(): GameRenderer {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  const ctx = canvas.getContext('2d')!;

  let latest: GameSnapshot | null = null;
  let lastSnapshotPerf = performance.now();
  let spiralCache: Position[] = [];
  let spiralKey = '';

  const visualPlayers = new Map<string, Vec2>();
  const visualBombs = new Map<number, Vec2>();

  let tileSize = 44;
  let cols = 15;
  let rows = 13;

  const resize = () => {
    const parent = canvas.parentElement;
    const maxW = parent ? parent.clientWidth - 8 : Math.min(window.innerWidth - 32, 760);
    const maxH = Math.max(260, window.innerHeight - 210);
    tileSize = Math.max(22, Math.floor(Math.min(maxW / cols, maxH / rows)));

    const cssW = tileSize * cols;
    const cssH = tileSize * rows;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  window.addEventListener('resize', resize);
  resize();

  const lerpEntity = (cur: Vec2 | undefined, targetX: number, targetY: number, alpha: number): Vec2 => {
    if (!cur) return { x: targetX, y: targetY };
    const dx = targetX - cur.x;
    const dy = targetY - cur.y;
    if (Math.hypot(dx, dy) > 2.5) return { x: targetX, y: targetY };
    cur.x += dx * alpha;
    cur.y += dy * alpha;
    return cur;
  };

  const drawRoundRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  };

  const drawGrid = (state: GameSnapshot) => {
    const t = tileSize;
    const border = Math.max(2, Math.round(t * 0.06));

    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        const px = x * t;
        const py = y * t;
        const cell = state.grid[y]?.[x] ?? CellType.EMPTY;

        ctx.fillStyle = (x + y) % 2 === 0 ? FLOOR_A : FLOOR_B;
        ctx.fillRect(px, py, t, t);

        if (cell === CellType.WALL) {
          ctx.fillStyle = WALL_BASE;
          ctx.fillRect(px, py, t, t);
          ctx.fillStyle = WALL_TOP;
          ctx.fillRect(px + border, py + border, t - border * 2, t * 0.68);
          ctx.strokeStyle = INK;
          ctx.lineWidth = border;
          ctx.strokeRect(px + border * 0.5, py + border * 0.5, t - border, t - border);
        } else if (cell === CellType.BLOCK) {
          const pad = Math.max(2, Math.round(t * 0.07));
          drawRoundRect(px + pad, py + pad, t - pad * 2, t - pad * 2, t * 0.16);
          ctx.fillStyle = BLOCK_BASE;
          ctx.fill();
          ctx.strokeStyle = INK;
          ctx.lineWidth = border;
          ctx.stroke();

          ctx.fillStyle = BLOCK_LIGHT;
          ctx.fillRect(px + pad + border, py + pad + border, t - (pad + border) * 2, Math.max(3, t * 0.18));
        }
      }
    }
  };

  const drawShrinkWarning = (state: GameSnapshot, estServerNow: number, nowPerfMs: number) => {
    if (estServerNow < state.shrinkStartsAt) return;

    const key = `${state.width}x${state.height}`;
    if (spiralKey !== key) {
      spiralKey = key;
      spiralCache = buildSpiralOrder(state.width, state.height);
    }

    // Resaltar las próximas 4 celdas abiertas en la espiral
    const upcoming: Position[] = [];
    for (const pos of spiralCache) {
      if (state.grid[pos.y]?.[pos.x] !== CellType.WALL) {
        upcoming.push(pos);
        if (upcoming.length >= 4) break;
      }
    }

    if (upcoming.length === 0) return;

    const t = tileSize;
    const pulse = 0.25 + 0.25 * Math.sin(nowPerfMs / 110);

    upcoming.forEach((pos, idx) => {
      const px = pos.x * t;
      const py = pos.y * t;
      const alpha = idx === 0 ? pulse + 0.22 : pulse * 0.75;

      ctx.fillStyle = `rgba(221, 77, 76, ${Math.min(0.65, alpha)})`;
      ctx.fillRect(px + 2, py + 2, t - 4, t - 4);

      if (idx === 0) {
        ctx.strokeStyle = FLAME_OUTER;
        ctx.lineWidth = Math.max(2, t * 0.06);
        ctx.strokeRect(px + 3, py + 3, t - 6, t - 6);
      }
    });
  };

  const drawPowerUps = (state: GameSnapshot, nowPerfMs: number) => {
    const t = tileSize;
    const bob = Math.sin(nowPerfMs / 180) * (t * 0.04);

    for (const u of state.powerUps) {
      const style = POWERUP_STYLE[u.type];
      const pad = t * 0.16;
      const size = t - pad * 2;
      const px = u.x * t + pad;
      const py = u.y * t + pad + bob;

      drawRoundRect(px, py, size, size, t * 0.2);
      ctx.fillStyle = style.bg;
      ctx.fill();
      ctx.lineWidth = Math.max(2, t * 0.06);
      ctx.strokeStyle = INK;
      ctx.stroke();

      ctx.fillStyle = u.type === 'fire' ? '#ffffff' : INK;
      ctx.font = `900 ${Math.round(t * 0.42)}px "Arial Black", Impact, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(style.label, px + size / 2, py + size / 2 + 1);
    }
  };

  const drawBombs = (state: GameSnapshot, estServerNow: number, alpha: number) => {
    const t = tileSize;
    const activeIds = new Set<number>();

    for (const b of state.bombs) {
      activeIds.add(b.id);
      const pos = lerpEntity(visualBombs.get(b.id), b.x, b.y, alpha);
      visualBombs.set(b.id, pos);

      const remaining = Math.max(0, b.explodeAt - estServerNow);
      const urgency = 1 - Math.min(1, remaining / 2500);
      const pulse = 1 + Math.sin((1 - remaining / 2500) * Math.PI * 10) * (0.06 + urgency * 0.08);

      const cx = (pos.x + 0.5) * t;
      const cy = (pos.y + 0.54) * t;
      const r = t * 0.33 * pulse;

      ctx.fillStyle = 'rgba(24, 28, 43, 0.22)';
      ctx.beginPath();
      ctx.ellipse(cx, (pos.y + 0.84) * t, r * 0.85, r * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = urgency > 0.78 && Math.floor(estServerNow / 80) % 2 === 0 ? FLAME_OUTER : INK;
      ctx.fill();
      ctx.lineWidth = Math.max(2, t * 0.06);
      ctx.strokeStyle = INK;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx + r * 0.35, cy - r * 0.75);
      ctx.lineTo(cx + r * 0.72, cy - r * 1.12);
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(2, t * 0.07);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx + r * 0.76, cy - r * 1.15, Math.max(2.5, t * 0.08), 0, Math.PI * 2);
      ctx.fillStyle = urgency > 0.6 ? FLAME_OUTER : FLAME_INNER;
      ctx.fill();
    }

    for (const id of visualBombs.keys()) {
      if (!activeIds.has(id)) visualBombs.delete(id);
    }
  };

  const drawFlames = (state: GameSnapshot, nowPerfMs: number) => {
    const t = tileSize;
    const flicker = 0.88 + Math.sin(nowPerfMs / 45) * 0.08;

    for (const f of state.flames) {
      const px = f.x * t;
      const py = f.y * t;
      const outerPad = t * (1 - flicker) * 0.5;
      const innerPad = t * 0.22;

      drawRoundRect(px + outerPad, py + outerPad, t - outerPad * 2, t - outerPad * 2, t * 0.18);
      ctx.fillStyle = FLAME_OUTER;
      ctx.fill();

      drawRoundRect(px + innerPad, py + innerPad, t - innerPad * 2, t - innerPad * 2, t * 0.14);
      ctx.fillStyle = FLAME_INNER;
      ctx.fill();
    }
  };

  const drawPlayers = (state: GameSnapshot, alpha: number) => {
    const t = tileSize;
    const activeIds = new Set<string>();
    const sorted = [...state.players].sort((a, b) => a.y - b.y);

    for (const p of sorted) {
      activeIds.add(p.id);
      if (!p.alive) {
        visualPlayers.delete(p.id);
        continue;
      }

      const pos = lerpEntity(visualPlayers.get(p.id), p.x, p.y, alpha);
      visualPlayers.set(p.id, pos);

      const cx = (pos.x + 0.5) * t;
      const cy = (pos.y + 0.5) * t;
      const r = t * 0.36;
      const fill = COLOR_HEX[p.color as PlayerColor];
      const isMe = p.id === store.playerId;

      ctx.fillStyle = 'rgba(24, 28, 43, 0.22)';
      ctx.beginPath();
      ctx.ellipse(cx, (pos.y + 0.86) * t, r * 0.85, r * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      if (isMe) {
        ctx.beginPath();
        ctx.arc(cx, cy, r + Math.max(3, t * 0.08), 0, Math.PI * 2);
        ctx.strokeStyle = '#4bb0b1';
        ctx.lineWidth = Math.max(2, t * 0.06);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = Math.max(2.5, t * 0.07);
      ctx.strokeStyle = p.color === 'black' ? '#ffffff' : INK;
      ctx.stroke();

      const lookX = p.facing === 'left' ? -0.22 : p.facing === 'right' ? 0.22 : 0;
      const lookY = p.facing === 'up' ? -0.22 : p.facing === 'down' ? 0.16 : 0.02;
      const visorW = r * 1.15;
      const visorH = r * 0.62;
      const vx = cx + lookX * r - visorW / 2;
      const vy = cy + lookY * r - visorH / 2;

      drawRoundRect(vx, vy, visorW, visorH, visorH * 0.45);
      ctx.fillStyle = p.color === 'black' ? '#f4f3ef' : '#ffe9c6';
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, t * 0.04);
      ctx.strokeStyle = INK;
      ctx.stroke();

      if (p.facing !== 'up') {
        const eyeY = vy + visorH * 0.52;
        const eyeR = Math.max(1.5, t * 0.045);
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(vx + visorW * 0.32, eyeY, eyeR, 0, Math.PI * 2);
        ctx.arc(vx + visorW * 0.68, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.font = `800 ${Math.max(10, Math.round(t * 0.24))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const labelY = cy - r - 4;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(p.nickname, cx, labelY);
      ctx.fillStyle = INK;
      ctx.fillText(p.nickname, cx, labelY);
    }

    for (const id of visualPlayers.keys()) {
      if (!activeIds.has(id)) visualPlayers.delete(id);
    }
  };

  const drawCountdownOverlay = (state: GameSnapshot, estServerNow: number) => {
    if (estServerNow >= state.startsAt) return;
    const secs = Math.max(1, Math.ceil((state.startsAt - estServerNow) / 1000));
    const w = cols * tileSize;
    const h = rows * tileSize;

    ctx.fillStyle = 'rgba(24, 28, 43, 0.38)';
    ctx.fillRect(0, 0, w, h);

    const text = String(secs);
    ctx.font = `900 ${Math.round(tileSize * 2.2)}px "Arial Black", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(6, tileSize * 0.16);
    ctx.strokeStyle = INK;
    ctx.strokeText(text, w / 2, h / 2);
    ctx.fillStyle = '#ebc82b';
    ctx.fillText(text, w / 2, h / 2);
  };

  return {
    canvas,
    pushState(state: GameSnapshot) {
      const sizeChanged = state.width !== cols || state.height !== rows;
      cols = state.width;
      rows = state.height;
      latest = state;
      lastSnapshotPerf = performance.now();
      if (sizeChanged) resize();
    },
    render(dtSec: number, nowPerfMs: number) {
      if (!latest) return latest.now;
      const alpha = 1 - Math.exp(-26 * Math.min(dtSec, 0.1));
      const estServerNow = latest.now + (nowPerfMs - lastSnapshotPerf);

      ctx.clearRect(0, 0, cols * tileSize, rows * tileSize);
      drawGrid(latest);
      drawShrinkWarning(latest, estServerNow, nowPerfMs);
      drawPowerUps(latest, nowPerfMs);
      drawBombs(latest, estServerNow, alpha);
      drawFlames(latest, nowPerfMs);
      drawPlayers(latest, alpha);
      drawCountdownOverlay(latest, estServerNow);

      return estServerNow;
    },
    destroy() {
      window.removeEventListener('resize', resize);
      visualPlayers.clear();
      visualBombs.clear();
    },
  };
}