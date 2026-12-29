// RWB_INSPECT=chips_amiga (tools/itest.sh): the Chips panel on the Amiga, with its own program (chips_amiga.c): what it wrote into
// registers that cannot be read, who wrote what (the program's functions, the copper), and stops at a register.
'use strict';
const assert = require('assert');
const { run: sh } = require('../../src/runner');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WROTE = { COLOR24: '$111', COLOR25: '$222', COLOR26: '$333', COLOR27: '$444', COLOR28: '$555', COLOR29: '$666', COLOR30: '$777',
  AUD3LC: '$012340', AUD3LEN: '$0010', AUD3PER: '$01AC', AUD3VOL: '$0021', BPL5PT: '$02468A', BPL6PT: '$013578', CLXCON: '$1041', DSKSYNC: '$1234',
  SERPER: '$0170', BLTBPT: '$03456C', BLTBMOD: '$FFFE', 'B.TB': '$1234' };

module.exports = async function chipsAmiga(api, step) {
  await step('chips: amiga', async () => {
    const m = 'amiga', kit = api.kitOf(m), t = api.targetOf(m), log = [], ac = new AbortController();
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
      let there = false;
      for (let i = 0; i < 50 && !there; i++) {
        if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
        there = /CHIPS READY/.test((await ask({ cmd: 'screen' }, 'screen').catch(() => ({}))).text || '');
        await sleep(500);
      }
      assert.ok(there, 'the program did not start');
      const all = (c) => c.chips.flatMap((x) => x.registers);
      const reg = (c, name) => all(c).find((r) => r.name === name);

      // while it runs: every value as it was written, by whom, and nothing disturbed
      let c = await ask({ cmd: 'chips' }, 'chips');
      assert.ok(!c.error && /^The machine runs/.test(c.text), c.text);
      const got = Object.fromEntries(Object.keys(WROTE).map((n) => [n, (reg(c, n) || {}).value]));
      assert.deepStrictEqual(got, WROTE, 'what the program wrote');
      for (const n of Object.keys(WROTE)) assert.match(reg(c, n).writer.text, /^set_chips, line \d+$/, `${n}: ${reg(c, n).writer.text}`);
      assert.ok(parseInt(reg(c, 'ADKCON').value.slice(1), 16) & 0x10, 'ADKCON: the bit that was set');
      assert.match(reg(c, 'ADKCON').means, /sound 0 changes the pitch of 1/);
      assert.match(reg(c, 'SERPER').means, /^9612 baud/);
      assert.match(reg(c, 'COLOR00').writer.text, /^copper, line \d+$/);
      assert.match(reg(c, 'COLOR31').writer.text, /^(glow|main), line/);
      log.push(`${Object.keys(WROTE).length} registers as written, by set_chips; ${all(c).length} rows`);
      log.push(...['AUD3PER', 'SERPER', 'COLOR00', 'DMACON'].map((n) => `${n} ${reg(c, n).address} ${reg(c, n).value}: ${reg(c, n).means}; ${reg(c, n).writer.title}`));
      const list = c.chips.find((x) => x.name === 'Copper list');
      assert.ok(list.closed && list.registers.some((r) => r.name === 'WAIT') && list.registers.some((r) => /^COLOR00 = /.test(r.means)), 'the copper list');
      const where = reg(c, 'COLOR00').writer.title.match(/at (\$[0-9A-F]{6})/)[1];
      assert.ok(list.registers.some((r) => r.address === where && /^COLOR00 = /.test(r.means)), `COLOR00's writer ${where} is in the list`);
      log.push(`copper list: ${list.registers.length} instructions, ${where} sets COLOR00`);

      // looked at again: the glowing colour is new, the others are not
      await sleep(400);
      c = await ask({ cmd: 'chips' }, 'chips');
      assert.ok(reg(c, 'COLOR31').changed && !reg(c, 'COLOR24').changed);
      log.push(`new since the last look: ${all(c).filter((r) => r.changed).map((r) => r.name).join(' ')}`);

      // Who writes?: the program's function, then the copper
      const stop = async (addr) => {
        assert.ok(!(await ask({ cmd: 'bpadd', addr: `write:${addr}` }, 'out')).error);
        insp.posted.length = 0;
        await insp.handle({ cmd: 'continue' });
        for (let i = 0; i < 40 && !(last('chips') && last('dis')); i++) await sleep(100);
        assert.ok(last('where') && last('chips'), `${addr}: no stop: ${JSON.stringify(insp.posted).slice(0, 400)}`);
        const w = last('where').text, r = last('chips');
        await insp.handle({ cmd: 'bpclear' });
        log.push(w);
        return { w, r };
      };
      await insp.handle({ cmd: 'pause' });
      let s = await stop('$DFF1BE');
      assert.match(s.w, /COLOR31 \(\$DFF1BE\) is written: \$[0-9A-F]{4} \(by the instruction at \$[0-9A-F]{6}\)/);
      assert.match(s.w, /in (glow|main)/);
      assert.ok(s.r.who, 'Who writes? is offered');
      assert.strictEqual(reg(s.r, 'COLOR24').colour, '#111');
      const v = s.w.match(/written: \$([0-9A-F]{4})/)[1];
      assert.strictEqual(reg(s.r, 'COLOR31').value, `$${v.slice(1)}`, 'the value it stopped at');
      s = await stop('$DFF1BE');
      assert.strictEqual(parseInt(s.w.match(/written: \$([0-9A-F]{4})/)[1], 16), parseInt(v, 16) + 1, 'the next write, one more');

      // registers: the one that holds the colour gets another value, Go here back to the instruction that writes it: the chip has it
      const at = s.w.match(/instruction at (\$[0-9A-F]{6})/)[1];
      const set = async (name, value) => {
        const r = await ask({ cmd: 'setreg', name, value }, 'regs');
        assert.ok(!r.error, `${name}: ${r.text}`);
        return Object.fromEntries(r.set.map((x) => [x.name, x.value]));
      };
      const row = (await ask({ cmd: 'disasm', addr: at }, 'dis'));
      const line = JSON.stringify(row.rows.find((x) => x.address === at)), d = (line.match(/move\.w (d\d),/) || [])[1];
      assert.ok(row.go && d, `Go here, and the colour in a register: ${line}`);
      let g = await set(d, '$0ABC');
      assert.strictEqual(g[d], '$00000ABC');
      const old = g.sr;
      for (const [n, v] of [['C', '1'], ['X', '1'], ['C', '0'], ['X', '0'], ['N', '1'], ['Z', '1'], ['V', '1']]) { g = await set(n, v); assert.strictEqual(g[n], v, n); }
      assert.strictEqual((await set('sr', old)).sr, old);
      await insp.handle({ cmd: 'gohere', addr: at });
      s = await stop('$DFF1BE');
      assert.match(s.w, /written: \$0ABC/, 'the changed value in the chip');
      assert.strictEqual(reg(s.r, 'COLOR31').value, '$ABC');
      insp.posted.length = 0;
      await insp.handle({ cmd: 'gohere', addr: '$C00001' });
      assert.ok(insp.posted.some((x) => /even addresses/.test(x.text || '')), 'an odd address is refused');
      s = await stop('$DFF1BE');
      assert.match(s.w, /written: \$[0-9A-F]{4}/, 'and the program goes on');
      s = await stop('$DFF180');
      assert.match(s.w, /COLOR00 \(\$DFF180\) is written: \$0000 \(by the copper at/);
      return log.join('\n');
    } finally {
      const cl = api.state.mcp.get(m);
      if (cl) { await cl.callTool('quit', {}, 5000).catch(() => {}); cl.stop(); api.state.mcp.delete(m); }
      ac.abort();
      await emu;
    }
  });
};
