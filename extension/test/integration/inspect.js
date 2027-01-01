// RWB_INSPECT=1 with RWB_PROJECT: the inspector on every machine of the project, three hidden
// emulators at a time. The project's core/main.c must be inspect_core.c from this folder (the
// variables score and lives, the function tick).
'use strict';
const assert = require('assert');
const debugtext = require('../../src/debugtext');
const fs = require('fs');
const path = require('path');
const { run: sh } = require('../../src/runner');
const { capabilities } = require('../../src/inspector');

// the lines of the test program: its function, and a line in it
const CORE = fs.readFileSync(path.join(__dirname, 'inspect_core.c'), 'utf8').split('\n');
const TICK = CORE.findIndex((l) => /^void tick\(.*\)$/.test(l)) + 1, ADD = CORE.findIndex((l) => /score \+= step;/.test(l)) + 1;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function one(api, m) {
  const kit = api.kitOf(m), t = api.targetOf(m), log = [];
  const b = await api.build(m);
  assert.strictEqual(b.code, 0, 'build');
  const ac = new AbortController();
  const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${t.program}'`, kit.dir, { signal: ac.signal });
  let insp;
  try {
    insp = await api.openInspector(m);
    insp.watch.length = 0;
    const last = (kind) => [...insp.posted].reverse().find((x) => x.kind === kind);
    const ask = async (x, kind) => {
      insp.posted.length = 0;
      await insp.handle(x);
      const r = last(kind);
      assert.ok(r, `${x.cmd}: no ${kind}: ${JSON.stringify(insp.posted).slice(0, 300)}`);
      return r;
    };
    const starts = !!(kit.desc.mcp || {}).type;           // QL and CPC wait at their prompt
    let up = false;
    for (let i = 0; i < 90 && !up; i++) {       // the emulator, then the program (Amiga, PC and QL boot first)
      if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
      const scr = await ask({ cmd: 'screen' }, 'screen').catch(() => null);
      if (scr && !scr.error) {
        up = /INSPECT ME/i.test(scr.text || '') || (!scr.text && /program is at/.test((await ask({ cmd: 'watch' }, 'watch')).names));
        if (!up && starts && i % 10 === 8) await insp.handle({ cmd: 'runprogram' });
        if (m === 'cpc' && i > 14) up = true;      // fixed addresses and no text screen: nothing says that it runs
      }
      await sleep(1000);
    }
    assert.ok(up, `the program did not start: ${JSON.stringify(insp.posted).slice(0, 300)}`);
    const caps = capabilities(insp.tools);
    let w = await ask({ cmd: 'watchadd', expr: 'score', size: 'int' }, 'watch');
    const named = true;                       // on every machine
    assert.ok(!w.rows[0].error, `${w.rows[0].error}: ${w.names}`);
    log.push(w.names);
    if (named) {
      w = await ask({ cmd: 'watchadd', expr: 'lives', size: 1 }, 'watch');
      await sleep(300);
      w = await ask({ cmd: 'watch' }, 'watch');
      assert.ok(w.rows[0].changed, `score did not change: ${JSON.stringify(w.rows)}`);
      log.push(w.rows.map((r) => `${r.expr} ${r.address} ${r.hex} = ${r.dec}${r.error ? ` (${r.error})` : ''}`).join(', '));
    }
    const where = await ask({ cmd: 'pause' }, 'where');
    log.push(`${where.text}${where.source ? ` [${where.source}]` : ''}`, last('regs').text.split('\n')[0]);
    assert.ok(!last('regs').error, last('regs').text);
    assert.match(where.text, /at \$[0-9A-F]{4}/);
    if (caps.disassemble) {
      const d = last('dis');
      assert.ok(d && !d.error && d.rows.some((r) => r.pc), `no line at the program counter: ${JSON.stringify(d).slice(0, 400)}`);
      log.push(...d.rows.filter((r) => r.pc).map((r) => `> ${r.address} ${r.text}`));
    }
    {
      // paused is paused: many questions, always the same program counter (the QL moved on now and then, until its kit v1.11)
      const cl = api.state.mcp.get(m), pcs = new Set();
      for (let i = 0; i < 30; i++) pcs.add(debugtext.pcOf((await cl.callTool(caps.registers, {}, 5000)).content[0].text));
      assert.ok(pcs.size === 1 && !pcs.has(null), `the paused machine moved: ${[...pcs]}`);
    }
    if (caps.setRegister) {
      // one register to another value and back; the program counter stays
      const set = last('regs').set, one = set.find((r) => /^(a|d3|bx|r5)$/i.test(r.name)), pc = set.find((r) => /^pc$/i.test(r.name)).value;
      const now = (n) => last('regs').set.find((r) => r.name.toLowerCase() === n.toLowerCase()).value;
      const other = parseInt(one.value.slice(1), 16) === 0x5A ? 0x33 : 0x5A;
      await ask({ cmd: 'setreg', name: one.name, value: String(other) }, 'regs');
      assert.strictEqual(parseInt(now(one.name).slice(1), 16), other, `${one.name}: ${JSON.stringify(insp.posted).slice(0, 300)}`);
      await ask({ cmd: 'setreg', name: one.name, value: one.value }, 'regs');
      assert.deepStrictEqual([now(one.name), now('pc')], [one.value, pc]);
      log.push(`register ${one.name}: ${one.value} -> ${other} and back; can be set: ${set.map((r) => r.name).join(' ')}`);
    }
    for (const c of ['step', 'over'].filter((x) => caps[x])) log.push(`${c}: ${(await ask({ cmd: c }, 'where')).text}`);
    if (named && caps.breakpoint && caps.breakpoint.add) {
      const bp = await ask({ cmd: 'bpadd', addr: 'tick' }, 'out');
      assert.ok(!bp.error, bp.text);
      const found = () => insp.posted.find((x) => x.kind === 'where' && /^breakpoint/.test(x.text));
      await sleep(1500);
      assert.ok(!found() && !insp.waiting, 'added while stopped: that is no hit');
      await insp.handle({ cmd: 'continue' });
      let hit;
      for (let i = 0; i < 40 && !hit; i++) { await sleep(250); hit = found(); }
      assert.ok(hit && /in tick$/.test(hit.text), `breakpoint on tick: ${hit ? hit.text : JSON.stringify(insp.posted).slice(0, 400)}`);
      for (let i = 0; i < 20 && !(last('watch') && (last('dis') || !caps.disassemble)); i++) await sleep(200);
      log.push(`${hit.text} [${hit.source}]`, ...(last('dis')?.rows || []).slice(0, 5).map((r) => `${r.label ? `${r.label}: ` : ''}${r.pc ? '>' : ' '} ${r.address} ${r.text}`));
      assert.match(hit.source || '', /^tick in main\.c, line \d+$/);
      const at = Number((/^main\.c:(\d+)$/.exec((hit.line || {}).name) || [])[1]);
      assert.ok(at >= TICK && at <= ADD, `tick begins at line ${TICK} to ${ADD}, not ${JSON.stringify(hit.line)}`);
      assert.strictEqual(hit.line.code, CORE[at - 1].trim());
      if (caps.disassemble) assert.ok((last('dis')?.rows || []).some((r) => r.source === `main.c:${ADD}  score += step;`), `no C lines in the code view: ${JSON.stringify(last('dis')).slice(0, 600)}`);
      if (caps.out) { const o = await ask({ cmd: 'out' }, 'where'); log.push(`out: ${o.text}`); assert.match(o.text, /in main \+/); }
      await insp.handle({ cmd: 'bpclear' });
      // added while the program runs: the stop is noticed without another Continue
      await insp.handle({ cmd: 'continue' });
      await sleep(1500);
      assert.ok(!(await ask({ cmd: 'bpadd', addr: 'tick' }, 'out')).error, 'breakpoint while running');
      hit = null;
      for (let i = 0; i < 40 && !hit; i++) { await sleep(250); hit = found(); }
      assert.ok(hit && /in tick$/.test(hit.text), `added while running: ${hit ? hit.text : 'the stop was not noticed'}`);
      log.push(`added while running: ${hit.text}`);
      await insp.handle({ cmd: 'bpclear' });
      // a breakpoint on a C line
      const lbp = await ask({ cmd: 'bpadd', addr: `main.c:${ADD}` }, 'out');
      assert.ok(!lbp.error, lbp.text);
      insp.posted.length = 0;
      await insp.handle({ cmd: 'continue' });
      hit = null;
      for (let i = 0; i < 40 && !hit; i++) { await sleep(250); hit = found(); }
      // a compiler can spread a line over several places (GCC for the TI): on to the one where it begins
      const begins = (/\$[0-9A-F]{4,}/.exec(lbp.text) || [''])[0];
      for (let n = 0; n < 3 && hit && begins && !hit.text.includes(begins); n++) {
        insp.posted.length = 0;
        await insp.handle({ cmd: 'continue' });
        hit = null;
        for (let i = 0; i < 40 && !hit; i++) { await sleep(250); hit = found(); }
      }
      assert.strictEqual(hit && hit.line && `${hit.line.name} ${hit.line.code}`, `main.c:${ADD} score += step;`, `breakpoint on a line: ${JSON.stringify(hit)}`);
      log.push(`on a line: ${lbp.text.split('\n')[0]}; ${hit.text}, ${hit.line.name}: ${hit.line.code}`);
      await insp.handle({ cmd: 'bpclear' });
      // Next line, from there: line by line through tick, back into main, around its loop
      if (caps.over) {
        const took = [];
        const next = async () => { const t0 = Date.now(), r = await ask({ cmd: 'nextline' }, 'where'); took.push(Date.now() - t0); return r; };
        const way = [], all = [];
        for (let i = 0; i < 9; i++) {
          const r = await next();
          all.push(r.text);
          assert.ok(r.line, `next line: ${JSON.stringify(insp.posted.slice(-3)).slice(0, 500)}\n${all.join('\n')}`);
          assert.match(r.text, /^next line: stopped/);
          const no = Number(/^main\.c:(\d+)$/.exec(r.line.name)[1]);
          assert.strictEqual(r.line.code, CORE[no - 1].trim());
          way.push(no);
        }
        log.push(`next line: ${way.join(' ')} (${Math.min(...took)} to ${Math.max(...took)} ms)`);
        const IF = ADD + 1, WHILE = CORE.findIndex((l) => /while \(rp_key/.test(l)) + 1;
        assert.strictEqual(way[0], IF, `after line ${ADD} comes ${IF}: ${way}`);
        for (const x of [m === 'ql' ? IF : WHILE, WHILE + 1, IF])     // C68 counts the loop's condition to the line before its end
          assert.ok(way.includes(x), `line ${x} is on the way: ${way}`);
        // a breakpoint in a called function stops it there
        await insp.handle({ cmd: 'bpadd', addr: `main.c:${ADD}` });
        let hit2 = null;
        for (let i = 0; i < 12 && !hit2; i++) { const r = await next(); if (/^breakpoint/.test(r.text)) hit2 = r; }
        log.push(`breakpoint on the way: ${hit2 && hit2.text}`);
        assert.ok(hit2 && hit2.line.name === `main.c:${ADD}`, 'the breakpoint in tick was passed');
        await insp.handle({ cmd: 'bpclear' });
      }
    }
    if (!(caps.breakpoint && caps.breakpoint.add)) {        // the Amiga: pause until it is not in the ROM just then
      let p = null, n = 0;
      for (; n < 60 && !(p && p.line); n++) {
        await insp.handle({ cmd: 'continue' });
        await sleep(100 + 37 * (n % 7));
        p = await ask({ cmd: 'pause' }, 'where');
      }
      assert.ok(p.line, `no C line in ${n} pauses, last: ${p.text}`);
      const [, file, line] = /^(\w+\.c):(\d+)$/.exec(p.line.name);
      if (file === 'main.c') assert.strictEqual(p.line.code, CORE[line - 1].trim());
      log.push(`after ${n} pauses: ${p.text}, ${p.line.name}: ${p.line.code}`);
    }
    // stop when a variable is written; then Pause while it stands still must not hold up the next Continue
    if (caps.watchpoint) {
      const wp = await ask({ cmd: 'bpadd', addr: 'write:score' }, 'out');
      assert.ok(!wp.error, wp.text);
      const seen = [];                // each stop has to be a new write, not the same one again
      for (const round of ['first', 'second', 'third']) {
        insp.posted.length = 0;
        await insp.handle({ cmd: 'continue' });
        let hit = null;
        for (let i = 0; i < 40 && !hit; i++) { await sleep(250); hit = insp.posted.find((x) => x.kind === 'where' && /^breakpoint/.test(x.text)); }
        assert.ok(hit && /in tick( \+|$)/.test(hit.text), `write:score, ${round}: ${hit ? hit.text : JSON.stringify(insp.posted).slice(0, 400)}`);
        const v = (await ask({ cmd: 'watch' }, 'watch')).rows.find((x) => x.expr === 'score').hex;
        log.push(`write:score, ${round}: ${hit.text}, score ${v}`);
        assert.ok(!seen.includes(v), `write:score, ${round}: the program has not moved on\n${log.slice(-2).join('\n')}`);
        seen.push(v);
      }
      const rd = await ask({ cmd: 'bpadd', addr: 'read:lives' }, 'out');
      log.push(`read:lives: ${rd.error ? 'refused: ' : ''}${rd.text.split('\n')[0]}`);
      const cl = await ask({ cmd: 'bpclear' }, 'out');
      assert.ok(!cl.error, cl.text);
      await ask({ cmd: 'pause' }, 'where');
      await ask({ cmd: 'pause' }, 'where');
      insp.posted.length = 0;
      await insp.handle({ cmd: 'continue' });
      await sleep(2500);
      const again = insp.posted.find((x) => x.kind === 'where' && /stopped|paused/.test(x.text));
      assert.ok(!again && insp.waiting, `stopped again after bpclear, pause, pause, continue: ${again && again.text}`);
      log.push('bpclear, pause, pause, continue: runs');
      await ask({ cmd: 'pause' }, 'where');
    }
    if (caps.continue) assert.ok(!(await ask({ cmd: 'continue' }, 'out')).error, 'continue');
    return log.join('\n');
  } catch (e) {
    e.stack = `${e.message}\n${log.join('\n')}`;
    throw e;
  } finally {
    if (insp) { insp.waiting = null; insp.panel.dispose(); }
    const c = api.state.mcp.get(m);
    if (c) {
      if ((await c.listTools().catch(() => [])).some((x) => x.name === 'quit')) await c.callTool('quit', {}, 5000).catch(() => {});
      c.stop();
      api.state.mcp.delete(m);
    }
    ac.abort();
    await emu;
  }
}

/** which: '1' = all of them, or a list like c64,cpc */
module.exports = async function inspectAll(api, step, which) {
  const only = which === '1' ? null : which.split(',');
  const queue = api.state.targets.map((t) => t.machine).filter((m) => !only || only.includes(m));
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) { const m = queue.shift(); await step(`inspector: ${m}`, () => one(api, m)); } }));
};

/** RWB_SCREENSHOT with RWB_INSPECT=1: the C64's inspector stopped in tick, the source beside it. */
module.exports.forScreenshot = async (api, step) => {
  let stop = async () => {};
  await step('inspector for the screenshot', async () => {
    const kit = api.kitOf('c64'), t = api.targetOf('c64'), ac = new AbortController();
    const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${t.program}'`, kit.dir, { signal: ac.signal });
    const insp = await api.openInspector('c64');
    insp.watch.length = 0;
    for (let i = 0; i < 40; i++) {
      insp.posted.length = 0;
      await insp.handle({ cmd: 'screen' });
      if (insp.posted.some((x) => /INSPECT ME/i.test(x.text || ''))) break;
      await sleep(1000);
    }
    await insp.handle({ cmd: 'watchadd', expr: 'score', size: 'int' });
    await insp.handle({ cmd: 'watchadd', expr: 'lives', size: 1 });
    await insp.handle({ cmd: 'pause' });
    await insp.handle({ cmd: 'bpadd', addr: `main.c:${ADD}` });
    await insp.handle({ cmd: 'continue' });
    await sleep(4000);
    assert.ok(insp.source, 'not stopped in tick');
    await insp.handle({ cmd: 'source' });
    stop = async () => { insp.waiting = null; api.state.mcp.get('c64')?.stop(); api.state.mcp.delete('c64'); ac.abort(); await emu; };
  });
  return stop;
};
