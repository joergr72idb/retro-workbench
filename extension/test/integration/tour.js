// Runs inside VS Code (tools/tour.sh): opens the screens for the docs' screenshots one by one and
// lets the script capture each. RWB_TOUR = explore (lists commands), restricted, main, handbook or server.
// TOUR_STEPS = a regular expression: only the steps whose name matches (with TOUR_ONLY in tour.sh).
'use strict';
const vscode = require('vscode');
const assert = require('assert');
const fs = require('fs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cmd = (id, ...a) => vscode.commands.executeCommand(id, ...a);

// crop: 'WxH+X+Y' of the window (maximized), for pictures that would be mostly empty
async function snap(name, crop = '') {
  fs.rmSync(process.env.RWB_DONE_FILE, { force: true });
  fs.writeFileSync(process.env.RWB_READY_FILE, `${name} ${crop}`.trim() + "\n");   // a whole line for sh read
  for (let i = 0; i < 120 && !fs.existsSync(process.env.RWB_DONE_FILE); i++) await sleep(250);
  assert.ok(fs.existsSync(process.env.RWB_DONE_FILE), `no capture of ${name} within 30 s`);
  fs.rmSync(process.env.RWB_DONE_FILE, { force: true });
}

async function run() {
  const results = [];
  const step = async (name, fn) => {
    if (process.env.TOUR_STEPS && name !== 'activate' && !new RegExp(process.env.TOUR_STEPS).test(name)) return;
    const t0 = Date.now();
    try { const detail = await fn(); results.push({ name, ok: true, ms: Date.now() - t0, detail }); }
    catch (e) { results.push({ name, ok: false, ms: Date.now() - t0, error: e.stack || String(e) }); }
  };
  const ext = vscode.extensions.getExtension('joergr72idb.retro-workbench');
  let api;
  await step('activate', async () => { api = await ext.activate(); await api.ready; });
  const tour = process.env.RWB_TOUR;
  await sleep(3000);       // the window settles (maximized, layout)

  if (tour === 'explore') {
    await step('commands', async () => (await vscode.commands.getCommands(true)).filter((c) => /quick|Quick/.test(c)).join('\n'));
  }

  if (tour === 'restricted') {
    await step('restricted: the view says why nothing runs', async () => {
      assert.ok(!vscode.workspace.isTrusted, 'the folder is trusted: no Restricted Mode');
      await cmd('workbench.view.extension.retroWorkbench');
      await sleep(1500);
      await snap('restricted', '1300x300+0+0');
    });
  }

  if (tour === 'main' && api) {
    const s = api.state;
    // the output panel shows the kits' full paths: closed before each picture
    const clean = async () => { await cmd('workbench.action.closePanel'); await cmd('notifications.clearAll'); await sleep(500); };

    await step('get started: the walkthrough', async () => {
      await cmd('retroWorkbench.welcome');
      await sleep(3000);
      await snap('get-started', '2493x880+0+0');
      await cmd('workbench.action.closeAllEditors');
      await sleep(1500);
    });

    await step('new project: where, machines, done', async () => {
      assert.strictEqual(s.project, null, 'the tour folder has a project already');
      await cmd('workbench.view.extension.retroWorkbench');
      await sleep(2500);
      const made = cmd('retroWorkbench.newProject');
      await sleep(6000);     // shorter, and the window still showed the frame before (Xwayland)
      await snap('new-project-where', '1600x320+0+0');
      await cmd('quickInput.accept');                  // "In this folder"
      await sleep(1500);
      // four machines, in the kits' order (sorted folder names)
      const order = s.found.kits.map((k) => k.desc.machine);
      const want = ['atari-xl', 'c64', 'cpc', 'zx-spectrum'].filter((m) => order.includes(m));
      await cmd('quickInput.first');
      let at = 0;
      for (const m of want) {
        const i = order.indexOf(m);
        while (at < i) { await cmd('quickInput.next'); at++; }
        await cmd('quickInput.toggleCheckbox');
        await sleep(200);
      }
      await sleep(1000);
      // the window may keep the first pick list's frame: moving the selection away and back draws again
      for (const c of ['previous', 'next', 'previous', 'next']) { await cmd(`quickInput.${c}`); await sleep(700); }
      await sleep(1500);
      await snap('new-project-machines', '1600x320+0+0');
      await cmd('quickInput.accept');
      await sleep(1500);
      await cmd('quickInput.accept');                  // with a server? "No"
      const r = await made;
      assert.ok(r && r.results.every((x) => x.ok), `new project: ${JSON.stringify(r && r.results)}`);
      await sleep(1500);
      await clean();
      await sleep(1000);
      await snap('new-project-done', '1300x680+0+0');
      return r.results.map((x) => `${x.machine}: ${x.text}`).join('\n');
    });

    await step('verify all: the shots panel, the C64\'s FujiNet web UI running', async () => {
      const r = await api.shotAll();
      // the web links: only the C64's FujiNet-PC started (make fujinet), so its card says running
      // and the Atari's "starts with Run"; stopped afterwards only if the tour started it
      const { run: sh } = require('../../src/runner');
      const c64 = api.kitOf('c64');
      await api.pollWeb();
      const wasUp = api.webLinks('c64').some((w) => w.url && w.up);
      if (!wasUp) assert.strictEqual((await sh('make -s fujinet', c64.dir)).code, 0, 'make fujinet');
      try {
        let up = false;
        for (let i = 0; i < 20 && !up; i++) { await api.pollWeb(); up = api.webLinks('c64').some((w) => w.url && w.up); if (!up) await sleep(500); }
        assert.ok(up, 'the C64 FujiNet web UI does not answer');
        await cmd('retroWorkbench.showShots');
        await sleep(4000);
        await clean();
        await snap('verify-all', '2493x960+0+0');
      } finally {
        if (!wasUp) await sh('make -s stop', c64.dir);
      }
      return JSON.stringify(r).slice(0, 300);
    });

    await step('inspector: the C64 program in a hidden emulator', async () => {
      const { run: sh } = require('../../src/runner');
      const kit = api.kitOf('c64');
      const prg = api.targetOf('c64').program;
      const ac = new AbortController();
      const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${prg}'`, kit.dir, { signal: ac.signal });
      try {
        await cmd('workbench.action.closeAllEditors');
        const insp = await api.openInspector('c64');
        const last = (kind) => [...insp.posted].reverse().find((m) => m.kind === kind);
        const ask = async (m, kind) => { await insp.handle(m); return last(kind); };
        // VICE loads the program (LOAD"...",8,1, then READY.); RUN starts it
        const until = async (re, what) => {
          let scr;
          for (let i = 0; i < 40; i++) {
            scr = await ask({ cmd: 'screen' }, 'screen');
            if (scr && !scr.error && re.test(scr.text || '')) return scr;
            await sleep(1000);
          }
          throw new Error(`${what}: ${JSON.stringify(scr)}`);
        };
        // (autostart runs it too, but a screen read early sees READY. before that)
        const first = await until(/HELLO FROM|LOADING[\s\S]*READY\./i, 'not loaded');
        if (!/HELLO FROM/i.test(first.text)) {
          await ask({ cmd: 'type', text: 'RUN' }, 'out');
          await ask({ cmd: 'key', key: 'return' }, 'out');
        }
        await until(/HELLO FROM/i, 'the program did not start');
        await ask({ cmd: 'type', text: 'AB' }, 'out');
        await sleep(1000);
        await ask({ cmd: 'memory', addr: '$0400', length: 64 }, 'memory');
        await ask({ cmd: 'registers' }, 'out');
        await ask({ cmd: 'screen' }, 'screen');
        await sleep(1500);
        await clean();
        await snap('inspector', '2493x420+0+0');
        insp.panel.dispose();
        return (last('screen').text || '').split('\n').filter((l) => l.trim()).slice(0, 5).join(' | ');
      } finally {
        const c = s.mcp.get('c64');
        if (c) { c.stop(); s.mcp.delete('c64'); }
        ac.abort();
        await emu;
        await sh(kit.desc.commands.stop || 'true', kit.dir);
      }
    });
  }

  if (['handbook', 'server'].includes(tour) && api) await require('./handbook')(api, step, snap, cmd, async () => { await cmd('workbench.action.closePanel'); await cmd('notifications.clearAll'); await sleep(500); });

  fs.writeFileSync(process.env.RESULT_FILE, JSON.stringify(results, null, 2));
  const bad = results.filter((r) => !r.ok);
  if (bad.length) throw new Error(`${bad.length} step(s) failed`);
}

module.exports = { run };
