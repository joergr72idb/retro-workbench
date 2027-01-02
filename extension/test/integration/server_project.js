// The project New project makes with a server, for tools/itest.sh (RWB_SERVER=highscore|chat|turns, RWB_MACHINES=c64,cpc for
// only some): node server_project.js KIND FOLDER FAMILY. FAMILY has the kits. The network libraries of the QL, the ZX Spectrum
// and the TI come from the kits' opt/, where their setups put them: a machine without its library is a failure, as for a user.
'use strict';
const fs = require('fs');
const path = require('path');
const np = require('../../src/newproject');
const kits = require('../../src/kits');
const { run } = require('../../src/runner');

const [, , kind, root, family] = process.argv;
(async () => {
  const only = (process.env.RWB_MACHINES || '').split(',').filter(Boolean);
  const list = np.newKits(fs.readdirSync(family).filter((d) => d.startsWith('development-kit-')).map((d) => kits.readKit(path.join(family, d))).filter(Boolean))
    .filter((k) => !only.length || only.includes(k.desc.machine));
  fs.mkdirSync(path.join(root, 'devkits'), { recursive: true });
  const r = await np.create({ root, name: kind, kits: list, run, server: kind });
  np.writeProject(root, r.data, [family]);
  const bad = r.results.filter((x) => !x.ok);
  if (bad.length || !r.results.length) { console.error(bad.map((x) => `${x.machine}: ${x.text}`).join('\n') || 'no kits'); process.exit(1); }
})();
