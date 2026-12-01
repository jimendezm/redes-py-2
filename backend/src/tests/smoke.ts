/**
 * Prueba de humo de extremo a extremo: levanta el servidor y lo usa con clientes WebSocket reales.
 * Ejecutar con:  npm test
 */
import http from 'http';
import WebSocket from 'ws';
import { startServer } from '../server';

type Msg = Record<string, any>;

class Client {
  ws!: WebSocket;
  inbox: Msg[] = [];
  closeCode: number | null = null;
  playerId = '';
  constructor(private url: string, private name: string, private wsOpts: object = {}) {}

  connect(): Promise<this> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url, this.wsOpts);
      this.ws.on('message', (d) => this.inbox.push(JSON.parse(d.toString())));
      this.ws.on('close', (code) => (this.closeCode = code));
      this.ws.once('open', () => resolve(this));
      this.ws.once('error', reject);
    });
  }
  send(m: Msg) {
    this.ws.send(JSON.stringify(m));
  }
  sendRaw(d: string | Buffer) {
    this.ws.send(d);
  }
  /** Espera (sin consumir) un mensaje que cumpla el predicado. */
  async waitFor(pred: (m: Msg) => boolean, timeoutMs = 8000, label = ''): Promise<Msg> {
    const t0 = Date.now();
    let i = 0;
    while (Date.now() - t0 < timeoutMs) {
      for (; i < this.inbox.length; i++) if (pred(this.inbox[i])) return this.inbox[i++];
      await sleep(20);
    }
    throw new Error(`[${this.name}] timeout esperando ${label}`);
  }
  waitType(type: string, timeoutMs?: number) {
    return this.waitFor((m) => m.type === type, timeoutMs, type);
  }
  async waitClose(timeoutMs = 3000) {
    const t0 = Date.now();
    while (this.closeCode === null && Date.now() - t0 < timeoutMs) await sleep(20);
    if (this.closeCode === null) throw new Error(`[${this.name}] el socket no se cerró`);
    return this.closeCode;
  }
  /** Ignora lo recibido hasta ahora. */
  clear() {
    this.inbox.length = 0;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
function check(cond: unknown, label: string) {
  if (!cond) throw new Error(`FALLÓ: ${label}`);
  passed++;
  console.log(`  ✓ ${label}`);
}
function getJson(url: string): Promise<any> {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let b = '';
      res.on('data', (c) => (b += c));
      res.on('end', () => resolve(JSON.parse(b)));
    }).on('error', reject);
  });
}

const CFG = { shrinkMinutes: 1, rounds: 1, maxPlayers: 2 };

async function main() {
  const srv = await startServer(0);
  const url = `ws://localhost:${srv.port}`;
  console.log(`Servidor de prueba en puerto ${srv.port}\n`);

  // ---------- 1. Mensajes inválidos ----------
  console.log('1. Validación de mensajes');
  const x = await new Client(url, 'X').connect();
  x.sendRaw('esto no es json');
  check((await x.waitType('error')).message === 'JSON inválido', 'JSON inválido -> error');
  x.clear();
  x.sendRaw('[1,2]');
  check((await x.waitType('error')).message.includes('objeto'), 'arreglo JSON -> error');
  x.clear();
  x.send({ foo: 1 });
  check((await x.waitType('error')).message.includes('type'), 'sin type -> error');
  x.clear();
  x.send({ type: 'hackear' });
  check((await x.waitType('error')).message.includes('desconocido'), 'type desconocido -> error');
  x.clear();
  x.sendRaw(Buffer.from([1, 2, 3]));
  check((await x.waitType('error')).message.includes('texto'), 'mensaje binario -> error');
  x.clear();
  x.send({ type: 'input', dir: 'up' });
  check((await x.waitType('error')).message === 'No estás en una sala', 'input sin sala -> error');
  x.clear();
  x.send({ type: 'create_room', nickname: 'X', config: { shrinkMinutes: 99, rounds: 1, maxPlayers: 2 } });
  check((await x.waitType('error')).message.includes('minutos'), 'config inválida -> error');
  x.clear();
  x.send({ type: 'create_room', nickname: '', config: CFG });
  check((await x.waitType('error')).message.includes('nickname'), 'nickname vacío -> error');
  x.clear();
  x.send({ type: 'join_room', code: 'ZZZZ', nickname: 'X' });
  check((await x.waitType('error')).message.includes('No existe'), 'código inexistente -> error');
  x.clear();
  x.send({ type: 'join_room', code: 123, nickname: 'X' });
  check((await x.waitType('error')).message.includes('Código'), 'código no-string -> error');
  x.ws.close();

  // ---------- 2. Sala, lobby y partida completa ----------
  console.log('\n2. Sala + partida completa (2 jugadores, 1 ronda)');
  const a = await new Client(url, 'A').connect();
  const b = await new Client(url, 'B').connect();

  a.send({ type: 'create_room', nickname: 'Ana', config: CFG });
  const joinedA = await a.waitType('joined');
  a.playerId = joinedA.playerId;
  const code = joinedA.room.id;
  check(/^[A-Z2-9]{4}$/.test(code), `A crea sala con código ${code}`);
  check(joinedA.room.hostId === a.playerId && joinedA.room.players[0].color === 'white', 'A es host y color white');

  a.send({ type: 'create_room', nickname: 'Otra', config: CFG });
  check((await a.waitType('error')).message === 'Ya estás en una sala', 'no se puede crear sala estando en una');
  a.clear();

  b.send({ type: 'join_room', code: code.toLowerCase(), nickname: 'Ana' });
  check((await b.waitType('error')).message.includes('en uso'), 'nickname repetido -> error');
  b.clear();

  b.send({ type: 'join_room', code: code.toLowerCase(), nickname: 'Beto' });
  const joinedB = await b.waitType('joined');
  b.playerId = joinedB.playerId;
  check(joinedB.room.players.length === 2, 'B se une (código en minúsculas funciona)');
  const rs = await a.waitFor((m) => m.type === 'room_state' && m.room.players.length === 2, 3000, 'room_state con 2');
  check(rs.room.players[1].color === 'black', 'A recibe room_state con B (color black)');

  b.send({ type: 'start' });
  check((await b.waitType('error')).message.includes('creador'), 'B (no host) no puede iniciar');
  b.clear();

  a.send({ type: 'start' });
  const gs = await a.waitType('game_state');
  await b.waitType('game_state');
  check(gs.state.width === 15 && gs.state.height === 13 && gs.state.players.length === 2, 'ambos reciben game_state (15x13, 2 jugadores)');

  // Entrada inválida
  a.send({ type: 'input', dir: 'diagonal' });
  check((await a.waitType('error')).message === 'Dirección inválida', 'dirección inválida -> error');
  a.clear();

  // Esperar fin de la cuenta regresiva; A deja una bomba en su casilla y se queda quieto (se suicida)
  while (Date.now() < gs.state.startsAt + 100) await sleep(50);
  const tBomb = Date.now();
  a.send({ type: 'place_bomb' });
  b.send({ type: 'input', dir: 'left' }); // B se mueve y sobrevive
  const bombState = await a.waitFor((m) => m.type === 'game_state' && m.state.bombs.length === 1, 3000, 'bomba');
  check(bombState.state.bombs[0].ownerId === a.playerId, 'la bomba aparece en game_state con ownerId de A');
  const bMoved = await b.waitFor(
    (m) => m.type === 'game_state' && m.state.players.find((p: Msg) => p.id === b.playerId)?.x < 13,
    3000,
    'movimiento de B'
  );
  check(!!bMoved, 'el input de B mueve a B (servidor autoritativo)');
  b.send({ type: 'input', dir: null });

  const ro = await a.waitType('round_over', 10000);
  check(ro.winnerNickname === 'Beto' && ro.round === 1, `round_over: gana Beto (la bomba tardó ~${Date.now() - tBomb} ms)`);
  const go = await b.waitType('game_over', 10000);
  check(go.winners.length === 1 && go.winners[0].id === b.playerId, 'game_over: Beto campeón');
  check(go.scores.find((s: Msg) => s.id === b.playerId).wins === 1, 'puntaje de Beto = 1');

  b.send({ type: 'play_again' });
  check((await b.waitType('error')).message.includes('creador'), 'B no puede reiniciar');
  b.clear();
  a.send({ type: 'close_room' });
  check((await a.waitType('room_closed')).reason.includes('cerró'), 'A cierra la sala');
  await b.waitType('room_closed');
  check(true, 'B recibe room_closed');
  b.send({ type: 'input', dir: 'up' });
  check((await b.waitType('error')).message === 'No estás en una sala', 'tras cerrar la sala, B queda desasociado');
  check((await getJson(`http://localhost:${srv.port}/health`)).rooms === 0, '/health: 0 salas');
  a.ws.close();
  b.ws.close();

  // ---------- 3. Salidas y desconexiones ----------
  console.log('\n3. Salidas y desconexiones en el lobby');
  const c = await new Client(url, 'C').connect();
  const d = await new Client(url, 'D').connect();
  const e = await new Client(url, 'E').connect();
  c.send({ type: 'create_room', nickname: 'C', config: { ...CFG, maxPlayers: 3 } });
  const jc = await c.waitType('joined');
  d.send({ type: 'join_room', code: jc.room.id, nickname: 'D' });
  const jd = await d.waitType('joined');
  e.send({ type: 'join_room', code: jc.room.id, nickname: 'E' });
  await e.waitType('joined');
  await c.waitFor((m) => m.type === 'room_state' && m.room.players.length === 3, 3000, '3 jugadores');

  e.send({ type: 'leave' });
  const afterLeave = await c.waitFor((m) => m.type === 'room_state' && m.room.players.length === 2, 3000, 'E salió');
  check(afterLeave.room.players.every((p: Msg) => p.nickname !== 'E'), 'leave: E sale del lobby');
  e.clear();
  e.send({ type: 'input', dir: 'up' });
  check((await e.waitType('error')).message === 'No estás en una sala', 'tras leave, E no está en ninguna sala');

  c.send({ type: 'start' }); // host presiona Jugar con sala incompleta (2 de 3)
  await c.waitFor((m) => m.type === 'room_state' && m.room.startRequested === true, 3000, 'startRequested');
  c.ws.terminate(); // el host se cae sin avisar
  const hostChange = await d.waitFor((m) => m.type === 'room_state' && m.room.hostId === jd.playerId, 3000, 'nuevo host');
  check(hostChange.room.players.length === 1, 'desconexión del host: D pasa a ser host');
  check(hostChange.room.startRequested === false, 'el nuevo host debe presionar Jugar de nuevo (startRequested reiniciado)');
  d.ws.terminate();
  await sleep(200);
  check((await getJson(`http://localhost:${srv.port}/health`)).rooms === 0, 'sala vacía se elimina (/health: 0 salas)');

  // ---------- 4. Límite de mensajes ----------
  console.log('\n4. Límite de mensajes por segundo');
  const f = await new Client(url, 'F').connect();
  for (let i = 0; i < 300; i++) f.send({ type: 'input', dir: null });
  check((await f.waitClose()) === 1008, 'spam de mensajes -> conexión cerrada (código 1008)');

  await srv.close();

  // ---------- 5. Heartbeat ----------
  console.log('\n5. Heartbeat (cliente que no responde a ping)');
  const hb = await startServer(0, { heartbeatMs: 150 });
  const mute = await new Client(`ws://localhost:${hb.port}`, 'MUTE', { autoPong: false }).connect();
  const lively = await new Client(`ws://localhost:${hb.port}`, 'LIVELY').connect();
  await mute.waitClose(2000).catch(() => {});
  check(mute.closeCode !== null, 'cliente sin pong es expulsado');
  check(lively.closeCode === null, 'cliente que sí responde pong sigue conectado');
  await hb.close();

  console.log(`\n${passed} comprobaciones OK`);
  process.exit(0);
}

main().catch((err) => {
  console.error('\n' + err.message);
  process.exit(1);
});
