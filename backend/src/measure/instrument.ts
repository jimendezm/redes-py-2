import { IncomingMessage, ServerResponse } from 'http';
import { performance } from 'perf_hooks';
import { RawData, WebSocket } from 'ws';
import { Room } from '../rooms/Room';
import { roomManager } from '../rooms/RoomManager';
import type { RunningServer } from '../server';
import { Metrics } from './metrics';

/**
 * Instrumentación "desde afuera": Este arranca con un servidor ya arrancado, seria nuestro hachami.
 *  Lo que hace:
 *
 *  1. Responde  {type:"ping", t}  ->  {type:"pong", t, serverTime}   (para medir RTT en el cliente).
 *     Se atiende antes que el servidor base, así funciona incluso estando en el lobby.
 *  2. Cuenta mensajes y bytes recibidos/enviados (global y por conexión).
 *  3. Mide cuánto dura cada tick de Room y el intervalo real entre ticks.
 *  4. Cuenta los game_state que el servidor omite por cliente lento.
 *  5. Registra cada cierre de conexión (código, duración e inactividad previa).
 *  6. Expone  GET /metrics,  /metrics/label?name=...  y  /metrics/reset.
 *
 * Todo se deshace con stop(). Con el servidor sin instrumentar, el comportamiento es el original.
 */

const MAX_PINGS_PER_SEC = 20; // los ping atendidos aquí no pasan por el límite de 120 msg/s del servidor base
const MAX_CLOSES_KEPT = 100;

export interface ConnStats {
  id: number;
  remote: string;
  connectedAt: number;
  lastSeen: number;
  roomId: string | null;
  playerId: string | null;
  msgsIn: number;
  bytesIn: number;
  bytesOut: number;
  gsSent: number;
  gsOmitted: number;
  maxBuffered: number;
  pings: number;
}
interface Conn extends ConnStats {
  pingWindowStart: number;
  pingCount: number;
}

export interface CloseInfo {
  id: number;
  remote: string;
  closedAt: string;
  code: number;
  reason: string;
  connectedMs: number;
  idleMs: number; // tiempo sin recibir NADA del cliente antes del cierre  tiempo de detección en una caída)
  roomId: string | null;
}

export interface InstrumentOptions {
  label?: string;
  /** Carpeta del CSV. null = no escribir CSV. Por defecto "metrics". */
  csvDir?: string | null;
}

export interface Instrumentation {
  metrics: Metrics;
  connections(): Record<string, unknown>[];
  closes(): CloseInfo[];
  stop(): void;
}

// ---------------- Utilidades ----------------

function rawSize(d: RawData): number {
  if (Buffer.isBuffer(d)) return d.length;
  if (Array.isArray(d)) return d.reduce((n, b) => n + b.length, 0);
  return (d as ArrayBuffer).byteLength;
}
function rawToString(d: RawData): string {
  if (Buffer.isBuffer(d)) return d.toString();
  if (Array.isArray(d)) return Buffer.concat(d).toString();
  return Buffer.from(d as ArrayBuffer).toString();
}
/** El servidor serializa { type, ... }, así que el tipo está al principio del JSON. */
function msgType(s: string): string {
  const m = /^\{"type":"([a-z_]+)"/.exec(s);
  return m ? m[1] : 'otro';
}
function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(body, null, 2));
}

// ---------------- Instrumentación ----------------

export function instrument(running: RunningServer, opts: InstrumentOptions = {}): Instrumentation {
  const metrics = new Metrics(opts.label);
  const conns = new Map<WebSocket, Conn>();
  const closes: CloseInfo[] = [];
  let seq = 0;

  const view = (c: Conn) => ({
    id: c.id,
    remote: c.remote,
    connectedS: Math.round((Date.now() - c.connectedAt) / 1000),
    idleMs: Date.now() - c.lastSeen,
    roomId: c.roomId,
    playerId: c.playerId,
    msgsIn: c.msgsIn,
    bytesIn: c.bytesIn,
    bytesOut: c.bytesOut,
    gameStatesSent: c.gsSent,
    gameStatesOmitted: c.gsOmitted,
    maxBufferedBytes: c.maxBuffered,
    pings: c.pings,
  });

  metrics.start(
    () => ({ connections: conns.size, rooms: roomManager.count() }),
    opts.csvDir === undefined ? 'metrics' : opts.csvDir
  );

  // ----- 1) Por cada conexión nueva -----
  const onConnection = (ws: WebSocket, req: IncomingMessage) => {
    const now = Date.now();
    const c: Conn = {
      id: ++seq,
      remote: `${req.socket.remoteAddress ?? '?'}:${req.socket.remotePort ?? '?'}`,
      connectedAt: now,
      lastSeen: now,
      roomId: null,
      playerId: null,
      msgsIn: 0,
      bytesIn: 0,
      bytesOut: 0,
      gsSent: 0,
      gsOmitted: 0,
      maxBuffered: 0,
      pings: 0,
      pingWindowStart: now,
      pingCount: 0,
    };
    conns.set(ws, c);

    // --- Salida: contar bytes y aprender a qué sala pertenece el socket ---
    const origSend = ws.send.bind(ws) as (...a: unknown[]) => void;
    (ws as any).send = (data: any, ...rest: unknown[]) => {
      const isStr = typeof data === 'string';
      const bytes = isStr ? Buffer.byteLength(data) : (data?.byteLength ?? data?.length ?? 0);
      const type = isStr ? msgType(data) : 'binario';
      metrics.sent(type, bytes);
      c.bytesOut += bytes;
      if (ws.bufferedAmount > c.maxBuffered) c.maxBuffered = ws.bufferedAmount;
      if (type === 'game_state') c.gsSent++;
      else if (type === 'joined') {
        try {
          const m = JSON.parse(data);
          c.roomId = m.room?.id ?? null;
          c.playerId = m.playerId ?? null;
        } catch {
          /* ignorar */
        }
      } else if (type === 'room_closed') {
        c.roomId = null;
        c.playerId = null;
      }
      return origSend(data, ...rest);
    };

    // --- Entrada: contar, atender ping y detectar 'leave'. Se hace sobre emit para ver el mensaje ANTES que el base ---
    const origEmit = ws.emit.bind(ws) as (...a: unknown[]) => boolean;
    (ws as any).emit = (event: string | symbol, ...args: any[]) => {
      if (event === 'message') {
        const [data, isBinary] = args as [RawData, boolean];
        const bytes = rawSize(data);
        metrics.recv(bytes);
        c.msgsIn++;
        c.bytesIn += bytes;
        c.lastSeen = Date.now();
        if (!isBinary && bytes < 160) {
          const s = rawToString(data);
          if (s.includes('"ping"')) {
            if (handlePing(ws, c, s)) return true; // atendido aquí: el servidor base no lo ve
          } else if (s.includes('"leave"')) {
            c.roomId = null;
            c.playerId = null;
          }
        }
      } else if (event === 'pong') {
        c.lastSeen = Date.now();
      }
      return origEmit(event, ...args);
    };

    ws.on('close', (code: number, reason: Buffer) => {
      const t = Date.now();
      closes.push({
        id: c.id,
        remote: c.remote,
        closedAt: new Date(t).toISOString(),
        code,
        reason: reason?.toString() ?? '',
        connectedMs: t - c.connectedAt,
        idleMs: t - c.lastSeen,
        roomId: c.roomId,
      });
      if (closes.length > MAX_CLOSES_KEPT) closes.shift();
      conns.delete(ws);
    });
  };

  function handlePing(ws: WebSocket, c: Conn, s: string): boolean {
    let m: any;
    try {
      m = JSON.parse(s);
    } catch {
      return false;
    }
    if (!m || m.type !== 'ping') return false;
    if (typeof m.t !== 'number') {
      ws.send(JSON.stringify({ type: 'error', message: 'El mensaje ping requiere el campo "t" numérico' }));
      return true;
    }
    const now = Date.now();
    if (now - c.pingWindowStart >= 1000) {
      c.pingWindowStart = now;
      c.pingCount = 0;
    }
    if (++c.pingCount > MAX_PINGS_PER_SEC) return true; // exceso: se descarta en silencio
    metrics.ping();
    c.pings++;
    ws.send(JSON.stringify({ type: 'pong', t: m.t, serverTime: now }));
    return true;
  }

  running.wss.prependListener('connection', onConnection);

  // ----- 2) Medición de cada tick de Room (se envuelve el método, sin editar Room.ts) -----
  const proto = Room.prototype as unknown as { tick: () => void };
  const origTick = proto.tick;
  const lastStart = new WeakMap<object, number>();
  proto.tick = function (this: Room) {
    const t0 = performance.now();
    const prev = lastStart.get(this);
    if (prev !== undefined && t0 - prev < 500) metrics.tickInterval(t0 - prev); // >500 ms = cambio de ronda, no cuenta
    lastStart.set(this, t0);

    // Quiénes deberían recibir game_state en este tick
    const members: Array<[WebSocket, Conn, number]> = [];
    if (this.phase === 'playing') {
      for (const [ws, c] of conns) {
        if (c.roomId === this.id && ws.readyState === WebSocket.OPEN) members.push([ws, c, c.gsSent]);
      }
    }

    origTick.call(this);
    metrics.tick(performance.now() - t0);

    // El que no recibió game_state en este tick es porque el servidor lo omitió (cliente lento)
    for (const [ws, c, before] of members) {
      if (ws.readyState === WebSocket.OPEN && c.gsSent === before) {
        c.gsOmitted++;
        metrics.omitted();
      }
    }
  };

  // ----- 3) Endpoints /metrics (sin tocar las rutas de Express: se antepone un filtro) -----
  const server = running.server;
  const originals = server.listeners('request').slice() as Array<(...a: unknown[]) => void>;
  server.removeAllListeners('request');
  const onRequest = (req: IncomingMessage, res: ServerResponse) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      url = new URL('http://localhost/');
    }
    if (url.pathname === '/metrics') {
      return json(res, 200, {
        ...metrics.snapshot(),
        connections: [...conns.values()].map(view),
        recentCloses: closes,
      });
    }
    if (url.pathname === '/metrics/label') {
      const name = url.searchParams.get('name');
      if (!name) return json(res, 400, { error: 'Uso: /metrics/label?name=escenario' });
      metrics.setLabel(name);
      return json(res, 200, { label: metrics.label });
    }
    if (url.pathname === '/metrics/reset') {
      metrics.reset();
      return json(res, 200, { reset: true });
    }
    for (const l of originals) l.call(server, req, res);
  };
  server.on('request', onRequest);

  return {
    metrics,
    connections: () => [...conns.values()].map(view),
    closes: () => closes,
    stop() {
      metrics.stop();
      proto.tick = origTick;
      running.wss.off('connection', onConnection);
      server.off('request', onRequest);
      for (const l of originals) server.on('request', l as any);
    },
  };
}