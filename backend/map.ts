import { CONFIG } from '../config';
import { CellType, Position } from '../types';

// Esquinas primero (2 jugadores quedan en esquinas opuestas) y el 5º en el centro.
function spawnPoints(): Position[] {
  const w = CONFIG.MAP_WIDTH;
  const h = CONFIG.MAP_HEIGHT;
  return [
    { x: 1, y: 1 },
    { x: w - 2, y: h - 2 },
    { x: w - 2, y: 1 },
    { x: 1, y: h - 2 },
    { x: Math.floor(w / 2), y: Math.floor(h / 2) },
  ];
}

export function createGrid(playerCount: number): { grid: number[][]; spawns: Position[] } {
  const w = CONFIG.MAP_WIDTH;
  const h = CONFIG.MAP_HEIGHT;
  const grid: number[][] = [];

  for (let y = 0; y < h; y++) {
    const row: number[] = [];
    for (let x = 0; x < w; x++) {
      const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      const pillar = x % 2 === 0 && y % 2 === 0;
      if (border || pillar) row.push(CellType.WALL);
      else row.push(Math.random() < CONFIG.BLOCK_DENSITY ? CellType.BLOCK : CellType.EMPTY);
    }
    grid.push(row);
  }

  const spawns = spawnPoints().slice(0, playerCount);

  // Despejar la celda de aparición y sus vecinas para que nadie nazca encerrado
  for (const s of spawns) {
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = s.x + dx;
      const y = s.y + dy;
      if (grid[y][x] !== CellType.WALL) grid[y][x] = CellType.EMPTY;
    }
  }

  return { grid, spawns };
}

// Orden en espiral (de afuera hacia adentro) de las celdas interiores.
// Es el orden en que el mapa se va cerrando.
export function spiralOrder(): Position[] {
  let top = 1;
  let left = 1;
  let bottom = CONFIG.MAP_HEIGHT - 2;
  let right = CONFIG.MAP_WIDTH - 2;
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
