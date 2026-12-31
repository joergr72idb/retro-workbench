// The command New project as a user runs it, through its three lists: in this folder, the machines, with a server or not
// (server: 0 = No, then the list's order). For index.js and handbook.js. A test of the functions below the command
// once missed that the command itself was broken.
'use strict';
const assert = require('assert');
const vscode = require('vscode');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cmd = (id, ...a) => vscode.commands.executeCommand(id, ...a);

module.exports = async function newProject(api, machines, server = 0, first = 2000) {
  let open = true, seen = '';
  const made = cmd('retroWorkbench.newProject');
  made.then(() => { open = false; }, () => { open = false; });
  await sleep(first);
  seen += ` place:${open}`;
  await cmd('quickInput.accept');                    // in this folder
  await sleep(1500);
  seen += ` machines:${open}`;
  const order = api.state.found.kits.map((k) => k.desc.machine);
  await cmd('quickInput.first');
  let at = 0;
  for (const i of machines.map((m) => order.indexOf(m)).sort((a, b) => a - b)) {
    for (; at < i; at++) await cmd('quickInput.next');
    await cmd('quickInput.toggleCheckbox');
    await sleep(300);
  }
  await sleep(700);
  await cmd('quickInput.accept');
  await sleep(1500);
  seen += ` server:${open}`;
  for (let i = 0; i < server; i++) await cmd('quickInput.next');
  await cmd('quickInput.accept');
  // the command gives up in time: a list that waits for ever would hang the whole round
  const r = await Promise.race([made, sleep(60000).then(() => 'still waiting after 60 s')]);
  assert.ok(r && r.results && r.results.length === machines.length && r.results.every((x) => x.ok),
    `New project: ${JSON.stringify(r && r.results || r)}; the lists were open:${seen} (a click elsewhere closes them)`);
  return r;
};
