// RWB_INSPECT=chips_c64 (tools/itest.sh): the Chips panel and changed registers on the C64, with its own program (chips_c64.c):
// the SID, a sprite beyond 255, and what only VICE knows (the raster interrupt's line, a timer's start value).
'use strict';
const assert = require('assert');
const { run: sh } = require('../../src/runner');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WROTE = { FREQ1: '$1234', PW1: '$400', VCREG1: '$20', ATDCY1: '$5A', SUREL1: '$79', FREQ2: '$22CE', PW2: '$CAB', VCREG2: '$46', ATDCY2: '$90',
  SUREL2: '$F3', VCREG3: '$80', CUTOFF: '$325', RESON: '$A2', SIGVOL: '$90', SPENA: '$08', SP3X: '$12C', SP3Y: '$78', SP3COL: '$7', MSIGX: '$08',
  XXPAND: '$08', 'RASTER IRQ': '$064', 'TIMER B': '$1234' };

module.exports = async function chipsC64(api, step) {
  await step('chips: c64', async () => {
    const m = 'c64', kit = api.kitOf(m), t = api.targetOf(m), log = [], ac = new AbortController();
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
      const all = (c) => c.chips.flatMap((x) => (x.name === 'CIA 1' ? [] : x.registers));         // both CIAs have a TIMER B
      const reg = (c, name) => all(c).find((r) => r.name === name);

      // while it runs: every value as it was written
      let c = await ask({ cmd: 'chips' }, 'chips');
      assert.ok(!c.error && /^The machine runs/.test(c.text), c.text);
      assert.deepStrictEqual(Object.fromEntries(Object.keys(WROTE).map((n) => [n, (reg(c, n) || {}).value])), WROTE, 'what the program wrote');
      for (const [n, re] of [['FREQ2', /^523 Hz/], ['VCREG2', /^pulse, key up \(release\), in step with voice 1, ring with voice 1 \(only/], ['ATDCY2', /^attack 250 ms, decay 6 ms/], ['SUREL2', /^sustain 15 of 15, release 72 ms/],
        ['SIGVOL', /^volume 0: silent, filter: low-pass, voice 3 is not heard/], ['RESON', /voice 2; resonance 10 of 15/], ['PW1', /25 %.*no pulse now/], ['SP3X', /ninth bit/], ['RASTER IRQ', /^line 100: but/]]) assert.match(reg(c, n).means, re, n);
      assert.strictEqual(reg(c, 'SP3COL').colour, '#B8C76F');
      log.push(`${Object.keys(WROTE).length} registers as written; ${all(c).length} rows`, ...['FREQ1', 'SP3X', 'SP3 DATA', 'VMCSB', 'RASTER IRQ', 'TIMER B'].map((n) => `${n} ${reg(c, n).address} ${reg(c, n).value}: ${reg(c, n).means}`));
      await sleep(500);
      c = await ask({ cmd: 'chips' }, 'chips');
      assert.ok(reg(c, 'FREQ3').changed && !reg(c, 'FREQ1').changed && !reg(c, 'SP3X').changed);
      log.push(`new since the last look: ${all(c).filter((r) => r.changed).map((r) => r.name).join(' ')}`);

      // Who writes? at a value in two registers: the low byte, then the high one, in the program's function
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
      const f = reg(c, 'FREQ3');
      assert.strictEqual(f.last, '$D40F');
      assert.ok(!(await ask({ cmd: 'bpadd', addr: `write:${f.address}-${f.last}` }, 'out')).error);
      c = await stop();
      assert.ok(c.who, 'Who writes? is offered');
      const one = parseInt(reg(c, 'FREQ3').value.slice(1), 16);
      c = await stop();
      const two = parseInt(reg(c, 'FREQ3').value.slice(1), 16);
      assert.ok(one !== two, `${one} ${two}`);

      // another value in A in front of the instruction that writes: it arrives in the SID; then once left out
      const at = last('dis').rows, i = at.findIndex((r) => r.pc);
      const sta = [...at.slice(0, i)].reverse().find((r) => /sta \$d40[ef]/i.test(r.text));
      assert.ok(last('dis').go && sta, JSON.stringify(at).slice(0, 600));
      await insp.handle({ cmd: 'bpclear' });
      const high = /d40f/i.test(sta.text);
      await ask({ cmd: 'gohere', addr: sta.address }, 'where');
      await ask({ cmd: 'setreg', name: 'A', value: '$7E' }, 'regs');
      assert.strictEqual(last('regs').set.find((r) => r.name === 'A').value, '$7E');
      await ask({ cmd: 'step' }, 'where');
      const v = reg(last('chips'), 'FREQ3').value;
      assert.strictEqual(high ? v.slice(1, 3) : v.slice(3), '7E', v);
      log.push(`${sta.address} once more with $7E in A: FREQ3 ${v}`);
      for (const [n, x, want] of [['X', '17', '$11'], ['C', '1', '1'], ['C', '0', '0'], ['Z', '1', '1']]) assert.strictEqual((await ask({ cmd: 'setreg', name: n, value: x }, 'regs')).set.find((r) => r.name === n).value, want, n);
      assert.ok((await ask({ cmd: 'setreg', name: 'A', value: '256' }, 'out')).error, 'A=256 was taken');
      return log.join('\n');
    } finally {
      const cl = api.state.mcp.get(m);
      if (cl) { await cl.callTool('quit', {}, 5000).catch(() => {}); cl.stop(); api.state.mcp.delete(m); }
      ac.abort();
      await emu;
    }
  });
};
