// What investigate.js and freeze.js share: the energy on the screen, and where it is in the memory.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** The machines where the game keeps it in a word (investigate_more.c). */
const WORD = ['atari-st', 'amiga', 'ql', 'pc', 'ti99-4a'];
// their emulators give pictures only: read with the kit's own tool
const PICTURE = { cpc: ['cpctext.py', 'opt/cpcse/roms/Amstrad CPC 6128 OS (1985)(Amstrad).bin'], ql: ['qltext.py', 'opt/sqlux/roms/Minerva_1.98a1.bin'] };

/** The energy as the screen says it: the last one there, a console may keep older lines. */
const energyOf = (api, m, ask) => async () => {
  const number = (text) => Number(([...String(text || '').matchAll(/ENERGY (\d+)/gi)].at(-1) || [])[1]);
  if (!PICTURE[m]) return number((await ask({ cmd: 'screen' }, 'screen')).text);
  const kit = api.kitOf(m), [tool, rom] = PICTURE[m];
  const png = path.join(kit.dir, 'build', 'itest.png'), txt = path.join(kit.dir, 'build', 'itest.txt');
  const r = await api.state.mcp.get(m).callTool('screenshot', { path: png }, 10000);
  assert.ok(!r.isError, JSON.stringify(r).slice(0, 200));
  execFileSync('python3', ['-I', path.join(kit.dir, 'tools', tool), png, path.join(kit.dir, rom), txt]);
  return number(fs.readFileSync(txt, 'utf8'));
};

/** Search, play on until it is less, search on. */
async function find({ insp, ask, energy, size, log }) {
  let hits, again = false;
  const took = [];
  for (let round = 0; round < 8; round++) {
    await insp.handle({ cmd: 'pause' });
    const e = await energy(), t0 = Date.now();
    hits = await ask({ cmd: 'search', fresh: round === 0, how: round === 2 ? 'down' : 'is', value: String(e), size }, 'hits');
    took.push(Date.now() - t0);
    if (hits.error && /^nothing left/.test(hits.text) && !again) {   // stopped between the change and the picture: as a player would, once more
      log.push(`energy ${e}: ${hits.text}; a new search`);
      again = true; round = -1;
      await insp.handle({ cmd: 'continue' });
      await sleep(700);
      continue;
    }
    assert.ok(!hits.error, hits.text);
    log.push(`energy ${e}: ${hits.text}`);
    if (round > (size === 1 ? 2 : 1) && hits.rows.length && hits.rows.length <= 3) break;
    await insp.handle({ cmd: 'continue' });
    for (let i = 0; i < 30 && await energy() === e; i++) await sleep(200);
  }
  assert.ok(hits.rows.length >= 1 && hits.rows.length <= 3, hits.text);
  return { hits, took };
}

/** The test's lines; also in a file as they come, for a run that was cut off. */
const journal = () => {
  const lines = [], t0 = Date.now(), file = `${process.env.RESULT_FILE}.log`;
  fs.writeFileSync(file, '');
  return { push(x) { lines.push(x); fs.appendFileSync(file, `${String(Date.now() - t0).padStart(7)} ms ${x}\n`); }, join: (c) => lines.join(c) };
};

module.exports = { journal, sleep, WORD, energyOf, find };
