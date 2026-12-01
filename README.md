# Bomberman multijugador: backend

Servidor de juego (Node.js + TypeScript) con WebSockets. El servidor es la autoridad:
los clientes solo envían intenciones (dirección, poner bomba) y el servidor simula
la partida y difunde el estado 20 veces por segundo.

## Requisitos
- Node.js 18 o superior
- npm

## Instalación
```bash
cd backend
npm install
```

## Ejecución
| Comando | Qué hace |
|---|---|
| `npm start` | Servidor en modo desarrollo (se reinicia al editar `src/`) |
| `npm run build` | Compila a `dist/` |
| `npm run serve` | Ejecuta lo compilado (para las pruebas finales) |
| `npm test` | Prueba automática de extremo a extremo (~15 s, 37 comprobaciones) |

El puerto por defecto es **8080**. Para cambiarlo:
```bash
PORT=9000 npm start            # Linux / macOS
$env:PORT=9000; npm start      # Windows PowerShell
```

Al arrancar imprime las direcciones por las que otros equipos pueden conectarse:
```
Servidor corriendo en http://localhost:8080  (WebSocket en ws://localhost:8080)
  [eth0] ws://192.168.1.10:8080
```

## Comprobar que está arriba
Abrir `http://localhost:8080/health`. Responde:
```json
{ "ok": true, "rooms": 0, "connections": 0 }
```

## Conectarse desde otro equipo (LAN / VPN)
1. Levantar el servidor con `npm start`.
2. En el cliente, usar la IP que imprimió el servidor (la de la VPN, si se usa una):
   `ws://<IP-DEL-SERVIDOR>:8080`
3. Si no conecta, revisar que el firewall permita el puerto 8080 de entrada y que
   `http://<IP-DEL-SERVIDOR>:8080/health` responda desde el otro equipo.

## Protocolo (JSON sobre WebSocket)
Definido en `src/network/protocol.ts`.

**Cliente → servidor**
| Mensaje | Quién | Notas |
|---|---|---|
| `{type:"create_room", nickname, config:{shrinkMinutes, rounds, maxPlayers}}` | cualquiera | minutos 1-5, rondas 1-3, jugadores 2-5 |
| `{type:"join_room", code, nickname}` | cualquiera | código de 4 caracteres |
| `{type:"start"}` | host | la partida arranca cuando la sala está llena |
| `{type:"input", dir}` | jugador | `dir` = `"up"`, `"down"`, `"left"`, `"right"` o `null` al soltar la tecla |
| `{type:"place_bomb"}` | jugador | |
| `{type:"play_again"}` | host | solo al terminar la partida |
| `{type:"close_room"}` | host | |
| `{type:"leave"}` | jugador | |

**Servidor → cliente**
| Mensaje | Cuándo |
|---|---|
| `joined` | respuesta a `create_room` / `join_room` (trae `playerId` y `room`) |
| `room_state` | cambios en el lobby o de fase |
| `game_state` | ~20 veces por segundo durante la ronda (estado completo) |
| `round_over` / `game_over` | fin de ronda / fin de partida, con puntajes |
| `room_closed` | el host cerró la sala |
| `error` | acción rechazada (solo llega a quien la envió) |

Notas para el cliente:
- Los tiempos (`startsAt`, `shrinkStartsAt`, `explodeAt`) son del **reloj del servidor**.
  Calcular la diferencia con `game_state.now` para compensar el reloj local.
- No existe reconexión: si el socket se cae, el jugador queda eliminado.
- El servidor envía pings de WebSocket cada 15 s; los navegadores responden solos.

## Límites del servidor
- 4 KB por mensaje, 120 mensajes por segundo por conexión (si se excede, se cierra la conexión).
- Si un cliente es lento, se omiten `game_state` para él (el siguiente trae el estado completo).

## Estructura
```
src/
  index.ts          arranque
  server.ts         HTTP (Express) + WebSocket en el mismo puerto
  config.ts         constantes (tick, mapa, bombas, límites de red)
  types.ts          tipos compartidos
  network/          protocol.ts (contrato) y socket.ts (WebSockets)
  rooms/            RoomManager, Room (fases y rondas), validation
  game/             Game (reglas, sin sockets) y map
  tests/smoke.ts    prueba de extremo a extremo
```