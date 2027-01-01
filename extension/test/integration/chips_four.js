// RWB_INSPECT=chips_apple2, chips_pc, chips_ql, chips_zx, chips_ti (tools/itest.sh): the Chips panel on the five machines whose panels show what is
// known of write-only registers, with one program for all (chips_four.c).
'use strict';
const assert = require('assert');
const { run: sh } = require('../../src/runner');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// wrote: name -> [value, meaning]; slides: the row slide() changes; stop: what the stop says; set: a register to change, bad: refused
const SPEC = {
  apple2: { machine: 'apple2', wrote: { TEXT: ['on', /^text$/], HIRES: ['on', /not seen: TEXT is on/], ALTCHAR: ['on', /MouseText/], '80COL': ['off', /^40 columns/], RAMRD: ['off', /main memory/] },
    slides: 'MIXED', stop: /MIXED is switched (on|off) \(\$C05[23] is written\)/, also: ['$C030', /the speaker clicks \(\$C030 is read\)/], set: ['x', '$5A'] },
  pc: { machine: 'pc', wrote: { CRT_COLS: ['0x0050', /^80 columns/], 'Cursor shape': ['0x0305', /^lines 3 to 5/], 'Timer 2': ['0x36', /the speaker: a square wave/], 'Port B': ['0x01', /silent: timer 2 runs/],
    Divisor: ['0x000C', /^9600 baud/], Line: ['0x1B', /^8 data bits, parity even, 1 stop bit$/] },
    slides: 'CRT_PALETTE', stop: /CRT_PALETTE \(0x00466\) is written/, set: ['bx', '$1234'], bad: ['bx', '$12345'], flag: 'C' },
  ql: { machine: 'ql', wrote: { 'Repeat after': ['$0019', /= 500 ms/], 'Caps lock': ['$FF00', /^on$/] }, slides: 'Network', stop: /SV_NETNR \(\$028037\) has changed/, set: ['d3', '$12345678'], bad: ['pc', '$20001'], flag: 'C' },
  zx: { machine: 'zx-spectrum', wrote: { REPDEL: ['$14', /400 ms/], ATTR_P: ['$4E', /^new text: ink yellow, paper blue, bright/], 'Paged in': ['no', /Spectrum's ROM/] },
    slides: 'Port $FE', by: /in asm_outp/, stop: /port \$FE \(the ULA\) is written/ },
  ti: { machine: 'ti99-4a', wrote: { 'Tone 1': ['$0FE', /^440 Hz \(A4\), 20 dB/], R3: ['$0E', /\$0380/], R4: ['$01', /\$0800/] }, slides: 'R7', stop: /VDP register 7 is written/, also: ['$8400', /8400|sound/], set: ['r1', '$1234'], bad: ['r1', '$12345'] },
};

module.exports = async function chipsFour(api, step, which) {
  const S = SPEC[which], m = S.machine;
  await step(`chips: ${m}`, async () => {
    const kit = api.kitOf(m), t = api.targetOf(m), log = [], ac = new AbortController();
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
      const starts = !!(kit.desc.mcp || {}).type;            // the QL waits at its prompt
      let there = false;
      for (let i = 0; i < 90 && !there; i++) {
        if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
        const scr = await ask({ cmd: 'screen' }, 'screen').catch(() => null);
        if (scr && !scr.error) {
          there = /CHIPS READY/i.test(scr.text || '') || (!scr.text && /program is at/.test((await ask({ cmd: 'watch' }, 'watch')).names));
          if (!there && starts && i % 10 === 8) await insp.handle({ cmd: 'runprogram' });
        }
        await sleep(1000);
      }
      assert.ok(there, `the program did not start: ${JSON.stringify(insp.posted).slice(0, 400)}`);
      const all = (c) => c.chips.flatMap((x) => x.registers);
      const reg = (c, name) => all(c).find((r) => r.name === name);

      // while it runs: every value as it was written, and the machine goes on
      let c = await ask({ cmd: 'chips' }, 'chips');
      assert.ok(!c.error && /^The machine runs/.test(c.text), c.text);
      for (const [n, [value, means]] of Object.entries(S.wrote)) {
        const r = reg(c, n);
        assert.ok(r, `no ${n}`);
        assert.strictEqual(r.value, value, `${n}: ${r.means}`);
        assert.match(r.means, means, n);
        log.push(`${n} ${r.address} ${r.value}: ${r.means}`);
      }
      const seen = new Set(), fixed = Object.keys(S.wrote);
      for (let i = 0; i < 12; i++) {
        await sleep(230);
        c = await ask({ cmd: 'chips' }, 'chips');
        seen.add(reg(c, S.slides).value);
        assert.deepStrictEqual(fixed.filter((n) => reg(c, n).changed).map((n) => `${n} ${reg(c, n).value}`), [], 'values that stay are marked as new');
      }
      assert.ok(seen.size > 1, `${S.slides} does not change: the machine stands still`);
      log.push(`${all(c).length} rows; ${S.slides} had ${seen.size} values in 12 looks`);

      // Who writes? (the PC's kit has no disassembler: no code, no Go here, but pc takes a name)
      const dis = insp.tools.some((x) => (x.name || x) === 'disassemble');
      const f = reg(c, S.slides);
      await insp.handle({ cmd: 'pause' });
      const stop = async (where, says) => {
        const added = await ask({ cmd: 'bpadd', addr: `write:${where}` }, 'out');
        assert.ok(!added.error, added.text);
        insp.posted.length = 0;
        await insp.handle({ cmd: 'continue' });
        for (let i = 0; i < 80 && !(last('chips') && (last('dis') || !dis)); i++) await sleep(100);
        assert.ok(last('where') && last('chips'), `no stop: ${JSON.stringify(insp.posted).slice(0, 400)}`);
        const w = last('where').text;
        log.push(w);
        assert.match(w, says);
        assert.match(w, S.by || /in slide/);
        const is = last('chips');
        await insp.handle({ cmd: 'bpclear' });
        return is;
      };
      await stop(f.last ? `${f.address}-${f.last}` : f.address, S.stop);
      if (S.also) await stop(...S.also);

      // registers
      if (S.set) {
        const now = async (name, value) => (await ask({ cmd: 'setreg', name, value }, 'regs')).set.find((r) => r.name === name).value;
        assert.strictEqual(await now(...S.set), S.set[1]);
        if (S.flag) for (const x of ['1', '0']) assert.strictEqual(await now(S.flag, x), x, S.flag);
        if (S.bad) assert.ok((await ask({ cmd: 'setreg', name: S.bad[0], value: S.bad[1] }, 'out')).error, `${S.bad} was taken`);
        // Go here: the function from its start
        let at = 'slide';
        if (dis) {
          const code = await ask({ cmd: 'disasm', addr: 'slide' }, 'dis');
          assert.ok(code.go, 'no Go here');
          at = code.rows[0].address;
        }
        assert.match((await ask({ cmd: 'gohere', addr: at }, 'where')).text, /in slide$/);
        log.push(`${S.set[0]} = ${S.set[1]}; ${last('where').text}`);
      } else assert.ok(!last('dis') || !last('dis').go);
      return log.join('\n');
    } finally {
      const cl = api.state.mcp.get(m);
      if (cl) { await cl.callTool('quit', {}, 5000).catch(() => {}); cl.stop(); api.state.mcp.delete(m); }
      ac.abort();
      await emu;
    }
  });
};
