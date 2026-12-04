import os from 'os';
import { CONFIG } from './config';
import { instrument } from './measure/instrument';
import { num, parseArgs } from './measure/args';
import { startServer } from './server';

/**
 * Arranca el MISMO servidor de siempre (startServer) pero con medición activada.
 * El arranque normal (src/index.ts) no cambia.
 *
 *   npm run measure -- --label=hamachi-5-jugadores 
 * comado: ts-node src/measure.ts --label=hamachi-5j
 *   opciones:  --port=8081   --label=texto   --heartbeat=15000 (ms)   --no-csv
 */
const args = parseArgs(process.argv.slice(2));
const port = num(args.port, CONFIG.PORT);
const label = typeof args.label === 'string' ? args.label : 'sin-etiqueta';
const heartbeatMs = typeof args.heartbeat === 'string' ? num(args.heartbeat, CONFIG.NETWORK.HEARTBEAT_MS) : undefined;

startServer(port, { heartbeatMs })
  .then((running) => {
    const inst = instrument(running, { label, csvDir: args['no-csv'] ? null : 'metrics' });
    console.log(`Servidor (MODO MEDICIÓN) en http://localhost:${running.port}   etiqueta: "${label}"`);
    console.log(`Heartbeat: ${heartbeatMs ?? CONFIG.NETWORK.HEARTBEAT_MS} ms`);
    for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
      for (const a of addrs ?? []) {
        if (a.family === 'IPv4' && !a.internal) console.log(`  [${name}] ws://${a.address}:${running.port}`);
      }
    }
    console.log(`Métricas:   http://localhost:${running.port}/metrics`);
    console.log(`Cambiar de escenario sin reiniciar:  http://localhost:${running.port}/metrics/label?name=nuevo-escenario`);
    if (inst.metrics.csvPath) console.log(`CSV (1 fila por segundo): ${inst.metrics.csvPath}`);

    const shutdown = () => {
      console.log('\nCerrando servidor...');
      inst.stop();
      running.close().then(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error('No se pudo iniciar el servidor:', err.message);
    process.exit(1);
  });