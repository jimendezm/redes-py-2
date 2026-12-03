import { net } from '../net';
import type { Direction } from '../shared/types';

const KEY_TO_DIR: Record<string, Direction> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
};

const BOMB_KEYS = new Set(['Space', 'Enter', 'KeyE']);

export interface InputController {
  setEnabled(enabled: boolean): void;
  destroy(): void;
}

export function createInputController(): InputController {
  const heldStack: Direction[] = [];
  let lastSentDir: Direction | null = null;
  let enabled = false;

  const syncDirection = () => {
    const nextDir = enabled && heldStack.length > 0 ? heldStack[heldStack.length - 1] : null;
    if (nextDir !== lastSentDir) {
      lastSentDir = nextDir;
      net.send({ type: 'input', dir: nextDir });
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

    const dir = KEY_TO_DIR[e.code];
    if (dir) {
      e.preventDefault();
      if (e.repeat) return;
      const idx = heldStack.indexOf(dir);
      if (idx !== -1) heldStack.splice(idx, 1);
      heldStack.push(dir);
      syncDirection();
      return;
    }

    if (BOMB_KEYS.has(e.code)) {
      e.preventDefault();
      if (e.repeat || !enabled) return;
      net.send({ type: 'place_bomb' });
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    const dir = KEY_TO_DIR[e.code];
    if (!dir) return;
    const idx = heldStack.indexOf(dir);
    if (idx !== -1) {
      heldStack.splice(idx, 1);
      syncDirection();
    }
  };

  const onBlur = () => {
    if (heldStack.length > 0 || lastSentDir !== null) {
      heldStack.length = 0;
      lastSentDir = null;
      net.send({ type: 'input', dir: null });
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return {
    setEnabled(next: boolean) {
      if (enabled === next) return;
      enabled = next;
      if (!enabled) {
        heldStack.length = 0;
      }
      syncDirection();
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      if (lastSentDir !== null) {
        net.send({ type: 'input', dir: null });
      }
    },
  };
}