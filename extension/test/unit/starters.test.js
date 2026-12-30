'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const st = require('../../src/starters');
const np = require('../../src/newproject');
const project = require('../../src/project');
const { Server } = require('../../src/server');
const { run } = require('../../src/runner');

const tmpdir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-st-'));
const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

/** Runs the server of KIND from a fresh project on a free port and gives FN a get(path) -> [status, text]. */
async function serving(kind, fn) {
  const root = tmpdir(), port = await freePort();
  const made = st.write(root, kind);
  const s = new Server({ ...made.server, command: `${made.server.command} --port ${port}`, port, dir: root, readyMs: 10000 });
  assert.ok(await s.start(), `the ${kind} server does not start: ${s.detail}`);
  try {
    await fn(async (p) => { const r = await fetch(`http://127.0.0.1:${port}${p}`); return [r.status, await r.text()]; }, root);
  } finally { await s.stop(); }
}

test('every kind: complete files, its own port, tests the project file takes', () => {
  assert.strictEqual(new Set(st.KINDS.map((k) => k.port)).size, st.KINDS.length);
  for (const k of st.KINDS) {
    const root = tmpdir();
    fs.mkdirSync(path.join(root, 'core'));
    fs.writeFileSync(path.join(root, 'core', 'main.c'), 'the hello program of make new');
    const data = { machines: { c64: { program: 'x' } }, ...st.write(root, k.id) };
    np.writeProject(root, data);
    const p = project.readProject(root);
    assert.deepStrictEqual(p.problems, []);
    assert.strictEqual(p.server.port, k.port);
    assert.strictEqual(p.tests.length, k.tests.length);
    const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
    assert.match(read(`server/${k.id}.py`), new RegExp(`^PORT = ${k.port}$`, 'm'));
    assert.deepStrictEqual([...read('core/server.h').matchAll(/:(\d+)"/g)].map((m) => Number(m[1])), [k.port, k.port, k.port]);
    assert.ok(st.usesNetwork(root), 'main.c does not include rp_net.h');
    // the rules for core/: what every compiler of the kits and 32 columns need
    for (const f of fs.readdirSync(path.join(root, 'core')).filter((x) => x.endsWith('.c'))) {
      const c = read(`core/${f}`).replace(/\/\*[\s\S]*?\*\//g, '');
      assert.doesNotMatch(c, /\/\/|\bprintf\b|\bmalloc\b|\bfloat\b/, f);
      for (const [, s] of c.matchAll(/"([^"\n]*)"/g)) assert.ok(s.replace(/\\./g, '').length <= 31, `${f}: ${s}`);
    }
  }
});

test('refuse: a folder with a program or a server of its own', () => {
  const root = tmpdir();
  assert.strictEqual(st.refuse(root), null);
  fs.mkdirSync(path.join(root, 'server'));
  assert.match(st.refuse(root), /server exists already/);
  assert.throws(() => st.write(root, 'nothing'), /no server of the kind/);
});

test('networkCommands: only for Makefiles with a netdisk', () => {
  const root = tmpdir();
  const mk = (m, text) => { fs.mkdirSync(path.join(root, m)); fs.writeFileSync(path.join(root, m, 'Makefile'), text); };
  mk('ql', 'netdisk: x\n\t@\nrun: netdisk\n\t@\nshot: netdisk\n\t@\n');
  mk('c64', 'run: x\n\t@\nshot: x\n\t@\n');
  const machines = { ql: { dir: 'ql', build: "make DEV='/k'", shot: { ms: 9000 } }, c64: { dir: 'c64', build: 'make' }, gone: { dir: 'gone', build: 'make' } };
  assert.deepStrictEqual(st.networkCommands(root, machines), ['ql']);
  assert.deepStrictEqual(machines.ql, { dir: 'ql', build: "make DEV='/k'", run: "make DEV='/k' run",
    shot: { ms: 9000, command: "make DEV='/k' shot SHOT_MS={ms} KEYS={keys}" } });
  assert.deepStrictEqual(machines.c64, { dir: 'c64', build: 'make' });
  const st1 = { ql: { dir: 'ql', build: 'make' } };                          // no time of its own: a longer one
  st.networkCommands(root, st1);
  assert.strictEqual(st1.ql.shot.ms, 20000);
  assert.strictEqual(st.usesNetwork(root), false);
});

test('high score server: places, the list, the name of the tests, wrong values', async () => {
  await serving('highscore', async (get, root) => {
    assert.deepStrictEqual(await get('/add?n=abc&s=50&m=c64'), [200, 'PLACE 1\n 1 ABC 00050 C64\n']);
    assert.strictEqual((await get('/add?n=XY&s=50&m=zx-spectrum'))[1], 'PLACE 2\n 1 ABC 00050 C64\n 2 XY  00050 ZX-SPECTRUM\n');
    assert.match((await get('/add?n=TST&s=99&m=cpc'))[1], /^PLACE 1\n 1 ABC/);
    for (const q of ['', '?n=ABCD&s=1&m=c64', '?n=A&s=-1&m=c64', '?n=A&s=100000&m=c64', '?n=%3Cb%3E&s=1&m=c64', '?n=A%0A&s=1&m=c64', '?n=A&s=1&m=c%0A64'])
      assert.strictEqual((await get(`/add${q}`))[0], 400, q);
    assert.strictEqual((await get('/nothing'))[0], 404);
    assert.strictEqual((await get('/web.py'))[0], 404);
    for (let i = 0; i < 12; i++) await get(`/add?n=B${i % 10}&s=${i}&m=c64`);
    assert.strictEqual((await get('/top'))[1].trimEnd().split('\n').length, 10);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(root, 'server', 'scores.json'), 'utf8')).length, 14);
  });
});

test('chat server: only what is new, short lines, few of them', async () => {
  await serving('chat', async (get) => {
    assert.deepStrictEqual(await get('/new?after=0'), [200, '0\n']);
    assert.strictEqual((await get('/say?after=0&n=bob&t=HELLO%20TO%20ALL'))[1], '1\nBOB: HELLO TO ALL\n');
    assert.strictEqual((await get('/new?after=1'))[1], '1\n');
    assert.strictEqual((await get('/new?after=900'))[1], '1\nBOB: HELLO TO ALL\n');   // the server was started again
    for (let i = 0; i < 20; i++) await get(`/say?after=1&n=ANNABELL&t=${'LONGWORD '.repeat(6).trim().replace(/ /g, '%20')}`);
    const some = (await get('/new?after=1'))[1].trimEnd().split('\n');
    assert.ok(some.length <= 13 && some.slice(1).every((l) => l.length <= 31), some.join('|'));
    assert.ok(Number(some[0]) < 21 && some.join('\n').length < 420);
    let after = 1, seen = 0;                                                             // all of it, piece by piece
    for (;;) { const [n, ...l] = (await get(`/new?after=${after}`))[1].trimEnd().split('\n'); if (!l.length) break; after = Number(n); seen += l.filter((x) => x[0] !== ' ').length; }
    assert.deepStrictEqual([after, seen], [21, 20]);
    for (const q of ['n=A&t=%0AB', 'n=A&t=%C3%A4', 'n=&t=B', 'n=A&t=']) assert.strictEqual((await get(`/say?after=0&${q}`))[0], 400, q);
  });
});

test('turn-based server: two players, wrong moves, the end, nobody else\'s game', async () => {
  await serving('turns', async (get) => {
    const lines = async (p) => (await get(p))[1].split('\n');
    const a = await lines('/join?n=ann');
    assert.deepStrictEqual(a.slice(1), ['WAITING', '.........', 'X -', '']);
    const b = await lines('/join?n=bob');
    assert.deepStrictEqual(b.slice(1), ['THEIR TURN', '.........', 'O ANN', '']);
    const move = async (p, c) => (await lines(`/move?k=${p[0]}&c=${c}`)).slice(1, 3).join(' ');
    assert.strictEqual(await move(b, 1), 'THEIR TURN .........');       // not their turn
    assert.strictEqual(await move(a, 5), 'THEIR TURN ....X....');
    assert.strictEqual(await move(b, 5), 'YOUR TURN ....X....');        // taken
    assert.strictEqual(await move(b, 10), 'YOUR TURN ....X....');
    await move(b, 1); await move(a, 3); await move(b, 2);
    assert.strictEqual(await move(a, 7), 'YOU WIN OOX.X.X..');
    assert.strictEqual(await move(b, 9), 'YOU LOSE OOX.X.X..');         // over
    assert.strictEqual((await get('/state?k=000000'))[0], 400);
    assert.strictEqual((await lines('/join?n=cy'))[1], 'WAITING');      // the next game
  });
});

test('create: a server project in place of the hello program', async () => {
  const base = tmpdir(), dir = path.join(base, 'kit-aa');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'new.sh'), 'mkdir -p "$1/core" "$1/platforms/aa"; echo hello > "$1/core/main.c"\nprintf \'program:\\n\\t@echo $(CURDIR)/%s.prg\\n\' "$2" > "$1/platforms/aa/Makefile"\n');
  const kit = { dir, desc: { machine: 'aa', commands: { new: 'sh new.sh {dir} {name}' }, template: { creates: 'platforms/aa', program: 'make -s program' } } };
  const root = path.join(base, 'talk');
  const r = await np.create({ root, name: 'talk', kits: [kit], run, server: 'chat' });
  assert.strictEqual(r.data.server.command, 'python3 server/chat.py');
  assert.deepStrictEqual(r.data.tests, st.kind('chat').tests);
  assert.match(fs.readFileSync(path.join(root, 'core', 'main.c'), 'utf8'), /A chat over a server/);
  const plain = await np.create({ root: path.join(base, 'plain'), name: 'plain', kits: [kit], run });
  assert.deepStrictEqual([plain.data.server, plain.data.tests], [undefined, np.FIRST_TESTS]);
  assert.ok(!fs.existsSync(path.join(base, 'plain', 'server')));
});
