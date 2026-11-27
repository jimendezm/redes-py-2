import express from 'express';
import http from 'http';
import cors from 'cors';

import { CONFIG } from './config';
import { roomManager } from './rooms/RoomManager';
import { attachSocketServer } from './network/socket';

const app = express();
app.use(cors());

// Endpoint de salud para comprobar que el servidor está arriba
app.get('/health', (_req, res) => {
  res.json({ ok: true, rooms: roomManager.count() });
});

const server = http.createServer(app);

// Los WebSockets se montan sobre este mismo servidor HTTP (mismo puerto)
attachSocketServer(server);

server.listen(CONFIG.PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${CONFIG.PORT}`);
});
