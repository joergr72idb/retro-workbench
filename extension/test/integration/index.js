// Runs inside VS Code (tools/itest.sh): activates the extension on the fixture project, checks
// the kits, builds and shoots every target, connects to an MCP server. Writes RESULT_FILE.
'use strict';
const vscode = require('vscode');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

async function run() {
  const results = [];
  const step = async (name, fn) => {
    if (process.env.RWB_STEPS && name !== 'activate' && !new RegExp(process.env.RWB_STEPS).test(name)) return;
    const t0 = Date.now();
    try { const detail = await fn(); results.push({ name, ok: true, ms: Date.now() - t0, detail }); }
    catch (e) { results.push({ name, ok: false, ms: Date.now() - t0, error: e.stack || String(e) }); }
  };
  const ext = vscode.extensions.getExtension('joergr72idb.retro-workbench');
  let api;
  await step('activate', async () => { api = await ext.activate(); await api.ready; });
  if (process.env.RWB_INSTALLED) {
    // RWB_VSIX: the copy VS Code installed from the package runs, not this source folder
    await step('the installed package runs', async () => {
      const dir = fs.realpathSync(process.env.RWB_INSTALLED);
      assert.ok(fs.realpathSync(ext.extensionPath).startsWith(dir + path.sep), `runs from ${ext.extensionPath}`);
      assert.ok(!fs.existsSync(path.join(ext.extensionPath, 'test')), 'tests were packed');
      return `${ext.packageJSON.version} from ${ext.extensionPath}`;
    });
  }
  if (api && process.env.RWB_SCREENSHOT_MODE) {
    // for tools/itest.sh RWB_SCREENSHOT=file: the view, the project file and the shots panel, then
    // the script captures the window and lets us go
    const stop = process.env.RWB_INSPECT ? await require('./inspect').forScreenshot(api, step) : async () => {};
    await step('screenshot', async () => {
      if (!process.env.RWB_INSPECT) {
      await vscode.commands.executeCommand('workbench.view.extension.retroWorkbench');
      await vscode.commands.executeCommand('retroWorkbench.showShots');
      }
      await new Promise((r) => setTimeout(r, 4000));      // let the panel load its images
      fs.writeFileSync(process.env.RWB_READY_FILE, 'ready\n');
      for (let i = 0; i < 120 && !fs.existsSync(process.env.RWB_DONE_FILE); i++) await new Promise((r) => setTimeout(r, 500));
      assert.ok(fs.existsSync(process.env.RWB_DONE_FILE), 'no capture within 60 s');
      return `${api.state.shots.size} shots in the panel`;
    });
    await stop();
  } else if (api && process.env.RWB_PROJECT_MODE) {
    const s = api.state;
    if (process.env.RWB_INSPECT !== 'updates') await step('project read, every target has a ready kit', async () => {
      assert.ok(s.project, 'project file read');
      assert.deepStrictEqual(s.project.problems, []);
      const t = s.targets.map((x) => `${x.machine}:${x.kit ? s.status.get(x.machine) : 'no kit'}`);
      assert.ok(s.targets.every((x) => x.kit && s.status.get(x.machine) === 'ready'), t.join(' '));
      return `${s.project.name}: ${t.join(' ')}\nkits from: ${[...new Set(s.targets.map((x) => require('path').dirname(x.kit.dir)))].join(', ')}`;
    });
    const inv = /^(investigate|freeze)(_c64|_zx|_cpc|_apple2|_st|_amiga|_ql|_ti|_pc)?$/.exec(process.env.RWB_INSPECT || '');
    if (process.env.RWB_INSPECT === 'updates') await require('./updates')(api, step);
    else if (process.env.RWB_INSPECT === 'help') await require('./help')(api, step);
    else if (inv) await require(`./${inv[1]}`)(api, step, { _c64: 'c64', _zx: 'zx-spectrum', _cpc: 'cpc', _apple2: 'apple2', _st: 'atari-st', _amiga: 'amiga', _ql: 'ql', _ti: 'ti99-4a', _pc: 'pc' }[inv[2]] || 'atari-xl');
    else if (['chips', 'chips_amiga', 'chips_c64', 'chips_st'].includes(process.env.RWB_INSPECT)) await require(`./${process.env.RWB_INSPECT}`)(api, step);
    else if (/^chips_(apple2|pc|ql|zx|ti)$/.test(process.env.RWB_INSPECT || '')) await require('./chips_four')(api, step, process.env.RWB_INSPECT.slice(6));
    else if (process.env.RWB_INSPECT) await require('./inspect')(api, step, process.env.RWB_INSPECT);
    else await step('build and shot all', async () => {
      const r = await api.shotAll();
      const store = path.join(api.shotStore(), 'shots');
      const lines = r.map((x) => {
        const txt = path.join(store, x.machine, 'shot.txt');
        const first = fs.existsSync(txt) ? fs.readFileSync(txt, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3).join(' | ') : '';
        return `${x.machine}: ${x.ok ? 'ok' : 'FAILED ' + x.stage} ${first}`;
      });
      assert.ok(r.length === s.targets.length && r.every((x) => x.ok), lines.join('\n'));
      return lines.join('\n');
    });
  } else if (api) {
    const s = api.state;
    await step('kits found and checked', async () => {
      const ready = s.found.kits.filter((k) => s.status.get(k.desc.machine) === 'ready').map((k) => k.desc.machine);
      assert.strictEqual(s.found.broken.length, 0, JSON.stringify(s.found.broken));
      assert.ok(ready.length >= 4, `ready: ${ready}`);
      // every ready kit's make versions was read: the kit line first, then its parts
      for (const m of ready) {
        const vs = s.versions.get(m);
        assert.ok(vs && vs[0].name === 'kit' && vs.length >= 3, `${m} versions: ${JSON.stringify(vs)}`);
      }
      const yours = await vscode.env.clipboard.readText();     // the real clipboard: put back afterwards
      let copied, inClipboard;
      try {
        copied = await vscode.commands.executeCommand('retroWorkbench.copyVersions', { machine: 'c64' });
        inClipboard = await vscode.env.clipboard.readText();
      } finally { await vscode.env.clipboard.writeText(yours); }
      assert.strictEqual(inClipboard, copied);
      assert.match(copied, /^Commodore 64 \(c64\)\nkit: .*\ncc65: V2\.19-3959-geebf54af5$/m);
      return `ready: ${ready.join(' ')}\nc64: ${s.versions.get('c64').map((v) => `${v.name} ${v.version}`).join(', ')}`;
    });
    await step('project targets matched', async () => {
      assert.ok(s.project, 'project file read');
      assert.deepStrictEqual(s.project.problems, []);
      const t = s.targets.map((x) => `${x.machine}:${x.kit ? 'kit' : 'none'}`);
      assert.deepStrictEqual(t, ['c64:kit', 'atari-xl:kit', 'atari-st:kit', 'ql:kit', 'vic20:none']);
      return t.join(' ');
    });
    await step('tree shows targets, other kits and the missing kit', async () => {
      // the tree provider is internal: check the commands are there and the state it draws from
      const cmds = await vscode.commands.getCommands(true);
      for (const c of ['refresh', 'build', 'run', 'shot', 'shotAll', 'showShots', 'mcpStart', 'mcpCall', 'initProject', 'newProject', 'checkPorts', 'keepGood', 'keepAllGood', 'getKits', 'setupKit', 'addMachine', 'openWeb', 'copyVersions', 'test'])
        assert.ok(cmds.includes(`retroWorkbench.${c}`), c);
      assert.ok(s.otherKits.length >= 1);
    });
    await step('the Investigator button: without the emulator it says what to do', async () => {
      const c = s.found.kits.map((k) => k.desc.machine);
      assert.ok(c.includes('c64') && s.at.get('c64').tag, JSON.stringify(s.at.get('c64')));
      const insp = await vscode.commands.executeCommand('retroWorkbench.investigate', { machine: 'c64' });
      const h = insp.panel.webview.html;
      assert.ok(/id="investigator"/.test(h) || /needs the running emulator: press Start emulator/.test(h));
      const has = /id="investigator"/.test(h);
      insp.panel.dispose();
      assert.strictEqual(await vscode.commands.executeCommand('retroWorkbench.investigate', { machine: 'vic20' }), null);
      return has ? 'the Investigator is there' : 'press Start emulator';
    });
    await step('New project through its lists: without a server and with each of the three; both machines build', async () => {
      const st = api.state, root = st.project.root, file = path.join(root, 'retroworkbench.json');
      const settings = path.join(root, '.vscode', 'settings.json');
      const keep = [file, settings].map((f) => [f, fs.readFileSync(f, 'utf8')]), had = new Set(fs.readdirSync(root)), log = [];
      for (const d of ['core', 'platforms', 'server']) assert.ok(!had.has(d), `${d} is there already`);
      // only what New project made goes away again
      const away = () => { for (const f of fs.readdirSync(root)) if (!had.has(f)) fs.rmSync(path.join(root, f), { recursive: true, force: true }); };
      try {
        for (const [i, kind] of ['none', 'highscore', 'chat', 'turns'].entries()) {
          away();
          fs.rmSync(file, { force: true });
          await api.refresh();
          await require('./newproject')(api, ['c64', 'atari-xl'], i);
          assert.deepStrictEqual(st.project.problems, []);
          assert.deepStrictEqual(st.targets.map((t) => t.machine).sort(), ['atari-xl', 'c64']);
          assert.strictEqual(!!st.project.server, i > 0, `${kind}: ${JSON.stringify(st.project.server)}`);
          if (i) assert.ok(fs.existsSync(path.join(root, 'server', `${kind}.py`)), `no server/${kind}.py`);
          const b = await Promise.all(['c64', 'atari-xl'].map((m) => api.build(m)));
          assert.deepStrictEqual(b.map((x) => x.code), [0, 0], `${kind}: build`);
          log.push(`${kind}: c64 and atari-xl built`);
        }
        return log.join('\n');
      } finally {
        away();
        for (const [f, text] of keep) fs.writeFileSync(f, text);
        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
        await api.refresh();
      }
    });
    await step('build and shot all', async () => {
      const r = await api.shotAll();
      const store = path.join(api.shotStore(), 'shots');
      const lines = [];
      for (const x of r) {
        const txt = path.join(store, x.machine, 'shot.txt');
        const png = path.join(store, x.machine, 'shot.png');
        lines.push(`${x.machine}: ${x.ok ? 'ok' : 'FAILED ' + x.stage} png=${fs.existsSync(png)} txt=${fs.existsSync(txt) ? JSON.stringify(fs.readFileSync(txt, 'utf8').split('\n').filter(Boolean).slice(0, 2)) : 'none'}`);
      }
      assert.strictEqual(r.length, 4, 'four machines with a kit');
      assert.ok(r.every((x) => x.ok), lines.join('\n'));
      assert.ok(fs.readFileSync(path.join(api.shotStore(), '.gitignore'), 'utf8').includes('*'));
      return lines.join('\n');
    });
    await step('a failing build is reported', async () => {
      const t = api.targetOf('c64');
      const saved = t.build;
      t.build = 'echo broken >&2; exit 2';
      try { const r = await api.build('c64'); assert.strictEqual(r.code, 2); } finally { t.build = saved; }
    });
    await step('verify one machine: old shot files are deleted first', async () => {
      const kit = api.kitOf('c64');
      const stale = path.join(kit.dir, 'build', 'shot.txt');
      fs.writeFileSync(stale, 'STALE\n');
      const [r] = await api.verify(['c64']);
      assert.ok(r && r.ok, JSON.stringify(r));
      const txt = fs.readFileSync(path.join(api.shotStore(), 'shots', 'c64', 'shot.txt'), 'utf8');
      assert.ok(!txt.includes('STALE'), 'the copy is the new shot');
      return txt.split('\n').filter(Boolean).slice(0, 2).join(' | ');
    });
    await step('project server: started from the project file, Verify starts and stops it, one started elsewhere stays', async () => {
      const net = require('net');
      const port = await new Promise((r) => { const x = net.createServer().listen(0, '127.0.0.1', () => { const p = x.address().port; x.close(() => r(p)); }); });
      const up = () => new Promise((r) => { const c = net.connect(port, '127.0.0.1', () => { c.destroy(); r(true); }); c.on('error', () => r(false)); });
      const file = s.project.file, before = fs.readFileSync(file, 'utf8');
      const seen = [];
      try {
        const data = JSON.parse(before);
        data.server = { name: 'Test server', command: `python3 -I -m http.server ${port} --bind 127.0.0.1`, port };
        fs.writeFileSync(file, JSON.stringify(data, null, 2));
        await api.refresh();
        assert.strictEqual(api.state.server.state, 'stopped');
        assert.strictEqual(await vscode.commands.executeCommand('retroWorkbench.serverStart'), true);
        assert.ok(await up(), 'its port answers');
        await api.refresh();
        assert.strictEqual(api.state.server.state, 'running', 'a refresh keeps it running');
        assert.strictEqual(await vscode.commands.executeCommand('retroWorkbench.serverStop'), true);
        assert.ok(!await up(), 'stopped');
        const srv = api.state.server, change = srv.onChange;
        srv.onChange = () => { seen.push(srv.state); change(); };
        const r = await api.verify(['c64']);
        assert.ok(r.length === 1 && r[0].ok, JSON.stringify(r));
        assert.deepStrictEqual(seen, ['starting', 'running', 'stopping', 'stopped']);
        assert.ok(!await up(), 'stopped after Verify');
        const other = net.createServer((c) => c.end());
        await new Promise((ok) => other.listen(port, '127.0.0.1', ok));
        assert.strictEqual(await api.startServer(), true);
        assert.strictEqual(srv.state, 'elsewhere');
        assert.strictEqual(await api.stopServer(), false);
        assert.ok(await up(), 'not ours: still there');
        await new Promise((ok) => other.close(ok));
      } finally { fs.writeFileSync(file, before); await api.refresh(); }
      assert.strictEqual(api.state.server, null);
      return `Verify: ${seen.join(', ')}`;
    });
    await step('MCP config files written, own servers kept', async () => {
      const root = s.project.root;
      fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { mine: { command: 'x', args: [] } } }));
      const r = await api.generateMcp();
      assert.deepStrictEqual(r.failed, []);
      const cc = JSON.parse(fs.readFileSync(path.join(root, '.mcp.json'), 'utf8')).mcpServers;
      const vs = JSON.parse(fs.readFileSync(path.join(root, '.vscode', 'mcp.json'), 'utf8')).servers;
      assert.ok(cc.mine, 'own server kept');
      for (const m of ['c64', 'atari-xl', 'atari-st', 'ql']) {
        const name = api.kitOf(m).desc.mcp.name;
        assert.ok(cc[name] && vs[name], name);
        assert.ok(fs.existsSync(cc[name].args[cc[name].args.length - 1]), `${name}: script exists`);
      }
      assert.ok(!Object.values(cc).some((e) => (e.args || []).includes('mcp')), 'no make mcp as a server');
      return r.done.join('\n');
    });
    await step('AGENTS.md block written twice, own text kept, CLAUDE.md imports it', async () => {
      const root = s.project.root;
      fs.writeFileSync(path.join(root, 'AGENTS.md'), '# Our rules\n\nKeep it small.\n');
      await api.syncAgents();
      const once = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
      await api.syncAgents();
      const twice = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
      assert.strictEqual(twice, once, 'the same text on the second run');
      assert.ok(once.startsWith('# Our rules\n\nKeep it small.\n'));
      assert.ok(once.includes('### Commodore 64 (`c64`)') && once.includes('### vic20'));
      assert.strictEqual(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n');
      return `${once.split('\n').length} lines`;
    });
    await step('compiler messages of two machines in the Problems view (cc65 + GCC on one file)', async () => {
      const root = s.project.root;
      fs.mkdirSync(path.join(root, 'core'), { recursive: true });
      const src = path.join(root, 'core', 'broken.c');
      fs.writeFileSync(src, 'int f(int a) { return a }\nint main(void) {\n    undefined_var = 3;\n    return f(1);\n}\n');
      const c64 = api.targetOf('c64'), st = api.targetOf('atari-st');
      const cc65 = path.join(api.kitOf('c64').dir, 'opt', 'cc65', 'bin', 'cl65');
      const gcc = path.join(api.kitOf('atari-st').dir, 'opt', 'cross', 'bin', 'm68k-atari-mintelf-gcc');
      const saved = [c64.build, st.build];
      c64.build = `cd core && '${cc65}' -t c64 broken.c -o /dev/null`;
      st.build = `'${gcc}' -Wall -c core/broken.c -o /dev/null`;
      try {
        const a = await api.build('c64'), b = await api.build('atari-st');
        assert.ok(a.code !== 0 && b.code !== 0, 'both builds fail');
        assert.deepStrictEqual([a.errors, b.errors], [2, 2], `errors c64 ${a.errors}, st ${b.errors}`);
        const ds = api.diagnostics().get(vscode.Uri.file(src)) || [];
        const lines = ds.map((d) => `${d.range.start.line + 1}:${d.range.start.character + 1} ${d.source} ${d.message}`).sort();
        assert.ok(ds.some((d) => d.source === 'c64 (cc65)' && d.range.start.line === 2), lines.join('\n'));
        assert.ok(ds.some((d) => d.source === 'atari-st (gcc)' && d.range.start.line === 0 && d.range.start.character === 23), lines.join('\n'));
        // a good build of one machine takes only its own messages away
        c64.build = 'true';
        await api.build('c64');
        const left = (api.diagnostics().get(vscode.Uri.file(src)) || []).map((d) => d.source);
        assert.ok(left.length && left.every((x) => x === 'atari-st (gcc)'), left.join(', '));
        return lines.join('\n');
      } finally { [c64.build, st.build] = saved; await api.build('c64'); await api.build('atari-st'); }
    });
    await step('compiler messages of the Amiga compiler (GCC or vbcc), Open Watcom and z88dk (kits outside the project)', async () => {
      const root = s.project.root;
      const src = path.join(root, 'core', 'broken2.c');
      fs.mkdirSync(path.dirname(src), { recursive: true });
      fs.writeFileSync(src, 'int main(void)\n{\n    return nothing;\n}\n');
      const k = (m) => api.kitOf(m);
      // the Amiga kit's compiler as its Makefile picks it: amiga-gcc when set up (always on macOS), else vbcc
      const amigaGcc = k('amiga') && fs.existsSync(path.join(k('amiga').dir, 'opt/amiga-gcc/bin/m68k-amigaos-gcc'));
      const cmds = {
        amiga: amigaGcc ? `opt/amiga-gcc/bin/m68k-amigaos-gcc -noixemul -c '${src}' -o /dev/null`
                        : `VBCC=opt/vbcc PATH=opt/vbcc/bin:$PATH vc +aos68k -c '${src}' -o /dev/null`,
        // Open Watcom's host tools: binl64 on Linux, armo64 / bino64 on macOS
        pc: `WATCOM=$PWD/opt/watcom INCLUDE=$PWD/opt/watcom/h PATH=$PWD/opt/watcom/binl64:$PWD/opt/watcom/armo64:$PWD/opt/watcom/bino64:$PATH wcc -q -0 -bt=dos -ms -fr -fo=/dev/null '${src}'`,
        'zx-spectrum': `ZCCCFG=$PWD/opt/z88dk/lib/config/ PATH=$PWD/opt/z88dk/bin:$PATH zcc +zx -vn -c '${src}' -o /dev/null`,
      };
      const saved = {};
      const lines = [];
      try {
        for (const [m, cmd] of Object.entries(cmds)) {
          assert.ok(k(m), `kit ${m}`);
          saved[m] = k(m).desc.commands.build;
          k(m).desc.commands.build = cmd;
          const r = await api.build(m);
          assert.ok(r.code !== 0, `${m}: the build fails`);
          assert.strictEqual(r.errors, 1, `${m}: one error\n${r.output}`);
        }
        const ds = api.diagnostics().get(vscode.Uri.file(src)) || [];
        for (const d of ds) lines.push(`${d.range.start.line + 1}:${d.range.start.character + 1} ${d.source} ${d.code || ''} ${d.message}`);
        lines.sort();
        for (const want of [amigaGcc ? 'amiga (gcc)' : 'amiga (vbcc)', 'pc (watcom)', 'zx-spectrum (z88dk)'])
          assert.ok(ds.some((d) => d.source === want && d.range.start.line === 2), `${want} on line 3:\n${lines.join('\n')}`);
        return lines.join('\n');
      } finally {
        for (const [m, cmd] of Object.entries(saved)) k(m).desc.commands.build = cmd;
        for (const m of Object.keys(cmds)) api.state.problems.delete(m);
      }
    });
    await step('compiler messages of C68 (exit 0 counts as failed) and RASM', async () => {
      const root = s.project.root;
      const csrc = path.join(root, 'core', 'broken3.c'), asrc = path.join(root, 'core', 'broken.asm');
      fs.mkdirSync(path.dirname(csrc), { recursive: true });
      fs.writeFileSync(csrc, 'int main(void)\n{\n    return nothing;\n}\n');
      fs.writeFileSync(asrc, '\torg #4000\n\tld a,1\n\tjp nowhere\n\tld a,300\n');
      const ql = api.targetOf('ql'), cpc = api.kitOf('cpc');
      const savedQl = ql.build, savedCpc = cpc.desc.commands.build;
      ql.build = `PATH=${api.kitOf('ql').dir}/opt/xtc68/bin:$PATH qcc -O -ms -o /dev/null core/broken3.c`;
      cpc.desc.commands.build = `mkdir -p build && cd build && ../opt/rasm/rasm -o /dev/null '${asrc}'`;
      try {
        const q = await api.build('ql');
        assert.strictEqual(q.errors, 1, `ql: one error\n${q.output}`);
        assert.strictEqual(q.code, 1, 'qcc exits 0, the workbench counts the build as failed');
        const c = await api.build('cpc');
        assert.ok(c.code !== 0 && c.errors === 1 && c.warnings === 1, `cpc: ${c.code} ${c.errors} ${c.warnings}\n${c.output}`);
        const lines = [];
        for (const f of [csrc, asrc])
          for (const d of api.diagnostics().get(vscode.Uri.file(f)) || [])
            lines.push(`${path.basename(f)}:${d.range.start.line + 1} ${d.source} ${d.message}`);
        assert.ok(lines.some((l) => l.startsWith('broken3.c:3 ql (c68)')), lines.join('\n'));
        assert.ok(lines.some((l) => l.startsWith('broken.asm:3 cpc (rasm)')), lines.join('\n'));
        assert.ok(lines.some((l) => l.startsWith('broken.asm:4 cpc (rasm) truncating')), lines.join('\n'));
        return lines.join('\n');
      } finally {
        ql.build = savedQl; cpc.desc.commands.build = savedCpc;
        api.state.problems.delete('cpc');
        await api.build('ql');
      }
    });
    await step('memory check: headers (ST, QL), no map (C64), too big = failed build on its project line', async () => {
      for (const m of ['atari-st', 'ql', 'c64']) await api.build(m);
      const st = api.state.memory.get('atari-st'), ql = api.state.memory.get('ql'), c64 = api.state.memory.get('c64');
      assert.ok(st && st.results && st.results[0].level === 'ok', JSON.stringify(st));
      assert.ok(ql && ql.results && ql.results[0].level === 'ok', JSON.stringify(ql));
      assert.ok(c64 && /no linker map/.test(c64.missing), JSON.stringify(c64));
      // a map that ends far above $D000: the build fails, the error sits on the c64 line
      const t = api.targetOf('c64');
      const big = path.join(s.project.root, 'big.map');
      fs.writeFileSync(big, 'Segment list:\n-------------\nName                   Start     End    Size  Align\n----------------------------------------------------\nCODE                  000801  00E000  00D800  00001\n\nExports list by name:\n__STACKSIZE__             000800 REA\n');
      t.map = big;
      try {
        const r = await api.build('c64');
        assert.strictEqual(r.code, 1, 'the build counts as failed');
        assert.ok(r.memory, 'because of memory');
        const rows = api.sizeOverview(), row = (m) => rows.find((x) => x.machine === m);
        assert.strictEqual(row('c64').level, 'error', JSON.stringify(rows));
        assert.match(row('c64').free, /too much$/);
        assert.strictEqual(row('atari-st').level, 'ok', JSON.stringify(rows));
        assert.notStrictEqual(row('atari-st').program, '-', 'the program file has a size');
        const ds = api.diagnostics().get(vscode.Uri.file(s.project.file)) || [];
        const d = ds.find((x) => x.source === 'c64 (memory)');
        assert.ok(d && d.severity === vscode.DiagnosticSeverity.Error, ds.map((x) => x.message).join('\n'));
        const line = fs.readFileSync(s.project.file, 'utf8').split('\n')[d.range.start.line];
        assert.ok(line.includes('"c64"'), `on the c64 line: ${line}`);
        return [st.results[0].text, ql.results[0].text, `c64 without map: ${c64.missing.slice(0, 40)}...`, d.message.slice(0, 120)].join('\n');
      } finally { t.map = null; fs.rmSync(big, { force: true }); await api.build('c64'); }   // else the check finds big.map again
    });
    await step('disk images: C64 .d64 and Atari .atr after a good build ("disk" set for the test)', async () => {
      const lines = [];
      for (const [m, ext] of [['c64', '.d64'], ['atari-xl', '.atr']]) {
        const t = api.targetOf(m);
        const saved = t.disk;
        t.disk = true;
        try {
          const image = t.program.replace(/\.[^./]+$/, '') + ext;
          fs.rmSync(image, { force: true });
          const r = await api.build(m);
          assert.strictEqual(r.code, 0, `${m}: ${JSON.stringify(r.disk)}`);
          assert.ok(r.disk && r.disk.ok && r.disk.image === image && fs.existsSync(image), `${m}: ${JSON.stringify(r.disk)}`);
          assert.ok(api.state.disks.get(m).ok);
          lines.push(`${m}: ${path.basename(image)} ${fs.statSync(image).size} bytes`);
          fs.rmSync(image, { force: true });
        } finally { t.disk = saved; }
      }
      return lines.join('\n');
    });
    await step('shots panel opens', async () => { await vscode.commands.executeCommand('retroWorkbench.showShots'); });
    await step('compare: text screens against the C64 (project field compare, set for the test)', async () => {
      const saved = api.state.project.compare;
      api.state.project.compare = { reference: 'c64', ignore: [] };
      try {
        const res = await api.compareShots();
        const ref = api.state.shots.get('c64');
        assert.ok(ref && ref.compare && ref.compare.state === 'reference', `c64: ${JSON.stringify(ref && ref.compare)}`);
        const others = res.filter((r) => r.machine !== 'c64');
        assert.ok(others.length >= 2, `results: ${JSON.stringify(res)}`);
        for (const r of others) assert.ok(['same', 'differs', 'unreadable', 'empty', 'none'].includes(r.state) && r.text.startsWith('vs ') || r.state === 'none', JSON.stringify(r));
        return others.map((r) => `${r.machine}: ${r.text.split('\n')[0]}`).join('\n');
      } finally { api.state.project.compare = saved; }
    });
    await step('MCP: connect to the CPC bridge without an emulator', async () => {
      const c = await api.mcpConnect('cpc');
      assert.ok(c.serverInfo, 'serverInfo');
      let err = '';
      try { await c.listTools(); } catch (e) { err = e.message; }
      c.stop();
      return `server ${JSON.stringify(c.serverInfo)}, tools/list without emulator: ${err || 'answered'}`;
    });
    await step('MCP: C64 emulator started hidden, screen tool called', async () => {
      const { run: sh } = require('../../src/runner');
      const kit = api.kitOf('c64');
      const prg = api.targetOf('c64').program;
      const ac = new AbortController();
      const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${prg}'`, kit.dir, { signal: ac.signal });
      let c;
      try {
        c = await api.mcpConnect('c64');
        const tools = await c.listTools();
        const screen = tools.find((t) => /screenshot/.test(t.name)) || tools.find((t) => /screen|shot/.test(t.name));
        assert.ok(screen, `a screen tool among ${tools.map((t) => t.name)}`);
        let res, last = '';
        for (let i = 0; i < 40; i++) {           // VICE needs a few seconds to come up
          try {
            const r = await c.callTool(screen.name, {}, 20000);
            if (!r.isError && (r.content || []).some((x) => x.type === 'image' || x.type === 'text')) { res = r; break; }
            last = JSON.stringify(r).slice(0, 200);
          } catch (e) { last = e.message; }
          await new Promise((r) => setTimeout(r, 1000));
        }
        assert.ok(res, `no screen from ${screen.name}: ${last}`);
        const kinds = res.content.map((x) => x.type);
        const text = res.content.filter((x) => x.type === 'text').map((x) => x.text).join(' ').slice(0, 120);
        return `${tools.length} tools, ${screen.name} -> ${kinds.join(', ')} ${text}`;
      } finally {
        if (c) { c.stop(); api.state.mcp.delete('c64'); }
        ac.abort();
        await emu;
        await sh(kit.desc.commands.stop || 'true', kit.dir);
      }
      const left = (await sh("pgrep -f '[x]64sc.*binarymonitor' || true", kit.dir)).output.trim();
      assert.strictEqual(left, '', `VICE still running: ${left}`);
    });
    await step('inspector: C64 emulator hidden - screen, keys, hex dump, registers, breakpoints', async () => {
      const { run: sh } = require('../../src/runner');
      const kit = api.kitOf('c64');
      const prg = api.targetOf('c64').program;
      const ac = new AbortController();
      const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${prg}'`, kit.dir, { signal: ac.signal });
      const lines = [];
      try {
        const insp = await api.openInspector('c64');
        assert.ok(insp.tools.length >= 10, `tools: ${insp.tools.length}`);
        const last = (kind) => [...insp.posted].reverse().find((m) => m.kind === kind);
        const ask = async (m, kind) => { insp.posted.length = 0; await insp.handle(m); return last(kind); };
        let scr;
        for (let i = 0; i < 40; i++) {            // VICE needs a few seconds to come up
          scr = await ask({ cmd: 'screen' }, 'screen');
          if (scr && !scr.error && /\S/.test(scr.text || '')) break;
          await new Promise((r) => setTimeout(r, 1000));
        }
        assert.ok(scr && !scr.error && /\S/.test(scr.text), `screen: ${JSON.stringify(scr)}`);
        lines.push(`screen: ${scr.text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' | ')}`);
        const typed = await ask({ cmd: 'type', text: 'PRINT 6*7' }, 'out');
        assert.ok(!typed.error, typed.text);
        const ret = await ask({ cmd: 'key', key: 'return' }, 'out');
        assert.ok(!ret.error, ret.text);
        const mem = await ask({ cmd: 'memory', addr: '$0400', length: 32 }, 'memory');
        assert.ok(!mem.error && /0400/i.test(mem.text), mem.text);
        lines.push(`memory: ${mem.text.split('\n')[0].slice(0, 70)}`);
        const regs = await ask({ cmd: 'registers' }, 'regs');
        assert.ok(!regs.error && /PC/i.test(regs.text), regs.text);
        lines.push(regs.text.split('\n')[0].slice(0, 90));
        assert.ok(!(await ask({ cmd: 'pause' }, 'out')).error, 'pause');
        assert.ok(!(await ask({ cmd: 'bpadd', addr: '$E5CD' }, 'out')).error, 'breakpoint add');
        const list = await ask({ cmd: 'bplist' }, 'out');
        assert.ok(!list.error && /e5cd/i.test(list.text), list.text);
        lines.push(list.text.split('\n').slice(0, 2).join(' | ').slice(0, 90));
        assert.ok(!(await ask({ cmd: 'bpclear' }, 'out')).error, 'breakpoint clear');
        assert.ok(!(await ask({ cmd: 'continue' }, 'out')).error, 'continue');
        insp.panel.dispose();
        return lines.join('\n');
      } finally {
        const c = api.state.mcp.get('c64');
        if (c) { c.stop(); api.state.mcp.delete('c64'); }
        ac.abort();
        await emu;
        await sh(kit.desc.commands.stop || 'true', kit.dir);
      }
    });
    await step('add a machine: the ZX Spectrum kit\'s make new into the project, a new target', async () => {
      const st = api.state, root = st.project.root, file = path.join(root, 'retroworkbench.json');
      const before = fs.readFileSync(file, 'utf8');
      const hadCore = fs.existsSync(path.join(root, 'core'));
      try {
        assert.ok(!st.targets.some((t) => t.machine === 'zx-spectrum'), 'zx-spectrum is a target already');
        const r = await api.addMachine({ machines: ['zx-spectrum'] });
        assert.deepStrictEqual(r.results.map((x) => x.ok), [true], JSON.stringify(r.results));
        const t = st.targets.find((x) => x.machine === 'zx-spectrum');
        assert.ok(t, 'no zx-spectrum target after the refresh');
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.ok(data.machines.c64 && data.machines.vic20, 'old machines lost');
        assert.ok(fs.existsSync(path.join(root, data.machines['zx-spectrum'].dir, 'Makefile')));
        return `${data.machines['zx-spectrum'].dir}: ${data.machines['zx-spectrum'].program} (${data.machines['zx-spectrum'].build})`;
      } finally {
        fs.writeFileSync(file, before);
        fs.rmSync(path.join(root, 'platforms'), { recursive: true, force: true });
        if (!hadCore) fs.rmSync(path.join(root, 'core'), { recursive: true, force: true });
        await api.refresh();
      }
    });
    await step('get kits: a kit cloned (a local copy), found, kit folder set; set up script', async () => {
      const st = api.state;
      const family = path.dirname(st.found.kits.find((k) => k.desc.machine === 'zx-spectrum').dir);
      // the real path: kits are found by theirs (on macOS the temp folder /var/... is /private/var/...)
      const dir = fs.realpathSync(fs.mkdtempSync(path.join(require('os').tmpdir(), 'rwb-getkits-')));
      const cfg = vscode.workspace.getConfiguration('retroWorkbench');
      const before = cfg.inspect('kitFolders');
      try {
        const res = await api.getKits({ dir, setup: false, catalog: [{ machine: 'zx-copy', name: 'ZX copy', folder: 'zx-copy', url: path.join(family, 'development-kit-zx-spectrum-and-spectranet') }], machines: ['zx-copy'] });
        assert.deepStrictEqual(res.map((r) => r.ok), [true], JSON.stringify(res));
        assert.ok(fs.existsSync(path.join(dir, 'zx-copy', 'retrokit.json')));
        const after = vscode.workspace.getConfiguration('retroWorkbench').inspect('kitFolders');
        const list = [...(after.workspaceValue || []), ...(after.globalValue || [])];
        assert.ok(list.includes(dir), `kit folder not set: ${JSON.stringify(list)}`);
        // the copy is a second Spectrum kit: found, and listed as an unused copy
        assert.ok(st.found.shadowed.some((k) => k.dir === path.join(dir, 'zx-copy')), 'copy not found');
        const script = await api.setupKits(['zx-spectrum', 'c64'], { dry: true });
        const os_ = process.platform === 'darwin' ? 'macos' : 'linux';     // the setup for this system
        assert.match(script, new RegExp(`development-kit-zx-spectrum-and-spectranet' && bash 'tools/setup-${os_}.sh'`));
        assert.match(script, new RegExp(`development-kit-c64-and-fujinet' && sh 'tools/setup-${os_}.sh'`));
        return `cloned into ${dir}, setup script ${script.split('\n').length} lines`;
      } finally {
        await cfg.update('kitFolders', before.workspaceValue, vscode.ConfigurationTarget.Workspace);
        await cfg.update('kitFolders', before.globalValue, vscode.ConfigurationTarget.Global);
        fs.rmSync(dir, { recursive: true, force: true });
        await api.refresh();
      }
    });
    await step('send to the real machine: the C64 program as a disk image in a folder, the setting is the user\'s own', async () => {
      const box = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rwb-real-')), conf = () => vscode.workspace.getConfiguration('retroWorkbench');
      try {
        await conf().update('realMachines', { c64: box }, vscode.ConfigurationTarget.Global);
        const r = await api.sendReal('c64', { sure: true });
        assert.ok(r.ok, r.error);
        assert.deepStrictEqual(fs.readdirSync(box), ['c64.d64']);
        assert.strictEqual(fs.statSync(r.at).size, 174848);
        await conf().update('realMachines', { c64: path.join(box, 'gone') }, vscode.ConfigurationTarget.Global);
        const no = await api.sendReal('c64', { sure: true });
        assert.ok(!no.ok && /not there/.test(no.error), JSON.stringify(no));
        return `${path.basename(r.at)}; a missing folder: ${no.error.replace(box, '...')}`;
      } finally {
        await conf().update('realMachines', undefined, vscode.ConfigurationTarget.Global);
        fs.rmSync(box, { recursive: true, force: true });
      }
    });
    await step('problem report: the C64\'s and the whole workbench\'s, no personal data, saving packs the zip again', async () => {
      const os = require('os'), user = os.userInfo().username, r = await api.makeReport('c64', 'It is a test.');
      const inZip = async (z) => (await require('../../src/runner').run(`python3 -I -c 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); z.testzip(); print(*z.namelist()); print(z.read(z.namelist()[0]).decode())' '${z}'`, '/')).output;
      const all = await api.makeReport(null, '');
      try {
        for (const part of ['It is a test.', '- Retro Workbench: ', '- VS Code: ', '(c64): ready - kit ', '## make check (exit 0)', 'the kit is ready', '## Last shot', 'shot-c64.png', '## Project file', '"Integration test"', '## Last output', '[c64] ']) assert.ok(r.text.includes(part), `missing: ${part}`);
        for (const x of [r, all]) assert.ok(!x.text.includes(os.homedir()) && !new RegExp(`(?<![\\w-])${user}(?![\\w-])`, 'i').test(x.text), 'the login name is in it');
        assert.match(await inZip(r.zip), /report\.md \S+shot-c64\.png/);
        assert.ok((all.text.match(/^- \*\*/gm) || []).length === s.found.kits.length, 'not all kits');
        const doc = await vscode.workspace.openTextDocument(path.join(r.dir, 'report.md')), e = new vscode.WorkspaceEdit();
        e.insert(doc.uri, new vscode.Position(0, 0), 'MORE WORDS\n');
        await vscode.workspace.applyEdit(e);
        await doc.save();
        assert.match(await inZip(r.zip), /MORE WORDS/);
        return `${path.basename(r.zip)}, ${Math.round(fs.statSync(r.zip).size / 1024)} KB\n${r.text.split('\n').filter((l) => /^- /.test(l)).join('\n')}`;
      } finally { fs.copyFileSync(path.join(r.dir, 'report.md'), path.join(path.dirname(process.env.RESULT_FILE), 'report.md')); fs.rmSync(path.dirname(r.dir), { recursive: true, force: true }); }
    });
    await step('kit folders: a kit that appears outside the workbench is found without Refresh, and gone again', async () => {
      const st = api.state, at = path.join(st.project.root, '.vscode', 'settings.json'), before = fs.readFileSync(at, 'utf8');
      const box = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rwb-kits-'));
      const real = api.kitOf('zx-spectrum').dir, link = path.join(box, path.basename(real));
      const until = async (ok) => { for (let i = 0; i < 80 && !ok(); i++) await new Promise((r) => setTimeout(r, 250)); return ok(); };
      try {
        fs.writeFileSync(at, JSON.stringify({ 'retroWorkbench.kitFolders': [box], 'retroWorkbench.searchNearProject': false }));
        assert.ok(await until(() => !st.found.kits.length), 'the empty folder still has kits');
        assert.ok(!(await api.pollKits()) && !(await api.pollKits()), 'a refresh without a change');
        fs.symlinkSync(real, link);
        assert.ok(!(await api.pollKits()), 'refreshed at the first sight: a clone may not be finished');
        assert.ok(await api.pollKits(), 'no refresh at the second sight');
        assert.deepStrictEqual(st.found.kits.map((k) => k.desc.machine), ['zx-spectrum']);
        fs.unlinkSync(link);
        await api.pollKits();
        assert.ok(await api.pollKits(), 'no refresh after the kit went');
        assert.strictEqual(st.found.kits.length, 0);
        return 'found after two looks, 5 s apart in daily use';
      } finally {
        fs.writeFileSync(at, before);
        fs.rmSync(box, { recursive: true, force: true });
        await until(() => st.found.kits.length > 1);
        await api.refresh();
      }
    });
    await step('set up: the C64 kit\'s setup in a terminal (built already: a second), checked again on close', async () => {
      const st = api.state;
      st.status.set('c64', 'not ready');              // as if: the check runs again after the terminal
      const term = await api.setupKits(['c64']);
      assert.ok(term && term.name.startsWith('Retro Workbench: setup'), 'no terminal');
      await new Promise((r) => setTimeout(r, 8000)); // the setup ends, the script waits for Enter
      const closed = new Promise((r) => { const d = vscode.window.onDidCloseTerminal((t) => { if (t === term) { d.dispose(); r(); } }); });
      term.sendText('');
      await Promise.race([closed, new Promise((_, j) => setTimeout(() => j(new Error('terminal did not close on Enter')), 15000))]);
      for (let i = 0; i < 60 && st.status.get('c64') !== 'ready'; i++) await new Promise((r) => setTimeout(r, 500));
      assert.strictEqual(st.status.get('c64'), 'ready');
      return `terminal "${term.name}" closed, exit ${term.exitStatus && term.exitStatus.code}, c64 ready`;
    });
    await step('shot vs last good: kept, shot again = same, shot too early = changed', async () => {
      const st = api.state;
      fs.rmSync(path.join(api.goodDir(), 'c64'), { recursive: true, force: true });
      const first = await api.shot('c64');
      assert.strictEqual(first.code, 0, 'first shot');
      assert.strictEqual(st.shots.get('c64').good.state, 'none', JSON.stringify(st.shots.get('c64').good));
      assert.ok(await api.keepGood('c64', true), 'kept');
      assert.strictEqual(st.shots.get('c64').good.state, 'same', st.shots.get('c64').good.text);
      await api.shot('c64');
      const again = st.shots.get('c64').good;
      assert.strictEqual(again.state, 'same', again.text);
      await api.shot('c64', { ms: 1500 });              // the C64 is not through its boot yet
      const early = st.shots.get('c64').good;
      assert.strictEqual(early.state, 'differs', early.text);
      fs.rmSync(path.join(api.goodDir(), 'c64'), { recursive: true, force: true });
      return `again: ${again.text}\nearly: ${early.text.split('\n')[0]}`;
    });
    await step('tests: one on the shot, one with keys that fails, in the Problems view at its line; fixed, it passes', async () => {
      const file = s.project.file, saved = fs.readFileSync(file, 'utf8');
      const tests = [{ name: 'starts', expect: ['FujiNet-lib!'], not: ['READY.\nLOAD'] },
        { name: 'answers', keys: 'type A', ms: 1000, expect: ['NO SUCH TEXT'], machines: ['c64'] }];
      const write = async () => { fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(saved), tests }, null, 2) + '\n'); await api.refresh(); };
      const problem = () => (api.diagnostics().get(vscode.Uri.file(file)) || []).find((x) => x.source === 'c64 (test)');
      try {
        await write();
        assert.strictEqual(api.state.project.tests.length, 2, api.state.project.problems.join('; '));
        const [r] = await api.verify(['c64'], { build: false });
        const got = api.state.tests.get('c64') || [];
        assert.deepStrictEqual(got.map((x) => x.ok), [true, false], JSON.stringify(got));
        assert.ok(!r.ok && r.stage === 'test: answers' && r.tests === 2, JSON.stringify(r));
        const d = problem();
        assert.ok(d, 'a problem for the failed test');
        assert.match(fs.readFileSync(file, 'utf8').split('\n')[d.range.start.line], /"answers"/);
        assert.ok(got[1].png && got[1].png.includes(path.join('tests', 'c64', '2-answers')), got[1].png);
        assert.ok(fs.existsSync(path.join(api.shotStore(), 'shots', 'c64', 'shot.txt')), 'the shot itself is still there');
        tests[1].expect = ['fujinet'];
        await write();
        const [again] = await api.verify(['c64'], { build: false });
        assert.ok(again.ok, JSON.stringify(api.state.tests.get('c64')));
        assert.ok(!problem(), 'the problem is gone');
        return `${d.message.split('\n')[0]}; then ${api.state.shots.get('c64').testsText}`;
      } finally { fs.writeFileSync(file, saved); await api.refresh(); }
    });
    await step('port check: the inspector\'s C64 emulator (make mcp) is named, the ST is free; its FujiNet web UI link runs and opens in the browser', async () => {
      const { run: sh } = require('../../src/runner');
      const kit = api.kitOf('c64');
      const before = await api.portCheck(['c64', 'atari-st']);
      assert.deepStrictEqual(before.map((x) => x.ok), [true, true], JSON.stringify(before));
      const ac = new AbortController();
      const emu = sh(`make mcp MCP_HIDDEN=1 PROGRAM='${api.targetOf('c64').program}'`, kit.dir, { signal: ac.signal });
      try {
        let r;
        for (let i = 0; i < 30; i++) {            // VICE connects to FujiNet-PC after a few seconds
          await new Promise((res) => setTimeout(res, 1000));
          r = await api.portCheck(['c64', 'atari-st']);
          if (!r[0].ok && /x64sc/.test(r[0].text)) break;        // before that, for a moment: FujiNet-PC runs and does not listen yet
        }
        assert.ok(!r[0].ok, `c64 free while make mcp runs: ${JSON.stringify(r)}`);
        assert.match(r[0].text, /x64sc/, r[0].text);
        assert.ok(r[1].ok, `atari-st: ${r[1].text}`);
        // the web link: the kit's FujiNet-PC web UI (retrokit.json web + ports.WEB_PORT) answers now
        let ui;
        for (let i = 0; i < 20; i++) {
          await api.pollWeb();
          ui = api.webLinks('c64').find((w) => /FujiNet web UI/.test(w.what));
          if (ui && ui.up) break;
          await new Promise((res) => setTimeout(res, 500));
        }
        assert.ok(ui && ui.up, `web link: ${JSON.stringify(ui)}`);
        assert.strictEqual(ui.url, `http://127.0.0.1:${kit.desc.ports.WEB_PORT.default}/`);
        // opened in the system's browser: the test catches the Uri instead of starting a browser,
        // and fetches the page itself
        let asked = null;
        const opened = await api.openWeb('c64', ui.i, { open: async (u) => { asked = u; return true; } });
        assert.strictEqual(String(asked), String(opened));
        assert.strictEqual(asked.toString(true), ui.url);
        const page = await new Promise((res, rej) => require('http').get(ui.url, (rsp) => { let b = ''; rsp.on('data', (c) => { b += c; }); rsp.on('end', () => res({ code: rsp.statusCode, body: b })); }).on('error', rej));
        assert.strictEqual(page.code, 200, `page: ${page.code}`);
        const title = (page.body.match(/<title>([^<]*)<\/title>/i) || [])[1] || '';
        assert.match(title, /FujiNet/, `title: ${title}`);
        return `${r[0].text.split('\n')[0].slice(0, 100)}\nweb: ${ui.what} ${ui.url} running, handed to the browser, page "${title}"`;
      } finally {
        ac.abort();
        await emu;
        await sh(kit.desc.commands.stop || 'true', kit.dir);
        const after = await api.portCheck(['c64']);
        assert.ok(after[0].ok, `c64 after make stop: ${after[0].text}`);
        await api.pollWeb();
        assert.ok(!api.webLinks('c64').some((w) => w.url && w.up), 'web link still running after make stop');
      }
    });
  }
  fs.writeFileSync(process.env.RESULT_FILE, JSON.stringify(results, null, 2));
  const bad = results.filter((r) => !r.ok);
  if (bad.length) throw new Error(`${bad.length} step(s) failed`);
}

module.exports = { run };
