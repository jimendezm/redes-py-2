import fs from 'fs';
import path from 'path';
import { IntervalHistogram, monitorEventLoopDelay } from 'perf_hooks';

/**
 * Contadores de medición del servidor.
 * Cada segundo se calcula una fila (con los deltas del segundo) y se guarda en un CSV listo para graficar.
 * NOTA: los bytes son del mensaje de aplicación (el JSON). No incluyen cabeceras de WebSocket/TCP/IP;
 * para eso está Wireshark.
 */

const COLUMNS = [
  'timestamp', 'label', 'uptime_s', 'connections', 'rooms',
  'msgs_in', 'bytes_in', 'msgs_out', 'bytes_out',
  'gs_out', 'gs_avg_bytes', 'gs_omitted',
  'ticks', 'tick_avg_ms', 'tick_max_ms', 'tick_interval_avg_ms', 'tick_interval_max_ms',
  'cpu_pct', 'rss_mb', 'heap_mb', 'el_mean_ms', 'el_p99_ms', 'el_max_ms', 'pings',
] as const;

export type Row = Record<(typeof COLUMNS)[number], string | number>;

interface Totals {
  msgsIn: number;
  bytesIn: number;
  msgsOut: number;
  bytesOut: number;
  gsOut: number; // game_state enviados
  gsBytes: number;
  gsOmitted: number; // game_state que NO se enviaron por cliente lento
  ticks: number;
  pings: number;
}
const zero = (): Totals => ({ msgsIn: 0, bytesIn: 0, msgsOut: 0, bytesOut: 0, gsOut: 0, gsBytes: 0, gsOmitted: 0, ticks: 0, pings: 0 });
const r = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

export class Metrics {
  readonly startedAt = Date.now();
  total: Totals = zero();
  byTypeOut = new Map<string, { msgs: number; bytes: number }>();
  lastRow: Row | null = null;
  csvPath: string | null = null;
  label: string;

  private prev: Totals = zero();
  private win = { tickSum: 0, tickMax: 0, tickN: 0, ivSum: 0, ivMax: 0, ivN: 0 };
  private cpuPrev = process.cpuUsage();
  private cpuPrevAt = process.hrtime.bigint();
  private loopDelay: IntervalHistogram = monitorEventLoopDelay({ resolution: 10 });
  private timer: NodeJS.Timeout | null = null;
  private csv: fs.WriteStream | null = null;

  constructor(label = 'sin-etiqueta') {
    this.label = Metrics.cleanLabel(label);
  }

  static cleanLabel(s: string) {
    return s.replace(/[,"\r\n]/g, '_').slice(0, 60) || 'sin-etiqueta';
  }
  setLabel(s: string) {
    this.label = Metrics.cleanLabel(s);
  }

  // ---------- Eventos (los llama instrument.ts) ----------
  recv(bytes: number) {
    this.total.msgsIn++;
    this.total.bytesIn += bytes;
  }
  sent(type: string, bytes: number) {
    this.total.msgsOut++;
    this.total.bytesOut += bytes;
    if (type === 'game_state') {
      this.total.gsOut++;
      this.total.gsBytes += bytes;
    }
    const e = this.byTypeOut.get(type) ?? { msgs: 0, bytes: 0 };
    e.msgs++;
    e.bytes += bytes;
    this.byTypeOut.set(type, e);
  }
  omitted(n = 1) {
    this.total.gsOmitted += n;
  }
  ping() {
    this.total.pings++;
  }
  /** Duración de un tick completo (lógica + serialización + envío), en ms. */
  tick(ms: number) {
    this.total.ticks++;
    this.win.tickN++;
    this.win.tickSum += ms;
    if (ms > this.win.tickMax) this.win.tickMax = ms;
  }
  /** Tiempo real entre dos ticks consecutivos de una sala (debería ser ~50 ms). */
  tickInterval(ms: number) {
    this.win.ivN++;
    this.win.ivSum += ms;
    if (ms > this.win.ivMax) this.win.ivMax = ms;
  }

  // ---------- Muestreo ----------
  start(gauges: () => { connections: number; rooms: number }, csvDir: string | null) {
    if (csvDir) {
      fs.mkdirSync(csvDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      this.csvPath = path.join(csvDir, `metrics-${stamp}.csv`);
      this.csv = fs.createWriteStream(this.csvPath);
      this.csv.write(COLUMNS.join(',') + '\n');
    }
    this.loopDelay.enable();
    this.timer = setInterval(() => this.sample(gauges()), 1000);
    this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.loopDelay.disable();
    this.csv?.end();
    this.csv = null;
  }

  reset() {
    this.total = zero();
    this.prev = zero();
    this.byTypeOut.clear();
  }

  private sample(g: { connections: number; rooms: number }) {
    const t = this.total;
    const p = this.prev;
    const w = this.win;

    const cpu = process.cpuUsage(this.cpuPrev);
    const nowHr = process.hrtime.bigint();
    const wallUs = Number(nowHr - this.cpuPrevAt) / 1000;
    this.cpuPrev = process.cpuUsage();
    this.cpuPrevAt = nowHr;
    const cpuPct = wallUs > 0 ? ((cpu.user + cpu.system) / wallUs) * 100 : 0; // % de UN núcleo

    const mem = process.memoryUsage();
    const dGs = t.gsOut - p.gsOut;
    const row: Row = {
      timestamp: new Date().toISOString(),
      label: this.label,
      uptime_s: Math.round((Date.now() - this.startedAt) / 1000),
      connections: g.connections,
      rooms: g.rooms,
      msgs_in: t.msgsIn - p.msgsIn,
      bytes_in: t.bytesIn - p.bytesIn,
      msgs_out: t.msgsOut - p.msgsOut,
      bytes_out: t.bytesOut - p.bytesOut,
      gs_out: dGs,
      gs_avg_bytes: dGs > 0 ? Math.round((t.gsBytes - p.gsBytes) / dGs) : 0,
      gs_omitted: t.gsOmitted - p.gsOmitted,
      ticks: w.tickN,
      tick_avg_ms: w.tickN ? r(w.tickSum / w.tickN, 3) : 0,
      tick_max_ms: r(w.tickMax, 3),
      tick_interval_avg_ms: w.ivN ? r(w.ivSum / w.ivN) : 0,
      tick_interval_max_ms: r(w.ivMax),
      cpu_pct: r(cpuPct),
      rss_mb: r(mem.rss / 1048576),
      heap_mb: r(mem.heapUsed / 1048576),
      el_mean_ms: r(this.loopDelay.mean / 1e6, 3),
      el_p99_ms: r(this.loopDelay.percentile(99) / 1e6, 3),
      el_max_ms: r(this.loopDelay.max / 1e6, 3),
      pings: t.pings - p.pings,
    };

    this.prev = { ...t };
    this.win = { tickSum: 0, tickMax: 0, tickN: 0, ivSum: 0, ivMax: 0, ivN: 0 };
    this.loopDelay.reset();
    this.lastRow = row;
    this.csv?.write(COLUMNS.map((k) => row[k]).join(',') + '\n');
  }

  snapshot() {
    return {
      label: this.label,
      startedAt: new Date(this.startedAt).toISOString(),
      uptimeS: Math.round((Date.now() - this.startedAt) / 1000),
      csv: this.csvPath,
      total: { ...this.total },
      avgGameStateBytes: this.total.gsOut ? Math.round(this.total.gsBytes / this.total.gsOut) : 0,
      byTypeOut: Object.fromEntries(this.byTypeOut),
      lastSecond: this.lastRow,
    };
  }
}