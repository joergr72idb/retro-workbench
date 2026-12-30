// RWB_INSPECT=chips_st (tools/itest.sh): the Chips panel and changed registers on the Atari ST, with its own program (chips_st.c): colours,
// the sound chip, and what an ST does not give back (the timers' start values).
'use strict';
const assert = require('assert');
const { run: sh } = require('../../src/runner');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WROTE = { 'TONE A': '$11C', 'TONE B': '$ACD', NOISE: '$15', MIXER: '$E8', 'LEVEL A': '$00', 'LEVEL B': '$10', 'LEVEL C': '$01', ENVELOPE: '$1234', SHAPE: '$E',
  COLOR5: '$123', TACR: '$0', TADR: '$42', TBCR: '$7', TBDR: '$C8', RES: '$00' };

module.exports = async function chipsSt(api, step) {
  await step('chips: atari-st', async () => {
    const m = 'atari-st', kit = api.kitOf(m), t = api.targetOf(m), log = [], ac = new AbortController();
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
      for (let i = 0; i < 60 && !there; i++) {
        if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
        there = /CHIPS READY/i.test((await ask({ cmd: 'screen' }, 'screen').catch(() => ({}))).text || '');
        await sleep(500);
      }
      assert.ok(there, 'the program did not start');
      const all = (c) => c.chips.flatMap((x) => x.registers);
      const reg = (c, name) => all(c).find((r) => r.name === name);

      // while it runs: every value as it was written
      let c = await ask({ cmd: 'chips' }, 'chips');
      assert.ok(!c.error && /^The machine runs/.test(c.text), c.text);
      assert.deepStrictEqual(Object.fromEntries(Object.keys(WROTE).map((n) => [n, (reg(c, n) || {}).value])), WROTE, 'what the program wrote');
      for (const [n, re] of [['TONE A', /^440 Hz, about A4 - not heard: its level is 0$/], ['TONE B', /^45\.2 Hz/], ['MIXER', /^tone: ABC; noise: B; port A is an output/], ['LEVEL B', /envelope/], ['ENVELOPE', /^one ramp takes 596 ms$/],
        ['SHAPE', /^rises and falls/], ['COLOR5', /^red 1, green 2, blue 3/], ['TBDR', /^start value 200: 61\.4 Hz/], ['TADR', /^start value 66: the timer stands still/], ['TCDR', /200 Hz/]]) assert.match(reg(c, n).means, re, n);
      assert.strictEqual(reg(c, 'COLOR5').colour, '#24486D');
      log.push(`${Object.keys(WROTE).length} registers as written; ${all(c).length} rows`, ...['VBASE', 'TONE A', 'MIXER', 'ENVELOPE', 'COLOR5', 'TBDR'].map((n) => `${n} ${reg(c, n).address} ${reg(c, n).value}: ${reg(c, n).means}`));
      await sleep(500);
      c = await ask({ cmd: 'chips' }, 'chips');
      assert.ok(reg(c, 'TONE C').changed && !reg(c, 'TONE A').changed && !reg(c, 'COLOR5').changed);
      log.push(`new since the last look: ${all(c).filter((r) => r.changed).map((r) => r.name).join(' ')}`);

      // Who writes? in the sound chip, and at a colour
      await insp.handle({ cmd: 'pause' });
      const stop = async () => {
        insp.posted.length = 0;
        await insp.handle({ cmd: 'continue' });
        for (let i = 0; i < 40 && !(last('chips') && last('dis')); i++) await sleep(100);
        assert.ok(last('where') && last('chips'), `no stop: ${JSON.stringify(insp.posted).slice(0, 400)}`);
        log.push(last('where').text);
        assert.match(last('where').text, /in slide/);
        return last('chips');
      };
      const f = reg(c, 'TONE C');
      assert.deepStrictEqual([f.address, f.last], ['R4', 'R5']);
      // the sound chip: a register is selected, then written; both stops are in the program's function
      const added = await ask({ cmd: 'bpadd', addr: `write:${f.address}-${f.last}` }, 'out');
      assert.ok(!added.error, added.text);
      for (const re of [/R4 of the sound chip is selected/, /R4 of the sound chip is written/, /R5 of the sound chip is selected/, /R5 of the sound chip is written/]) {
        c = await stop();
        assert.match(last('where').text, re);
      }
      await insp.handle({ cmd: 'bpclear' });
      // a colour: two bytes, not its neighbour
      assert.ok(!(await ask({ cmd: 'bpadd', addr: 'write:$FF8252' }, 'out')).error);
      c = await stop();
      const nine = reg(c, 'COLOR9').value;
      assert.match(last('where').text, /\$FF8252 is written/);
      assert.ok(c.who && reg(c, 'COLOR9').changed && !reg(c, 'COLOR10').changed);
      await insp.handle({ cmd: 'bpclear' });

      // the instruction that wrote it once more, with another value in the register it takes it from
      const at = last('dis').rows, k = at.findIndex((r) => r.pc), wrote = at[k - 1];
      const from = /move\.w (d\d),/i.exec(wrote.text);
      assert.ok(last('dis').go && from, JSON.stringify(at).slice(0, 900));
      // the 68000's program counter: the instruction's address register still points there
      await ask({ cmd: 'gohere', addr: wrote.address }, 'where');
      await ask({ cmd: 'setreg', name: from[1].toLowerCase(), value: '$0765' }, 'regs');
      assert.strictEqual(last('regs').set.find((r) => r.name === from[1].toLowerCase()).value, '$00000765');
      await ask({ cmd: 'step' }, 'where');
      assert.strictEqual(reg(last('chips'), 'COLOR9').value, '$765');
      log.push(`${wrote.address} once more with $0765 in ${from[1]}: COLOR9 ${nine} -> $765`);
      for (const [n, x, want] of [['a0', '$12345678', '$12345678'], ['C', '1', '1'], ['C', '0', '0'], ['Z', '1', '1'], ['X', '1', '1']]) assert.strictEqual((await ask({ cmd: 'setreg', name: n, value: x }, 'regs')).set.find((r) => r.name === n).value, want, n);
      assert.ok((await ask({ cmd: 'setreg', name: 'pc', value: '$12345' }, 'out')).error, 'an odd pc was taken');
      return log.join('\n');
    } finally {
      const cl = api.state.mcp.get(m);
      if (cl) { await cl.callTool('quit', {}, 5000).catch(() => {}); cl.stop(); api.state.mcp.delete(m); }
      ac.abort();
      await emu;
    }
  });
};
