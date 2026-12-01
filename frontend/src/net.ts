import type { ClientMessage, ServerMessage } from './shared/protocol';

type Handler<T extends ServerMessage['type']> = (m: Extract<ServerMessage, { type: T }>) => void;
type AnyHandler = (m: any) => void;

const STORAGE_KEY = 'bomb.serverUrl';

export function defaultServerUrl(): string {
  const fromQuery = new URLSearchParams(location.search).get('server');
  if (fromQuery) return normalizeUrl(fromQuery);
  const fromEnv = import.meta.env?.VITE_WS_URL as string | undefined;
  if (fromEnv) return normalizeUrl(fromEnv);
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return saved;
  } catch {
    /* localStorage no disponible */
  }
  const host = location.hostname || 'localhost';
  return `ws://${host}:8080`;
}

export function saveServerUrl(url: string) {
  try {
    localStorage.setItem(STORAGE_KEY, url);
  } catch {
    /* ignorar */
  }
}

/** Acepta "192.168.1.5", "192.168.1.5:8080" o "ws://192.168.1.5:8080". */
export function normalizeUrl(raw: string): string {
  let url = raw.trim();
  if (!url) return url;
  if (!/^wss?:\/\//i.test(url)) url = `ws://${url}`;
  if (!/:\d+(\/|$)/.test(url.replace(/^wss?:\/\//i, ''))) url = url.replace(/\/$/, '') + ':8080';
  return url;
}

const CONNECT_TIMEOUT_MS = 5000;

class NetClient {
  private ws: WebSocket | null = null;
  private handlers = new Map<string, Set<AnyHandler>>();
  /** Se llama solo si la conexión se pierde sin que el usuario la haya cerrado. */
  onClose: (() => void) | null = null;

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect(url: string): Promise<void> {
    this.disconnect();
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        reject(new Error('La dirección del servidor no es válida'));
        return;
      }
      let opened = false;
      const timer = setTimeout(() => {
        if (!opened) {
          ws.close();
          reject(new Error('El servidor no respondió (tiempo agotado)'));
        }
      }, CONNECT_TIMEOUT_MS);

      ws.onopen = () => {
        opened = true;
        clearTimeout(timer);
        this.ws = ws;
        resolve();
      };
      ws.onerror = () => {
        if (!opened) {
          clearTimeout(timer);
          reject(new Error('No se pudo conectar al servidor'));
        }
      };
      ws.onmessage = (e) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(e.data);
        } catch {
          return; // mensaje corrupto: se ignora
        }
        this.dispatch(msg);
      };
      ws.onclose = () => {
        clearTimeout(timer);
        if (this.ws === ws) {
          this.ws = null;
          if (opened) this.onClose?.();
        }
      };
    });
  }

  /** Cierre voluntario: no dispara onClose. */
  disconnect() {
    const ws = this.ws;
    this.ws = null;
    if (ws) ws.close();
  }

  send(msg: ClientMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  on<T extends ServerMessage['type']>(type: T, h: Handler<T>) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(h as AnyHandler);
  }

  off<T extends ServerMessage['type']>(type: T, h: Handler<T>) {
    this.handlers.get(type)?.delete(h as AnyHandler);
  }

  private dispatch(msg: ServerMessage) {
    this.handlers.get(msg.type)?.forEach((h) => h(msg));
  }
}

export const net = new NetClient();
