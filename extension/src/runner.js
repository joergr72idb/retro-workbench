// Runs a kit or project command in a shell and streams its output. No VS Code in here.
'use strict';
const { spawn } = require('child_process');

/**
 * run(cmd, cwd, { log, env, signal }) -> Promise<{ code, output }>
 * log(text) gets the output as it comes (stdout and stderr); keep: false = output stays empty (a
 * server that runs for hours). With an AbortSignal the whole
 * process group is stopped (make starts emulators as children): SIGINT, after graceMs (5000)
 * SIGTERM, 3 s later SIGKILL.
 */
function run(cmd, cwd, opts = {}) {
  const log = opts.log || (() => {});
  return new Promise((resolve) => {
    const child = spawn('/bin/sh', ['-c', cmd], {
      cwd, env: { ...process.env, ...(opts.env || {}) }, detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const take = (b) => { const s = b.toString(); if (opts.keep !== false) output += s; log(s); };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    let onAbort, done = false;
    const kill = (sig) => { if (!done) try { process.kill(-child.pid, sig); } catch { /* gone already */ } };
    if (opts.signal) {
      // like Ctrl-C first: the kits' controllers clean up their emulators on SIGINT; then harder
      onAbort = () => {
        kill('SIGINT');
        setTimeout(() => kill('SIGTERM'), opts.graceMs ?? 5000).unref();
        setTimeout(() => kill('SIGKILL'), (opts.graceMs ?? 5000) + 3000).unref();
      };
      if (opts.signal.aborted) onAbort(); else opts.signal.addEventListener('abort', onAbort, { once: true });
    }
    child.on('error', (e) => { log(`${e.message}\n`); resolve({ code: -1, output }); });
    child.on('close', (code, sig) => {
      done = true;
      if (onAbort) opts.signal.removeEventListener('abort', onAbort);
      resolve({ code: code === null ? (sig ? -1 : 0) : code, output });
    });
  });
}

module.exports = { run };
