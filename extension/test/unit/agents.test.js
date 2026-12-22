'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const agents = require('../../src/agents');
const { match } = require('../../src/project');

function kit(machine, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `rwb-k-${machine}-`));
  fs.mkdirSync(path.join(dir, 'tools'));
  fs.writeFileSync(path.join(dir, 'tools', `${machine}_mcp.py`), '');
  const desc = {
    retrokit: '0.1', kit: `development-kit-${machine}`, machine, name: machine.toUpperCase(), cpu: '6502',
    screen: { columns: 40, rows: 25 }, network: { hardware: 'fujinet' },
    program: { formats: ['prg'], give_as: { variable: 'PROGRAM' } },
    commands: { check: 'make check', build: 'make', run: 'make run PROGRAM={file}', shot: 'make shot PROGRAM={file} SHOT_MS={ms} KEYS={keys}', mcp: 'make mcp PROGRAM={file}' },
    shot: { outputs: ['build/shot.png', 'build/shot.txt', 'shot-NAME.png (notes)'], shot_ms: {}, keys: ['wait Nms', 'type TEXT'], key_core: { wait: 'wait Nms', bare_wait: 'frames' } },
    mcp: { name: machine, transport: 'stdio', command: `python3 tools/${machine}_mcp.py`, started_by: 'make mcp' },
    ...extra,
  };
  return { dir, desc, problems: [] };
}

test('an MCP entry runs the stdio server with an absolute script path, not make mcp', () => {
  const k = kit('c64');
  assert.deepStrictEqual(agents.mcpEntry(k), {
    name: 'c64', entry: { type: 'stdio', command: 'python3', args: [path.join(k.dir, 'tools/c64_mcp.py')] },
  });
  assert.strictEqual(agents.mcpEntry(kit('vic', { mcp: undefined })), null);
  assert.strictEqual(agents.mcpEntry(kit('x', { mcp: { name: 'x', transport: 'http', command: 'serve' } })), null);
  // flags and words that are no file in the kit stay as they are
  const k2 = kit('cpc', { mcp: { name: 'cpcse', transport: 'stdio', command: 'python3 -u tools/cpc_mcp.py --port 6129' } });
  assert.deepStrictEqual(agents.mcpEntry(k2).entry.args, ['-u', path.join(k2.dir, 'tools/cpc_mcp.py'), '--port', '6129']);
  assert.strictEqual(agents.mcpEntry(k2).name, 'cpcse');
});

test('merging keeps other servers and keys, replaces and removes kit servers', () => {
  const c64 = kit('c64'), xl = kit('xl'), st = kit('st');
  const all = [c64, xl, st];
  const first = agents.mergeMcp(null, 'servers', [c64, xl], all);
  assert.deepStrictEqual(first.added, ['c64', 'xl']);
  const withOwn = JSON.parse(first.text);
  withOwn.servers.mine = { type: 'stdio', command: 'my-server', args: ['/somewhere/else.py'] };
  withOwn.inputs = [{ id: 'token' }];
  // xl unchecked, st checked: xl goes, st comes, mine and inputs stay
  const second = agents.mergeMcp(JSON.stringify(withOwn), 'servers', [c64, st], all);
  const data = JSON.parse(second.text);
  assert.deepStrictEqual(Object.keys(data.servers).sort(), ['c64', 'mine', 'st']);
  assert.deepStrictEqual(data.inputs, [{ id: 'token' }]);
  assert.deepStrictEqual(second.removed, ['xl']);
  assert.deepStrictEqual(second.added, ['c64', 'st']);
  // Claude Code's key
  assert.ok(JSON.parse(agents.mergeMcp('', 'mcpServers', [c64], all).text).mcpServers.c64);
});

test('a config file that is no plain JSON is not overwritten', () => {
  const c64 = kit('c64');
  assert.throws(() => agents.mergeMcp('{ // comment\n "servers": {} }', 'servers', [c64], [c64]), /not plain JSON/);
  assert.throws(() => agents.mergeMcp('[1]', 'servers', [c64], [c64]), /not a JSON object/);
});

function projectWith(root, kitsList, machines) {
  const proj = { root, name: 'Game', machines, problems: [] };
  return { proj, targets: match(proj, kitsList).targets };
}

test('the AGENTS.md block: commands, relative paths, outputs, MCP start, missing kits', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-a-'));
  const root = path.join(base, 'game');
  const c64 = kit('c64');
  const { proj, targets } = projectWith(root, [c64], [
    { machine: 'c64', dir: path.join(root, 'platforms/c64'), build: 'make', program: path.join(root, 'platforms/c64/game.prg'),
      shot: { ms: 9000, keys: 'wait 2000ms; type RUN', command: null, outputs: ['build/shot.png', 'build/shot.txt'] } },
    { machine: 'vic20', dir: root, build: 'make', program: path.join(root, 'vic.prg'), shot: { ms: 8000, keys: '', command: null, outputs: [] } },
  ]);
  const b = agents.agentsBlock(proj, targets);
  const kdir = path.relative(root, c64.dir);
  assert.ok(b.startsWith(agents.BEGIN) && b.trimEnd().endsWith(agents.END));
  assert.ok(b.includes('### C64 (`c64`)'));
  assert.ok(b.includes('CPU 6502, text screen 40x25, network: fujinet'));
  assert.ok(b.includes('- Build: `make` in `platforms/c64`'));
  const prog = path.relative(c64.dir, path.join(root, 'platforms/c64/game.prg'));
  assert.ok(b.includes(`- Shot: \`make shot PROGRAM=${prog} SHOT_MS=<ms> KEYS='<keys>'\` in \`${kdir}\``), b);
  assert.ok(b.includes('this project uses 9000 ms and the keys `wait 2000ms; type RUN`'));
  assert.ok(b.includes(`\`${path.join(kdir, 'build/shot.png')}\`, \`${path.join(kdir, 'build/shot.txt')}\``));
  assert.ok(b.includes('`wait Nms` waits on every kit; a bare `wait N` counts frames here'));
  assert.ok(!b.includes('shot-NAME'), 'notes in outputs are no paths');
  assert.ok(b.includes(`start the emulator first with \`make mcp PROGRAM=${prog}\``));
  assert.ok(b.includes('### vic20') && b.includes('No kit for this machine'));
  assert.ok(!b.includes(os.homedir() + path.sep) || !root.startsWith(os.homedir()), 'no absolute home paths');
});

test('a project shot command is shown with its own folder and outputs', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-o-'));
  const ql = kit('ql');
  const { proj, targets } = projectWith(root, [ql], [
    { machine: 'ql', dir: path.join(root, 'clients/ql'), build: null, program: path.join(root, 'clients/ql/game'),
      shot: { ms: 8000, keys: '', command: 'make shot SHOT_MS={ms} KEYS={keys}', outputs: ['build/shot.png'] } },
  ]);
  const b = agents.agentsBlock(proj, targets);
  assert.ok(b.includes("- Shot: `make shot SHOT_MS=<ms> KEYS='<keys>'` in `clients/ql`"), b);
  assert.ok(b.includes('writes `clients/ql/build/shot.png`'));
  assert.ok(!b.includes('- Build:'), 'build null: no build line');
});

test('applyBlock replaces between the markers and keeps the rest, else appends', () => {
  const block = `${agents.BEGIN}\nNEW\n${agents.END}\n`;
  assert.strictEqual(agents.applyBlock(null, block), block);
  assert.strictEqual(agents.applyBlock('# Notes\nmine', block), `# Notes\nmine\n\n${block}`);
  const old = `# Notes\n\n<!-- retro-workbench:begin (older text) -->\nOLD\n<!-- retro-workbench:end -->\n\n## Mine after\n`;
  assert.strictEqual(agents.applyBlock(old, block), `# Notes\n\n${block}\n## Mine after\n`);
  // twice gives the same text
  const once = agents.applyBlock(old, block);
  assert.strictEqual(agents.applyBlock(once, block), once);
});

test('CLAUDE.md gets the import line once', () => {
  assert.strictEqual(agents.claudeText(null), '@AGENTS.md\n');
  assert.strictEqual(agents.claudeText('# Rules\nbe nice\n'), '# Rules\nbe nice\n\n@AGENTS.md\n');
  assert.strictEqual(agents.claudeText('# Rules\n@AGENTS.md\n'), '# Rules\n@AGENTS.md\n');
});

test('the AGENTS.md block names the disk image command and, when on, where it goes', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-a-'));
  const root = path.join(base, 'game');
  const c64 = kit('c64', { disk: { format: 'd64', extension: '.d64', boots: false, note: 'LOAD"NAME",8,1' } });
  c64.desc.commands.disk = 'make disk PROGRAM={file} IMAGE={image}';
  const t = (disk) => ({ machine: 'c64', dir: root, build: 'make', program: path.join(root, 'c/game.prg'), disk,
    shot: { ms: 8000, keys: '', command: null, outputs: ['build/shot.png'] } });
  let b = agents.agentsBlock(...Object.values(projectWith(root, [c64], [t(null)])));
  const prog = path.relative(c64.dir, path.join(root, 'c/game.prg'));
  assert.ok(b.includes(`- Disk image (d64): \`make disk PROGRAM=${prog} IMAGE=<image>\``), b);
  assert.ok(b.includes('LOAD"NAME",8,1') && !b.includes('the workbench writes'));
  b = agents.agentsBlock(...Object.values(projectWith(root, [c64], [t(true)])));
  assert.ok(b.includes('the workbench writes `c/game.d64` after each good build'), b);
});
