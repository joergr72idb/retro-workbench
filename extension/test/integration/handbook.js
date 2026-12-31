// docs/HANDBOOK.md, done as it says (TOUR_ONLY=handbook tools/tour.sh OUT_DIR, about five minutes; TOUR_ONLY=server: New project with a server): the programs and the project file entries are taken
// from the handbook itself, so they work as printed there. Takes the three pictures handbook-*.png.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vscode = require('vscode');
const { run: sh } = require('../../src/runner');
const { energyOf, find } = require('./game');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BOOK = fs.readFileSync(path.join(__dirname, '../../../docs/HANDBOOK.md'), 'utf8');
/** The handbook's code block of that language with this text in it. */
const block = (lang, has) => {
  const b = [...BOOK.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].find((m) => m[1] === lang && m[2].includes(has));
  assert.ok(b, `the handbook has no ${lang} block with ${has}`);
  return b[2];
};

module.exports = async function handbook(api, step, snap, cmd, clean) {
  const s = api.state;
  let root;
  const write = (file, text) => fs.writeFileSync(path.join(root, file), text);
  const change = async (fn) => {
    const f = path.join(root, 'retroworkbench.json'), d = JSON.parse(fs.readFileSync(f, 'utf8'));
    fn(d);
    fs.writeFileSync(f, JSON.stringify(d, null, 2));
    await api.refresh();
    assert.deepStrictEqual(s.project.problems, []);
  };
  const text = (m) => fs.readFileSync(path.join(api.shotStore(), 'shots', m, 'shot.txt'), 'utf8');

  /** The command New project as a user runs it, through its three lists. */
  const create = async (machines, server) => {
    await cmd('workbench.view.extension.retroWorkbench');
    await sleep(2500);
    const made = cmd('retroWorkbench.newProject');
    await sleep(6000);
    let open = true, seen = '';
    made.then(() => { open = false; });
    await cmd('quickInput.accept');                    // in this folder
    await sleep(2000);
    seen += ` machines:${open}`;
    const order = s.found.kits.map((k) => k.desc.machine);
    await cmd('quickInput.first');
    let at = 0;
    for (const i of machines.map((m) => order.indexOf(m)).sort((a, b) => a - b)) {
      for (; at < i; at++) await cmd('quickInput.next');
      await cmd('quickInput.toggleCheckbox');
      await sleep(400);
    }
    await sleep(1500);
    seen += ` ticked:${open}`;
    await cmd('quickInput.accept');
    await sleep(2000);
    seen += ` server:${open}`;
    for (let i = 0; i < server; i++) await cmd('quickInput.next');
    await cmd('quickInput.accept');                    // with a server? 0 = No, then the list's order
    const r = await made;
    assert.ok(r && r.results.length === machines.length && r.results.every((x) => x.ok), `${JSON.stringify(r && r.results)}; the lists were open:${seen} (a click elsewhere closes them)`);
  };

  if (process.env.RWB_TOUR === 'server') {
    await step('chapter 5: New project with the high score list', async () => {
      await create(['c64'], 1);
      assert.ok(s.project.server && fs.existsSync(path.join(s.project.root, 'server/highscore.py')), 'no server');
      const v = await api.shotAll();
      assert.ok(v.length === 1 && v[0].ok && v[0].tests > 0, JSON.stringify(v));
      return JSON.stringify(v);
    });
    return;
  }

  await step('chapter 2: New project for the C64 and the Atari ST', async () => {
    await create(['c64', 'atari-st'], 0);
    root = s.project.root;
    const v = await api.shotAll();
    assert.ok(v.length === 2 && v.every((x) => x.ok), JSON.stringify(v));
    return JSON.stringify(v);
  });
  if (!root) return;

  await step('chapter 3: the test passes on the Atari ST and fails on the C64', async () => {
    write('core/main.c', block('c', 'static int score'));
    await change((d) => { d.tests = JSON.parse(`{${block('json', 'adds up the score')}}`).tests; });
    const v = await api.shotAll();
    const of = (m) => v.find((x) => x.machine === m);
    assert.ok(of('atari-st').ok && !of('c64').ok && /adds up the score/.test(of('c64').stage), JSON.stringify(v));
    await cmd('workbench.action.closeAllEditors');
    await cmd('retroWorkbench.showShots');
    await sleep(4000);
    await clean();
    await snap('handbook-test', '860x718+352+30');
    return JSON.stringify(v);
  });

  const emulator = async (m, program, fn) => {
    const kit = api.kitOf(m), ac = new AbortController();
    const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${program}'`, kit.dir, { signal: ac.signal });
    try { return await fn(); } finally {
      const c = s.mcp.get(m);
      if (c) { await c.callTool('quit', {}, 5000).catch(() => {}); c.stop(); s.mcp.delete(m); }
      ac.abort();
      await emu;
    }
  };
  const talk = (insp) => {
    const last = (kind) => [...insp.posted].reverse().find((x) => x.kind === kind);
    const ask = async (x, kind) => {
      insp.posted.length = 0;
      await insp.handle(x);
      const r = last(kind);
      assert.ok(r, `${x.cmd}: no ${kind}: ${JSON.stringify(insp.posted).slice(0, 300)}`);
      return r;
    };
    return { last, ask };
  };

  await step('chapter 4: the inspector, level by level', async () => {
    const line = block('c', 'static int score').split('\n').findIndex((l) => l.includes('score += level')) + 1;
    assert.ok(BOOK.includes(`type \`main.c:${line}\``), `the breakpoint is main.c:${line}`);
    return emulator('c64', api.targetOf('c64').program, async () => {
      await cmd('workbench.action.closeAllEditors');
      const insp = await api.openInspector('c64'), { last, ask } = talk(insp), log = [];
      insp.watch.length = 0;
      let up = false;
      for (let i = 0; i < 40 && !up; i++) {
        if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
        const scr = await ask({ cmd: 'screen' }, 'screen').catch(() => null);
        up = !!scr && /PRESS A KEY/i.test(scr.text || '');
        await sleep(1000);
      }
      assert.ok(up, 'the program did not start');
      await ask({ cmd: 'watchadd', expr: 'score', size: 'int' }, 'watch');
      assert.ok(!(await ask({ cmd: 'bpadd', addr: `main.c:${line}` }, 'out')).error);
      for (let level = 1, sum = 0; level <= 5; level++) {
        insp.posted.length = 0;
        await insp.handle({ cmd: 'type', text: '1' });
        let hit;
        for (let i = 0; i < 40 && !hit; i++) { await sleep(250); hit = insp.posted.find((x) => x.kind === 'where' && /^breakpoint/.test(x.text)); }
        assert.ok(hit && hit.line.name === `main.c:${line}`, `level ${level}: ${JSON.stringify(hit || insp.posted).slice(0, 400)}`);
        await sleep(700);
        await ask({ cmd: 'nextline' }, 'where');
        for (let i = 0; i < 20 && !last('watch'); i++) await sleep(200);
        sum += level * 2500;
        const w = await ask({ cmd: 'watch' }, 'watch');
        log.push(`level ${level}: ${w.rows[0].hex} ${w.rows[0].dec}`);
        assert.strictEqual(parseInt(w.rows[0].dec, 10), sum, log.join('\n'));
        if (level === 5) {
          assert.ok(BOOK.includes(`Watch shows \`${w.rows[0].hex}\``), w.rows[0].hex);
          await ask({ cmd: 'screen' }, 'screen');
          await insp.handle({ cmd: 'source' });
          await sleep(1500);
          await clean();
          await snap('handbook-inspector', '1810x960+352+30');
        }
        await insp.handle({ cmd: 'continue' });
        await sleep(500);
      }
      const scr = await ask({ cmd: 'screen' }, 'screen');
      assert.match(scr.text, /SCORE -28036/i);
      insp.panel.dispose();
      return log.join('\n');
    });
  });

  await step('chapter 4: write:score, and the fix', async () => {
    const [score, print] = block('c', 'static unsigned int score').split('\n').filter(Boolean);
    const fixed = block('c', 'static int score').replace('static int score;', score).replace('static void print_number(int n)', print).replace(/^ *if \(n < 0\).*\n/m, '');
    assert.strictEqual(fixed.split('\n').length, block('c', 'static int score').split('\n').length - 1);
    write('core/main.c', fixed);
    const v = await api.shotAll();
    assert.ok(v.length === 2 && v.every((x) => x.ok && x.tests === 1), JSON.stringify(v));
    assert.ok(await api.keepGood('c64', true) && await api.keepGood('atari-st', true));
    return JSON.stringify(v);
  });

  await step('chapter 4: a breakpoint on write:score', () => emulator('c64', api.targetOf('c64').program, async () => {
    const insp = await api.openInspector('c64'), { ask } = talk(insp);
    let up = false;
    for (let i = 0; i < 40 && !up; i++) {
      if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
      up = /PRESS A KEY/i.test((await ask({ cmd: 'screen' }, 'screen').catch(() => ({}))).text || '');
      await sleep(1000);
    }
    const b = await ask({ cmd: 'bpadd', addr: 'write:score' }, 'out');
    assert.ok(!b.error, b.text);
    insp.posted.length = 0;
    await insp.handle({ cmd: 'type', text: '1' });
    let hit;
    for (let i = 0; i < 40 && !hit; i++) { await sleep(250); hit = insp.posted.find((x) => x.kind === 'where' && /^breakpoint/.test(x.text)); }
    assert.ok(hit, JSON.stringify(insp.posted).slice(0, 400));
    insp.panel.dispose();
    return hit.text;
  }));

  await step('chapter 5: a text from the web server', async () => {
    fs.mkdirSync(path.join(root, 'server'));
    write('server/HELLO.TXT', 'HELLO OVER THE NETWORK\n');
    write('core/main.c', block('c', 'rp_net_get'));
    await change((d) => { d.server = JSON.parse(`{${block('json', 'http.server')}}`).server; d.tests = []; d.shot.ms = 15000; });
    const v = await api.verify(['c64']);
    assert.ok(v[0].ok, JSON.stringify(v));
    assert.match(text('c64'), /HELLO OVER THE NETWORK/i);
    return text('c64').split('\n').filter((l) => l.trim()).join(' | ');
  });

  await step('chapter 7: the Investigator on a finished program', async () => {
    const kit = api.kitOf('c64');
    const cc = await sh(`CC65_HOME=opt/cc65/share/cc65 opt/cc65/bin/cl65 -t c64 -O -o '${root}/game.prg' -Wl -m,/dev/null '${root}/game.c'`, (fs.copyFileSync(path.join(__dirname, 'investigate_game.c'), path.join(root, 'game.c')), kit.dir));
    assert.strictEqual(cc.code, 0, 'the game was not built');
    write('retroworkbench.json', block('json', 'Old game'));
    await api.refresh();
    assert.deepStrictEqual(s.project.problems, []);
    return emulator('c64', api.targetOf('c64').program, async () => {
      await cmd('workbench.action.closeAllEditors');
      const insp = await api.openInvestigator('c64'), { last, ask } = talk(insp), log = [];
      insp.watch.length = 0;
      const energy = energyOf(api, 'c64', ask);
      let e = NaN;
      for (let i = 0; i < 60 && !(e > 0); i++) {
        if (!insp.tools.length) await insp.handle({ cmd: 'connect' });
        e = await energy().catch(() => NaN);
        await sleep(500);
      }
      assert.ok(e > 0, 'the game did not start');
      const { hits } = await find({ insp, ask, energy, size: 1, log });
      let where;
      for (const h of hits.rows) {
        const c = await ask({ cmd: 'change', addr: h.address, bytes: '=77', size: 1 }, 'changes');
        await insp.handle({ cmd: 'continue' });
        await sleep(400);
        e = await energy();
        if (e === 77 || e === 76) { where = h.address; break; }
        await insp.handle({ cmd: 'pause' });
        await ask({ cmd: 'undo', id: c.rows[0].id }, 'changes');
      }
      assert.ok(where, log.join('\n'));
      insp.posted.length = 0;
      await insp.handle({ cmd: 'bpadd', addr: `write:${where}` });
      let w;
      for (let i = 0; i < 60 && !w; i++) { await sleep(200); w = insp.posted.find((x) => x.kind === 'where' && /^breakpoint/.test(x.text)); }
      assert.ok(w, 'nobody writes there');
      for (let i = 0; i < 20 && !last('dis'); i++) await sleep(100);
      const by = /by the instruction at (\$[0-9A-F]{4,6})\b/.exec(w.text)[1];
      await insp.handle({ cmd: 'bpclear' });
      const c = await ask({ cmd: 'disarm', addr: by }, 'changes');
      log.push(w.text, JSON.stringify(c.rows.map((r) => [r.address, r.old, r.now])));
      await insp.handle({ cmd: 'disasmpc' });
      await insp.handle({ cmd: 'screen' });
      insp.panel.webview.postMessage({ kind: 'goto', id: 'investigator' });
      await sleep(1500);
      await clean();
      await snap('handbook-investigator', '560x238+380+372');
      await insp.handle({ cmd: 'continue' });
      await sleep(600);
      const a = await energy();
      await sleep(4500);
      assert.strictEqual(await energy(), a, 'nothing is lost any more');
      insp.panel.dispose();
      return log.join('\n');
    });
  });
};
