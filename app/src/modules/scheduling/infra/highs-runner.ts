import { Worker } from "node:worker_threads";
import { createRequire } from "node:module";
import path from "node:path";

/**
 * Runs HiGHS (MIT, WebAssembly) in a worker thread so that the solve never blocks request handling.
 * The worker is inline CommonJS to stay independent of the Next.js bundler.
 */
const WORKER = `
const { parentPort, workerData } = require('worker_threads');
const loader = require(workerData.highsPath);
let highsP = loader();
parentPort.on('message', async (msg) => {
  try {
    const highs = await highsP;
    const r = highs.solve(msg.lp, msg.options);
    const cols = {};
    for (const [k, v] of Object.entries(r.Columns || {})) cols[k] = v.Primal;
    parentPort.postMessage({ id: msg.id, ok: true, status: r.Status, objective: r.ObjectiveValue, cols });
  } catch (e) {
    // a failed solve can leave the wasm instance unusable; reload it for the next stage
    highsP = loader();
    parentPort.postMessage({ id: msg.id, ok: false, error: String(e && e.message || e) });
  }
});
`;

export type HighsOut = { status: string; objective: number; cols: Record<string, number> };

export class HighsRunner {
  private worker: Worker;
  private seq = 0;
  private pending = new Map<number, { resolve: (v: HighsOut) => void; reject: (e: Error) => void }>();

  constructor() {
    const req = createRequire(path.join(process.cwd(), "package.json"));
    const highsPath = req.resolve("highs");
    this.worker = new Worker(WORKER, {
      eval: true,
      workerData: { highsPath },
      resourceLimits: { maxOldGenerationSizeMb: 512 },
    });
    this.worker.on("message", (m: { id: number; ok: boolean; error?: string } & HighsOut) => {
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      if (m.ok) p.resolve({ status: m.status, objective: m.objective, cols: m.cols });
      else p.reject(new Error(m.error));
    });
    this.worker.on("error", (e) => {
      for (const p of this.pending.values()) p.reject(e);
      this.pending.clear();
    });
  }

  solve(lp: string, timeLimitSec: number): Promise<HighsOut> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({
        id,
        lp,
        options: {
          time_limit: Math.max(0.05, timeLimitSec),
          output_flag: false,
          threads: 1,
          mip_rel_gap: 0,
          random_seed: 1,
        },
      });
    });
  }

  async close() {
    await this.worker.terminate();
  }
}
