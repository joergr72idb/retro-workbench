'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../../src/relocate');
const S = require('../../src/symbols');
const I = require('../../src/inspector');

const MAPS = {
  watcom: 'Open Watcom Linker Version 2.0\n0000:0010+     tick_\n0000:0036      main_\n0000:01aa*     __do_exit_with_msg_\n018d:005c+     _score\n018d:005es     _lives\n',
  qld: 'ld v1.22  QL 68000 SROFF Linker\n_MAIN                0000028E             TEXT ../../core/main.o\n_TICK                00000246*            TEXT ../../core/main.o\n_SCORE               000034D2*            DATA ../../core/main.o\n',
  gnu: 'Archive member included\n\nLinker script and memory map\n\n .text          0x00000110       0xa4 /tmp/x.o\n                0x00000110                main\n                0x0000019a                tick\n                0x0000cd2c                        _etext = .\n                0x0000d64a                score\n',
};

test('maps of programs that are loaded anywhere: Watcom, qld, GNU ld, all as C names', () => {
  const w = S.parse(MAPS.watcom);
  assert.deepStrictEqual([...w].filter(([n]) => !n.startsWith('__')), [['_tick', 0x10], ['_main', 0x36], ['_score', 0x192C], ['_lives', 0x192E]]);
  assert.strictEqual(w.codeEnd, 0x18D0);
  const q = S.parse(MAPS.qld);
  assert.deepStrictEqual([...q], [['_main', 0x28E], ['_tick', 0x246], ['_score', 0x34D2]]);
  assert.ok(q.fold && S.resolve(q, 'Score').text === '$34D2', 'qld knows no small letters');
  assert.deepStrictEqual([...S.parse(MAPS.gnu)], [['_main', 0x110], ['_tick', 0x19A], ['_score', 0xD64A]]);
  assert.strictEqual(S.resolve(w, '$F3A3D', '0x').text, '0xF3A3D');
  assert.strictEqual(S.resolve(w, 'main', '0x').text, '0x0036');
});

const long = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32BE(x, 4 * i)); return b; };
const text = (s) => { const b = Buffer.alloc(Math.ceil(s.length / 4) * 4); b.write(s); return b; };
const CODE = Buffer.from(Array.from({ length: 256 }, (_, i) => (i * 37 + 11) & 255));

test('an Amiga program: hunks and their symbols, a stripped and a broken one', () => {
  const sym = (n, a) => Buffer.concat([long(text(n).length / 4), text(n), long(a)]);
  const b = Buffer.concat([long(0x3F3, 0, 2, 0, 1, 64, 2), long(0x3E9, 64), CODE, long(0x3EC, 1, 0, 8, 0), long(0x3F0), sym('_main', 16), sym('_tick', 160), long(0, 0x3F2),
    long(0x3EB, 2), long(0x3F0), sym('_score', 4), long(0, 0x3F2)]);
  const h = S.hunks(b);
  assert.deepStrictEqual([...h.names], [['_main', 16], ['_tick', 160], ['_score', S.HUNK + 4]]);
  assert.deepStrictEqual(h.hunks.map((x) => x.size), [256, 8]);
  assert.deepStrictEqual(b.subarray(h.hunks[0].at, h.hunks[0].at + 256), CODE);
  assert.deepStrictEqual([...R.place(h.names, [0x20000, 0x30000])], [['_main', 0x20010], ['_tick', 0x200A0], ['_score', 0x30004]]);
  assert.strictEqual(S.hunks(CODE), null);
  assert.ok(S.hunks(b.subarray(0, 60)), 'cut off: no exception');
});

/** A machine's memory as a kit's server shows it. */
function machine(parts, tools = {}) {
  const calls = [];
  const call = async (tool, args) => {
    calls.push(tool);
    if (tools[tool]) return { text: tools[tool], isError: false };
    assert.strictEqual(tool, 'read_memory');
    const a = parseInt(args.addr.replace(/^(\$|0x)/, ''), 16), out = [];
    for (let i = 0; i < args.length; i += 16) {
      const row = Array.from({ length: Math.min(16, args.length - i) }, (_, k) => { const p = parts.find(([at, b]) => a + i + k >= at && a + i + k < at + b.length); return p ? p[1][a + i + k - p[0]] : 0; });
      out.push(`${(a + i).toString(16).padStart(6, '0')}: ${row.map((x) => x.toString(16).padStart(2, '0')).join(' ')}   ....`);
    }
    return { text: out.join('\n'), isError: false };
  };
  return { call, calls };
}

test('Atari ST: the process from GEMDOS, found again with one look, another build is refused', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-st-'));
  try {
    const f = path.join(d, 'GAME.TOS'), head = Buffer.alloc(28);
    head.writeUInt16BE(0x601A, 0); head.writeUInt32BE(256, 2);
    fs.writeFileSync(f, Buffer.concat([head, CODE]));
    const img = R.image('tos-header', f, 'game.lbl', new Map([['_main', 16], ['_tick', 160], ['_score', 300]]));
    assert.deepStrictEqual(R.samples(img), [16, 160]);
    const moved = Buffer.from(CODE); moved.writeUInt32BE(0x12345678, 20);                // an address the loader changed
    const system = [[0x4F2, long(0xFC0000)], [0xFC0002, Buffer.from([1, 4])], [0xFC0028, long(0x5A8C)], [0x5A8C, long(0xE700)], [0xE700, long(0xE700, 0, 0xE800)], [0xE724, long(0)]];
    const ok = machine([...system, [0xE800, moved]]);
    assert.deepStrictEqual(await R.find(ok.call, img, null), [0xE800]);
    ok.calls.length = 0;
    assert.deepStrictEqual(await R.find(ok.call, img, [0xE800]), [0xE800]);
    assert.strictEqual(ok.calls.length, 2, 'only the two samples');
    assert.strictEqual(await R.find(machine([...system, [0xE800, Buffer.from(CODE).reverse()]]).call, img, [0xE800]), null);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('QL and PC: the job list, the owners of DOS\'s memory blocks', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-ql-'));
  try {
    const names = new Map([['_main', 16], ['_tick', 160]]);
    fs.writeFileSync(path.join(d, 'game'), CODE);
    const ql = R.image('qdos-xtcc', path.join(d, 'game'), 'game.MAP', names);
    assert.deepStrictEqual(await R.find(machine([[0xDC2F8, CODE]], { jobs: 'job 0 (id $0) SuperBASIC code $0DF268  pc $1\njob 1 (id $1) C_Program code $0DC2F8  pc $1' }).call, ql, null), [0xDC2F8]);
    const exe = Buffer.alloc(32); exe.write('MZ'); exe.writeUInt16LE(2, 8);
    fs.writeFileSync(path.join(d, 'GAME.EXE'), Buffer.concat([exe, CODE]));
    const pc = R.image('watcom-map', path.join(d, 'game.img'), path.join(d, 'game.map'), names);
    assert.deepStrictEqual(await R.find(machine([[0x26090, CODE]], { dos_memory: '[{"mcb": "02FF", "owner": "0008"}, {"mcb": "25F8", "owner": "25F9"}]' }).call, pc, null, '0x'), [0x26090]);
    assert.strictEqual(R.image('watcom-map', 'x', path.join(d, 'other.map'), names), null);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('what starts the program at the prompt', () => {
  assert.strictEqual(I.startText('RUN"{NAME}"', '/a b/build/game.bin'), 'RUN"GAME"');
  assert.strictEqual(I.startText('EXEC_W win1_{file}', '/x/game'), 'EXEC_W win1_game');
  assert.strictEqual(I.startText(undefined, '/x/game'), null);
});
