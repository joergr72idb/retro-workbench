// RWB_INSPECT=help (tools/itest.sh): the (?) page without an emulator, then the listing's explanations against the running
// machine, on the machines with a 6502, a Z80 (RWB_HELP=z80) a 68000 (RWB_HELP=68000) or a TMS9900 (RWB_HELP=ti): the listing, stepped, does what the explanation says about the next address. RWB_HELP=pc: the PC, whose kit has no listing.
'use strict';
const assert = require('assert');
const path = require('path');
const vscode = require('vscode');
const { run: sh } = require('../../src/runner');
const cpu = require('../../src/cpu6502');
const debugtext = require('../../src/debugtext');
const z80 = require('../../src/cpuz80');
const cpuhelp = require('../../src/cpuhelp');
const m68 = require('../../src/cpu68000');
const t99 = require('../../src/cpu9900');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function help(api, step) {
  const cfg = vscode.workspace.getConfiguration('retroWorkbench');
  await cfg.update('libraryFolder', path.join(process.env.RWB_EXTENSIONS, '..', 'library'), vscode.ConfigurationTarget.Global);
  const two = process.env.RWB_HELP === 'z80' ? [['cpc', 628, /^\$4000/], ['zx-spectrum', 628, /^\$8000/]] : null;
  if (process.env.RWB_HELP === '68000') { for (const m of ['atari-st', 'amiga', 'ql']) await step(`help: ${m}`, () => wide(api, m)); return; }
  if (process.env.RWB_HELP === 'ti') { await step('help: ti99-4a', () => ti(api)); return; }
  if (process.env.RWB_HELP === 'pc') { await step('help: pc', () => pc(api)); return; }
  await Promise.all((two || [['atari-xl', 151, /\$2000|\$2E00/], ['c64', 151, /^\$0801/], ['apple2', 178, /\$2000/]]).map(([m, opcodes, start]) => step(`help: ${m}`, async () => {
    const kit = api.kitOf(m), t = api.targetOf(m), log = [], ac = new AbortController();
    const insp = await api.openInspector(m);
    const last = (kind) => [...insp.posted].reverse().find((x) => x.kind === kind);
    const ask = async (x, kind) => {
      insp.posted.length = 0;
      await insp.handle(x);
      const r = last(kind);
      assert.ok(r, `${x.cmd}: no ${kind}: ${JSON.stringify(insp.posted).slice(0, 300)}`);
      return r;
    };
    // without an emulator
    assert.match(insp.panel.webview.html, /id="helpon"/);
    let h = await ask({ cmd: 'help' }, 'help');
    assert.strictEqual(h.set.reduce((n, x) => n + x.forms.reduce((k, f) => k + (f.all ? f.all.split(', ').length : 1), 0), 0), opcodes);
    if (two) assert.ok(h.ports.length >= 3 && h.restarts.length === 8);
    const mine = h.map.filter((r) => r.yours);
    assert.ok(mine.some((r) => start.test(r.yours)), JSON.stringify(mine.map((r) => r.yours)));
    assert.ok(h.map.every((r) => !r.pc));
    assert.ok([...h.map, ...h.overview].every((r) => r.source.book === (m === 'c64' && /Programmer/.test(r.source.text) ? 'c64' : null)));
    log.push(`the program: ${mine.map((r) => `${r.name} ${r.yours}`).join(', ')}`);
    const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${t.program}'`, kit.dir, { signal: ac.signal });
    try {
      let dis = null, seenText = '';
      for (let i = 0; i < 80 && !dis; i++) {
        if (!insp.tools.length || i % 8 === 7) await insp.handle({ cmd: 'connect' });
        if (m === 'cpc') {                                   // waits at BASIC's prompt; its screen is a picture
          if (!insp.tools.length) { await sleep(500); continue; }
          await sleep(1000);
          const there = await ask({ cmd: 'memory', addr: 'main', length: 8 }, 'memory');
          seenText = there.text;
          if (there.error || !(debugtext.bytes(there.text, 8) || []).some((x) => x)) { if (i > 40) break; if (i % 10 === 3) await insp.handle({ cmd: 'runprogram' }); continue; }
          await sleep(1000);
          insp.posted.length = 0; await insp.handle({ cmd: 'pause' }); dis = last('dis');
          break;
        }
        const scr = await ask({ cmd: 'screen' }, 'screen').catch(() => null);
        seenText = scr ? scr.text : seenText;
        if (scr && !scr.error && /help|hello|press/i.test(scr.text || '')) { insp.posted.length = 0; await insp.handle({ cmd: 'pause' }); dis = last('dis'); }
        if (!dis || dis.error) { dis = null; await sleep(500); }
      }
      assert.ok(dis, `the program did not start: ${seenText}`);
      // every line is explained; 60 steps: the next address is what the explanation allows
      let steps = 0, branches = 0;
      const seen = new Set();
      for (; steps < 60; steps++) {
        assert.ok(dis.rows.every((r) => r.why && r.why.does && r.why.facts), JSON.stringify(dis.rows.find((r) => !r.why)));
        if (two) {
          const now = dis.rows.find((r) => r.pc), own = cpuhelp.lineBytes(now.text);
          const b = own.length ? own : (await ask({ cmd: 'memory', addr: `$${now.addr.toString(16)}`, length: 4 }, 'memory')).text.match(/^\S+\s+((?:[0-9A-F]{2}\s+){4})/i)[1].trim().split(/\s+/).map((x) => parseInt(x, 16));
          const op = z80.decode([...b, 0, 0, 0].slice(0, 4));
          assert.ok(now.why.name.startsWith(op.name) && now.text.toUpperCase().includes(op.name), `${now.text}: ${op.name}`);
          if (own.length) assert.strictEqual(b.length, op.size, now.text);
          seen.add(op.name);
          dis = await ask({ cmd: 'step' }, 'dis');
          const pc = dis.rows.find((r) => r.pc).addr, can = [now.addr + op.size, op.jump === undefined ? -1 : now.addr + op.jump, /^(JP|CALL|RST)$/.test(op.name) ? op.address : -1, op.repeats || op.name === 'HALT' ? now.addr : -1];
          if (op.jump !== undefined) branches++;
          assert.ok(can.includes(pc) || /^RET/.test(op.name) || /^\((HL|IX|IY)\)/.test(op.form) || pc === 0x38, `${now.text} at ${now.addr.toString(16)} went to ${pc.toString(16)}`);     // $38: an interrupt
          continue;
        }
        const now = dis.rows.find((r) => r.pc), b = now.text.match(/^((?:[0-9A-F]{2}\s)+)/i)[1].trim().split(/\s+/).map((x) => parseInt(x, 16));
        const op = cpu.table(kit.desc.cpu).get(b[0]);
        assert.ok(now.text.toUpperCase().includes(op.name), `${now.text}: ${op.name}`);
        assert.strictEqual(b.length, cpu.MODES[op.mode][1], now.text);
        seen.add(op.name);
        dis = await ask({ cmd: 'step' }, 'dis');
        const pc = dis.rows.find((r) => r.pc).addr;
        if (/^(JMP|JSR|RTS|RTI|BRK)$/.test(op.name)) continue;
        const next = now.addr + b.length, to = op.mode === 'rel' ? next + (b[1] < 128 ? b[1] : b[1] - 256) : next;
        if (op.mode === 'rel') branches++;
        assert.ok(pc === next || pc === to || pc >= 0xC000 || now.addr >= 0xC000, `${now.text} at ${now.addr.toString(16)} went to ${pc.toString(16)}`);   // or an interrupt
      }
      log.push(`${steps} steps, ${branches} branches: ${[...seen].sort().join(' ')}`);
      const w = dis.rows.find((r) => r.why.where) || dis.rows[0];
      log.push(`${w.text.trim()}: ${w.why.does} | ${w.why.facts} | ${w.why.where}`);
      h = await ask({ cmd: 'help' }, 'help');
      const here = h.map.filter((r) => r.pc);
      assert.strictEqual(here.length, 1);
      log.push(`the program counter is in: ${here[0].name} ${here[0].pc}`);
      if (two) {                                             // the program's own code: every line is explained
        const own = await ask({ cmd: 'disasm', addr: 'main' }, 'dis');
        assert.ok(own.rows && own.rows.length > 10 && own.rows.every((r) => r.why && r.why.does), JSON.stringify(own).slice(0, 400));
        log.push(own.rows.slice(0, 6).map((r) => `${r.text.trim()} -> ${r.why.name}: ${r.why.does}`).join('\n'));
      }
      await insp.handle({ cmd: 'continue' });
    } finally { ac.abort(); await emu; insp.panel.dispose(); }
    return log.join('\n');
  })));
};

/** The machines with a 68000: the program's place is found in the running machine, its bytes are read from the memory. */
async function wide(api, m) {
  const kit = api.kitOf(m), t = api.targetOf(m), log = [], ac = new AbortController(), cpu = kit.desc.cpu;
  const insp = await api.openInspector(m);
  const last = (kind) => [...insp.posted].reverse().find((x) => x.kind === kind);
  const ask = async (x, kind) => {
    insp.posted.length = 0;
    await insp.handle(x);
    const r = last(kind);
    assert.ok(r, `${x.cmd}: no ${kind}: ${JSON.stringify(insp.posted).slice(0, 300)}`);
    return r;
  };
  const bytes = async (a, n) => debugtext.bytes((await ask({ cmd: 'memory', addr: `$${a.toString(16)}`, length: n }, 'memory')).text, n);
  const long = async (a) => { const b = await bytes(a, 4); return b[0] * 0x1000000 + b[1] * 0x10000 + b[2] * 256 + b[3]; };
  let h = await ask({ cmd: 'help' }, 'help');
  assert.ok(/no fixed place/.test(h.place) && h.map.every((r) => !r.yours && !r.pc), h.place);
  assert.strictEqual(h.set.reduce((n, x) => n + x.forms.reduce((k, f) => k + f.n, 0), 0), 45816);
  assert.strictEqual(h.restarts.length, { 'atari-st': 5, amiga: 0, ql: 5 }[m]);
  const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${t.program}'`, kit.dir, { signal: ac.signal });
  try {
    let mine = [];
    for (let i = 0; i < 90 && !mine.length; i++) {
      if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
      else {
        if (kit.desc.mcp.type && i % 10 === 8) await insp.handle({ cmd: 'runprogram' });
        h = await ask({ cmd: 'help' }, 'help');
        mine = h.map.filter((r) => r.yours);
      }
      await sleep(1000);
    }
    assert.ok(mine.length && !h.place, `the program was not found: ${h.place}`);
    log.push(`the program: ${mine.map((r) => `${r.name} ${r.yours}`).join(', ')}`);
    // its own code from main on
    const own = await ask({ cmd: 'disasm', addr: 'main' }, 'dis');
    assert.ok(own.rows.length > 10 && own.rows.every((r) => r.why && r.why.does), JSON.stringify(own.rows.find((r) => !r.why) || own).slice(0, 400));
    log.push(own.rows.slice(0, 6).map((r) => `${r.text.trim()} -> ${r.why.name}: ${r.why.does}`).join('\n'));
    // 60 steps: the next address is what the explanation allows, or an interrupt's or a trap's routine
    // (from rp_print on, which a key starts)
    let dis = null, branches = 0, other = 0;
    const at = own.rows.map((r) => /\$([0-9a-f]+)\S*\s+; rp_print$/i.exec(r.text)).find(Boolean);
    await insp.handle({ cmd: 'pause' });
    await insp.handle({ cmd: 'bpadd', addr: 'rp_print' });
    insp.posted.length = 0;
    await insp.handle({ cmd: 'continue' });
    await insp.handle({ cmd: 'type', text: 'a' });
    for (let i = 0; i < 40 && !dis; i++) { await sleep(500); dis = insp.stopped ? last('dis') : null; }
    assert.ok(dis && dis.rows, `rp_print: ${JSON.stringify(insp.posted).slice(0, 300)}`);
    if (at) assert.ok(dis.rows.some((r) => r.pc && r.addr === parseInt(at[1], 16)), JSON.stringify(dis.rows.find((r) => r.pc)));
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      const now = dis.rows.find((r) => r.pc);
      assert.ok(now.why && now.why.does, JSON.stringify(now));
      const op = m68.decode(await bytes(now.addr, 10), now.addr, cpu);
      seen.add(op.name);
      dis = await ask({ cmd: 'step' }, 'dis');
      const pc = dis.rows.find((r) => r.pc).addr, to = /\$([0-9A-F]+)$/.exec(op.form), can = [now.addr + op.size, op.target ? parseInt(to[1], 16) : -1, op.name === 'STOP' ? now.addr : -1];
      if (op.target) branches++;
      if (can.includes(pc) || /^(RT[SER]|JMP|JSR)$/.test(op.name)) continue;
      if (m === 'ql' && now.addr >= 0x1C000 && now.addr < 0x20000) { other++; continue; }        // sQLux's own drivers there: line A calls the emulator
      other++;
      const vectors = [];
      for (const a of [...Array(48).keys()].map((n) => n * 4).concat([...Array(16).keys()].map((n) => 0x100 + n * 4))) vectors.push(await long(a) % 0x1000000);
      assert.ok(vectors.includes(pc), `${now.text} at ${now.addr.toString(16)} went to ${pc.toString(16)}`);
    }
    log.push(`60 steps, ${branches} branches, ${other} exceptions: ${[...seen].sort().join(' ')}`);
    h = await ask({ cmd: 'help' }, 'help');
    const here = h.map.filter((r) => r.pc);
    assert.strictEqual(here.length, 1);
    log.push(`the program counter is in: ${here[0].name} ${here[0].pc}`);
    const w = dis.rows.find((r) => r.why && r.why.where) || dis.rows[0];
    log.push(`${w.text.trim()}: ${w.why.does} | ${w.why.facts} | ${w.why.where}`);
    await insp.handle({ cmd: 'continue' });
  } finally { ac.abort(); await emu; insp.panel.dispose(); }
  return log.join('\n');
}

/** The TI-99/4A: 200 steps from rp_print on, through its slow and its fast memory; the next address is what the explanation allows, or the interrupt's. */
async function ti(api) {
  const kit = api.kitOf('ti99-4a'), t = api.targetOf('ti99-4a'), log = [], ac = new AbortController();
  const insp = await api.openInspector('ti99-4a');
  const last = (kind) => [...insp.posted].reverse().find((x) => x.kind === kind);
  const ask = async (x, kind) => {
    insp.posted.length = 0;
    await insp.handle(x);
    const r = last(kind);
    assert.ok(r, `${x.cmd}: no ${kind}: ${JSON.stringify(insp.posted).slice(0, 300)}`);
    return r;
  };
  let h = await ask({ cmd: 'help' }, 'help');
  assert.ok(h.set.length === 70 && h.restarts.length === 4 && h.calls === 'Calls' && h.ports.length === 2 && !h.place);
  const mine = h.map.filter((r) => r.yours);
  if (kit.desc.memory) assert.deepStrictEqual(mine.map((r) => r.yours.slice(0, 5)), ['$2080', '$A000']);
  log.push(`the program: ${mine.map((r) => `${r.name} ${r.yours}`).join(', ') || 'the kit does not describe it'}`);
  const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${t.program}'`, kit.dir, { signal: ac.signal });
  try {
    let own = { rows: [] };                                     // the console's own title screen says "press" too: until the program is in the memory
    for (let i = 0; i < 90 && !own.rows.some((r) => /; rp_/.test(r.text)); i++) {
      if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
      else { const r = await ask({ cmd: 'disasm', addr: 'main' }, 'dis').catch(() => null); if (r && r.rows) own = r; }
      await sleep(500);
    }
    await sleep(3000);
    assert.ok(own.rows.length > 10 && own.rows.some((r) => /; rp_/.test(r.text)) && own.rows.every((r) => r.why && r.why.does), JSON.stringify(own.rows.find((r) => !r.why) || own).slice(0, 400));
    log.push(own.rows.slice(0, 8).map((r) => `${r.text.trim()} -> ${r.why.name}: ${r.why.does}${r.why.where ? ` | ${r.why.where}` : ''}${r.disarm ? ` [${r.disarm}]` : ''}`).join('\n'));
    await insp.handle({ cmd: 'pause' });
    await insp.handle({ cmd: 'bpadd', addr: 'rp_print' });
    insp.posted.length = 0;
    await insp.handle({ cmd: 'continue' });
    await insp.handle({ cmd: 'type', text: 'a' });
    let dis = null, branches = 0, other = 0;
    for (let i = 0; i < 40 && !dis; i++) { await sleep(500); dis = insp.stopped ? last('dis') : null; }
    assert.ok(dis && dis.rows, `rp_print: ${JSON.stringify(insp.posted).slice(0, 300)}`);
    const seen = new Set(), cl = api.state.mcp.get('ti99-4a');
    const vector = debugtext.bytes((await ask({ cmd: 'memory', addr: '$0004', length: 4 }, 'memory')).text, 4), irq = vector[2] * 256 + vector[3];
    for (let i = 0; i < 200; i++) {
      const now = dis.rows.find((r) => r.pc), b = cpuhelp.lineBytes(now.text), op = t99.decode([...b, 0, 0, 0, 0], now.addr);
      assert.ok(now.why && now.why.name.startsWith(op.name), JSON.stringify(now));
      assert.strictEqual(b.length, op.size, now.text);
      seen.add(op.name);
      dis = await ask({ cmd: 'step' }, 'dis');
      const pc = dis.rows.find((r) => r.pc).addr, can = [now.addr + op.size, op.jump === undefined ? -1 : now.addr + op.jump];
      if (op.jump !== undefined) branches++;
      if (can.includes(pc) || /^(B|BL|BLWP|RTWP|X|XOP)$/.test(op.name)) continue;
      assert.strictEqual(pc, irq, `${now.text} at ${now.addr.toString(16)} went to ${pc.toString(16)}`);
      other++;
    }
    assert.ok(cl && seen.size > 12);
    log.push(`200 steps, ${branches} branches, ${other} interrupts: ${[...seen].sort().join(' ')}`);
    h = await ask({ cmd: 'help' }, 'help');
    const here = h.map.filter((r) => r.pc);
    assert.strictEqual(here.length, 1);
    log.push(`the program counter is in: ${here[0].name} ${here[0].pc}`);
    await insp.handle({ cmd: 'continue' });
  } finally { ac.abort(); await emu; insp.panel.dispose(); }
  return log.join('\n');
}

/** The PC: no listing, so only the page: the program's place, checked with the bytes there, and the program counter; the map's Look. */
async function pc(api) {
  const kit = api.kitOf('pc'), t = api.targetOf('pc'), log = [], ac = new AbortController();
  const insp = await api.openInspector('pc');
  const ask = async (x, kind) => {
    insp.posted.length = 0;
    await insp.handle(x);
    const r = [...insp.posted].reverse().find((y) => y.kind === kind);
    assert.ok(r, `${x.cmd}: no ${kind}: ${JSON.stringify(insp.posted).slice(0, 300)}`);
    return r;
  };
  assert.match(insp.panel.webview.html, /Instructions of the 8086 and 80286/);
  let h = await ask({ cmd: 'help' }, 'help');
  assert.ok(/no fixed place/.test(h.place) && h.map.every((r) => !r.yours && !r.pc), h.place);
  assert.ok(h.set.length > 100 && h.ports.length > 10 && h.restarts.length > 10 && h.calls === 'Interrupts');
  const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${t.program}'`, kit.dir, { signal: ac.signal });
  try {
    let mine = [];
    for (let i = 0; i < 120 && !mine.length; i++) {
      if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
      else { h = await ask({ cmd: 'help' }, 'help'); mine = h.map.filter((r) => r.yours); }
      await sleep(1000);
    }
    assert.ok(mine.length === 1 && !h.place, `the program was not found: ${h.place}`);
    log.push(`the program: ${mine[0].name} ${mine[0].yours}`);
    // the prefix lies in front of it: INT 20h, and the memory block's owner is the prefix itself
    const [from, to] = mine[0].yours.split('-').map((x) => parseInt(x.slice(1), 16));
    const psp = debugtext.bytes((await ask({ cmd: 'memory', addr: `$${(from - 0x100).toString(16)}`, length: 2 }, 'memory')).text, 2);
    assert.deepStrictEqual([...psp], [0xCD, 0x20]);
    const mcb = debugtext.bytes((await ask({ cmd: 'memory', addr: `$${(from - 0x110).toString(16)}`, length: 5 }, 'memory')).text, 5);
    assert.strictEqual((mcb[1] + 256 * mcb[2]) * 16, from - 0x100);
    assert.ok(from - 0x100 + (mcb[3] + 256 * mcb[4]) * 16 > to, 'larger than its memory block');
    const main = await ask({ cmd: 'memory', addr: 'main', length: 8 }, 'memory');
    const at = parseInt(/(?:0x|\$)?([0-9A-F]{4,6})/i.exec(main.text)[1], 16);
    assert.ok(at >= from && at <= to, main.text);
    const look = await ask({ cmd: 'memory', addr: h.map.find((r) => r.name === 'CGA picture').from, length: 16 }, 'memory');       // the map's Look
    assert.ok(!look.error && debugtext.bytes(look.text, 16), look.text);
    await insp.handle({ cmd: 'pause' });
    h = await ask({ cmd: 'help' }, 'help');
    const here = h.map.filter((r) => r.pc);
    assert.strictEqual(here.length, 1);
    log.push(`the program counter is in: ${here[0].name} ${here[0].pc}`);
    await insp.handle({ cmd: 'continue' });
  } finally { ac.abort(); await emu; insp.panel.dispose(); }
  return log.join('\n');
}
