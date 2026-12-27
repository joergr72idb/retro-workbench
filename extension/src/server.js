// The project's own server (retroworkbench.json "server"): what the clients on all machines talk
// to, started and stopped from the workbench, its output in a channel of its own. No VS Code here.
//
//   "server": { "command": "python3 server/game_server.py", "port": 6540,
//               "dir": ".", "name": "Game server", "verify": true, "readyMs": 10000 }
//
// command and port are required: the server is ready when its port answers on this computer. A
// port that answers before the start belongs to a server started elsewhere: it is used, never
// stopped. verify false: Verify does not start it.
'use strict';
const path = require('path');
const { run } = require('./runner');
const { probe } = require('./web');

/** The "server" field: { server: settings or null, problems: [text] }. */
function parse(v, root) {
  if (v === undefined) return { server: null, problems: [] };
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { server: null, problems: ['server must be an object: { "command": ..., "port": ... }'] };
  const p = [];
  if (typeof v.command !== 'string' || !v.command.trim()) p.push('server.command must be a command line');
  if (!Number.isInteger(v.port) || v.port < 1 || v.port > 65535) p.push('server.port must be a port number (1 to 65535)');
  if (v.dir !== undefined && (typeof v.dir !== 'string' || !v.dir)) p.push('server.dir must be a path');
  if (v.name !== undefined && (typeof v.name !== 'string' || !v.name)) p.push('server.name must be a text');
  if (v.verify !== undefined && typeof v.verify !== 'boolean') p.push('server.verify must be true or false');
  if (v.readyMs !== undefined && !(Number.isInteger(v.readyMs) && v.readyMs > 0)) p.push('server.readyMs must be a positive whole number');
  if (p.length) return { server: null, problems: p };
  return { server: { command: v.command, port: v.port, dir: path.resolve(root, v.dir || '.'), name: v.name || 'Server',
    verify: v.verify !== false, readyMs: v.readyMs || 10000 }, problems: [] };
}

/**
 * One server. state: 'stopped' | 'starting' | 'running' | 'stopping' | 'elsewhere' (its port
 * answers, but somebody else started it) | 'failed'; detail says why. onChange() after every change;
 * onExit(code) when it ends although nobody stopped it.
 */
class Server {
  constructor(settings, { log = () => {}, onChange = () => {}, onExit = () => {}, graceMs = 2000 } = {}) {
    Object.assign(this, { settings, log, onChange, onExit, graceMs, state: 'stopped', detail: '', abort: null, ended: null, starting: null });
  }
  /** Does a process of ours run? */
  get own() { return !!this.abort; }
  _set(state, detail = '') {
    if (this.state === state && this.detail === detail) return;
    this.state = state; this.detail = detail; this.onChange();
  }

  /** Starts it and waits until its port answers. True when it can be used. */
  start() {
    if (this.state === 'running') return Promise.resolve(true);
    this.starting = this.starting || this._start().finally(() => { this.starting = null; });
    return this.starting;
  }
  async _start() {
    if (this.ended) await this.ended;                      // a stop that is not through yet
    const { command, dir, port, readyMs } = this.settings;
    if (await probe(port)) { this._set('elsewhere', `port ${port} answers already: started elsewhere`); return true; }
    const abort = this.abort = new AbortController();
    let exit = null;
    this._set('starting');
    this.log(`${dir}$ ${command}\n`);
    this.ended = run(command, dir, { log: this.log, signal: abort.signal, graceMs: this.graceMs, keep: false,
      env: { PYTHONUNBUFFERED: '1' } }).then((r) => {      // Python: log lines at once, not in blocks
      exit = r.code;
      const wanted = abort.signal.aborted, was = this.state;
      this.abort = null; this.ended = null;
      this.log(wanted ? 'stopped\n' : `ended by itself (exit ${r.code})\n`);
      if (this.state !== 'failed') this._set(wanted ? 'stopped' : 'failed', wanted ? '' : `ended by itself (exit ${r.code})`);
      if (!wanted && was === 'running') this.onExit(r.code);
    });
    const until = Date.now() + readyMs;
    while (exit === null && !abort.signal.aborted) {
      if (await probe(port)) {
        if (exit !== null || abort.signal.aborted) break;
        this._set('running'); return true;
      }
      if (Date.now() > until) {
        this._set('failed', `port ${port} did not answer within ${readyMs / 1000} s`);
        this.log(`${this.detail}: stopping it\n`);
        abort.abort();
        await this.ended;
        return false;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  }

  /** Stops the server if it is ours, and waits for its end. False: there is nothing of ours to stop. */
  async stop() {
    if (!this.abort) return false;
    const ended = this.ended;
    this._set('stopping');
    this.abort.abort();
    await ended;
    return true;
  }

  /** Looks at the port again while no process of ours runs (a server started or ended elsewhere). */
  async look() {
    if (this.abort || this.starting) return;
    const up = await probe(this.settings.port);
    if (this.abort || this.starting) return;
    if (up) this._set('elsewhere', `port ${this.settings.port} answers: started elsewhere`);
    else if (this.state === 'elsewhere') this._set('stopped');
  }
}

module.exports = { parse, Server };
