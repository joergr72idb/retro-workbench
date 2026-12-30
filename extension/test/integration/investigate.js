// RWB_INSPECT=investigate (tools/itest.sh): the Investigator against a program it knows nothing about, on the Atari XL and the C64.
// The project has the finished program only (investigate_game.c, compiled by itest.sh): find the energy, change it, find
// who takes it away, disarm that, then the collision check, and take everything back.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { run: sh } = require('../../src/runner');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function investigate(api, step, m) {
  await step(`investigator: ${m}`, async () => {
    const collision = { c64: '$D01E', 'atari-xl': '$D00C', 'zx-spectrum': '$C800', cpc: '$9F00' }[m];   // where the game sees that two things touch
    const kit = api.kitOf(m), t = api.targetOf(m), log = [], ac = new AbortController();
    const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${t.program}'`, kit.dir, { signal: ac.signal });
    try {
      const insp = await api.openInvestigator(m);              // the view's button, before the emulator is up
      insp.watch.length = 0;
      const last = (kind) => [...insp.posted].reverse().find((x) => x.kind === kind);
      const ask = async (x, kind) => {
        insp.posted.length = 0;
        await insp.handle(x);
        const r = last(kind);
        assert.ok(r, `${x.cmd}: no ${kind}: ${JSON.stringify(insp.posted).slice(0, 300)}`);
        return r;
      };
      const energy = async () => {
        if (m !== 'cpc') return Number((/ENERGY (\d+)/i.exec((await ask({ cmd: 'screen' }, 'screen')).text || '') || [])[1]);
        // its emulator gives pictures only: read with the kit's own tool
        const png = path.join(kit.dir, 'build', 'itest.png'), txt = path.join(kit.dir, 'build', 'itest.txt');
        const r = await api.state.mcp.get(m).callTool('screenshot', { path: png }, 10000);
        assert.ok(!r.isError, JSON.stringify(r).slice(0, 200));
        execFileSync('python3', ['-I', path.join(kit.dir, 'tools', 'cpctext.py'), png, path.join(kit.dir, 'opt/cpcse/roms/Amstrad CPC 6128 OS (1985)(Amstrad).bin'), txt]);
        return Number((/ENERGY (\d+)/i.exec(fs.readFileSync(txt, 'utf8')) || [])[1]);
      };
      let e = NaN, why = '';
      for (let i = 0; i < 40 && !(e > 0); i++) {
        if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
        if (m === 'cpc' && insp.tools.length && i % 12 === 3) await insp.handle({ cmd: 'runprogram' });
        e = await energy().catch((x) => { why = x.message; return NaN; });
        await sleep(500);
      }
      assert.ok(e > 0, `the game did not start ${why}`);
      assert.match(insp.panel.webview.html, /<h3[^>]*>Investigator<\/h3>/);
      assert.match(insp.panel.webview.html, /goto\("investigator"\)/);
      assert.ok(!insp.goto, 'only the first page goes there');
      assert.ok((await ask({ cmd: 'search', fresh: false, how: 'is', value: '3' }, 'hits')).error, 'nothing to search on in');
      assert.ok((await ask({ cmd: 'search', fresh: true, how: 'is', value: '300', size: 1 }, 'hits')).error, 'a value that does not fit');

      // the energy: search, play on until it is less, search on
      let hits, took = [];
      for (let round = 0; round < 8; round++) {
        await insp.handle({ cmd: 'pause' });
        e = await energy();
        const t0 = Date.now();
        hits = await ask({ cmd: 'search', fresh: round === 0, how: round === 2 ? 'down' : 'is', value: String(e), size: 1 }, 'hits');
        took.push(Date.now() - t0);
        assert.ok(!hits.error, hits.text);
        log.push(`energy ${e}: ${hits.text}`);
        if (round > 2 && hits.rows.length && hits.rows.length <= 3) break;
        await insp.handle({ cmd: 'continue' });
        for (let i = 0; i < 30 && await energy() === e; i++) await sleep(200);
      }
      assert.ok(hits.rows.length >= 1 && hits.rows.length <= 3, hits.text);
      log.push(`left: ${hits.rows.map((h) => `${h.address} = ${h.value}`).join(', ')}; a search takes ${Math.min(...took)} to ${Math.max(...took)} ms`);

      // change it, and see it on the screen. A copy (here: what was handed to cprintf) looks the same until one tries it
      let c, where = null;
      for (const h of hits.rows) {
        await insp.handle({ cmd: 'pause' });
        c = await ask({ cmd: 'change', addr: h.address, bytes: '=77', size: 1 }, 'changes');
        assert.strictEqual(c.rows.length, 1);
        await insp.handle({ cmd: 'continue' });
        await sleep(400);
        e = await energy();
        log.push(`${h.address} changed: ${c.rows[0].old} -> ${c.rows[0].now}, the screen says ${e}`);
        if (e === 77 || e === 76) { where = h.address; break; }
        c = await ask({ cmd: 'undo', id: c.rows[0].id }, 'changes');
      }
      assert.ok(where, 'none of them is the energy');

      // who takes it away? stop, disarm, play on
      const stopAt = async (watch) => {
        const b = await ask({ cmd: 'bpadd', addr: watch }, 'out');
        assert.ok(!b.error, b.text);
        let w = null;
        for (let i = 0; i < 40 && !w; i++) { await sleep(200); w = insp.posted.find((x) => x.kind === 'where' && /^breakpoint/.test(x.text)); }
        assert.ok(w, `${watch}: no stop: ${JSON.stringify(insp.posted).slice(0, 400)}`);
        for (let i = 0; i < 20 && !last('dis'); i++) await sleep(100);
        const by = /by the instruction at (\$[0-9A-F]{4})/.exec(w.text);      // the C64 stops behind it, and says which one it was
        const rows = last('dis').rows, here = rows.find((r) => (by ? r.address === by[1] : r.pc));
        assert.ok(here && !(m !== 'atari-xl' && !by), `the instruction is in the code view: ${w.text}`);
        await insp.handle({ cmd: 'bpclear' });
        log.push(`${watch}: ${here.address} ${here.text.trim()} [${here.disarm}], ${rows.indexOf(here)} lines before it`);
        return here;
      };
      const steady = async (want, why) => {
        await insp.handle({ cmd: 'continue' });
        await sleep(600);
        const a = await energy();
        await sleep(4500);                                        // three rounds of the game
        const b = await energy();
        assert.strictEqual(a === b, want, `${why}: ${a} -> ${b}`);
        log.push(`${why}: ${a} -> ${b}`);
      };
      for (const watch of [`write:${where}`, `read:${collision}`]) {
        const here = await stopAt(watch);
        assert.ok(here.disarm, `can be disarmed: ${here.text}`);
        c = await ask({ cmd: 'disarm', addr: here.address }, 'changes');
        log.push(`disarmed: ${c.rows.at(-1).old} -> ${c.rows.at(-1).now}`);
        await steady(true, 'nothing is lost any more');
        c = await ask({ cmd: 'undo', id: c.rows.at(-1).id }, 'changes');
        assert.strictEqual(c.rows.length, 1, 'only the energy is left in the list');
        await steady(false, 'taken back, it goes down again');
      }
      if (m === 'c64') {
        // the KERNAL lies over RAM: a change goes under it, code in it cannot be disarmed
        await insp.handle({ cmd: 'pause' });
        c = await ask({ cmd: 'change', addr: '$E010', bytes: '12 34', size: 1 }, 'changes');
        assert.deepStrictEqual([c.rows.at(-1).now, c.rows.at(-1).note], ['12 34', 'in the RAM under the ROM']);
        await ask({ cmd: 'undo', id: c.rows.at(-1).id }, 'changes');
        const rom = await ask({ cmd: 'disarm', addr: '$FFD8' }, 'out');
        assert.ok(rom.error && /in the ROM|nothing to disarm/.test(rom.text), rom.text);
        const d = await ask({ cmd: 'disasm', addr: '$E000' }, 'dis');
        assert.ok(d.rows.length > 5 && d.rows.every((r) => !r.disarm), `no Disarm in the ROM: ${JSON.stringify(d.rows.slice(0, 3))}`);
        const e000 = await ask({ cmd: 'disarm', addr: '$E000' }, 'out');
        assert.ok(e000.error && /in the ROM/.test(e000.text), e000.text);
        log.push(`$E010: ${c.rows.at(-1).note}; ${e000.text}`);
      }
      if (m === 'zx-spectrum') {
        const rom = await ask({ cmd: 'change', addr: '$0100', bytes: '00', size: 1 }, 'out');
        assert.ok(rom.error && /are the ROM/.test(rom.text), rom.text);
        const d = await ask({ cmd: 'disasm', addr: '$0000' }, 'dis');
        assert.ok(d.rows.length > 5 && d.rows.every((r) => !r.disarm), 'no Disarm in the ROM');
      }
      if (m === 'cpc') {
        // stop in the firmware (KM TEST KEY's jump at $BB1E runs without a ROM; $0000 in the RAM is the firmware's restart)
        await insp.handle({ cmd: 'pause' });
        const cl = api.state.mcp.get(m), text = async (args) => { const r = await cl.callTool('read_memory', args, 10000); return r.content[0].text; };
        assert.match(insp.panel.webview.html, /No Freeze and Restore on this machine/);
        log.push(`RAM at $0100: ${(await text({ addr: '$0100', length: 8, bank: 'ram' })).slice(0, 90)}`);
        await ask({ cmd: 'bpadd', addr: '$0038' }, 'out');
        await insp.handle({ cmd: 'continue' });
        await sleep(1500);
        await insp.handle({ cmd: 'bpclear' });
        // into the interrupt until the lower ROM is on
        let r = '';
        for (let i = 0; i < 60 && !/a ROM lies over \$0000-\$3FFF/.test(r); i++) { await cl.callTool('step', { count: 1 }, 5000); r = await text({ addr: '$0100', length: 8, bank: 'ram' }); }
        assert.match(r, /a ROM lies over \$0000-\$3FFF/);
        const s = await ask({ cmd: 'search', fresh: true, how: 'is', value: '77', size: 1 }, 'hits');
        assert.match(s.text, /A ROM lies over \$0000-\$3FFF right now/);
        const d = await ask({ cmd: 'disasm', addr: '$0600' }, 'dis');
        assert.ok(d.rows.length > 5 && d.rows.every((x) => !x.disarm), 'no Disarm in the ROM');
        const no = await ask({ cmd: 'change', addr: '$0100', bytes: '00', size: 1 }, 'out');
        assert.ok(no.error && /a ROM lies over/.test(no.text), no.text);
        log.push(s.text);
        await insp.handle({ cmd: 'continue' });
      }
      if (/^(atari-xl|c64)$/.test(m)) {
      const no = await ask({ cmd: 'change', addr: collision, bytes: '00', size: 1 }, 'out');
      assert.ok(no.error && /instruction that reads/.test(no.text), no.text);
      }
      return log.join('\n');
    } finally {
      const cl = api.state.mcp.get(m);
      if (cl) { await cl.callTool('quit', {}, 5000).catch(() => {}); cl.stop(); api.state.mcp.delete(m); }
      ac.abort();
      await emu;
    }
  });
};
