import os from 'os';
import { CONFIG } from './config';
import { startServer } from './server';

startServer(CONFIG.PORT)
  .then(({ port, close }) => {
    console.log(`Servidor corriendo en http://localhost:${port}  (WebSocket en ws://localhost:${port})`);

    // Direcciones por las que otros equipos (LAN / VPN) pueden conectarse
    for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
      for (const a of addrs ?? []) {
        if (a.family === 'IPv4' && !a.internal) console.log(`  [${name}] ws://${a.address}:${port}`);
      }
    }

    const shutdown = () => {
      console.log('\nCerrando servidor...');
      close().then(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error('No se pudo iniciar el servidor:', err.message);
    process.exit(1);
  });
