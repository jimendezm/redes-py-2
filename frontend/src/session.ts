import { defaultServerUrl, net, normalizeUrl, saveServerUrl } from './net';
import { resetStore, store } from './store';
import type { RoomConfig } from './shared/types';
import { showScreen, toast } from './ui/screens';

/** Datos del formulario de inicio que se conservan al pasar de "Inicio" a "Crear sala". */
export const draft = {
  nickname: '',
  serverUrl: defaultServerUrl(),
};

/** Valida igual que el servidor (rooms/validation.ts) para dar el error antes de enviar nada. */
export function checkNickname(raw: string): string | null {
  const n = raw.trim();
  if (n.length < 1) return 'Escribe un nickname';
  if (n.length > 12) return 'El nickname puede tener máximo 12 caracteres';
  return null;
}

export function checkCode(raw: string): string | null {
  const c = raw.trim();
  if (!c) return 'Escribe el código de la sala';
  if (c.length !== 4) return 'El código tiene 4 caracteres';
  return null;
}

type EntryMessage =
  | { type: 'create_room'; nickname: string; config: RoomConfig }
  | { type: 'join_room'; code: string; nickname: string };

/**
 * Conecta al servidor, envía create_room / join_room y espera la respuesta.
 * Resuelve cuando llega `joined` (main.ts ya guardó el estado) y rechaza con el mensaje de error del servidor
 * o con el error de conexión.
 */
export async function enterRoom(msg: EntryMessage): Promise<void> {
  const url = normalizeUrl(draft.serverUrl);
  if (!url) throw new Error('Escribe la dirección del servidor');
  draft.serverUrl = url;

  await net.connect(url);
  saveServerUrl(url);

  await new Promise<void>((resolve, reject) => {
    const onJoined = () => done(resolve);
    const onError = (m: { message: string }) => done(() => reject(new Error(m.message)));
    const onLost = () => done(() => reject(new Error('Se perdió la conexión con el servidor')));
    const prevOnClose = net.onClose;
    const done = (fn: () => void) => {
      net.off('joined', onJoined);
      net.off('error', onError);
      net.onClose = prevOnClose;
      fn();
    };
    net.on('joined', onJoined);
    net.on('error', onError);
    net.onClose = onLost;
    if (!net.send(msg)) onLost();
  }).catch((err) => {
    net.disconnect();
    throw err;
  });
}

/** El jugador sale voluntariamente de la sala (o del fin de partida). */
export function leaveRoom() {
  net.send({ type: 'leave' });
  net.disconnect();
  resetStore();
  showScreen('home');
}

/** Cierra la sala para todos (solo host). El servidor responde con room_closed, que main.ts maneja. */
export function closeRoom() {
  if (!net.send({ type: 'close_room' })) toast('No hay conexión con el servidor');
}

/** Vuelve al inicio por un motivo externo (sala cerrada, conexión perdida). */
export function backToHome(message: string, kind: 'error' | 'info' = 'info') {
  net.disconnect();
  resetStore();
  showScreen('home');
  toast(message, kind);
}

export function hasSession(): boolean {
  return !!store.playerId;
}
