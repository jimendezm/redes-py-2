import { el } from './dom';

export type ScreenName = 'home' | 'create' | 'lobby' | 'game' | 'round_over' | 'game_over';

export interface Screen {
  /** Dibuja la pantalla dentro del contenedor. Puede devolver una función de limpieza (timers, etc.). */
  mount(container: HTMLElement): void | (() => void);
}

const root = () => document.querySelector<HTMLDivElement>('#app')!;
const registry = new Map<ScreenName, Screen>();
let current: ScreenName | null = null;
let cleanup: (() => void) | void;

export function register(name: ScreenName, screen: Screen) {
  registry.set(name, screen);
}

export function currentScreen(): ScreenName | null {
  return current;
}

/** Cambia de pantalla. Si ya se está en ella y force = false no hace nada (útil para room_state repetidos). */
export function showScreen(name: ScreenName, force = false) {
  if (current === name && !force) return;
  const screen = registry.get(name);
  if (!screen) throw new Error(`Pantalla no registrada: ${name}`);
  cleanup?.();
  cleanup = undefined;
  const container = root();
  container.replaceChildren();
  container.dataset.screen = name;
  current = name;
  cleanup = screen.mount(container);
}

// ---------- Avisos (toast) ----------

let toastTimer: number | undefined;

export function toast(message: string, kind: 'error' | 'info' = 'error') {
  let box = document.querySelector<HTMLDivElement>('#toast');
  if (!box) {
    box = el('div') as HTMLDivElement;
    box.id = 'toast';
    box.setAttribute('role', 'alert');
    document.body.append(box);
  }
  box.textContent = message;
  box.className = `toast ${kind} show`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => box!.classList.remove('show'), 4000);
}
