import { Server } from 'http';
import { RawData, WebSocket, WebSocketServer } from 'ws';
import { CONFIG } from '../config';
import { roomManager } from '../rooms/RoomManager';
import { Direction } from '../types';
import { ClientMessage, ServerMessage } from './protocol';

/**
 * Capa de red: traduce entre WebSocket y el dominio (RoomManager / Room).
 * Las reglas del juego no se tocan aquí; solo se valida, se despacha y se difunde.
 */

export interface SocketOptions {
  heartbeatMs?: number; // sobrescribe CONFIG.NETWORK.HEARTBEAT_MS (útil en pruebas)
}

/** Contexto de cada conexión. */
interface ConnCtx {
  roomId: string | null;
  playerId: string | null;
  alive: boolean; // false = se envió un ping y aún no llega el pong
  windowStart: number; // inicio de la ventana de 1 s para el límite de mensajes
  msgCount: number;
}

const contexts = new Map<WebSocket, ConnCtx>();
const roomSockets = new Map<string, Set<WebSocket>>(); // roomId -> sockets de la sala

const KNOWN_TYPES: ReadonlySet<string> = new Set<ClientMessage['type']>([
  'create_room',
  'join_room',
  'start',
  'input',
  'place_bomb',
  'play_again',
  'close_room',
  'leave',
]);
const DIRECTIONS: ReadonlySet<unknown> = new Set<Direction>(['up', 'down', 'left', 'right']);

// ---------------- Envío ----------------

function sendTo(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function sendError(ws: WebSocket, message: string) {
  sendTo(ws, { type: 'error', message });
}

/** Difunde a todos los sockets de una sala. Se serializa una sola vez. */
function broadcast(roomId: string, msg: ServerMessage) {
  const sockets = roomSockets.get(roomId);
  if (sockets && sockets.size > 0) {
    const data = JSON.stringify(msg);
    const droppable = msg.type === 'game_state'; // cada game_state es completo: perder uno no rompe nada
    for (const ws of sockets) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (droppable && ws.bufferedAmount > CONFIG.NETWORK.MAX_BUFFERED_BYTES) continue; // cliente lento
      ws.send(data);
    }
  }
  if (msg.type === 'room_closed') detachAll(roomId);
}

// ---------------- Asociación socket <-> sala ----------------

function attach(ws: WebSocket, ctx: ConnCtx, roomId: string, playerId: string) {
  ctx.roomId = roomId;
  ctx.playerId = playerId;
  let set = roomSockets.get(roomId);
  if (!set) roomSockets.set(roomId, (set = new Set()));
  set.add(ws);
}

function detach(ws: WebSocket, ctx: ConnCtx) {
  if (ctx.roomId) {
    const set = roomSockets.get(ctx.roomId);
    set?.delete(ws);
    if (set && set.size === 0) roomSockets.delete(ctx.roomId);
  }
  ctx.roomId = null;
  ctx.playerId = null;
}

function detachAll(roomId: string) {
  const set = roomSockets.get(roomId);
  if (!set) return;
  for (const ws of set) {
    const ctx = contexts.get(ws);
    if (ctx) {
      ctx.roomId = null;
      ctx.playerId = null;
    }
  }
  roomSockets.delete(roomId);
}

/** El jugador sale (mensaje `leave` o cierre del socket). */
function leaveRoom(ws: WebSocket, ctx: ConnCtx) {
  const { roomId, playerId } = ctx;
  if (!roomId || !playerId) return;
  detach(ws, ctx); // primero se desasocia, para que no reciba su propio room_state
  roomManager.getRoom(roomId)?.removePlayer(playerId);
  if (!roomManager.getRoom(roomId)) roomSockets.delete(roomId); // la sala se destruyó
}

// ---------------- Entrada ----------------

type RawMessage = { type: string } & Record<string, unknown>;

function parseMessage(data: RawData, isBinary: boolean): { ok: true; msg: RawMessage } | { ok: false; error: string } {
  if (isBinary) return { ok: false, error: 'Solo se aceptan mensajes de texto JSON' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(data.toString());
  } catch {
    return { ok: false, error: 'JSON inválido' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'El mensaje debe ser un objeto JSON' };
  }
  const type = (parsed as Record<string, unknown>).type;
  if (typeof type !== 'string') return { ok: false, error: 'Falta el campo "type"' };
  if (!KNOWN_TYPES.has(type)) return { ok: false, error: `Tipo de mensaje desconocido: ${type}` };
  return { ok: true, msg: parsed as RawMessage };
}

function dispatch(ws: WebSocket, ctx: ConnCtx, msg: RawMessage) {
  // --- Mensajes que entran/crean sala (solo si no se está en una) ---
  if (msg.type === 'create_room' || msg.type === 'join_room') {
    if (ctx.roomId) return sendError(ws, 'Ya estás en una sala');

    let result;
    if (msg.type === 'create_room') {
      result = roomManager.createRoom(msg.nickname, msg.config);
    } else {
      if (typeof msg.code !== 'string') return sendError(ws, 'Código de sala inválido');
      result = roomManager.joinRoom(msg.code, msg.nickname);
    }
    if (!result.ok) return sendError(ws, result.error);

    const { room, player } = result.value;
    attach(ws, ctx, room.id, player.id);
    sendTo(ws, { type: 'joined', playerId: player.id, room: room.info() });
    return;
  }

  // --- Mensajes que requieren estar en una sala ---
  const room = ctx.roomId ? roomManager.getRoom(ctx.roomId) : undefined;
  const playerId = ctx.playerId;
  if (!room || !playerId) return sendError(ws, 'No estás en una sala');

  switch (msg.type) {
    case 'start': {
      const r = room.requestStart(playerId);
      if (!r.ok) sendError(ws, r.error);
      return;
    }
    case 'input': {
      if (msg.dir !== null && !DIRECTIONS.has(msg.dir)) return sendError(ws, 'Dirección inválida');
      room.handleInput(playerId, msg.dir as Direction | null);
      return;
    }
    case 'place_bomb':
      room.handlePlaceBomb(playerId);
      return;
    case 'play_again': {
      const r = room.playAgain(playerId);
      if (!r.ok) sendError(ws, r.error);
      return;
    }
    case 'close_room': {
      const r = room.close(playerId); // emite room_closed -> broadcast() desasocia a todos
      if (!r.ok) sendError(ws, r.error);
      return;
    }
    case 'leave':
      leaveRoom(ws, ctx);
      return;
  }
}

// ---------------- Servidor ----------------

export function attachSocketServer(server: Server, opts: SocketOptions = {}): WebSocketServer {
  const wss = new WebSocketServer({
    server, // mismo puerto que Express
    maxPayload: CONFIG.NETWORK.MAX_PAYLOAD_BYTES,
    perMessageDeflate: false, // mensajes pequeños: comprimir solo añade latencia/CPU
  });

  roomManager.setBroadcaster(broadcast);

  wss.on('connection', (ws) => {
    const ctx: ConnCtx = { roomId: null, playerId: null, alive: true, windowStart: Date.now(), msgCount: 0 };
    contexts.set(ws, ctx);

    ws.on('pong', () => (ctx.alive = true));

    ws.on('message', (data, isBinary) => {
      ctx.alive = true; // cualquier tráfico prueba que el cliente sigue vivo

      // Límite de mensajes por segundo
      const now = Date.now();
      if (now - ctx.windowStart >= 1000) {
        ctx.windowStart = now;
        ctx.msgCount = 0;
      }
      if (++ctx.msgCount > CONFIG.NETWORK.MAX_MSGS_PER_SEC) {
        ws.close(1008, 'Demasiados mensajes');
        return;
      }

      const parsed = parseMessage(data, isBinary);
      if (!parsed.ok) return sendError(ws, parsed.error);

      try {
        dispatch(ws, ctx, parsed.msg);
      } catch (err) {
        console.error('[socket] Error procesando mensaje:', err);
        sendError(ws, 'Error interno del servidor');
      }
    });

    ws.on('close', () => {
      try {
        leaveRoom(ws, ctx);
      } finally {
        contexts.delete(ws);
      }
    });

    ws.on('error', (err) => console.error('[socket] Error de conexión:', err.message));
  });

  // Heartbeat: detecta conexiones muertas (cable desconectado, VPN caída, etc.) que no llegan a emitir 'close'
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      const ctx = contexts.get(ws);
      if (!ctx) continue;
      if (!ctx.alive) {
        ws.terminate(); // dispara 'close' -> leaveRoom
        continue;
      }
      ctx.alive = false;
      ws.ping(); // los navegadores responden pong automáticamente
    }
  }, opts.heartbeatMs ?? CONFIG.NETWORK.HEARTBEAT_MS);
  wss.on('close', () => clearInterval(heartbeat));

  return wss;
}
