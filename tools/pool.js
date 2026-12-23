/* Small worker pool. Uses 8 threads by default so the machine stays usable. */
const { Worker, isMainThread, parentPort } = require('worker_threads');
const os = require('os');
if (!isMainThread) {
  const jobs = require('./jobs.js');
  parentPort.on('message', ({ id, job, arg }) => {
    try { parentPort.postMessage({ id, out: jobs[job](arg) }); } catch (e) { parentPort.postMessage({ id, error: String(e.stack || e) }); }
  });
}
class Pool {
  constructor(n = +process.env.WORKERS || Math.max(1, Math.min(8, os.cpus().length - 4))) {
    this.free = []; this.queue = []; this.wait = new Map(); this.id = 0;
    this.workers = Array.from({ length: n }, () => {
      const w = new Worker(__filename);
      w.on('message', ({ id, out, error }) => { const p = this.wait.get(id); this.wait.delete(id); this.free.push(w); this.pump(); error ? p.reject(new Error(error)) : p.resolve(out); });
      this.free.push(w); return w;
    });
    this.size = n;
  }
  pump() { while (this.free.length && this.queue.length) { const t = this.queue.shift(), w = this.free.pop(); this.wait.set(t.id, t); w.postMessage({ id: t.id, job: t.job, arg: t.arg }); } }
  run(job, arg) { return new Promise((resolve, reject) => { this.queue.push({ id: this.id++, job, arg, resolve, reject }); this.pump(); }); }
  close() { this.workers.forEach((w) => w.terminate()); }
}
module.exports = { Pool };
