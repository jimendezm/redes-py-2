import cors from 'cors';
import express from 'express';
import http from 'http';
import { AddressInfo } from 'net';
import { WebSocketServer } from 'ws';
import { attachSocketServer, SocketOptions } from './network/socket';
import { roomManager } from './rooms/RoomManager';

export interface RunningServer {
  server: http.Server;
  wss: WebSocketServer;
  port: number;
  close(): Promise<void>;
}

/** Arranca HTTP (Express) + WebSocket en el mismo puerto. Con port = 0 el SO elige uno libre. */
export function startServer(port: number, opts: SocketOptions = {}): Promise<RunningServer> {
  const app = express();
  app.use(cors());

  const server = http.createServer(app);
  const wss = attachSocketServer(server, opts);

  // Endpoint de salud: comprobar que el servidor está arriba (útil al probar la VPN)
  app.get('/health', (_req, res) => {
    res.json({ ok: true, rooms: roomManager.count(), connections: wss.clients.size });
  });

  return new Promise((resolve, reject) => {
    // ws reenvía los errores del servidor HTTP a wss; sin este listener un EADDRINUSE tumba el proceso con stack trace
    wss.once('error', reject);
    server.once('error', reject);
    server.listen(port, () => {
      const actual = (server.address() as AddressInfo).port;
      resolve({
        server,
        wss,
        port: actual,
        close: () =>
          new Promise<void>((res) => {
            for (const c of wss.clients) c.terminate();
            wss.close(() => server.close(() => res()));
          }),
      });
    });
  });
}
