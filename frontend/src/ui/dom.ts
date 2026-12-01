import type { PlayerColor } from '../shared/types';

/** Crea un elemento con clase y contenido de texto (textContent: nunca interpreta HTML del usuario). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', `btn ${className}`, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

export function logo(): HTMLElement {
  const h = el('h1', 'logo');
  h.append(el('span', 'logo-a', 'BOMBERMAN'));
  return h;
}

export const COLOR_HEX: Record<PlayerColor, string> = {
  white: '#ffffff',
  black: '#181c2b',
  green: '#5fbf5a',
  yellow: '#ebc82b',
  red: '#dd4d4c',
};

export function colorDot(color: PlayerColor): HTMLElement {
  const d = el('span', 'dot');
  d.style.background = COLOR_HEX[color];
  return d;
}

/** Grupo de botones tipo selector (1 valor activo). */
export function segmented(
  values: number[],
  initial: number,
  onChange: (v: number) => void,
  suffix = ''
): HTMLElement {
  const wrap = el('div', 'seg');
  const buttons: HTMLButtonElement[] = [];
  for (const v of values) {
    const b = el('button', 'seg-btn' + (v === initial ? ' active' : ''), `${v}${suffix}`);
    b.type = 'button';
    b.addEventListener('click', () => {
      buttons.forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      onChange(v);
    });
    buttons.push(b);
    wrap.append(b);
  }
  return wrap;
}
