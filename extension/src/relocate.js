// Where the running program was loaded, on the machines that put programs anywhere: Amiga, Atari ST,
// QL and PC. Asks the system's own lists through the kit's MCP server, then compares the code in memory
// with the program file, so that another program or an older build is never taken for it.
// No VS Code in here.
'use strict';
const fs = require('fs');
const path = require('path');
const { HUNK, hunks, hex } = require('./symbols');
const { bytes, json } = require('./debugtext');
const { tosHeader, qdosXtcc } = require('./memory');

const SAMPLE = 48;

/** The program file's side: { code: Buffer, codeEnd, names, find(io) } or null (another format). */
const KINDS = {
  // TOS: GEMDOS's current process, its basepage knows where text starts; data and BSS follow it
  'tos-header': {
    read(program) {
      const b = fs.readFileSync(program);
      if (b.length < 28 || b.readUInt16BE(0) !== 0x601A) return null;
      return { code: b.subarray(28), codeEnd: b.readUInt32BE(2), size: tosHeader(b).total };
    },
    async places(io) {
      const sys = await io.long(0x4F2);
      const version = sys && await io.read(sys + 2, 2);
      if (!version) return [];
      const run = version[0] * 256 + version[1] < 0x0102 ? 0x602C : await io.long(sys + 0x28);
      const out = [];
      for (let p = await io.long(run), i = 0; p && i < 4; p = await io.long(p + 36), i++) out.push([await io.long(p + 8)]);   // then its parents
      return out;
    },
  },
  // QDOS: the job table, from the server's jobs tool; code and data are one piece
  'qdos-xtcc': {
    read(program) { const b = fs.readFileSync(program); let size = b.length; try { size = qdosXtcc(b).total; } catch { /* no dataspace known */ } return { code: b, size }; },
    async places(io) { return [...(await io.text('jobs', {})).matchAll(/\bcode \$([0-9A-F]+)/g)].map((m) => [parseInt(m[1], 16)]); },
  },
  // DOS: the owners of the memory blocks; a program's code starts 100h after its PSP
  'watcom-map': {
    read(program, file) {
      const dir = path.dirname(file), stem = path.basename(file).replace(/\.[^.]*$/, '').slice(0, 8).toLowerCase();
      const exe = fs.readdirSync(dir).find((f) => f.toLowerCase() === `${stem}.exe`);
      if (!exe) return null;
      const b = fs.readFileSync(path.join(dir, exe));
      // the header: the file's length in pages of 512 bytes, its own length, what DOS must add behind (BSS and stack)
      const last = b.readUInt16LE(2), head = b.readUInt16LE(8) * 16, size = (b.readUInt16LE(4) - (last ? 1 : 0)) * 512 + last - head + b.readUInt16LE(10) * 16;
      return { code: b.subarray(head), size };
    },
    async places(io) {
      const psp = [...(await io.text('dos_memory', {})).matchAll(/"owner": "([0-9A-F]{4})"/g)].map((m) => parseInt(m[1], 16));
      return [...new Set(psp)].filter((p) => p > 0x40).reverse().map((p) => [(p + 0x10) * 16]);
    },
  },
  // AmigaDOS: every process's command line module or its own segment list, one place per hunk
  'hunk-header': {
    read(program) {
      const b = fs.readFileSync(program), h = hunks(b);
      if (!h || !h.hunks.length || h.hunks[0].at === null) return null;
      return { code: b.subarray(h.hunks[0].at, h.hunks[0].at + h.hunks[0].size), codeEnd: h.hunks[0].size, hunks: h.hunks };
    },
    async places(io, image) {
      const out = [];
      for (const m of (await io.text('tasks', {})).matchAll(/\$([0-9A-F]+) process/g)) {
        const task = parseInt(m[1], 16), cli = await io.long(task + 172), array = await io.long(task + 128);
        for (const at of [cli && cli * 4 + 60, array && array * 4 + 12]) {
          const list = [];
          for (let s = at && await io.long(at); s && list.length < image.hunks.length; s = await io.long(s * 4)) list.push(s * 4 + 4);
          if (list.length === image.hunks.length) out.push(list);
        }
      }
      return out;
    },
  },
};

/** Whether programs of this kind (retrokit.json memory.read) are loaded at changing addresses. */
function moves(kind) { return !!KINDS[kind]; }

/** The names of a program that is not placed yet; for the Amiga from the program itself. */
function image(kind, program, file, names) {
  const i = KINDS[kind].read(program, file);
  return i && { ...i, kind, names, codeEnd: i.codeEnd || names.codeEnd || i.code.length };
}

/** Two pieces of the program's own code: main and the last function; a library's start is the same in every program. */
function samples(img) {
  const code = [...img.names].filter(([, a]) => a < HUNK && a + SAMPLE <= Math.min(img.codeEnd, img.code.length)).sort((a, b) => a[1] - b[1]);
  if (!code.length) return [];
  const main = code.find(([n]) => n === '_main') || code[0];
  return [...new Set([main[1], code[code.length - 1][1]])];
}

/** The program is at this place: most bytes are the file's (the loader changes addresses in the code). */
async function isAt(io, img, bases) {
  const at = samples(img);
  for (const a of at) {
    const mem = await io.read(bases[0] + a, SAMPLE);
    if (!mem || mem.filter((x, i) => x === img.code[a + i]).length < SAMPLE * 0.5) return false;
  }
  return at.length > 0;
}

/**
 * The load addresses, [base] or one per hunk; null when the program is not in memory (or another build is).
 * call(tool, args) -> { text, isError }; known: the last answer, only compared when it still holds.
 */
async function find(call, img, known, sign = '$') {
  const io = {
    async read(a, n) { const r = await call('read_memory', { addr: hex(a, sign), length: n }); return r.isError ? null : bytes(r.text, n); },
    async long(a) { const b = a ? await io.read(a, 4) : null; return b ? b[0] * 0x1000000 + b[1] * 0x10000 + b[2] * 256 + b[3] : 0; },
    async text(tool, args) { const r = await call(tool, args); const o = json(r.text); return r.isError ? '' : o && typeof o.result === 'string' ? o.result : r.text; },
  };
  if (known && await isAt(io, img, known)) return known;
  for (const p of await KINDS[img.kind].places(io, img)) if (p[0] && await isAt(io, img, p)) return p;
  return null;
}

/** The names at their addresses in memory. */
function place(names, bases) {
  const out = new Map();
  for (const [n, a] of names) {
    const base = bases[Math.floor(a / HUNK)];
    if (base !== undefined) out.set(n, base + (a % HUNK));
  }
  out.fold = names.fold;
  return out;
}

/** What the program takes there, as memory.segments: one piece, or the Amiga's hunks. */
function segments(img, bases) {
  const list = img.hunks ? img.hunks.map((h, i) => ({ name: `hunk ${i}`, start: bases[i], size: h.size })) : [{ name: 'program', start: bases[0], size: img.size || 0 }];
  return list.filter((x) => x.start !== undefined && x.size > 0).map(({ name, start, size }) => ({ name, start, end: start + size - 1 }));
}

module.exports = { moves, image, samples, find, place, segments };
