// RWB_INSPECT=updates (tools/itest.sh): two old kits (clones made by itest.sh: the ZX Spectrum's with GitHub as its origin,
// the Amiga's with the clone next door) go to their newest versions; a newer package of the workbench is checked and installed.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

module.exports = async function updates(api, step) {
  const s = api.state, W = path.dirname(s.found.kits[0].dir), up = path.join(W, '..', 'workbench');
  const by = (l, m) => l.find((u) => u.machine === m);
  let list;
  await step('the versions of old kits', async () => {
    assert.strictEqual(s.at.get('zx-spectrum').tag, 'v1.11');
    assert.strictEqual(s.at.get('amiga').tag, 'v1.10');
    list = await api.checkUpdates({ workbenchUrl: path.join(up, 'repo') });
    assert.ok(by(list, 'zx-spectrum') && by(list, 'amiga'), JSON.stringify(list));
    assert.strictEqual(by(list, undefined).to, '0.1.999');
    return list.map((u) => `${u.name}: ${u.from} -> ${u.to}`).join('\n');
  });
  await step('a kit with a changed file is left alone', async () => {
    const f = path.join(api.kitOf('zx-spectrum').dir, 'README.md'), was = fs.readFileSync(f);
    fs.appendFileSync(f, 'mine\n');
    try {
      const [r] = await api.updateNow({ machine: 'zx-spectrum' }, { quiet: true });
      assert.match(r.reason, /you have changed README\.md/);
      return r.reason;
    } finally { fs.writeFileSync(f, was); }
  });
  await step('both kits updated', async () => {
    const [z] = await api.updateNow({ machine: 'zx-spectrum' }, { quiet: true });
    const [a] = await api.updateNow({ machine: 'amiga' }, { quiet: true });
    assert.ok(z.ok && a.ok, `${z.reason} ${a.reason}`);
    assert.strictEqual(s.at.get('zx-spectrum').tag, by(list, 'zx-spectrum').to);
    assert.ok(z.news[0].text.length > 20);
    assert.ok(a.rebuild.includes('fs-uae'), JSON.stringify(a.rebuild));
    assert.deepStrictEqual(api.updateList().filter((u) => u.machine), []);
    return `${z.news.map((n) => `${n.tag} ${n.text}`).join('\n')}\nAmiga, to build again: ${a.rebuild}`;
  });
  await step('the workbench installs its new package', async () => {
    const file = 'retro-workbench-0.1.999.vsix';
    const get = async (url) => new Response(fs.readFileSync(path.join(up, path.basename(url))));
    const [r] = await api.updateNow({ workbench: true }, { quiet: true, download: { get } });
    assert.ok(r.ok, r.reason);
    const dir = fs.readdirSync(process.env.RWB_EXTENSIONS).find((d) => /retro-workbench-0\.1\.999/.test(d));
    assert.ok(dir, `${file} is not in ${fs.readdirSync(process.env.RWB_EXTENSIONS)}`);
    return dir;
  });
};
