// RWB_INSPECT=chips (tools/itest.sh): the Chips panel and changed registers, on the Atari XL, with the Investigator's test game
// (investigate_game.c): its two players' colours, shapes and positions are in registers that cannot be read.
'use strict';
const assert = require('assert');
const { run: sh } = require('../../src/runner');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function chips(api, step) {
  await step('chips and registers: atari-xl', async () => {
    const m = 'atari-xl', kit = api.kitOf(m), t = api.targetOf(m), log = [], ac = new AbortController();
    const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${t.program}'`, kit.dir, { signal: ac.signal });
    try {
      const insp = await api.openInspector(m);
      insp.watch.length = 0;
      const last = (kind) => [...insp.posted].reverse().find((x) => x.kind === kind);
      const ask = async (x, kind) => {
        insp.posted.length = 0;
        await insp.handle(x);
        const r = last(kind);
        assert.ok(r, `${x.cmd}: no ${kind}: ${JSON.stringify(insp.posted).slice(0, 300)}`);
        return r;
      };
      const energy = async () => Number((/ENERGY (\d+)/.exec((await ask({ cmd: 'screen' }, 'screen')).text || '') || [])[1]);
      let e = NaN;
      for (let i = 0; i < 40 && !(e > 0); i++) {
        if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
        e = await energy().catch(() => NaN);
        await sleep(500);
      }
      assert.ok(e > 0, 'the game did not start');
      const reg = (c, name) => c.chips.flatMap((x) => x.registers).find((r) => r.name === name);
      const value = (n) => last('regs').set.find((r) => r.name === n).value;

      // while it runs: looked at without stopping it
      let c = await ask({ cmd: 'chips' }, 'chips');
      assert.ok(!c.error && /^The machine runs/.test(c.text), c.text);
      assert.deepStrictEqual(['HPOSP1', 'GRAFP0', 'GRAFP1', 'COLPM0', 'COLPM1'].map((n) => reg(c, n).value), ['$78', '$FF', '$FF', '$46', '$C8'], 'what the game wrote');
      assert.ok(c.chips.every((x) => x.registers.every((r) => !r.changed)), 'the first look has nothing new');
      log.push(...['COLPM0', 'GRAFP0', 'DMACTL'].map((n) => `${n} ${reg(c, n).address} ${reg(c, n).value}: ${reg(c, n).means}`));
      const raw = (await ask({ cmd: 'memory', addr: '$D012', length: 1 }, 'memory')).text;
      log.push(`the memory at COLPM0: ${raw.trim()}`);
      assert.ok(!/ 46 /.test(raw), 'read as memory it is something else');
      let bad = await ask({ cmd: 'setreg', name: 'A', value: '5' }, 'out');
      assert.ok(bad.error && /running/.test(bad.text), bad.text);

      // at the instruction that moves player 0
      const stopAt = async (watch) => {
        assert.ok(!(await ask({ cmd: 'bpadd', addr: watch }, 'out')).error);
        await insp.handle({ cmd: 'continue' });
        for (let i = 0; i < 40 && !last('chips'); i++) await sleep(100);
        assert.ok(last('chips') && last('dis'), `${watch}: no stop: ${JSON.stringify(insp.posted).slice(0, 400)}`);
        await insp.handle({ cmd: 'bpclear' });
        const { rows, go } = last('dis');
        return { rows, go, i: rows.findIndex((r) => r.pc), chips: last('chips') };
      };
      await insp.handle({ cmd: 'pause' });
      let s = await stopAt('write:$D000');
      assert.ok(s.go && s.chips.who, 'Go here and Who writes? are offered');
      log.push(`stopped at ${s.rows[s.i].address} ${s.rows[s.i].text.trim()}`);
      const before = reg(s.chips, 'HPOSP0').value;
      assert.ok(!reg(s.chips, 'COLPM0').changed, 'the colour stays');

      // left out once: the player stays where it was, the registers too
      const a = value('A');
      assert.notStrictEqual(a, before, 'it was about to move');
      const next = s.rows[s.i + 1].address;
      let w = await ask({ cmd: 'gohere', addr: next }, 'where');
      assert.ok(w.text.includes(next), w.text);
      assert.strictEqual(value('A'), a);
      assert.strictEqual(reg(last('chips'), 'HPOSP0').value, before, 'it did not move');
      log.push(`${s.rows[s.i].address} left out: HPOSP0 stays ${before} (it was to be ${a})`);

      // next time with another value in A, then one step
      s = await stopAt('write:$D000');
      await ask({ cmd: 'setreg', name: 'A', value: '$64' }, 'regs');
      assert.strictEqual(value('A'), '$64');
      await ask({ cmd: 'step' }, 'where');
      c = last('chips');
      assert.deepStrictEqual([reg(c, 'HPOSP0').value, reg(c, 'HPOSP0').changed], ['$64', true], 'the new place, in colour');
      log.push(`A changed to $64: HPOSP0 ${reg(c, 'HPOSP0').value}, ${reg(c, 'HPOSP0').means}`);
      for (const [name, v, want] of [['X', '17', '$11'], ['Y', '0xFE', '$FE'], ['C', '1', '1'], ['C', '0', '0'], ['Z', '1', '1'], ['N', '0', '0']]) {
        await ask({ cmd: 'setreg', name, value: v }, 'regs');
        assert.strictEqual(value(name), want, name);
      }
      for (const [name, v] of [['A', '256'], ['A', 'x'], ['C', '2'], ['PC', 'nowhere']]) {
        bad = await ask({ cmd: 'setreg', name, value: v }, 'out');
        assert.ok(bad.error, `${name}=${v} was taken`);
        log.push(`refused: ${bad.text}`);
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
