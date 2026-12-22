// The port check before Verify: each kit's own `make ports` (retrokit.json commands.ports) says
// whether its shot can start, or which program holds its ports (another emulator, the inspector's
// emulator from make mcp). The kits know which of their own helpers a shot uses again; the
// workbench only calls them, all at once, before the first build. No VS Code in here.
'use strict';

const TIMEOUT_MS = 20000;

/** The lines of a failed check that say why: without make's own "make: *** ..." lines. */
function reason(output) {
  return String(output).split('\n').map((l) => l.trimEnd())
    .filter((l) => l.trim() && !/^make(\[\d+\])?: \*\*\*/.test(l)).join('\n');
}

/**
 * check(targets, run, { timeoutMs, log }) -> [{ machine, ok, none?, text }]
 * targets: [{ machine, kit }]. A kit without commands.ports counts as free (none: true). The
 * checks run in parallel, each in its kit's folder; one that does not end within timeoutMs counts
 * as not free (it is stopped).
 */
async function check(targets, run, { timeoutMs = TIMEOUT_MS, log } = {}) {
  return Promise.all(targets.map(async ({ machine, kit }) => {
    const cmd = kit && kit.desc && kit.desc.commands && kit.desc.commands.ports;
    if (!cmd) return { machine, ok: true, none: true, text: '' };
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    if (log) log(`\n[${machine}] ${kit.dir}$ ${cmd}\n`);
    try {
      const r = await run(cmd, kit.dir, { signal: ac.signal, graceMs: 500 });
      if (ac.signal.aborted) return { machine, ok: false, text: `${cmd}: no answer within ${Math.round(timeoutMs / 1000)} s` };
      const text = reason(r.output);
      if (log && text) log(`${text}\n`);
      return { machine, ok: r.code === 0, text: r.code === 0 ? '' : (text || `${cmd} failed (exit ${r.code})`) };
    } finally { clearTimeout(timer); }
  }));
}

/** The message for the machines whose ports are taken: one block per machine. */
function message(busy, nameOf = (m) => m) {
  return busy.map((b) => `${nameOf(b.machine)}:\n${b.text.split('\n').map((l) => `  ${l.replace(/^(check-)?ports: /, '')}`).join('\n')}`).join('\n\n');
}

module.exports = { TIMEOUT_MS, reason, check, message };
