import { Server } from 'http';
// import { WebSocketServer, WebSocket } from 'ws';
// import { roomManager } from '../rooms/RoomManager';
// import { ClientMessage, ServerMessage } from './protocol';

/**
 * ============================================================
 *  AQUÍ VAN LOS WEBSOCKETS  (pendiente de implementar)
 * ============================================================
 *  Todo el juego ya funciona sin saber de sockets. Esta capa solo debe:
 *
 *  1. Crear el servidor:
 *       const wss = new WebSocketServer({ server });   // mismo puerto que Express
 *
 *  2. Por cada conexión, guardar un contexto:
 *       { socket, roomId: string | null, playerId: string | null }
 *     y un mapa roomId -> Set<socket> para poder hacer broadcast.
 *
 *  3. Registrar cómo se envía a toda una sala:
 *       roomManager.setBroadcaster((roomId, msg) => {
 *         // JSON.stringify(msg) a todos los sockets de esa sala
 *       });
 *
 *  4. Al recibir un mensaje (ClientMessage, ver protocol.ts), despachar:
 *       create_room -> roomManager.createRoom(nickname, config)
 *                      guardar roomId/playerId y responder { type:'joined', playerId, room }
 *       join_room   -> roomManager.joinRoom(code, nickname)   (igual que arriba)
 *       start       -> room.requestStart(playerId)
 *       input       -> room.handleInput(playerId, dir)
 *       place_bomb  -> room.handlePlaceBomb(playerId)
 *       play_again  -> room.playAgain(playerId)
 *       close_room  -> room.close(playerId)
 *       leave       -> room.removePlayer(playerId)
 *     Si alguna acción devuelve { ok:false, error }, responder { type:'error', message: error }
 *     SOLO a ese socket (no a toda la sala).
 *
 *  5. En el evento 'close' del socket: room.removePlayer(playerId)
 *     (si es espectador/eliminado igual cuenta como desconectado).
 *
 *  6. Validar con try/catch el JSON.parse y que el mensaje tenga `type`.
 * ============================================================
 */
export function attachSocketServer(_server: Server): void {
  console.log('[socket] Pendiente: ver instrucciones en src/network/socket.ts');
}
