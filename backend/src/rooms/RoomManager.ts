import { ServerMessage } from '../network/protocol';
import { fail, ok, Result, RoomPlayerInfo } from '../types';
import { Room } from './Room';
import { validateConfig, validateNickname } from './validation';

/** La capa de sockets registra una función que envía un mensaje a todos los clientes de una sala. */
export type BroadcastFn = (roomId: string, msg: ServerMessage) => void;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I para evitar confusión

class RoomManager {
  private rooms = new Map<string, Room>();
  private broadcaster: BroadcastFn = () => {};

  setBroadcaster(fn: BroadcastFn) {
    this.broadcaster = fn;
  }

  count() {
    return this.rooms.size;
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(String(code).trim().toUpperCase());
  }

  createRoom(nickname: unknown, rawConfig: unknown): Result<{ room: Room; player: RoomPlayerInfo }> {
    const nick = validateNickname(nickname);
    if (!nick.ok) return nick;
    const config = validateConfig(rawConfig);
    if (!config.ok) return config;

    const id = this.generateCode();
    const room = new Room(
      id,
      config.value,
      (msg) => this.broadcaster(id, msg),
      () => this.rooms.delete(id)
    );
    this.rooms.set(id, room);

    const added = room.addPlayer(nick.value);
    if (!added.ok) {
      this.rooms.delete(id);
      return added;
    }
    return ok({ room, player: added.value });
  }

  joinRoom(code: string, nickname: unknown): Result<{ room: Room; player: RoomPlayerInfo }> {
    const room = this.getRoom(code);
    if (!room) return fail('No existe una sala con ese código');
    const added = room.addPlayer(nickname);
    if (!added.ok) return added;
    return ok({ room, player: added.value });
  }

  private generateCode(): string {
    let code: string;
    do {
      code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    } while (this.rooms.has(code));
    return code;
  }
}

export const roomManager = new RoomManager();
