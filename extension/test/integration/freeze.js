// RWB_INSPECT=freeze (tools/itest.sh): freeze and restore in the Investigator, on every machine but the CPC and the PC, with the same little game
// as investigate.js: while it runs, at a breakpoint with a changed program, and in an emulator that was started again.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const { run: sh } = require('../../src/runner');
const { journal, energyOf, WORD, find } = require('./game');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function freeze(api, step, m) {
  await step(`investigator, freeze and restore: ${m}`, async () => {
    const collision = { c64: '$D01E', 'atari-xl': '$D00C', 'zx-spectrum': '$C800', cpc: '$9F00', apple2: '$0300' }[m];   // where the game sees that two things touch
    const kit = api.kitOf(m), t = api.targetOf(m), log = journal();
    const dir = path.join(api.state.project.root, '.retroworkbench', 'freezes', m);
    let insp, emu, ac;
    const last = (kind) => [...insp.posted].reverse().find((x) => x.kind === kind);
    const ask = async (x, kind) => {
      insp.posted.length = 0;
      await insp.handle(x);
      const r = last(kind);
      assert.ok(r, `${x.cmd}: no ${kind}: ${JSON.stringify(insp.posted).slice(0, 300)}`);
      return r;
    };
    const energy = energyOf(api, m, ask);
    const start = async () => {
      ac = new AbortController();
      emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${t.program}'`, kit.dir, { signal: ac.signal });
      insp = await api.openInspector(m);
      insp.watch.length = 0;
      let e = NaN;
      for (let i = 0; i < 60 && !(e > 0); i++) {
        if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
        if (m === 'ql' && insp.tools.length && i % 12 === 3) await insp.handle({ cmd: 'runprogram' });
        e = await energy().catch(() => NaN);
        await sleep(500);
      }
      assert.ok(e > 0, 'the game did not start');
    };
    const stop = async () => {
      const cl = api.state.mcp.get(m);
      if (cl) { await cl.callTool('quit', {}, 5000).catch(() => {}); cl.stop(); api.state.mcp.delete(m); }
      ac.abort();
      await emu;
      insp.tools = [];
    };
    try {
      await start();
      // while it runs
      const e = await energy();
      let t0 = Date.now(), f = await ask({ cmd: 'freeze', name: 'at the start' }, 'freezes');
      assert.strictEqual(f.rows[0].name, 'at the start', JSON.stringify(insp.posted));
      log.push(`frozen at energy ${e} in ${Date.now() - t0} ms, ${fs.statSync(path.join(dir, `${f.rows[0].id}.state`)).size} bytes`);
      const first = f.rows[0].id;
      await sleep(4500);
      const later = await energy();
      assert.ok(later < e, 'it was played on');
      t0 = Date.now();
      await insp.handle({ cmd: 'restore', id: first });
      const took = Date.now() - t0, said = last('out'), back = await energy();
      const late = WORD.includes(m) ? 2 : 1;                       // reading these screens takes up to a second
      assert.ok(back <= e && back >= e - late && back > later, `${e}, played on to ${later}, restored: ${back} ${JSON.stringify(said)}`);
      await sleep(3000);
      const on = await energy();
      assert.ok(on < back, 'and it runs on');
      if (m === 'apple2') {
        // AppleWin's file leaves two of the cards out, the kit adds them: without the FujiNet's the disk would be gone
        const io = await api.state.mcp.get(m).callTool('machine', { what: 'io' }, 10000);
        assert.match(io.content[0].text, /2\s+Super Serial Card[\s\S]*7\s+FujiNet SmartPort/);
      }
      log.push(`played on to ${later}, restored in ${took} ms: ${back}, runs on: ${on}`);

      // at a breakpoint, with the collision check disarmed
      let watch = `read:${collision}`;
      if (WORD.includes(m)) {                                      // there: what takes the energy away
        const { hits } = await find({ insp, ask, energy, size: 2, log });
        watch = `write:${hits.rows[0].address}-${hits.rows[0].last}`;
        await insp.handle({ cmd: 'continue' });
      }
      await insp.handle({ cmd: 'bpadd', addr: watch });
      let w = null;
      for (let i = 0; i < 40 && !w; i++) { await sleep(200); w = insp.posted.find((x) => x.kind === 'where' && /^breakpoint/.test(x.text)); }
      assert.ok(w, 'no stop');
      for (let i = 0; i < 20 && !last('dis'); i++) await sleep(100);
      const by = /by the instruction at (\$[0-9A-F]{4,6})\b/.exec(w.text), at = last('dis').rows.find((r) => r.pc);
      const here = by ? last('dis').rows.find((r) => parseInt(r.address.slice(1), 16) === parseInt(by[1].slice(1), 16)) : at;
      await insp.handle({ cmd: 'bpclear' });
      let c = await ask({ cmd: 'disarm', addr: here.address }, 'changes');
      assert.strictEqual(c.rows.length, 1);
      f = await ask({ cmd: 'freeze', name: 'no collisions' }, 'freezes');
      const second = f.rows[0].id;
      assert.deepStrictEqual(f.rows.map((x) => x.id), [second, first]);
      c = await ask({ cmd: 'undo', id: c.rows[0].id }, 'changes');
      assert.strictEqual(c.rows.length, 0);
      c = await ask({ cmd: 'restore', id: second }, 'changes');
      assert.strictEqual(c.rows.length, 1, 'the changes come back with it');
      w = last('where');
      assert.ok(w && w.text.startsWith(`restored: stopped at ${at.address}`), JSON.stringify(w));
      log.push(`${w.text}, with ${c.rows[0].old} -> ${c.rows[0].now}`);

      // a damaged one is refused and harms nothing
      const file = path.join(dir, `${first}.state`), whole = fs.readFileSync(file);
      fs.writeFileSync(file, whole.subarray(0, whole.length >> 1));
      const bad = await ask({ cmd: 'restore', id: first }, 'out');
      assert.ok(bad.error && /no whole state file/.test(bad.text), bad.text);
      fs.writeFileSync(file, whole);
      await stop();

      // tomorrow: another emulator
      await start();
      c = await ask({ cmd: 'restore', id: second }, 'changes');
      assert.strictEqual(c.rows.length, 1);
      await sleep(600);                                            // frozen behind the instruction: the screen follows a moment later
      const a = await energy();
      await sleep(4500);
      assert.strictEqual(await energy(), a, 'the collision check is still disarmed');
      await insp.handle({ cmd: 'undo', id: c.rows[0].id });
      await sleep(4500);
      const b = await energy();
      assert.ok(b < a, 'and can be taken back');
      log.push(`in an emulator started again: ${a} stays ${a}, after Undo ${b}`);
      f = await ask({ cmd: 'thaw', id: first, sure: true }, 'freezes');
      assert.deepStrictEqual(f.rows.map((x) => x.id), [second]);
      assert.deepStrictEqual(fs.readdirSync(dir).sort(), [`${second}.json`, `${second}.state`]);
      assert.ok(fs.existsSync(path.join(dir, '..', '..', '.gitignore')));
      return log.join('\n');
    } finally { if (insp) await stop(); }
  });
};
