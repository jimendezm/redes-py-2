# Bomberman multijugador

Servidor de juego (Node.js + TypeScript) con WebSockets. El servidor es la autoridad: los clientes solo envían intenciones (dirección, poner bomba) y el servidor simula la partida y difunde el estado 20 veces por segundo.

---

## Requisitos

- Node.js 18 o superior
- npm

---

## Instalación

Desde la carpeta del backend:

```bash
cd backend
npm install
```

---

## Ejecución del servidor

| Comando | Qué hace |
|---|---|
| `npm start` | Servidor en modo desarrollo (se reinicia al editar `src/`) |
| `npm run build` | Compila a `dist/` |
| `npm run serve` | Ejecuta lo compilado (para las pruebas finales) |
| `npm test` | Prueba automática de extremo a extremo (~15 s, 37 comprobaciones) |

El puerto por defecto es **8080**. Para cambiarlo:

```powershell
# Linux / macOS
PORT=9000 npm start

# Windows PowerShell
$env:PORT=9000; npm start
```

Al arrancar, el servidor imprime las direcciones por las que otros equipos pueden conectarse:

```text
Servidor corriendo en http://localhost:8080
(WebSocket en ws://localhost:8080)

[eth0] ws://192.168.1.10:8080
```

---

## Comprobar que el servidor está activo

Abrir la siguiente dirección en el navegador:

```text
http://localhost:8080/health
```

Respuesta esperada:

```json
{
  "ok": true,
  "rooms": 0,
  "connections": 0
}
```

---

# Conexión multijugador mediante Hamachi (5 jugadores)

Para realizar pruebas multijugador entre cinco equipos utilizando una red virtual, se utilizará **LogMeIn Hamachi**.

Hamachi permite crear una red virtual para que los equipos puedan comunicarse como si estuvieran conectados a una misma red local (LAN).

## 1. Instalación de Hamachi (todos los jugadores)

Cada integrante debe:

1. Ingresar a la página oficial: https://vpn.net/
2. Descargar e instalar Hamachi.
3. Abrir el programa.
4. Si lo solicita, iniciar sesión con una cuenta gratuita. Se recomienda crear la cuenta antes de la sesión de pruebas.

## 2. Crear la red de Hamachi (quien hospeda)

El integrante que hospedará la partida debe:

1. Abrir Hamachi.
2. Seleccionar **Network > Create a new network**.
3. Crear una red de tipo malla.
4. Definir un identificador (Network ID) y una contraseña.
5. Compartir el identificador y la contraseña con los otros cuatro integrantes.

## 3. Unirse a la red (los otros cuatro jugadores)

Cada uno de los otros cuatro integrantes debe:

1. Abrir Hamachi.
2. Seleccionar **Network > Join an existing network**.
3. Introducir el identificador y la contraseña compartidos por el host.
4. Confirmar que aparece conectado a la red.

Una vez conectados, todos deberían aparecer en la lista de integrantes de Hamachi.

## 4. Comprobar la conexión entre los equipos

Antes de iniciar el juego, es importante comprobar que existe comunicación entre los cinco equipos.

Cada integrante debe:

1. Identificar la dirección IP de Hamachi del equipo que hospeda.
2. Abrir una terminal (CMD o PowerShell).
3. Ejecutar el siguiente comando, sustituyendo la IP por la del host:

```bash
ping 25.x.x.x
```

La dirección IP de Hamachi normalmente comienza con `25.`.

Si la conexión funciona, deberían recibirse respuestas del equipo anfitrión.

> **Importante:** Si el ping no responde, revisar la conexión de Hamachi y las reglas del firewall antes de continuar.

## 5. Ejecutar el backend en modo medición (quien hospeda)

El integrante que hospeda debe abrir una terminal en la carpeta del backend y ejecutar:

```bash
npx ts-node src/measure.ts --label=hamachi-5j
```

También se puede utilizar el script configurado en `package.json`, si está disponible:

```bash
npm run measure -- --label=hamachi-5j
```

El servidor iniciará en el puerto **8081** y mostrará las direcciones disponibles para conectarse.

Ejemplo de salida:

```text
Servidor (MODO MEDICIÓN) en http://localhost:8081 etiqueta: "hamachi-5j"
Heartbeat: 15000 ms

[Hamachi] ws://25.31.232.166:8081
[Wi-Fi] ws://192.168.40.217:8081

Métricas: http://localhost:8081/metrics

Cambiar de escenario sin reiniciar:
http://localhost:8081/metrics/label?name=nuevo-escenario

CSV (1 fila por segundo):
metrics\metrics-2026-12-04T03-16-36.csv
```

**La dirección que deben utilizar los otros cuatro jugadores es la que aparece junto a `[Hamachi]`.**

Por ejemplo:

```text
ws://25.31.232.166:8081
```

Esta dirección puede cambiar dependiendo de la IP asignada por Hamachi al equipo anfitrión.

### ¿Para qué sirve el modo medición?

El modo medición permite recopilar métricas del comportamiento de la conexión durante las pruebas multijugador.

- Registra métricas periódicamente.
- Utiliza un heartbeat de 15 segundos.
- Genera archivos CSV con una fila por segundo.
- Permite identificar cada escenario mediante una etiqueta (`label`).
- Expone un endpoint para consultar las métricas.

Los archivos CSV se almacenan en la carpeta `metrics/`.

## 6. Ejecutar el frontend (quien hospeda)

En otra terminal, el anfitrión debe ingresar a la carpeta del frontend:

```powershell
cd frontend
npx vite --host
```

El parámetro `--host` permite que Vite exponga el frontend a través de las interfaces de red disponibles, incluyendo Hamachi.

Ejemplo de salida:

```text
VITE v8.4.0 ready in 448 ms

➜ Local:   http://localhost:5173/
➜ Network: http://25.31.232.166:5173/  Hamachi
➜ Network: http://192.168.40.217:5173/  Wi-Fi

➜ press h + enter to show help
```

Los otros jugadores pueden utilizar la dirección de Hamachi para acceder al frontend:

```text
http://25.31.232.166:5173/
```

> La IP mostrada es un ejemplo. Se debe utilizar la dirección que aparezca en la terminal del anfitrión.

## 7. Conectarse al servidor desde el juego (los otros cuatro jugadores)

Una vez que el anfitrión haya iniciado el backend y el frontend:

1. Cada jugador debe abrir el juego desde su navegador.
2. En la pantalla de inicio, ingresar a la sección **Servidor**.
3. Escribir la dirección WebSocket de Hamachi que proporcionó el anfitrión.

Ejemplo:

```text
ws://25.31.232.166:8081
```

4. Confirmar la conexión con el servidor.

Todos los jugadores deben utilizar la misma dirección WebSocket.

---

## Resumen de responsabilidades

| Integrante | Responsabilidad |
|---|---|
| Host | Instalar Hamachi, crear la red y compartir las credenciales |
| Host | Ejecutar el backend en modo medición |
| Host | Ejecutar el frontend con `npx vite --host` |
| Jugadores 2-5 | Instalar Hamachi y unirse a la red |
| Jugadores 2-5 | Comprobar la conexión mediante `ping` |
| Jugadores 2-5 | Abrir el juego e ingresar la dirección WebSocket del host |

## Puertos utilizados

| Servicio | Puerto | Uso |
|---|---:|---|
| Backend normal | 8080 | Servidor principal del juego |
| Backend de medición | 8081 | Servidor utilizado durante las pruebas y recopilación de métricas |
| Frontend | 5173 | Aplicación web ejecutada mediante Vite |

**Nota:** El firewall de Windows debe permitir las conexiones entrantes necesarias para los puertos utilizados, especialmente 8081 y 5173 durante estas pruebas.

---

# Conectarse desde otro equipo (LAN / VPN)

Para una ejecución normal del backend:

1. Levantar el servidor con `npm start`.
2. En el cliente, utilizar la IP que imprimió el servidor (la de la VPN, si se utiliza una):

```text
ws://<IP-DEL-SERVIDOR>:8080
```

3. Si no conecta, revisar que el firewall permita el puerto 8080 de entrada y que la siguiente dirección responda desde el otro equipo:

```text
http://<IP-DEL-SERVIDOR>:8080/health
```

---

# Protocolo (JSON sobre WebSocket)

Definido en `src/network/protocol.ts`.

## Cliente → servidor

| Mensaje | Quién | Notas |
|---|---|---|
| `{type:"create_room", nickname, config:{shrinkMinutes, rounds, maxPlayers}}` | Cualquiera | Minutos 1-5, rondas 1-3, jugadores 2-5 |
| `{type:"join_room", code, nickname}` | Cualquiera | Código de 4 caracteres |
| `{type:"start"}` | Host | La partida arranca cuando la sala está llena |
| `{type:"input", dir}` | Jugador | `dir` = `"up"`, `"down"`, `"left"`, `"right"` o `null` al soltar la tecla |
| `{type:"place_bomb"}` | Jugador | Poner una bomba |
| `{type:"play_again"}` | Host | Solo al terminar la partida |
| `{type:"close_room"}` | Host | Cierra la sala |
| `{type:"leave"}` | Jugador | Abandona la sala |

## Servidor → cliente

| Mensaje | Cuándo |
|---|---|
| `joined` | Respuesta a `create_room` / `join_room` (trae `playerId` y `room`) |
| `room_state` | Cambios en el lobby o de fase |
| `game_state` | ~20 veces por segundo durante la ronda (estado completo) |
| `round_over` / `game_over` | Fin de ronda / fin de partida, con puntajes |
| `room_closed` | El host cerró la sala |
| `error` | Acción rechazada (solo llega a quien la envió) |

## Notas para el cliente

- Los tiempos (`startsAt`, `shrinkStartsAt`, `explodeAt`) son del **reloj del servidor**. Calcular la diferencia con `game_state.now` para compensar el reloj local.
- No existe reconexión: si el socket se cae, el jugador queda eliminado.
- El servidor envía pings de WebSocket cada 15 segundos; los navegadores responden automáticamente.

---

# Límites del servidor

- 4 KB por mensaje.
- 120 mensajes por segundo por conexión. Si se excede el límite, se cierra la conexión.
- Si un cliente es lento, se omiten mensajes `game_state` para él (el siguiente mensaje contiene el estado completo).

---

# Estructura del proyecto

```text
src/
  index.ts          arranque
  server.ts         HTTP (Express) + WebSocket en el mismo puerto
  config.ts         constantes (tick, mapa, bombas, límites de red)
  types.ts          tipos compartidos
  network/
    protocol.ts     contrato de comunicación
    socket.ts       WebSockets
  rooms/
    RoomManager     gestión de salas
    Room           fases y rondas
    validation      validaciones
  game/
    Game            reglas del juego, sin sockets
    map             mapa del juego
  tests/
    smoke.ts        prueba de extremo a extremo
```

---

# Consideraciones finales

- Todos los jugadores deben estar conectados a la misma red de Hamachi antes de iniciar las pruebas.
- El host debe mantener abiertas las terminales del backend y frontend durante toda la sesión.
- Los jugadores deben utilizar la IP de Hamachi del host, no `localhost`.
- Si se reinicia Hamachi, es posible que cambie la IP asignada. En ese caso, se debe compartir nuevamente la dirección WebSocket.
- Para las pruebas de medición, utilizar la etiqueta correspondiente al escenario evaluado, por ejemplo `hamachi-5j`.
