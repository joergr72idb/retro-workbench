// The project New project makes with a server, for tools/itest.sh (RWB_SERVER=highscore|chat|turns, RWB_MACHINES=c64,cpc for
// only some): node server_project.js KIND FOLDER FAMILY. FAMILY has the kits, and for the network of the QL and the
// ZX Spectrum also fujinet-ql and fujinet-network-zx-spectrum, for the TI's fujinet-network-ti99-4a; without them these are left out.
'use strict';
const fs = require('fs');
const path = require('path');
const np = require('../../src/newproject');
const kits = require('../../src/kits');
const { run } = require('../../src/runner');

const [, , kind, root, family] = process.argv;
const NEEDS = { ql: 'fujinet-ql', 'zx-spectrum': 'fujinet-network-zx-spectrum', 'ti99-4a': 'fujinet-network-ti99-4a' };
(async () => {
  const only = (process.env.RWB_MACHINES || '').split(',').filter(Boolean);
  const list = np.newKits(fs.readdirSync(family).filter((d) => d.startsWith('development-kit-')).map((d) => kits.readKit(path.join(family, d))).filter(Boolean))
    .filter((k) => !only.length || only.includes(k.desc.machine))
    .filter((k) => { const n = NEEDS[k.desc.machine], ok = !n || fs.existsSync(path.join(family, n)); if (!ok) console.log(`${k.desc.machine} left out: no ${n}`); return ok; });
  fs.mkdirSync(path.join(root, 'devkits'), { recursive: true });
  for (const k of list) { const n = NEEDS[k.desc.machine]; if (n) fs.symlinkSync(path.join(family, n), path.join(root, 'devkits', n)); }
  const r = await np.create({ root, name: kind, kits: list, run, server: kind });
  np.writeProject(root, r.data, [family]);
  const bad = r.results.filter((x) => !x.ok);
  if (bad.length || !r.results.length) { console.error(bad.map((x) => `${x.machine}: ${x.text}`).join('\n') || 'no kits'); process.exit(1); }
})();
