// Retro Workbench: the VS Code side. The kits do the work (make check / make / make run /
// make shot / make mcp); this file finds them, shows them and calls them.
'use strict';
const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const kits = require('./kits');
const project = require('./project');
const { run } = require('./runner');
const { McpClient, contentOf, argTemplate } = require('./mcp');
const panel = require('./panel');
const agents = require('./agents');
const problems = require('./problems');
const memory = require('./memory');
const inspector = require('./inspector');
const symbols = require('./symbols');
const nextline = require('./nextline');
const investigate = require('./investigate');
const updates = require('./updates');
const cpuhelp = require('./cpuhelp');
const machinehelp = require('./machinehelp');
const freezes = require('./freezes');
const clines = require('./lines');
const relocate = require('./relocate');
const real = require('./real');
const report = require('./report');
const debugtext = require('./debugtext');
const compare = require('./compare');
const newproject = require('./newproject');
const starters = require('./starters');
const ports = require('./ports');
const good = require('./good');
const projectTests = require('./tests');
const getkits = require('./getkits');
const web = require('./web');
const versions = require('./versions');
const { Server } = require('./server');
const crypto = require('crypto');

const state = {
  found: { kits: [], shadowed: [], broken: [] },
  project: null,
  server: null,     // the project's Server (retroworkbench.json "server"), or null
  targets: [],      // project machines with .kit
  otherKits: [],    // kits the project does not target
  status: new Map(),   // machine -> 'checking' | 'ready' | 'not ready'
  shots: new Map(),    // machine -> shot record for the panel
  mcp: new Map(),      // machine -> McpClient
  busy: new Map(),     // machine -> what runs now
  problems: new Map(), // machine -> compiler messages of its last build
  built: new Map(),    // machine -> { ok, size, errors, warnings } of its last build (the size overview)
  memory: new Map(),   // machine -> { file, results } or { missing } or { error } after its last build
  tests: new Map(),    // machine -> [{ name, ok, text, png, txt }] of its last tests (tests.js)
  disks: new Map(),    // machine -> { ok, image, when } or { ok: false, image, error } of its last disk image
  web: new Map(),      // 'machine:i' -> true while the web link's port answers (pollWeb)
  versions: new Map(), // machine -> [{ name, version }] from the kit's make versions (after a good make check)
  at: new Map(),       // machine -> { tag, ahead } the kit's version, or { reason } (updates.local)
  notes: new Map(),    // machine -> the note lines of its make check (e.g. another SDCC than the tested one)
};
let serverOut = null;   // the server's own output channel, made at its first start
let out, tree, treeView, shotPanel, ctx, diagnostics;

// ---- finding kits and the project ---------------------------------------------------------
function expand(p, base) {
  if (p === '~' || p.startsWith('~/')) p = path.join(os.homedir(), p.slice(1));
  return path.resolve(base || '/', p);
}

const warnedFolders = new Set();
/** The kit folders of the settings, without the ones kits cannot live in (each said once). */
function kitFolders() {
  const cfg = vscode.workspace.getConfiguration('retroWorkbench');
  const folders = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
  return cfg.get('kitFolders', []).filter((p) => String(p || '').trim()).map((p) => expand(p, folders[0])).filter((d) => {
    const bad = getkits.folderProblem(d, { mustExist: false });
    if (bad && !warnedFolders.has(d)) {
      warnedFolders.add(d);
      vscode.window.showWarningMessage(`Retro Workbench: the setting Kit Folders has ${bad}; it is left out.`, 'Open the setting')
        .then((go) => go && vscode.commands.executeCommand('workbench.action.openSettings', 'retroWorkbench.kitFolders'));
    }
    return !bad;
  });
}

function searchDirs() {
  const cfg = vscode.workspace.getConfiguration('retroWorkbench');
  const folders = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
  const dirs = kitFolders();
  if (cfg.get('searchNearProject', true))
    for (const f of folders) dirs.push(f, path.dirname(f), path.join(f, 'devkits'));
  return dirs;
}

function projectRoot() {
  const folders = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
  return folders.find((f) => fs.existsSync(path.join(f, project.FILE))) || null;
}

async function refresh() {
  if (!vscode.workspace.isTrusted) {          // Restricted Mode: no make check, an empty view (its
    state.found = { kits: [], shadowed: [], broken: [] };   // welcome text says why)
    state.project = null; state.targets = []; state.otherKits = [];
    tree.changed();
    return;
  }
  state.found = kits.findKits(searchDirs());
  kitsSeen = kitsNow();
  const root = projectRoot();
  state.project = root ? project.readProject(root) : null;
  await syncServer();
  const m = project.match(state.project, state.found.kits);
  state.targets = m.targets;
  state.otherKits = m.otherKits;
  for (const k of state.found.kits) state.status.set(k.desc.machine, 'checking');
  tree.changed();
  // the first line of the view; none without kits: the view's welcome text stands there then
  treeView.message = state.found.kits.length ? `Retro Workbench ${ctx.extension.packageJSON.version} · ${state.found.kits.length} kit${state.found.kits.length === 1 ? '' : 's'}` : undefined;
  await Promise.all(state.found.kits.map(async (k) => {
    state.at.set(k.desc.machine, await updates.local(k.dir, run));
    tree.changed();
    const r = await run(k.desc.commands.check, k.dir);
    state.status.set(k.desc.machine, r.code === 0 ? 'ready' : 'not ready');
    if (r.code !== 0) out.appendLine(`[${k.desc.machine}] make check: not ready\n${r.output.trim()}`);
    const nt = versions.notes(r.output);
    if (nt.length) state.notes.set(k.desc.machine, nt); else state.notes.delete(k.desc.machine);
    if (r.code !== 0 || !k.desc.commands.versions) state.versions.delete(k.desc.machine);     // else the old ones stay until the new are read
    else {
      const v = await run(k.desc.commands.versions, k.dir);
      if (v.code === 0) state.versions.set(k.desc.machine, versions.parse(v.output)); else state.versions.delete(k.desc.machine);
    }
    tree.changed();
  }));
}

function kitOf(machine) { return state.found.kits.find((k) => k.desc.machine === machine) || null; }
function targetOf(machine) { return state.targets.find((t) => t.machine === machine) || null; }

let extensionDir = null;
/** The icon of a kit, a plain computer in its maker's colour (retrokit.json "vendor": Atari, Commodore, ...): media/vendors/<vendor>.svg, or null. */
function vendorIcon(desc) {
  const v = desc && typeof desc.vendor === 'string' ? desc.vendor.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  if (!v || !extensionDir) return null;
  const f = path.join(extensionDir, 'media', 'vendors', `${v}.svg`);
  return fs.existsSync(f) ? vscode.Uri.file(f) : null;
}

// ---- the tree -----------------------------------------------------------------------------
class Tree {
  constructor() { this.emitter = new vscode.EventEmitter(); this.onDidChangeTreeData = this.emitter.event; }
  changed() { this.emitter.fire(); }

  getChildren(node) {
    if (!node) {
      const groups = [];
      const news = updateList();
      if (news.length) groups.push({ kind: 'group', id: 'updates', label: news.length === 1 ? 'Update' : `${news.length} updates`, items: news.map((u) => ({ kind: 'detail', label: `${u.name} ${u.to}`, description: `you have ${u.from}`, icon: 'cloud-download', contextValue: 'update', machine: u.machine, workbench: !u.machine,
        tooltip: u.machine ? `click: brings the kit to ${u.to}\n${kitOf(u.machine).dir}\nfiles you have changed stay as they are` : `click: downloads and installs ${u.to}`,
        command: { command: 'retroWorkbench.update', title: 'Update', arguments: [u.machine ? { machine: u.machine } : { workbench: true }] } })) });
      if (state.project) groups.push({ kind: 'group', id: 'targets', label: state.project.name, items: [...(state.server ? [{ kind: 'server' }] : []), ...state.targets.map((t) => machineNode(t.machine))] });
      const others = state.project ? state.otherKits : state.found.kits;
      if (others.length) groups.push({ kind: 'group', id: 'kits', label: state.project ? 'Other kits' : 'Kits', items: others.map((k) => machineNode(k.desc.machine)) });
      const problems = problemNodes();
      if (problems.length) groups.push({ kind: 'group', id: 'problems', label: 'Problems', items: problems });
      if (state.found.shadowed.length) groups.push({ kind: 'group', id: 'unused', label: 'Unused kit copies', collapsed: true,
        items: state.found.shadowed.map((k) => ({ kind: 'detail', label: path.basename(k.dir), description: `${k.desc.machine} comes from ${kitOf(k.desc.machine).dir}`, tooltip: `${k.dir}\nnot used: the first kit found for ${k.desc.machine} wins (${kitOf(k.desc.machine).dir})`, icon: 'copy', file: path.join(k.dir, 'retrokit.json') })) });
      if (!state.project && !state.found.kits.length) return [];
      return groups;
    }
    if (node.kind === 'group') return node.items;
    if (node.kind === 'machine') return detailNodes(node.machine);
    return [];
  }

  getTreeItem(node) {
    if (node.kind === 'group') {
      const it = new vscode.TreeItem(node.label, node.collapsed ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.Expanded);
      it.id = `group:${node.id}`;
      it.contextValue = `group-${node.id}`;
      if (node.id === 'targets') it.iconPath = new vscode.ThemeIcon('project');
      if (node.id === 'updates') it.iconPath = new vscode.ThemeIcon('cloud-download');
      if (node.id === 'problems') it.iconPath = new vscode.ThemeIcon('warning');
      return it;
    }
    if (node.kind === 'server') return serverItem();
    if (node.kind === 'machine') {
      const kit = kitOf(node.machine);
      const it = new vscode.TreeItem(kit ? kit.desc.name : node.machine, vscode.TreeItemCollapsibleState.Collapsed);
      it.id = `machine:${node.machine}`;
      if (!kit) {
        it.description = 'no kit installed';
        it.iconPath = new vscode.ThemeIcon('circle-slash');
        it.contextValue = 'missing';
        return it;
      }
      const st = state.busy.get(node.machine) || state.status.get(node.machine) || '';
      const connected = state.mcp.has(node.machine);
      const at = state.at.get(node.machine), to = updateList().find((u) => u.machine === node.machine);
      it.description = [st, at && at.tag && `${at.tag}${at.ahead ? `+${at.ahead}` : ''}${to ? ` (${to.to} is out)` : ''}`, connected && 'MCP'].filter(Boolean).join(' · ');
      // the vendor's sign; while busy the spinner, a kit that is not ready its error mark
      const sign = vendorIcon(kit.desc);
      it.iconPath = state.busy.has(node.machine) || st === 'checking' ? new vscode.ThemeIcon('loading~spin')
        : st === 'not ready' ? new vscode.ThemeIcon('error')
        : sign || new vscode.ThemeIcon(st === 'ready' ? 'pass' : 'circle-outline');
      it.tooltip = new vscode.MarkdownString(
        `**${kit.desc.name}** (${kit.desc.machine})\n\n${kit.dir}\n\n` +
        (st === 'not ready' ? 'make check says the kit is not ready: **Set up** runs its setup script.' : ''));
      it.contextValue = 'machine' + (kit.desc.mcp ? '-mcp' : '') + (connected ? '-connected' : '') + (st === 'not ready' ? '-notready' : '')
        + (state.project && !state.targets.some((t) => t.machine === node.machine) && newproject.newKits([kit]).length ? '-spare' : '')
        + (kit.desc.mcp && investigate.MACHINES[node.machine] ? '-investigate' : '') + (to ? '-update' : '');
      return it;
    }
    const it = new vscode.TreeItem(node.label, vscode.TreeItemCollapsibleState.None);
    it.description = node.description;
    it.tooltip = node.tooltip || `${node.label}${node.description ? ': ' + node.description : ''}`;
    if (node.icon) it.iconPath = new vscode.ThemeIcon(node.icon);
    if (node.file) it.command = { command: 'vscode.open', title: 'Open', arguments: [vscode.Uri.file(node.file)] };
    if (node.command) it.command = node.command;
    if (node.contextValue) it.contextValue = node.contextValue;
    return it;
  }
}

function machineNode(machine) { return { kind: 'machine', machine }; }

function detailNodes(machine) {
  const kit = kitOf(machine), t = targetOf(machine), d = kit ? kit.desc : {};
  const nodes = [];
  const add = (label, description, extra = {}) => { if (description) nodes.push({ kind: 'detail', label, description: String(description), ...extra }); };
  if (t) {
    add('program', path.relative(state.project.root, t.program) + (fs.existsSync(t.program) ? '' : ' (not built yet)'), { icon: 'file-binary' });
    add('build', t.build === null ? 'none' : `${t.build} in ${path.relative(state.project.root, t.dir) || '.'}`, { icon: 'tools' });
    add('shot', `${t.shot.ms} ms${t.shot.keys ? ', keys: ' + t.shot.keys : ''}${t.shot.command ? ', own: ' + t.shot.command : ''}`, { icon: 'device-camera' });
    const mine = projectTests.forMachine(state.project.tests, machine), tested = state.tests.get(machine);
    if (tested && tested.length) add('tests', projectTests.summary(tested).slice(7), { icon: tested.every((x) => x.ok) ? 'pass' : 'error', file: state.project.file,
      tooltip: tested.map((x) => `${x.ok ? 'passed' : 'FAILED'}: ${x.name}${x.ok ? '' : `\n  ${x.text}`}`).join('\n') });
    else if (mine.length) add('tests', `${mine.length} after the next Verify`, { icon: 'beaker', file: state.project.file });
    const mem = state.memory.get(machine);
    if (mem && mem.results) for (const x of mem.results)
      add('memory', x.text, { icon: x.level === 'error' ? 'error' : x.level === 'warning' ? 'warning' : 'dashboard', tooltip: `${x.text}\n${x.note}\nfrom ${mem.file}`, file: mem.file });
    else if (mem) add('memory', `not checked: ${mem.missing || mem.error}`, { icon: 'info' });
    else if (kit && kit.desc.memory) add('memory', 'checked after the next build', { icon: 'dashboard' });
    if (kit && kit.desc.commands.disk) {
      const dk = state.disks.get(machine), image = project.diskPath(t, (d.disk || {}).extension || '.img');
      if (dk && dk.ok) add('disk', `${path.relative(state.project.root, dk.image)} (${dk.when})`, { icon: 'save', tooltip: `${dk.image}\n${(d.disk || {}).note || ''}` });
      else if (dk) add('disk', `failed: ${dk.error}`, { icon: 'error' });
      else if (image) add('disk', `${path.relative(state.project.root, image)} after the next build`, { icon: 'save', tooltip: (d.disk || {}).note });
      else add('disk', `off ("disk": true in the project file, or Make disk image)`, { icon: 'save', tooltip: (d.disk || {}).note });
    }
  }
  if (kit) {
    for (const w of webLinks(machine))
      add(w.what, w.folder ? path.relative(kit.dir, w.folder) || '.' : `${w.up ? 'running' : 'starts with Run'} · ${w.url}`, {
        icon: w.folder ? 'folder-opened' : w.up ? 'globe' : 'circle-outline',
        tooltip: w.folder ? `${w.folder}\nopens in the file manager` : `${w.what}: ${w.url}\n${w.up ? 'answers now: click to open it in your browser' : 'does not answer: the machine is not running (Run starts it)'}`,
        command: { command: 'retroWorkbench.openWeb', title: 'Open', arguments: [{ machine, web: w.i }] },
        contextValue: w.url ? 'web-url' : 'web-folder', machine, web: w.i });
    for (const n of state.notes.get(machine) || []) add('note', n, { icon: 'warning', tooltip: `make check: ${n}` });
    const vs = state.versions.get(machine);
    if (vs && vs.length) add('versions', versions.summary(vs, 60), { icon: 'versions',
      tooltip: `Built on this computer (make versions):\n${vs.map((v) => `${v.name}: ${v.version}`).join('\n')}\n\nclick: copy for a bug report`,
      command: { command: 'retroWorkbench.copyVersions', title: 'Copy', arguments: [{ machine }] } });
    add('cpu', d.cpu, { icon: 'chip' });
    add('emulator', d.emulator, { icon: 'vm' });
    add('formats', (d.program.formats || []).join(', '), { icon: 'file' });
    if (d.network) add('network', typeof d.network === 'object' ? d.network.hardware : d.network, { icon: 'globe' });
    if (d.mcp) add('mcp', `${d.mcp.name} (${d.mcp.transport})${state.mcp.has(machine) ? ', connected' : ''}`, { icon: 'plug' });
    add('kit', kit.dir, { icon: 'folder', file: path.join(kit.dir, 'retrokit.json') });
  }
  return nodes;
}

function problemNodes() {
  const nodes = [];
  for (const k of state.found.broken)
    nodes.push({ kind: 'detail', label: path.basename(k.dir), description: k.problems.join('; '), icon: 'error', file: path.join(k.dir, 'retrokit.json') });
  // a wrong web link is skipped, the kit works on: a warning, not an error
  for (const k of state.found.kits) {
    const bad = web.validate(k.desc);
    if (bad.length) nodes.push({ kind: 'detail', label: path.basename(k.dir), description: `web links skipped: ${bad.join('; ')}`, icon: 'warning', file: path.join(k.dir, 'retrokit.json') });
  }
  if (state.project) {
    for (const p of state.project.problems)
      nodes.push({ kind: 'detail', label: project.FILE, description: p, icon: 'error', file: state.project.file });
    for (const t of state.targets.filter((x) => !x.kit))
      nodes.push({ kind: 'detail', label: t.machine, description: 'the project targets it, but no kit for it was found', icon: 'warning' });
  }
  return nodes;
}

// ---- the project's server -----------------------------------------------------------------
/** state.server after the project file was read: a changed entry stops the old server (if ours). */
async function syncServer() {
  const want = state.project && state.project.server, have = state.server;
  if (have && want && JSON.stringify(have.settings) === JSON.stringify(want)) { have.look(); return; }
  if (have) { state.server = null; if (have.own) { out.appendLine('server: its entry in the project file changed, stopping the old one'); await have.stop(); } }
  if (!want) return;
  const s = state.server = new Server(want, {
    log: (t) => { serverOut = serverOut || vscode.window.createOutputChannel('Retro Workbench: Server'); serverOut.append(t); },
    onChange: () => tree.changed(),
    onExit: (code) => vscode.window.showWarningMessage(`${want.name} ended by itself (exit ${code}).`, 'Show log').then((a) => { if (a) showServerLog(); }),
  });
  s.look();
}
function showServerLog() { if (serverOut) serverOut.show(true); else vscode.window.showInformationMessage('No server log yet: the workbench has not started the server.'); }
function noServer() {
  vscode.window.showInformationMessage(`The project has no server: "server": { "command": ..., "port": ... } in ${project.FILE}.`);
  return false;
}
/** Starts the server; false (and a message) when it cannot be used. */
async function startServer() {
  const s = state.server;
  if (!s) return noServer();
  const ok = await s.start();
  if (!ok && s.state === 'failed') vscode.window.showErrorMessage(`${s.settings.name} did not start: ${s.detail}`, 'Show log').then((a) => { if (a) showServerLog(); });
  return ok;
}
async function stopServer() {
  const s = state.server;
  if (!s) return noServer();
  const stopped = await s.stop();
  if (!stopped && s.state === 'elsewhere') vscode.window.showInformationMessage(`${s.settings.name}: ${s.detail}. The workbench stops only a server it started.`);
  return stopped;
}
function serverItem() {
  const s = state.server;
  const it = new vscode.TreeItem(s ? s.settings.name : 'Server', vscode.TreeItemCollapsibleState.None);
  it.id = 'server';
  if (!s) return it;
  const running = s.state === 'running' || s.state === 'elsewhere';
  it.description = `${s.state === 'elsewhere' ? 'running (started elsewhere)' : s.state} · port ${s.settings.port}`;
  it.tooltip = `${s.settings.command}\nin ${s.settings.dir}${s.detail ? `\n${s.detail}` : ''}\nclick: its log`;
  it.iconPath = new vscode.ThemeIcon(s.state === 'starting' || s.state === 'stopping' ? 'loading~spin' : s.state === 'failed' ? 'error' : running ? 'server-process' : 'server');
  it.contextValue = s.own ? 'server-own' : s.state === 'elsewhere' ? 'server-elsewhere' : 'server-stopped';
  it.command = { command: 'retroWorkbench.serverLog', title: 'Show the log' };
  return it;
}

// ---- running the kits ---------------------------------------------------------------------
function machineArg(arg) {
  if (typeof arg === 'string') return arg;
  if (arg && arg.machine) return arg.machine;
  return null;
}

async function pickMachine(prompt) {
  const items = state.found.kits.map((k) => ({ label: k.desc.name, description: k.desc.machine, machine: k.desc.machine }));
  const p = await vscode.window.showQuickPick(items, { placeHolder: prompt });
  return p ? p.machine : null;
}

/** The program file for a machine: the project's, else one the user picks (remembered). */
async function programFor(machine, ask = true) {
  const t = targetOf(machine);
  if (t) return t.program;
  const key = `program:${machine}`;
  const last = ctx.workspaceState.get(key);
  if (!ask) return last || null;
  const kit = kitOf(machine);
  const exts = (kit.desc.program.formats || []).filter((f) => /^\w+$/.test(f));
  const pick = await vscode.window.showOpenDialog({
    canSelectMany: false, title: `Program for the ${kit.desc.name}`, openLabel: 'Use this program',
    defaultUri: last ? vscode.Uri.file(last) : (vscode.workspace.workspaceFolders || [])[0]?.uri,
    filters: exts.length ? { [kit.desc.name]: exts, 'All files': ['*'] } : undefined,
  });
  if (!pick || !pick[0]) return null;
  await ctx.workspaceState.update(key, pick[0].fsPath);
  return pick[0].fsPath;
}

async function busy(machine, what, fn) {
  if (state.busy.has(machine)) {
    vscode.window.showWarningMessage(`${kitOf(machine)?.desc.name || machine}: ${state.busy.get(machine)} is still running.`);
    return null;
  }
  state.busy.set(machine, what);
  tree.changed();
  try { return await fn(); } finally { state.busy.delete(machine); tree.changed(); }
}

function logRun(machine, cmd, cwd) {
  out.appendLine(`\n[${machine}] ${cwd}$ ${cmd}`);
  return (s) => out.append(s);
}

async function build(machine, signal) {
  const kit = kitOf(machine), t = targetOf(machine);
  const cmd = t ? t.build : kit.desc.commands.build;
  const cwd = t ? t.dir : kit.dir;
  if (!cmd) return { code: 0, output: '' };
  return busy(machine, 'building', async () => {
    state.problems.delete(machine);
    state.memory.delete(machine);
    state.tests.delete(machine);
    state.built.delete(machine);
    state.disks.delete(machine);
    publishProblems();
    const r = await run(cmd, cwd, { log: logRun(machine, cmd, cwd), signal });
    if (r.code !== 0) out.appendLine(`[${machine}] build failed (exit ${r.code})`);
    const found = problems.parse(r.output, cwd, { gccName: problems.gccNameOf(kit.desc), includeName: problems.includeNameOf(kit.desc) });
    state.problems.set(machine, found);
    publishProblems();
    r.errors = found.filter((d) => d.severity === 'error').length;
    r.warnings = found.filter((d) => d.severity === 'warning').length;
    if (r.code === 0 && r.errors) {
      // some compilers report errors and still exit with 0 (C68's qcc): the build failed all the same
      out.appendLine(`[${machine}] build failed: exit 0, but the compiler reported ${r.errors} errors`);
      r.code = 1;
    }
    if (r.code === 0) {
      const m = checkMemory(machine);
      if (m && m.results && m.results.some((x) => x.level === 'error')) {
        out.appendLine(`[${machine}] build failed: the program does not fit (${m.results.filter((x) => x.level === 'error').map((x) => x.text).join('; ')})`);
        r.code = 1;
        r.memory = true;
      }
    }
    if (r.code === 0 && t && t.disk && kit.desc.commands.disk) {
      const d = await diskRun(machine, signal);
      r.disk = d;
      if (!d.ok) { out.appendLine(`[${machine}] build failed: no disk image (${d.error})`); r.code = 1; r.diskFailed = true; }
    }
    if (t) {
      let size;
      if (r.code === 0 || r.memory) try { size = fs.statSync(t.program).size; } catch { /* no program */ }
      state.built.set(machine, { ok: r.code === 0, size, errors: r.errors, warnings: r.warnings });
    }
    updatePanel();
    return r;
  });
}

/**
 * The kit's disk image of the machine's program (retrokit.json commands.disk, make disk), where
 * the project file says (project.diskPath): { ok, image, error }. Kept in state.disks for the tree.
 */
async function diskRun(machine, signal) {
  const kit = kitOf(machine), t = targetOf(machine);
  const image = project.diskPath(t || { disk: true, program: '' }, (kit.desc.disk || {}).extension || '.img');
  if (!t || !image) return { ok: false, error: 'only for machines in the project file' };
  if (!fs.existsSync(t.program)) return { ok: false, error: `${t.program} does not exist - build first` };
  const cmd = kits.fill(kit.desc.commands.disk, { file: t.program, image });
  const r = await run(cmd, kit.dir, { log: logRun(machine, cmd, kit.dir), signal });
  const ok = r.code === 0 && fs.existsSync(image);
  const rec = ok ? { ok, image, when: new Date().toLocaleTimeString() }
    : { ok, image, error: r.code !== 0 ? `make disk: exit ${r.code}, ${r.output.trim().split('\n').slice(-1)[0] || ''}` : `${image} was not written` };
  state.disks.set(machine, rec);
  if (ok) out.appendLine(`[${machine}] disk image: ${image}`);
  tree.changed();
  return rec;
}

const reports = new Set();       // the report.md files of this session: saving one packs its zip again

/**
 * A problem report: a folder with report.md and the last pictures, and the zip of it: { dir, zip, text }.
 * machine: null = the workbench as a whole. Personal things are taken out; nothing is sent.
 */
async function makeReport(machine, what) {
  const kit = machine ? kitOf(machine) : null, now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  const dir = path.join(shotStore(), 'reports', `retro-problem-${machine || 'workbench'}-${stamp}`);
  fs.mkdirSync(dir, { recursive: true });
  const rows = [['Retro Workbench', ctx.extension.packageJSON.version], ['VS Code', `${vscode.version}${vscode.env.remoteName ? ` (${vscode.env.remoteName})` : ''}`], ...report.computer()];
  try { const f = fs.statfsSync(kit ? kit.dir : shotStore()); rows.push([kit ? 'Free disk space for the kit' : 'Free disk space', `${Math.round(f.bavail * f.bsize / 2 ** 30)} GB`]); } catch { /* not in this Node */ }
  if (!vscode.workspace.isTrusted) rows.push(['Folder', 'not trusted (Restricted Mode): no kits are looked for']);
  for (const b of state.found.broken) rows.push(['Kit that cannot be read', `${b.dir}: ${b.error || (b.problems || []).join(', ')}`]);
  const list = (kit ? [kit] : state.found.kits).map((k) => ({ name: k.desc.name, machine: k.desc.machine, state: state.status.get(k.desc.machine) || 'not checked',
    versions: versions.summary(state.versions.get(k.desc.machine) || [], 400), notes: state.notes.get(k.desc.machine) }));
  let check = null;
  if (kit) { const r = await run(kit.desc.commands.check, kit.dir); list[0].state = r.code === 0 ? 'ready' : 'not ready'; check = { title: `make check (exit ${r.code})`, text: report.tail(r.output, 80) }; }
  const shots = [];
  for (const m of kit ? [machine] : state.shots.keys()) {
    const s = state.shots.get(m);
    if (!s) continue;
    let picture = null;
    if (s.png && fs.existsSync(s.png)) { picture = `shot-${m}.png`; fs.copyFileSync(s.png, path.join(dir, picture)); }
    shots.push({ name: s.name, detail: `${s.state}${s.when ? `, ${s.when}` : ''}${s.detail ? `, ${s.detail}` : ''}`, text: s.txt ? report.tail(s.txt, 60) : null, picture });
  }
  const file = state.project && path.join(state.project.root, project.FILE);
  const text = report.clean(report.markdown({ what, when: now.toLocaleString(), rows, kits: list, check,
    logs: kit ? report.logs(kit.dir) : [], shots, project: file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : null, output: report.tail(out.last(), 300) }));
  fs.writeFileSync(path.join(dir, 'report.md'), text);
  reports.add(path.join(dir, 'report.md'));
  return { dir, zip: report.pack(dir), text };
}

/** Shows a file in the system's file manager; from WSL in the Windows Explorer. */
async function showInFolder(file) {
  if (vscode.env.remoteName === 'wsl') {
    await run(`explorer.exe /select,"$(wslpath -w '${file.replace(/'/g, "'\\''")}')"`, path.dirname(file));       // its exit code means nothing
  } else if (vscode.env.remoteName) { await vscode.env.clipboard.writeText(file); vscode.window.showInformationMessage(`The path is in the clipboard: ${file}`); }
  else await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(file));
}

/** Report a problem: which machine, what happened, then the report to look over. */
async function reportProblem(arg) {
  let machine = machineArg(arg);
  if (!machine && state.found.kits.length) {
    const p = await vscode.window.showQuickPick([{ label: 'The workbench, or several machines', machine: null },
      ...state.found.kits.map((k) => ({ label: k.desc.name, description: state.status.get(k.desc.machine), machine: k.desc.machine }))], { placeHolder: 'What is the problem with?' });
    if (!p) return null;
    machine = p.machine;
  }
  if (machine && !kitOf(machine)) machine = null;
  const what = await vscode.window.showInputBox({ prompt: 'What happened? One sentence is enough, you can write more in the report', placeHolder: 'I clicked Run and ...', ignoreFocusOut: true });
  if (what === undefined) return null;
  const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Writing the problem report ...' }, () => makeReport(machine, what.trim()));
  await vscode.window.showTextDocument(vscode.Uri.file(path.join(r.dir, 'report.md')));
  out.appendLine(`problem report: ${r.zip}`);
  vscode.window.showInformationMessage(`${path.basename(r.zip)} is ready, nothing was sent. Look the report over; when you change and save it, the zip follows.`, 'Show the zip', 'Copy the text', 'Open GitHub issues')
    .then(async (a) => {
      if (a === 'Show the zip') await showInFolder(r.zip);
      if (a === 'Copy the text') await vscode.env.clipboard.writeText(fs.readFileSync(path.join(r.dir, 'report.md'), 'utf8'));
      if (a === 'Open GitHub issues') await vscode.env.openExternal(vscode.Uri.parse('https://github.com/joergr72idb/retro-workbench/issues'));
    });
  return r;
}

/** Where the real machine's programs go (the user's own settings: addresses and folders do not belong in a project). */
function realTarget(machine) {
  const all = vscode.workspace.getConfiguration('retroWorkbench').get('realMachines') || {};
  return all[machine] ? real.parse(all[machine]) : null;
}

/** Asks where the real machine's programs go and keeps it; the target, or null (nothing chosen). */
async function askRealTarget(machine) {
  const kit = kitOf(machine), m4 = (kit.desc.network || {}).hardware === 'm4';
  let value = null;
  const way = !m4 ? 'folder' : (await vscode.window.showQuickPick([
    { label: 'The M4 card, over the network', detail: 'uploads the program and starts it on the CPC', way: 'm4' },
    { label: 'A folder', detail: 'gets a disk image: an SD card, a TNFS server\'s folder', way: 'folder' }],
  { placeHolder: `How does a program get to your ${kit.desc.name}?` }) || {}).way;
  if (way === 'm4') {
    value = await vscode.window.showInputBox({ prompt: 'The M4\'s address in your network, with a folder on its SD card if you like (it has to exist)', value: 'm4://192.168.', ignoreFocusOut: true,
      validateInput: (v) => (/^m4:/i.test(v.trim()) ? real.parse(v).error : 'starts with m4://') || null });
  } else if (way === 'folder') {
    const d = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: 'Send programs here',
      title: `Where do programs for the real ${kit.desc.name} go? (the folder your TNFS server shares, an SD card, a stick)` });
    value = d && d[0] ? d[0].fsPath : null;
  }
  if (!value) return null;
  const conf = vscode.workspace.getConfiguration('retroWorkbench');
  await conf.update('realMachines', { ...(conf.get('realMachines') || {}), [machine]: value.trim() }, vscode.ConfigurationTarget.Global);
  return real.parse(value);
}

/** Builds, then sends the program to the real machine: { ok, at, error }. opts.sure: no question about replacing (tests). */
async function sendReal(machine, opts = {}) {
  const kit = kitOf(machine), t = targetOf(machine);
  if (!t) { vscode.window.showInformationMessage(`${kit.desc.name}: only for machines in the project file.`); return { ok: false, error: 'not in the project' }; }
  const target = realTarget(machine) || await askRealTarget(machine);
  if (!target) return { ok: false, error: 'no target' };
  const fail = (error) => {
    out.appendLine(`[${machine}] to the real machine: ${error}`);
    vscode.window.showErrorMessage(`${kit.desc.name}: not sent. ${error}`, 'Change where it goes')
      .then((a) => a && vscode.commands.executeCommand('workbench.action.openSettings', 'retroWorkbench.realMachines'));
    return { ok: false, error };
  };
  if (target.error) return fail(target.error);
  const b = await build(machine);
  if (b.code !== 0) return fail('the build failed.');
  let file = t.program;
  if (target.kind === 'folder' && kit.desc.commands.disk) {
    // the image is made in our own storage: the project may not want one ("disk" in the project file)
    const ext = (kit.desc.disk || {}).extension || path.extname(t.program), dir = path.join(shotStore(), 'real', machine);
    fs.mkdirSync(dir, { recursive: true });
    file = path.join(dir, path.basename(t.program, path.extname(t.program)) + ext);
    const cmd = kits.fill(kit.desc.commands.disk, { file: t.program, image: file });
    const r = await run(cmd, kit.dir, { log: logRun(machine, cmd, kit.dir) });
    if (r.code !== 0 || !fs.existsSync(file)) return fail(`make disk: exit ${r.code}, see the output "Retro Workbench".`);
  }
  // someone else's file of the same name is not replaced without asking
  const key = `sent:${machine}`, place = `${JSON.stringify(target)} ${path.basename(file)}`;
  const strange = target.kind === 'm4' || fs.existsSync(path.join(target.dir, path.basename(file)));
  if (!opts.sure && strange && ctx.workspaceState.get(key) !== place) {
    const where = target.kind === 'm4' ? `the M4's SD card (${target.host}/${target.dir})` : target.dir;
    const go = await vscode.window.showWarningMessage(`Send ${path.basename(file)} to ${where}? A file of that name there is replaced.`, { modal: true }, 'Send');
    if (go !== 'Send') return { ok: false, error: 'not wanted' };
  }
  try {
    let at;
    if (target.kind === 'm4') {
      at = await real.upload(target, file);
      await real.start(target, at);
      vscode.window.showInformationMessage(`${kit.desc.name}: ${at} is on the M4's SD card and was told to start.`);
    } else {
      at = real.copy(target, file);
      vscode.window.showInformationMessage(`${kit.desc.name}: ${path.basename(at)} is in ${target.dir}. With a FujiNet: mount it from there.`);
    }
    await ctx.workspaceState.update(key, place);
    out.appendLine(`[${machine}] to the real machine: ${at}`);
    return { ok: true, at };
  } catch (e) { return fail(e.message); }
}

async function makeDisk(machine) {
  const kit = kitOf(machine), t = targetOf(machine);
  if (!kit.desc.commands.disk) { vscode.window.showInformationMessage(`${kit.desc.name}: this kit has no disk image (no commands.disk in its retrokit.json).`); return null; }
  if (!t) { vscode.window.showInformationMessage('A disk image needs the machine in the project file (retroworkbench.json): its program.'); return null; }
  if (!fs.existsSync(t.program)) { const b = await build(machine); if (!b || b.code !== 0) return buildFailed(machine, b); }
  const d = await busy(machine, 'disk image', () => diskRun(machine));
  if (d.ok) vscode.window.showInformationMessage(`${kit.desc.name}: disk image ${path.relative(state.project.root, d.image)}`, 'Reveal').then((a) => { if (a) vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(d.image)); });
  else vscode.window.showErrorMessage(`${kit.desc.name}: no disk image - ${d.error}`, 'Show output').then((a) => { if (a) out.show(true); });
  return d;
}

/**
 * The program's memory use against the kit's limits (retrokit.json "memory"), for project targets
 * after a good build. Kept in state.memory for the tree, the Problems view and AGENTS.md.
 */
function checkMemory(machine) {
  const kit = kitOf(machine), t = targetOf(machine);
  state.memory.delete(machine);
  if (!t || !kit || !kit.desc.memory) { publishProblems(); return null; }
  const where = memory.locate(kit.desc.memory, { program: t.program, dir: t.dir, map: t.map });
  let rec;
  if (where.missing) rec = { missing: where.missing };
  else {
    try {
      rec = { file: where.file, results: memory.check(kit.desc.memory, where.file) };
      for (const x of rec.results) out.appendLine(`[${machine}] memory ${x.level === 'ok' ? '' : x.level.toUpperCase() + ' '}${x.text}`);
    } catch (e) { rec = { file: where.file, error: e.message }; }
  }
  if (rec.missing) out.appendLine(`[${machine}] memory: not checked, ${rec.missing}`);
  if (rec.error) out.appendLine(`[${machine}] memory: ${rec.error} (${rec.file})`);
  state.memory.set(machine, rec);
  publishProblems();
  tree.changed();
  return rec;
}

/** The size overview's rows (memory.overview): the project's machines built since VS Code started. */
function sizeOverview() {
  return memory.overview(state.targets.filter((t) => state.built.has(t.machine)).map((t) => ({
    machine: t.machine, name: kitOf(t.machine)?.desc.name || t.machine, ...state.built.get(t.machine), memory: state.memory.get(t.machine) })));
}

/** The line of a machine's entry in retroworkbench.json (0 if not found), for the Problems view. */
function projectLine(machine) {
  try {
    const lines = fs.readFileSync(state.project.file, 'utf8').split('\n');
    const i = lines.findIndex((l) => l.includes(`"${machine}"`));
    return i < 0 ? 0 : i;
  } catch { return 0; }
}

/**
 * The compiler messages of every machine's last build in the Problems view. Kept per machine and
 * put together per file: a shared C core built by several kits shows each machine's messages,
 * the machine in the source column (c64 (cc65), cpc (sdcc)).
 */
function publishProblems() {
  if (!diagnostics) return;
  const SEV = { error: vscode.DiagnosticSeverity.Error, warning: vscode.DiagnosticSeverity.Warning, info: vscode.DiagnosticSeverity.Information };
  const byFile = new Map();
  for (const [machine, list] of state.problems) {
    for (const d of list) {
      const line = Math.max(0, d.line - 1), col = Math.max(0, d.column - 1);
      const range = d.column ? new vscode.Range(line, col, line, col + 1) : new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER);
      const diag = new vscode.Diagnostic(range, d.message, SEV[d.severity]);
      diag.source = `${machine} (${d.tool})`;
      if (d.code) diag.code = d.code;
      if (!byFile.has(d.file)) byFile.set(d.file, []);
      byFile.get(d.file).push(diag);
    }
  }
  // a program that does not fit (error) or nearly (warning): on its machine in retroworkbench.json
  for (const [machine, rec] of state.memory) {
    if (!rec.results || !state.project) continue;
    for (const x of rec.results.filter((y) => y.level !== 'ok')) {
      const line = projectLine(machine);
      const diag = new vscode.Diagnostic(new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER),
        `${machine}: ${x.level === 'error' ? 'does not fit' : 'nearly full'}: ${x.text}${x.note ? ` - ${x.note}` : ''}`,
        SEV[x.level]);
      diag.source = `${machine} (memory)`;
      if (!byFile.has(state.project.file)) byFile.set(state.project.file, []);
      byFile.get(state.project.file).push(diag);
    }
  }
  // a test that did not find its text: on the test in retroworkbench.json
  if (state.project && [...state.tests.values()].some((l) => l.some((x) => !x.ok))) {
    let text = '';
    try { text = fs.readFileSync(state.project.file, 'utf8'); } catch { /* the messages go to line 1 */ }
    for (const [machine, list] of state.tests) for (const x of list.filter((y) => !y.ok)) {
      const line = projectTests.lineOf(text, x.name);
      const diag = new vscode.Diagnostic(new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER), `${machine}: ${x.name}: ${x.text}`, SEV.error);
      diag.source = `${machine} (test)`;
      if (!byFile.has(state.project.file)) byFile.set(state.project.file, []);
      byFile.get(state.project.file).push(diag);
    }
  }
  diagnostics.clear();
  for (const [file, list] of byFile) diagnostics.set(vscode.Uri.file(file), list);
}

function buildFailed(machine, r) {
  const counts = r.memory ? ' The program does not fit into memory.' : r.errors || r.warnings ? ` ${r.errors} errors, ${r.warnings} warnings.` : '';
  const actions = r.memory || r.errors || r.warnings ? ['Show Problems', 'Show Output'] : ['Show Output'];
  vscode.window.showErrorMessage(`${kitOf(machine).desc.name}: build failed (exit ${r.code}).${counts}`, ...actions).then((a) => {
    if (a === 'Show Problems') vscode.commands.executeCommand('workbench.actions.view.problems');
    if (a === 'Show Output') out.show(true);
  });
}

function shotStoreDir() {
  const base = state.project ? state.project.root
    : (vscode.workspace.workspaceFolders || [])[0]?.uri.fsPath;
  return base ? path.join(base, '.retroworkbench') : path.join(ctx.globalStorageUri.fsPath, 'retroworkbench');
}
function shotStore() {
  const dir = shotStoreDir();
  fs.mkdirSync(path.join(dir, 'shots'), { recursive: true });
  const gi = path.join(dir, '.gitignore');
  if (!fs.existsSync(gi)) fs.writeFileSync(gi, '# written by Retro Workbench: shots and other local results\n*\n');
  return dir;
}

/** One run of the machine's shot command with ms and keys; what it writes is copied to DEST. */
async function shootTo(machine, file, { ms, keys, dest, signal }) {
  const kit = kitOf(machine), t = targetOf(machine);
  // the project's own shot (a bridge or driver around the emulator), else the kit's
  const own = t && t.shot.command;
  const cmd = kits.fill(own || kit.desc.commands.shot, { file, ms, keys });
  const cwd = own ? t.dir : kit.dir;
  const outputs = own ? t.shot.outputs : kits.shotFiles(kit.desc);
  // the shot files of an earlier run go first: a shot that writes nothing must not show old ones
  for (const rel of outputs) fs.rmSync(path.join(cwd, rel), { force: true });
  const r = await run(cmd, cwd, { log: logRun(machine, cmd, cwd), signal });
  fs.mkdirSync(dest, { recursive: true });
  for (const f of fs.readdirSync(dest)) fs.rmSync(path.join(dest, f), { force: true });
  if (r.code === 0) {
    for (const rel of outputs) {
      const src = path.join(cwd, rel);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dest, path.basename(rel)));
    }
  }
  fs.writeFileSync(path.join(dest, 'command.txt'), `${cwd}$ ${cmd}\nexit ${r.code}\n`);
  const png = path.join(dest, 'shot.png'), txt = path.join(dest, 'shot.txt');
  return { ...r, dest, png: r.code === 0 && fs.existsSync(png) ? png : null,
    txt: r.code === 0 && fs.existsSync(txt) ? fs.readFileSync(txt, 'utf8') : null };
}

async function shot(machine, opts = {}) {
  const kit = kitOf(machine), t = targetOf(machine);
  const file = opts.file || await programFor(machine);
  state.tests.delete(machine);              // they were about the shot before this one
  if (!file) return null;
  if (!fs.existsSync(file)) {
    vscode.window.showErrorMessage(`${kit.desc.name}: ${file} does not exist - build first.`);
    return null;
  }
  const ms = opts.ms ?? (t ? t.shot.ms : vscode.workspace.getConfiguration('retroWorkbench').get('shotMs', project.DEFAULT_SHOT_MS));
  const keys = opts.keys ?? (t ? t.shot.keys : '');
  const record = { machine, name: kit.desc.name, state: 'running', when: '', png: null, txt: null, detail: `${ms} ms${keys ? ', keys: ' + keys : ''}` };
  state.shots.set(machine, record);
  updatePanel();
  return busy(machine, 'shot', async () => {
    const r = await shootTo(machine, file, { ms, keys, dest: path.join(shotStore(), 'shots', machine), signal: opts.signal });
    Object.assign(record, {
      state: r.code === 0 ? 'ok' : 'failed',
      when: new Date().toLocaleTimeString(),
      png: r.png, txt: r.txt,
      detail: r.code === 0 ? record.detail : `exit ${r.code}\n${r.output.trim().split('\n').slice(-8).join('\n')}`,
    });
    goodCheck(record);
    updatePanel();
    return r;
  });
}

/**
 * The project's tests on one machine, after its shot: the ones without keys look at that shot, each other
 * one starts the program again. Results go to state.tests, the machine's card and the Problems view; the
 * screens of the runs are kept in .retroworkbench/tests/<machine>/. Returns the results.
 */
async function runTests(machine, signal, report = () => {}) {
  const t = targetOf(machine), rec = state.shots.get(machine);
  const todo = t && state.project ? projectTests.forMachine(state.project.tests, machine) : [];
  state.tests.delete(machine);
  if (!todo.length || !rec || rec.state !== 'ok') { publishProblems(); return []; }
  const base = path.join(shotStore(), 'tests', machine);
  fs.rmSync(base, { recursive: true, force: true });
  const keysAdd = !t.shot.command && !!(((kitOf(machine).desc.shot || {}).shot_ms || {}).keys_add);
  const results = [];
  await busy(machine, 'tests', async () => {
    for (const test of todo) {
      if (signal && signal.aborted) break;
      report(test.name);
      const p = projectTests.plan(t.shot, test, keysAdd);
      let r;
      if (!p) r = { ...projectTests.check(test, rec.txt), png: rec.png, txt: rec.txt };
      else if (p.error) r = { ok: false, text: p.error };
      else {
        const s = await shootTo(machine, t.program, { ...p, dest: path.join(base, projectTests.folderName(test)), signal });
        if (signal && signal.aborted) break;
        r = s.code === 0 ? { ...projectTests.check(test, s.txt), png: s.png, txt: s.txt } : { ok: false, text: `the run failed (exit ${s.code}): see the output "Retro Workbench"` };
      }
      results.push({ name: test.name, ok: r.ok, text: r.text, png: r.png || null, txt: r.txt || null });
      out.appendLine(`[${machine}] test ${r.ok ? 'passed' : 'FAILED'}: ${test.name}${r.ok ? '' : `\n    ${r.text.split('\n').join('\n    ')}`}`);
      rec.tests = results;
      rec.testsText = projectTests.summary(results);
      updatePanel();
    }
  });
  state.tests.set(machine, results);
  publishProblems();
  tree.changed();
  return results;
}

/**
 * Verify: build, then shot (which deletes the old shot files first), then the project's tests, for each machine one after
 * another (kits share ports: FujiNet-PC, web servers). Returns [{ machine, ok, stage }].
 */
/**
 * The kits' make ports for MACHINES, all at once: [{ machine, ok, none, text }]. The output
 * "Retro Workbench" gets the commands and what a taken port is held by.
 */
async function portCheck(machines) {
  return ports.check(machines.map((m) => ({ machine: m, kit: kitOf(m) })), run, { log: (s) => out.append(s) });
}

/**
 * Before the first build: are the machines' ports free? With ask (the commands), taken ports
 * bring a dialog: verify the others, verify anyway, or nothing. Without (the API, tests): the
 * machines are verified anyway, as before the check. Returns the machines to verify, or null.
 */
async function portsBeforeVerify(list, ask) {
  const r = await portCheck(list);
  const busy = r.filter((x) => !x.ok);
  if (!busy.length) return list;
  const nameOf = (m) => kitOf(m)?.desc.name || m;
  out.appendLine(`\nports taken before Verify:\n${ports.message(busy, nameOf)}`);
  if (!ask) return list;
  const free = list.filter((m) => !busy.some((b) => b.machine === m));
  const buttons = [...(free.length ? ['Verify the others'] : []), 'Verify anyway'];
  const pick = await vscode.window.showWarningMessage(
    `${busy.length === 1 ? `${nameOf(busy[0].machine)}: its` : `${busy.length} machines: their`} shot would fail, ports or the emulator are in use`,
    { modal: true, detail: `${ports.message(busy, nameOf)}\n\nStop that program first (Stop on the machine ends the kit's own emulator where the kit can), or verify anyway.` },
    ...buttons);
  if (pick === 'Verify the others') return free;
  if (pick === 'Verify anyway') return list;
  return null;
}

async function verify(machines, opts = {}) {
  let list = machines.filter((m) => kitOf(m));
  if (!list.length) return [];
  // a machine outside the project needs its program picked before the run, not halfway through
  for (const m of list) if (!targetOf(m) && !(await programFor(m))) return [];
  if (opts.portCheck !== false) {
    list = await portsBeforeVerify(list, !!opts.ask);
    if (!list || !list.length) return [];
  }
  // the clients need their server: started here, it is stopped again afterwards
  const srv = state.server;
  let ownStart = false;
  if (srv && srv.settings.verify && list.some((m) => targetOf(m))) {
    const was = srv.own;
    if (!await startServer()) return [];
    ownStart = !was && srv.own;
  }
  try { return await verifyRun(list, opts.build !== false); } finally { if (ownStart) await srv.stop(); }
}

async function verifyRun(list, withBuild = true) {
  showPanel();
  const results = [];
  const what = withBuild ? 'Verify' : 'Tests';
  const title = list.length === 1 ? `${what} ${kitOf(list[0]).desc.name}` : `${what} ${list.length} machines`;
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, async (progress, token) => {
    const ac = new AbortController();
    token.onCancellationRequested(() => ac.abort());
    for (const m of list) {
      if (ac.signal.aborted) break;
      const name = kitOf(m).desc.name;
      progress.report({ message: name, increment: 100 / list.length });
      const b = withBuild ? await build(m, ac.signal) : { code: 0 };
      if (!b || b.code !== 0) {
        const counts = b && b.diskFailed ? ` (no disk image: ${b.disk.error})` : b && b.memory ? ' (does not fit into memory: see Problems)' : b && (b.errors || b.warnings) ? ` (${b.errors} errors, ${b.warnings} warnings: see Problems)` : '';
        state.shots.set(m, { machine: m, name, state: 'failed', when: new Date().toLocaleTimeString(), detail: `build failed${counts} - see the output "Retro Workbench"` });
        updatePanel();
        results.push({ machine: m, ok: false, stage: 'build' });
        continue;
      }
      const s = await shot(m, { signal: ac.signal, file: targetOf(m) ? undefined : await programFor(m, false) });
      const result = { machine: m, ok: !!s && s.code === 0, stage: 'shot' };
      if (result.ok) {
        const ts = await runTests(m, ac.signal, (test) => progress.report({ message: `${name}, test: ${test}` }));
        const missed = ts.filter((x) => !x.ok);
        result.tests = ts.length;
        if (missed.length) Object.assign(result, { ok: false, stage: `test: ${missed.map((x) => x.name).join(', ')}` });
      }
      results.push(result);
    }
  });
  if (state.project && state.project.compare && results.length > 1) await compareCommand();
  const sizes = sizeOverview();
  if (sizes.length) out.appendLine(`\nsize and memory after the last build:\n${memory.overviewText(sizes).map((l) => `  ${l}`).join('\n')}`);
  const bad = results.filter((r) => !r.ok), ran = results.reduce((n, r) => n + (r.tests || 0), 0);
  // shots that ran but no longer look like the machine's good shot
  for (const r of results) if (r.ok && state.shots.get(r.machine)?.good?.state === 'differs') r.changed = true;
  const changed = results.filter((r) => r.changed);
  const since = changed.length ? `; changed since the good shot: ${changed.map((r) => r.machine).join(', ')}` : '';
  if (bad.length) vscode.window.showWarningMessage(`Verify: ${results.length - bad.length} ok, failed: ${bad.map((r) => `${r.machine} (${r.stage})`).join(', ')}${since}`);
  else if (changed.length) vscode.window.showWarningMessage(`Verify: ${results.length} ok${since} (see the shots panel)`);
  else if (results.length) vscode.window.setStatusBarMessage(`${what}: ${results.length} ok${ran ? `, ${ran} tests passed` : ''}`, 5000);
  return results;
}

async function shotAll(opts = {}) {
  if (!state.project) {
    vscode.window.showInformationMessage('Verify all needs a project file (retroworkbench.json) with the target machines.', 'Create one')
      .then((a) => { if (a) vscode.commands.executeCommand('retroWorkbench.initProject'); });
    return [];
  }
  return verify(state.targets.filter((t) => t.kit).map((t) => t.machine), opts);
}

// ---- for AI agents: MCP config files and AGENTS.md ----------------------------------------
/** The machines to write for: the project's targets that have a kit, else the kits the user picks. */
async function agentMachines(what) {
  if (state.project) return state.targets.filter((t) => t.kit).map((t) => t.kit);
  const picks = await vscode.window.showQuickPick(
    state.found.kits.filter((k) => k.desc.mcp).map((k) => ({ label: k.desc.name, description: k.desc.machine, kit: k })),
    { canPickMany: true, placeHolder: `${what}: which machines?` });
  return picks ? picks.map((p) => p.kit) : null;
}

function workspaceRoot() {
  return state.project ? state.project.root : (vscode.workspace.workspaceFolders || [])[0]?.uri.fsPath;
}

async function generateMcp() {
  const root = workspaceRoot();
  if (!root) { vscode.window.showErrorMessage('Open a folder first.'); return null; }
  const selected = await agentMachines('MCP config');
  if (!selected) return null;
  const done = [], failed = [];
  for (const f of agents.MCP_FILES) {
    const file = path.join(root, f.file);
    let text = null;
    try { text = fs.readFileSync(file, 'utf8'); } catch { /* no file yet */ }
    try {
      const r = agents.mergeMcp(text, f.key, selected, state.found.kits);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, r.text);
      done.push(`${f.file} (${r.added.join(', ') || 'no servers'}${r.removed.length ? `; removed ${r.removed.join(', ')}` : ''})`);
      out.appendLine(`MCP config: ${file}: ${r.added.length} kit servers${r.removed.length ? `, removed ${r.removed.join(', ')}` : ''}`);
    } catch (e) {
      failed.push(`${f.file}: ${e.message}`);
    }
  }
  if (failed.length) vscode.window.showErrorMessage(`MCP config not written: ${failed.join('; ')}`);
  if (done.length) vscode.window.showInformationMessage(
    `Written: ${done.join(', ')}. The paths are absolute (this computer only): keep these files out of git. ` +
    'Start the emulator for a server first (machine menu > Start the emulator for MCP).');
  return { done, failed };
}

async function syncAgents() {
  if (!state.project) {
    vscode.window.showInformationMessage('Sync AGENTS.md needs a project file (retroworkbench.json) with the target machines.', 'Create one')
      .then((a) => { if (a) vscode.commands.executeCommand('retroWorkbench.initProject'); });
    return null;
  }
  const root = state.project.root;
  const read = (f) => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return null; } };
  const agentsMd = agents.applyBlock(read('AGENTS.md'), agents.agentsBlock(state.project, state.targets));
  const claudeMd = agents.claudeText(read('CLAUDE.md'));
  fs.writeFileSync(path.join(root, 'AGENTS.md'), agentsMd);
  if (claudeMd !== read('CLAUDE.md')) fs.writeFileSync(path.join(root, 'CLAUDE.md'), claudeMd);
  out.appendLine(`AGENTS.md: block for ${state.targets.length} machines written in ${root}`);
  await vscode.window.showTextDocument(vscode.Uri.file(path.join(root, 'AGENTS.md')), { preview: true });
  return { agents: path.join(root, 'AGENTS.md'), claude: path.join(root, 'CLAUDE.md') };
}

// ---- the panel ----------------------------------------------------------------------------
/** The shots of earlier runs from .retroworkbench/shots/, so the panel has them after a restart. */
// ---- shot vs last good ---------------------------------------------------------------------
/** Where the good shots are: the project's "good": { "dir" }, else .retroworkbench/good. */
function goodDir() {
  return (state.project && state.project.good && state.project.good.dir) || path.join(shotStoreDir(), 'good');
}
/** Compares a shot record with its machine's good shot: rec.good = { state, text, png }. */
function goodCheck(rec) {
  delete rec.good;
  if (!rec || rec.state !== 'ok') return;
  const g = good.load(goodDir(), rec.machine);
  let png = null;
  try { png = rec.png ? fs.readFileSync(rec.png) : null; } catch { /* gone */ }
  const v = good.verdict(g, { png, txt: rec.txt }, (state.project && state.project.good && state.project.good.ignore) || []);
  const goodPng = path.join(goodDir(), rec.machine, 'shot.png');
  rec.good = { ...v, png: g && g.png ? goodPng : null };
}
/** The machine's last shot becomes its good one. */
async function keepGood(machine, quiet = false) {
  const rec = state.shots.get(machine);
  if (!rec || rec.state !== 'ok') {
    if (!quiet) vscode.window.showWarningMessage(`${kitOf(machine)?.desc.name || machine}: no good shot to keep - shoot it first.`);
    return null;
  }
  const src = path.join(shotStore(), 'shots', machine);
  const has = (f) => (fs.existsSync(path.join(src, f)) ? path.join(src, f) : null);
  const d = good.save(goodDir(), machine, { png: has('shot.png'), txt: has('shot.txt') });
  out.appendLine(`[${machine}] kept as good: ${d}`);
  goodCheck(rec);
  updatePanel();
  if (!quiet) vscode.window.setStatusBarMessage(`${rec.name}: kept as good`, 4000);
  return d;
}

// ---- get kits, set them up -----------------------------------------------------------------
/** Where new kits go: next to the open folder (found there by searchNearProject), the kit folders of the settings, or a chosen one. */
async function kitTarget() {
  const folders = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
  const cfg = vscode.workspace.getConfiguration('retroWorkbench');
  const items = [];
  if (folders[0] && cfg.get('searchNearProject', true)) items.push({ label: 'Next to this folder', description: path.dirname(folders[0]), dir: path.dirname(folders[0]) });
  for (const d of kitFolders())
    if (!items.some((i) => i.dir === d)) items.push({ label: 'In a kit folder of the settings', description: d, dir: d });
  items.push({ label: 'Choose a folder...', description: 'it is added to the setting Retro Workbench: Kit Folders', choose: true });
  const pick = items.length === 1 ? items[0] : await vscode.window.showQuickPick(items, { title: 'Get kits: where should they go?', ignoreFocusOut: true });
  if (!pick) return null;
  if (!pick.choose) return pick.dir;
  const u = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: 'Put the kits here', title: 'Get kits: the folder for the kits' });
  return u && u[0] ? u[0].fsPath : null;
}
/** Adds a folder to retroWorkbench.kitFolders (where the setting is kept: this folder's settings, else the user's). */
async function addKitFolder(dir) {
  const folders = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
  if (searchDirs().some((d) => path.resolve(d) === path.resolve(dir))) return false;
  const cfg = vscode.workspace.getConfiguration('retroWorkbench');
  const ins = cfg.inspect('kitFolders') || {};
  const inWorkspace = ins.workspaceValue !== undefined && folders.length;
  const list = [...((inWorkspace ? ins.workspaceValue : ins.globalValue) || []), dir];
  await cfg.update('kitFolders', list, inWorkspace ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global);
  out.appendLine(`kit folders: added ${dir}`);
  return true;
}
/**
 * Get kits: pick kits from the catalogue that are not here yet, clone them, find them, offer
 * the setup. opts (tests): { machines, dir, catalog, setup: false } skip the dialogs.
 */
async function getKits(opts = {}) {
  const catalog = opts.catalog || getkits.CATALOG;
  const missing = catalog.filter((e) => !kitOf(e.machine));
  if (!missing.length) { vscode.window.showInformationMessage(`All ${catalog.length} kits are here already.`); return []; }
  let chosen;
  if (opts.machines) chosen = missing.filter((e) => opts.machines.includes(e.machine));
  else {
    const pre = opts.preselect;
    const picks = await vscode.window.showQuickPick(missing.map((e) => ({ label: e.name, description: e.machine, detail: e.url, picked: pre ? e.machine === pre : false, entry: e })), {
      canPickMany: true, ignoreFocusOut: true,
      title: `Get kits (${catalog.length - missing.length} of ${catalog.length} here already)`,
      placeHolder: 'The kits to clone from GitHub: each is a folder, set up once with its setup script',
    });
    if (!picks || !picks.length) return [];
    chosen = picks.map((p) => p.entry);
  }
  const dir = opts.dir || await kitTarget();
  if (!dir) return [];
  const problem = getkits.folderProblem(dir);
  if (problem) { vscode.window.showErrorMessage(`Get kits: ${problem}.`); return []; }
  const planned = getkits.plan(chosen, state.found.kits, dir);
  const blocked = planned.filter((e) => e.blocked);
  if (blocked.length) vscode.window.showWarningMessage(`Get kits: skipped ${blocked.map((e) => `${e.machine} (${e.blocked})`).join('; ')}`);
  const todo = planned.filter((e) => !e.blocked);
  if (!todo.length) return [];
  out.appendLine(`get kits into ${dir}: ${todo.map((e) => e.machine).join(', ')}`);
  const results = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Get kits', cancellable: true }, async (progress, token) => {
    const ac = new AbortController();
    token.onCancellationRequested(() => ac.abort());
    const res = [];
    for (const e of todo) {
      progress.report({ message: `cloning ${e.name} (${res.length + 1} of ${todo.length})` });
      res.push(...await getkits.clone({ entries: [e], run, log: (l) => out.appendLine(l), signal: ac.signal }));
    }
    return res;
  });
  await addKitFolder(dir);
  await refresh();
  const ok = results.filter((r) => r.ok), bad = results.filter((r) => !r.ok);
  if (bad.length) { out.show(true); vscode.window.showErrorMessage(`Get kits: cloning failed for ${bad.map((r) => r.machine).join(', ')} (see the output).`); }
  if (ok.length && opts.setup !== false) {
    const go = await vscode.window.showInformationMessage(`Cloned ${ok.length} kit${ok.length === 1 ? '' : 's'} into ${dir} (${ok.map((r) => `${kitOf(r.machine)?.desc.name || r.machine} ${r.tag || 'newest state'}`).join(', ')}). Set ${ok.length === 1 ? 'it' : 'them'} up now? The setup builds the tools into each kit (minutes to an hour), in a terminal.`, 'Set up now', 'Later');
    if (go === 'Set up now') await setupKits(ok.map((r) => r.machine));
  }
  return results;
}
/**
 * Set up: the kits' setup scripts one after another in a terminal (the user sees an apt line the
 * script asks for); when the terminal is closed, the kits are checked again. opts.dry: only the script.
 */
async function setupKits(machines, opts = {}) {
  const items = [], skipped = [];
  for (const m of machines) {
    const kit = kitOf(m);
    if (!kit) continue;
    const s = getkits.setupScript(kit.desc, kit.dir);
    if (s.reason) skipped.push(s.reason); else items.push({ name: kit.desc.name, dir: kit.dir, command: s.command });
  }
  if (skipped.length) vscode.window.showWarningMessage(skipped.join('\n'));
  if (!items.length) return null;
  return setupTerminal(items, opts);
}

/** Runs these setup commands ([{ name, dir, command }]) one after another in a terminal; the kits are checked when it closes. */
function setupTerminal(items, opts = {}) {
  const script = getkits.setupShell(items);
  if (opts.dry) return script;
  const term = vscode.window.createTerminal({ name: `Retro Workbench: setup (${items.length === 1 ? items[0].name : items.length + ' kits'})`, shellPath: '/bin/sh', shellArgs: ['-c', script], cwd: items[0].dir });
  term.show();
  const sub = vscode.window.onDidCloseTerminal((t) => {
    if (t !== term) return;
    sub.dispose();
    refresh();
  });
  return term;
}

// ---- updates of the kits and of the workbench itself (updates.js) -------------------------
/** What is newer than here, from the last look: [{ machine (none: the workbench), name, from, to }]. */
function updateList() {
  const seen = (ctx && ctx.globalState.get('updates')) || {};
  const list = [], own = ctx ? ctx.extension.packageJSON.version : '';
  if (updates.newer(seen.workbench, own)) list.push({ name: 'Retro Workbench', from: own, to: seen.workbench });
  for (const k of state.found.kits) {
    const m = k.desc.machine, at = state.at.get(m), to = (seen.kits || {})[m];
    if (at && updates.newer(to, at.tag)) list.push({ machine: m, name: k.desc.name, from: at.tag, to });
  }
  return list;
}

/** Asks GitHub (git ls-remote: only the list of versions) and remembers the answer. show: say it when all is new too. */
async function checkUpdates({ show = false, workbenchUrl } = {}) {
  const old = ctx.globalState.get('updates') || {};
  const found = { at: Date.now(), kits: { ...old.kits }, workbench: old.workbench, told: old.told };
  let answers = 0;
  const look = async () => Promise.all([
    updates.workbench(run, ctx.extensionPath, { url: workbenchUrl }).then((v) => { if (v) { found.workbench = v; answers++; } }),
    ...state.found.kits.filter((k) => (state.at.get(k.desc.machine) || {}).tag).map(async (k) => {
      const t = await updates.remote(k.dir, run);
      if (t) { found.kits[k.desc.machine] = t; answers++; }
    })]);
  if (show) await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Looking for updates' }, look); else await look();
  if (!answers) {                                            // no network: try again at the next start
    out.appendLine('updates: no answer from GitHub');
    if (show) vscode.window.showWarningMessage('Check for updates: no answer from GitHub. Is there a network?');
    return updateList();
  }
  await ctx.globalState.update('updates', found);
  const list = updateList(), text = list.map((u) => `${u.name} ${u.to}`).join(', ');
  out.appendLine(`updates: ${text || 'everything is up to date'}`);
  tree.changed();
  // one notice for the same set of versions, the rows in the view stay
  if (list.length && (show || found.told !== text)) {
    await ctx.globalState.update('updates', { ...found, told: text });
    vscode.window.showInformationMessage(`${list.length === 1 ? 'An update is' : `${list.length} updates are`} available: ${text}.`, list.length === 1 ? 'Update' : 'Choose...', 'Later')
      .then((a) => { if (a && a !== 'Later') vscode.commands.executeCommand('retroWorkbench.update', list.length === 1 ? { machine: list[0].machine, workbench: !list[0].machine } : undefined); });
  } else if (show) {
    const no = state.found.kits.filter((k) => (state.at.get(k.desc.machine) || {}).reason);
    vscode.window.showInformationMessage(`Everything is up to date: Retro Workbench ${ctx.extension.packageJSON.version}${no.length ? `. Not checked: ${no.map((k) => `${k.desc.name} (${state.at.get(k.desc.machine).reason})`).join('; ')}` : ` and ${state.found.kits.length} kits`}.`);
  }
  return list;
}

/** Once a day after the kits are found, unless the setting is off. */
function autoCheck() {
  if (!vscode.workspace.isTrusted || !vscode.workspace.getConfiguration('retroWorkbench').get('checkForUpdates', true)) return;
  if (updates.due((ctx.globalState.get('updates') || {}).at)) checkUpdates().catch((e) => out.appendLine(`updates: ${e.message}`));
}

/** The update command: { machine }, { workbench: true }, or a choice of all. opts (tests): { quiet } no questions afterwards. */
async function updateNow(arg, opts = {}) {
  let list = updateList();
  if (arg && arg.workbench) list = list.filter((u) => !u.machine);
  else if (machineArg(arg)) list = list.filter((u) => u.machine === machineArg(arg));
  else if (list.length > 1) {
    const p = await vscode.window.showQuickPick(list.map((u) => ({ label: `${u.name} ${u.to}`, description: `you have ${u.from}`, picked: true, u })), { canPickMany: true, title: 'Update', placeHolder: 'Files you have changed stay as they are' });
    list = (p || []).map((x) => x.u);
    if (!list.length) return [];
  }
  if (!list.length) return checkUpdates({ show: true });
  const kitsToo = list.filter((u) => u.machine), results = [];
  for (const u of kitsToo) {
    const kit = kitOf(u.machine);
    if (state.busy.has(u.machine)) { results.push({ ...u, ok: false, reason: `busy (${state.busy.get(u.machine)}): try again afterwards` }); continue; }
    const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Updating ${u.name}` }, () => updates.update(kit.dir, run, { log: (l) => out.appendLine(`[${u.machine}] ${l}`) }));
    out.appendLine(`[${u.machine}] ${r.ok ? `${r.from} -> ${r.to}${r.rebuild.length ? `, to build again: ${r.rebuild.join(' ') || 'the whole setup'}` : ''}` : `not updated: ${r.reason}`}`);
    if (r.ok) { state.mcp.get(u.machine)?.stop(); state.mcp.delete(u.machine); }     // the next call starts the new server
    results.push({ ...u, ...r });
  }
  if (kitsToo.length) await refresh();
  if (!opts.quiet) {
    const bad = results.filter((r) => !r.ok), good = results.filter((r) => r.ok), again = good.filter((r) => r.rebuild.length);
    if (bad.length) vscode.window.showWarningMessage(`Not updated: ${bad.map((r) => `${r.name}: ${r.reason}`).join('; ')}`);
    if (good.length) vscode.window.showInformationMessage(`Updated: ${good.map((r) => `${r.name} ${r.to}`).join(', ')}. ${again.length ? `Parts of ${again.map((r) => r.name).join(', ')} have to be built again: close the emulator first, it runs in a terminal.` : 'Nothing has to be built again.'}`,
      ...(again.length ? ['Build again'] : []), 'What is new').then(async (a) => {
      if (a === 'Build again') buildAgain(again);
      if (a === 'What is new') vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ language: 'markdown',
        content: good.map((r) => `# ${r.name} ${r.from} -> ${r.to}\n\n${r.news.map((n) => `- **${n.tag}** ${n.text}`).join('\n')}\n`).join('\n') }));
    });
  }
  if (list.some((u) => !u.machine)) results.push(await updateWorkbench(list.find((u) => !u.machine), opts));
  return results;
}

/** Builds the parts again that the new versions name, in a terminal, then checks the kits. */
function buildAgain(results) {
  const items = [];
  for (const r of results) {
    const kit = kitOf(r.machine), c = updates.rebuildCommand(kit.desc, kit.dir, r.rebuild);
    if (c.reason) vscode.window.showWarningMessage(c.reason); else items.push({ name: r.name, dir: kit.dir, command: c.command });
  }
  return items.length ? setupTerminal(items) : null;
}

async function updateWorkbench(u, opts = {}) {
  try {
    const file = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Retro Workbench ${u.to}` }, async () => {
      const f = await updates.download(u.to, path.join(ctx.globalStorageUri.fsPath, 'download'), opts.download);
      await vscode.commands.executeCommand('workbench.extensions.installExtension', vscode.Uri.file(f));
      return f;
    });
    fs.unlinkSync(file);
  } catch (e) {
    out.appendLine(`Retro Workbench ${u.to}: ${e.stack || e.message}`);
    vscode.window.showErrorMessage(`Retro Workbench ${u.to} was not installed: ${e.message}`, 'Open the release').then((a) => { if (a) vscode.env.openExternal(vscode.Uri.parse(`${updates.WORKBENCH}/releases/tag/v${u.to}`)); });
    return { ...u, ok: false, reason: e.message };
  }
  out.appendLine(`Retro Workbench ${u.to} installed`);
  if (!opts.quiet) vscode.window.showInformationMessage(`Retro Workbench ${u.to} is installed. It runs after a reload of this window; an emulator started from here stops then.`, 'Reload now', 'Later')
    .then((a) => { if (a === 'Reload now') vscode.commands.executeCommand('workbench.action.reloadWindow'); });
  return { ...u, ok: true };
}

// ---- web links (retrokit.json "web") ------------------------------------------------------
/** The web links of a machine's kit, each with up: does its port answer now (folders: always). */
function webLinks(machine) {
  const kit = kitOf(machine);
  return web.links(kit).map((w) => ({ ...w, up: w.folder ? true : !!state.web.get(`${machine}:${w.i}`) }));
}

let webTimer = null, webPolling = false;
/** Probes every web link's port; redraws the tree and the panel when one comes or goes. */
async function pollWeb() {
  if (webPolling) return;
  webPolling = true;
  try {
    const all = state.found.kits.flatMap((k) => web.links(k).filter((w) => w.url).map((w) => ({ key: `${k.desc.machine}:${w.i}`, port: w.port })));
    const now = await Promise.all(all.map((x) => web.probe(x.port)));
    let changed = false;
    all.forEach((x, n) => { if (!!state.web.get(x.key) !== now[n]) { changed = true; if (now[n]) state.web.set(x.key, true); else state.web.delete(x.key); } });
    for (const key of [...state.web.keys()]) if (!all.some((x) => x.key === key)) { state.web.delete(key); changed = true; }
    if (changed) { tree.changed(); updatePanel(); }
  } finally { webPolling = false; }
}

/** What the search folders hold right now, as one text: the kit folders that are complete. */
function kitsNow() {
  const f = kits.findKits(searchDirs());
  // git keeps index.lock while it writes a clone's files: such a kit counts when it is done
  return [...f.kits, ...f.shadowed, ...f.broken].map((k) => k.dir).filter((d) => !fs.existsSync(path.join(d, '.git', 'index.lock'))).sort().join('\n');
}

let kitsSeen = null, kitsBefore = null, kitsTimer = null;
/** Kits cloned or deleted outside the workbench: seen twice the same (a clone is finished), then a refresh. */
async function pollKits() {
  if (!vscode.workspace.isTrusted || kitsSeen === null) return false;
  const now = kitsNow();
  const settled = now === kitsBefore;
  kitsBefore = now;
  if (now === kitsSeen || !settled) return false;
  out.appendLine('kit folders changed: looking again');
  await refresh();
  return true;
}

/** Polls while the machines view or the shots panel can be seen (and once at once). */
function watchWeb() {
  const visible = (treeView && treeView.visible) || !!shotPanel;
  if (visible && !webTimer) { pollWeb(); webTimer = setInterval(pollWeb, 3000); }
  if (!visible && webTimer) { clearInterval(webTimer); webTimer = null; }
  if (visible && !kitsTimer) kitsTimer = setInterval(() => pollKits().catch((e) => out.appendLine(`kit folders: ${e.message}`)), 5000);
  if (!visible && kitsTimer) { clearInterval(kitsTimer); kitsTimer = null; }
}

/**
 * Opens web link i of a machine: a page in the system's browser, a folder in its file manager
 * (both through open: vscode.env.openExternal; the integration test passes its own). A page whose
 * port does not answer asks first. Returns the Uri it opened, or null.
 */
async function openWeb(machine, i, { open = (u) => vscode.env.openExternal(u) } = {}) {
  const w = webLinks(machine).find((x) => x.i === Number(i));
  if (!w) return null;
  if (w.folder) {
    if (!fs.existsSync(w.folder)) { vscode.window.showWarningMessage(`${w.what}: ${w.folder} does not exist yet (the kit makes it on its first run).`); return null; }
    const u = vscode.Uri.file(w.folder);
    await open(u);
    return u;
  }
  if (!w.up && !(await web.probe(w.port))) {
    const name = kitOf(machine).desc.name;
    const a = await vscode.window.showWarningMessage(`${w.what} (${w.url}) does not answer: is ${name} running? Run starts it.`, 'Open anyway');
    if (!a) return null;
  }
  const u = vscode.Uri.parse(w.url);
  await open(u);
  return u;
}

function loadSavedShots() {
  // only reads: a folder without shots gets no .retroworkbench/ just by being opened
  const dir = path.join(shotStoreDir(), 'shots');
  if (!fs.existsSync(dir)) return;
  for (const machine of fs.readdirSync(dir)) {
    if (state.shots.has(machine)) continue;
    const d = path.join(dir, machine), png = path.join(d, 'shot.png'), txt = path.join(d, 'shot.txt');
    let cmd = '';
    try { cmd = fs.readFileSync(path.join(d, 'command.txt'), 'utf8'); } catch { continue; }
    const ok = /\nexit 0\n/.test(cmd);
    const when = fs.statSync(path.join(d, 'command.txt')).mtime;
    state.shots.set(machine, {
      machine, name: kitOf(machine)?.desc.name || machine, state: ok ? 'ok' : 'failed',
      when: `${when.toLocaleDateString()} ${when.toLocaleTimeString()}`,
      png: ok && fs.existsSync(png) ? png : null,
      txt: ok && fs.existsSync(txt) ? fs.readFileSync(txt, 'utf8') : null,
      detail: ok ? 'from an earlier run' : 'failed in an earlier run',
    });
    goodCheck(state.shots.get(machine));
  }
}

function showPanel() {
  if (shotPanel) { shotPanel.reveal(undefined, true); updatePanel(); return; }
  shotPanel = vscode.window.createWebviewPanel('retroWorkbench.shots', 'Retro Workbench: shots',
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
    { enableScripts: true, localResourceRoots: [vscode.Uri.file(shotStore()), vscode.Uri.file(goodDir())] });
  shotPanel.onDidDispose(() => { shotPanel = null; watchWeb(); });
  // the page's only script: the "Keep as good" buttons
  shotPanel.webview.onDidReceiveMessage((m) => {
    if (m && m.cmd === 'wide') vscode.commands.executeCommand('workbench.action.toggleMaximizeEditorGroup');
    if (!m || !kitOf(m.machine)) return;
    if (m.cmd === 'run') vscode.commands.executeCommand('retroWorkbench.run', { machine: m.machine });
    if (m.cmd === 'keepGood') keepGood(m.machine);
    if (m.cmd === 'openWeb') openWeb(m.machine, m.web);
  });
  updatePanel();
  watchWeb();
}

/**
 * Every shot's text screen against the reference machine's (project field "compare"): sets
 * record.compare = { state, text } on each record, or deletes it. Cheap: a few hundred words.
 */
function compareShots() {
  const cmp = state.project && state.project.compare;
  const ref = cmp && state.shots.get(cmp.reference);
  for (const rec of state.shots.values()) {
    delete rec.compare;
    if (!cmp || rec.state !== 'ok') continue;
    if (rec.machine === cmp.reference) { rec.compare = { state: 'reference', text: 'reference for the text comparison' }; continue; }
    if (!ref || ref.state !== 'ok' || ref.txt == null) { rec.compare = { state: 'none', text: `vs ${cmp.reference}: no text screen of the reference yet (shoot it)` }; continue; }
    if (rec.txt == null) { rec.compare = { state: 'none', text: 'no text screen (the kit writes no shot.txt)' }; continue; }
    const res = compare.compare(ref.txt, rec.txt, { ignore: cmp.ignore });
    rec.compare = { ...res, text: compare.summary(res, ref.name) };
  }
}

async function compareCommand() {
  const cmp = state.project && state.project.compare;
  if (!cmp) {
    vscode.window.showInformationMessage('Comparing text screens needs "compare": { "reference": "<machine>" } in retroworkbench.json.', 'Open it')
      .then((a) => { if (a && state.project) vscode.window.showTextDocument(vscode.Uri.file(state.project.file)); });
    return [];
  }
  loadSavedShots();
  compareShots();
  showPanel();
  const list = [...state.shots.values()].filter((r) => r.compare && r.compare.state !== 'reference');
  out.appendLine(`[compare] text screens vs ${cmp.reference}:`);
  for (const r of list) out.appendLine(`  ${r.name}: ${r.compare.text.split('\n').join('\n    ')}`);
  const differ = list.filter((r) => ['differs', 'unreadable', 'empty'].includes(r.compare.state));
  if (differ.length) vscode.window.showWarningMessage(`Text screens vs ${cmp.reference}: ${differ.map((r) => `${r.machine}${r.compare.percent != null ? ` ${r.compare.percent} %` : ` ${r.compare.state}`}`).join(', ')} - details in the shots panel`, 'Show output').then((a) => { if (a) out.show(true); });
  else if (list.length) vscode.window.setStatusBarMessage(`Text screens: all ${list.length} like ${cmp.reference}`, 5000);
  return list.map((r) => ({ machine: r.machine, ...r.compare }));
}

function updatePanel() {
  if (!shotPanel) return;
  compareShots();
  const w = shotPanel.webview;
  const order = [...state.targets.map((t) => t.machine), ...state.found.kits.map((k) => k.desc.machine)];
  const shots = [...state.shots.values()].sort((a, b) => order.indexOf(a.machine) - order.indexOf(b.machine))
    .map((r) => { const k = kitOf(r.machine); return k ? { ...r, toolchain: panel.toolchain(k.desc), web: webLinks(r.machine),
      versions: state.versions.get(r.machine) || [], notes: state.notes.get(r.machine) || [] } : r; });
  w.html = panel.html(shots, {
    cspSource: w.cspSource,
    nonce: crypto.randomBytes(16).toString('base64'),
    title: 'Retro Workbench: shots',
    overview: sizeOverview(),
    imageUri: (p) => {
      let v = 0;
      try { v = fs.statSync(p).mtimeMs; } catch { /* gone */ }
      return w.asWebviewUri(vscode.Uri.file(p)).with({ query: `v=${Math.round(v)}` }).toString();
    },
  });
}

// ---- MCP ----------------------------------------------------------------------------------
async function mcpConnect(machine) {
  if (state.mcp.has(machine)) return state.mcp.get(machine);
  const kit = kitOf(machine);
  const c = new McpClient(kit.desc.mcp.command, kit.dir, { log: (s) => out.append(`[${machine} mcp] ${s}`), timeoutMs: 60000 });
  await c.start();
  c.child.on('close', () => { state.mcp.delete(machine); tree.changed(); });
  state.mcp.set(machine, c);
  out.appendLine(`[${machine}] MCP connected: ${c.serverInfo ? `${c.serverInfo.name} ${c.serverInfo.version || ''}` : kit.desc.mcp.command}`);
  tree.changed();
  return c;
}

async function mcpStart(machine) {
  const kit = kitOf(machine);
  if (kit.desc.commands.mcp) {
    const needsFile = kits.placeholders(kit.desc.commands.mcp).includes('file');
    const file = needsFile ? await programFor(machine) : null;
    if (needsFile && !file) return;
    const term = vscode.window.createTerminal({ name: `MCP: ${kit.desc.name}`, cwd: kit.dir });
    term.show(true);
    term.sendText(kits.fill(kit.desc.commands.mcp, { file }));
  }
  await mcpConnect(machine);
  vscode.window.showInformationMessage(`${kit.desc.name}: MCP connected. Call a tool from the machine's menu; tools that need the emulator work once it is up.`);
}

async function mcpCall(machine) {
  const kit = kitOf(machine);
  let c;
  try { c = await mcpConnect(machine); } catch (e) {
    vscode.window.showErrorMessage(`${kit.desc.name}: MCP: ${e.message}`);
    return;
  }
  const tools = await c.listTools();
  const pick = await vscode.window.showQuickPick(tools.map((t) => ({ label: t.name, detail: t.description, tool: t })),
    { placeHolder: `${kit.desc.name}: MCP tool`, matchOnDetail: true });
  if (!pick) return;
  let args = {};
  const props = (pick.tool.inputSchema || {}).properties || {};
  if (Object.keys(props).length) {
    const text = await vscode.window.showInputBox({
      title: `${pick.tool.name}: arguments (JSON)`,
      prompt: Object.entries(props).map(([k, s]) => `${k}${(pick.tool.inputSchema.required || []).includes(k) ? '*' : ''}: ${s.type || ''}`).join(', '),
      value: JSON.stringify(argTemplate(pick.tool)),
      validateInput: (v) => { try { const o = JSON.parse(v); return o && typeof o === 'object' && !Array.isArray(o) ? null : 'a JSON object'; } catch (e) { return e.message; } },
    });
    if (text === undefined) return;
    args = JSON.parse(text);
  }
  try {
    const res = contentOf(await c.callTool(pick.tool.name, args));
    out.appendLine(`[${machine}] ${pick.tool.name} ${JSON.stringify(args)}${res.isError ? ' (error)' : ''}\n${res.text}`);
    if (res.images.length) {
      const img = res.images[0];
      state.shots.set(machine, { machine, name: kit.desc.name, state: 'mcp', when: new Date().toLocaleTimeString(), image: `data:${img.mimeType};base64,${img.data}`, txt: res.text, detail: `MCP ${pick.tool.name}` });
      showPanel();
    } else {
      out.show(true);
    }
    if (res.isError) vscode.window.showWarningMessage(`${pick.tool.name}: ${res.text.split('\n')[0]}`);
  } catch (e) {
    vscode.window.showErrorMessage(`${pick.tool.name}: ${e.message}`);
  }
}

// ---- the inspector: one panel per machine over its kit's MCP server -----------------------
const inspectors = new Map();   // machine -> { panel, tools }

/** Lists the server's tools (empty when it cannot, e.g. the CPC bridge without its emulator). */
async function inspectorTools(machine) {
  try { const c = await mcpConnect(machine); return await c.listTools(); } catch { return []; }
}

/** The Investigator: on the machines whose memory it knows, when the server reads and writes it. */
function canInvestigate(machine, tools) {
  const caps = inspector.capabilities(tools);
  const m = investigate.MACHINES[machine], read = tools.find((t) => t.name === 'read_memory');
  // needs: older kits say less about a stop, or cannot show the code. An older CPC kit does not say when a ROM lies over the RAM, an older Apple II kit reads 256 bytes at most
  return !!m && caps.memory && caps.write && (!(m.hidden || m.newer) || !!((read.inputSchema || {}).properties || {}).bank) && (!m.needs || tools.some((t) => t.name === m.needs));
}

/** Is there a (?) page: the machine's overview and map, and its CPU's instructions. */
function hasHelp(machine) { const kit = kitOf(machine); return !!kit && machinehelp.knows(machine) && cpuhelp.knows(kit.desc.cpu); }

/** What one line of the listing does, for the line under it: { name, does, facts, where }, or null. bytes: from its address, when the line has none. */
function explain(machine, text, bytes, addr) {
  const cpu = kitOf(machine).desc.cpu, own = cpuhelp.fromMemory(cpu) ? [] : cpuhelp.lineBytes(text), b = own.length ? own : bytes || [], x = b.length ? cpuhelp.describe(cpu, b, machine, addr) : null;
  if (!x) return null;
  if (!own.length && x.name && !cpuhelp.same(cpu, x.name, text)) return null;    // the memory there is another one now (a bank): say nothing
  if (x.port !== null && x.port !== undefined && machinehelp.port(machine, x.port)) return { name: `${x.name} ${x.form}`, does: x.does, facts: [x.flags ? `flags: ${x.flags}` : 'no flags', x.cycles, x.note].filter(Boolean).join(' · '), where: machinehelp.port(machine, x.port) };
  const rst = x.restart !== null && x.restart !== undefined ? machinehelp.restart(machine, x.restart) : '';
  if (rst) x.does += `: ${rst}`;
  let at = !rst && x.address !== null && x.address !== undefined ? machinehelp.where(machine, x.address) : null;
  if (at && at.name === 'RAM' && cpuhelp.fromMemory(cpu)) at = null;                              // nothing new: most of what a program uses
  return { name: x.name ? `${x.name} ${x.form}`.trim() : own.map((v) => v.toString(16).toUpperCase().padStart(2, '0')).join(' '), does: x.does,
    facts: [x.name && (x.flags ? `flags: ${x.flags}` : 'no flags'), x.cycles, x.note].filter(Boolean).join(' · '),
    where: at ? `${symbols.hex(x.address)} is in ${symbols.hex(at.from)}-${symbols.hex(at.to)}: ${at.name}${at.kind === 'rom' && x.writes ? ' (a write goes to the RAM under a ROM, if there is one)' : ''}` : '' };
}

/** The (?) page's content: with the program's places and the program counter as they are now. names: placedNames, on the machines without fixed places. */
function helpPage(machine, pc, names) {
  const kit = kitOf(machine), t = targetOf(machine), mem = kit.desc.memory || {};
  let segments = [], place = '';
  if (t && relocate.moves(mem.read)) {
    if (names && names.image && names.bases) segments = relocate.segments(names.image, names.bases);
    else place = 'Programs have no fixed place on this machine: start yours, then press ? again to see where it is.';
  } else
    if (t) try { const f = memory.locate(mem, { program: t.program, dir: t.dir, map: t.map }).file; if (f) segments = memory.segments(mem, fs.readFileSync(f, 'utf8')); } catch { /* no map: no places */ }
  const files = machinehelp.library(vscode.workspace.getConfiguration('retroWorkbench').get('libraryFolder', ''));
  return { kind: 'help', ...machinehelp.help(machine, { segments, pc, files }), place, set: cpuhelp.list(kit.desc.cpu, machine) };
}

async function renderInspector(machine) {
  const insp = inspectors.get(machine);
  if (!insp) return;
  insp.tools = await inspectorTools(machine);
  const by = (n) => insp.tools.find((t) => t.name === n) || null;
  insp.panel.webview.html = inspector.html({
    name: kitOf(machine).desc.name, machine, caps: inspector.capabilities(insp.tools),
    typed: inspector.startText((kitOf(machine).desc.mcp || {}).type, (targetOf(machine) || {}).program),
    keyTool: by('press_key'), joyTool: by('joystick'), investigate: canInvestigate(machine, insp.tools), noFreeze: (investigate.MACHINES[machine] || {}).noFreeze, goto: insp.goto,
    help: hasHelp(machine) ? cpuhelp.page(kitOf(machine).desc.cpu, machine) : null,
    nonce: crypto.randomBytes(16).toString('base64'), cspSource: insp.panel.webview.cspSource,
  });
  if (canInvestigate(machine, insp.tools)) insp.goto = null;       // shown: the next start stays at the top
}

/** The names of the machine's program, read again after a build: { names, why, file } (names null: none known, or not placed yet). */
function programNames(machine, insp) {
  const t = targetOf(machine), mem = kitOf(machine).desc.memory || {};
  if (!t) return { names: null, why: 'names work for programs of the project' };
  let map = null;
  if (memory.READERS[mem.read] && memory.READERS[mem.read].map) map = memory.locate(mem, { program: t.program, dir: t.dir, map: t.map }).file || null;
  const own = mem.read === 'hunk-header';                             // the Amiga's names are in the program itself
  const file = own ? (fs.existsSync(t.program) ? t.program : null) : symbols.locate(t.program, map);
  if (!file) return { names: null, why: own ? 'no names yet: build the program' : 'no names: no map beside the program (build it; an older QL project needs -ms in its qcc line), use $ addresses' };
  const stamp = [file, t.program].map((f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0)).join();
  if (!insp.names || insp.names.file !== file || insp.names.stamp !== stamp) {
    const from = path.basename(file);
    const names = own ? (symbols.hunks(fs.readFileSync(file)) || {}).names : symbols.parse(fs.readFileSync(file, 'latin1'));
    let image = null;
    if (names && relocate.moves(mem.read)) try { image = relocate.image(mem.read, t.program, file, names); } catch { /* no program yet */ }
    let lines = null, linesFile = null;
    if (names) try { linesFile = clines.locate(t.program, file); if (linesFile) lines = clines.parse(fs.readFileSync(linesFile, 'latin1')); } catch { /* the function is known, not the line */ }
    insp.names = { file, stamp, count: names ? names.size : 0, names: names && !relocate.moves(mem.read) ? names : null, image,
      fileLines: lines, lines: lines && !relocate.moves(mem.read) ? lines : null, linesAt: linesFile ? fs.statSync(linesFile).mtimeMs : 0,
      why: !names ? `no names in ${from}, use $ addresses` : relocate.moves(mem.read) ? `${names.size} names from ${from}, usable when the program runs` : `${names.size} names from ${from}` };
  }
  return insp.names;
}

/** programNames, and on the machines that load programs anywhere: the names at their place in the memory now. */
async function placedNames(machine, insp, call, auto) {
  const n = programNames(machine, insp);
  if (!n.image) return n;
  const from = path.basename(n.file);
  if (auto && !n.bases && Date.now() - (n.tried || 0) < 5000) return n;        // every second would be too much searching
  n.tried = Date.now();
  let bases = null;
  try { bases = await relocate.find(call, n.image, n.bases, insp.sign); } catch (e) { out.appendLine(`[${machine} inspector] looking for the program: ${e.message}`); }
  if (!bases) return Object.assign(n, { bases, names: null, lines: null, why: `${n.count} names from ${from}, but this build is not in the machine's memory: start it, then Refresh` });
  if (!n.bases || String(n.bases) !== String(bases)) {
    n.names = relocate.place(n.image.names, bases);
    n.lines = n.fileLines && clines.place(n.fileLines, bases[0]);
  }
  return Object.assign(n, { bases, why: `${n.count} names from ${from}, the program is at ${symbols.hex(bases[0], insp.sign)}` });
}

/** The inspector, at its Investigator (the button in the view): without the emulator it says so, and goes there after Start emulator. */
async function openInvestigator(machine) {
  if (!investigate.MACHINES[machine]) { vscode.window.showInformationMessage(`The Investigator knows the ${Object.keys(investigate.MACHINES).map((m) => kitOf(m)?.desc.name || m).join(', the ')} so far.`); return null; }
  const open = inspectors.get(machine);
  if (!open) return openInspector(machine, 'investigator');
  open.panel.reveal();
  if (canInvestigate(machine, open.tools)) open.panel.webview.postMessage({ kind: 'goto', id: 'investigator' });
  else { open.goto = 'investigator'; await renderInspector(machine); }
  return open;
}

async function openInspector(machine, goto) {
  let insp = inspectors.get(machine);
  if (insp) { insp.panel.reveal(); return insp; }
  const kit = kitOf(machine);
  const panel = vscode.window.createWebviewPanel('retroWorkbench.inspector', `Inspector: ${kit.desc.name}`,
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false }, { enableScripts: true, retainContextWhenHidden: true });
  insp = { panel, goto, tools: [], posted: [] };   // posted: the last messages to the page (for tests)
  inspectors.set(machine, insp);
  insp.watch = ctx.workspaceState.get(`watch:${machine}`, []).map((w) => ({ expr: w.expr, size: w.size }));
  // the line the machine stands in, marked in the editors that show its file
  const marked = vscode.window.createTextEditorDecorationType({ isWholeLine: true,
    backgroundColor: new vscode.ThemeColor('editor.stackFrameHighlightBackground'), overviewRulerColor: new vscode.ThemeColor('editor.stackFrameHighlightBackground') });
  const mark = () => {
    const s = insp.source;
    for (const e of vscode.window.visibleTextEditors) {
      const here = s && s.exact && e.document.uri.fsPath === s.file && s.line < e.document.lineCount;
      e.setDecorations(marked, here ? [e.document.lineAt(s.line).range] : []);
    }
  };
  const editors = vscode.window.onDidChangeVisibleTextEditors(mark);
  panel.onDidDispose(() => { insp.waiting = null; inspectors.delete(machine); editors.dispose(); marked.dispose(); });
  const post = (m) => { insp.posted.push(m); if (insp.posted.length > 50) insp.posted.shift(); return panel.webview.postMessage(m); };
  const status = () => post({ kind: 'status', text: state.mcp.has(machine)
    ? `MCP connected${insp.tools.length ? `, ${insp.tools.length} tools` : ' - no tools yet: is the emulator running? (Start emulator)'}`
    : 'not connected', error: !insp.tools.length });
  const call = async (name, args = {}) => {
    const c = await mcpConnect(machine);
    return contentOf(await c.callTool(name, args, 30000));
  };
  const bigEndian = /^(68|TMS99)/.test(kit.desc.cpu || ''), intSize = /^68/.test(kit.desc.cpu || '') ? 4 : 2;
  insp.sign = /^80\d*86/.test(kit.desc.cpu || '') ? '0x' : '$';              // how the kit's server reads a hex address
  const placed = (auto) => placedNames(machine, insp, call, auto);
  /** The C line of an address: { file, line (from 0), code, name: "main.c:24" } or null. */
  const lineOf = (n, addr) => {
    const t = targetOf(machine), l = t && n.lines ? clines.at(n.lines, addr, n.names) : null;
    if (!l) return null;
    const file = path.resolve(t.dir, l.file);
    n.sources = n.sources || new Map();                          // read once per build
    if (!n.sources.has(file)) {
      let text = null;
      // changed since the build: its lines may have moved, so no text is better than a wrong one
      try { if (fs.statSync(file).mtimeMs <= n.linesAt) text = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch { /* not there any more */ }
      n.sources.set(file, text);
    }
    const text = n.sources.get(file);
    return { file, line: l.line - 1, name: `${path.basename(file)}:${l.line}`, code: text ? (text[l.line - 1] || '').trim() : '(changed since the build)' };
  };
  /** Reads the watched values; one that changed since the last time is marked. */
  const showWatch = async (auto) => {
    const { names, why } = await placed(auto);
    const rows = [];
    let failed = false;
    for (const w of insp.watch) {
      const at = symbols.resolve(names, w.expr, insp.sign);
      const row = { expr: w.expr, address: at.text === w.expr ? '' : at.text, hex: '', dec: '' };
      try {
        if (!names && at.addr === undefined && /^[A-Za-z_]\w*(\s*\+.*)?$/.test(w.expr) && !/^[0-9A-Fa-f]+h$/.test(w.expr)) throw Object.assign(new Error('no names now, see below'), { name: 'NoNames' });
        const r = await call('read_memory', { addr: at.text, length: w.size });
        const b = r.isError ? null : debugtext.bytes(r.text, w.size);
        if (b) Object.assign(row, debugtext.value(b, bigEndian));
        else row.error = names && at.text === w.expr && /^[A-Za-z_]\w*$/.test(w.expr) ? `not in ${path.basename(insp.names.file)} (a static variable?)` : r.text.split('\n')[0].slice(0, 100) || 'no answer';
        row.changed = !!b && w.last !== undefined && w.last !== row.hex;
        if (b) w.last = row.hex;
      } catch (e) { row.error = e.message; failed = e.name !== 'NoNames'; }
      rows.push(row);
      if (failed) break;                      // no emulator: not one timeout per line
    }
    post({ kind: 'watch', rows, names: why, failed });
  };
  /** From the server's list of the last instructions: where the straight piece begins that led to pc, or null. */
  const ranBefore = async (pc) => {
    let list = [];
    try { const r = await call('history'); if (!r.isError) list = debugtext.history(r.text); } catch { return null; }
    while (list[list.length - 1] === pc) list.pop();             // the one it stands at
    let from = pc;
    for (let i = list.length - 1, n = 0; i >= 0 && n < 5 && list[i] < from && from - list[i] <= 4; i--, n++) from = list[i];
    return from === pc ? null : from;
  };
  /** The Investigator's way to the memory: the RAM, also where a ROM lies over it (seen: what the processor sees there). */
  const known = investigate.MACHINES[machine] || {}, bank = known.bank, inBank = bank ? { bank } : {}, top = known.top || 0x10000;
  const readBytes = async (addr, n, seen = false) => {
    const r = await call('read_memory', { addr: symbols.hex(addr, insp.sign), length: n, ...(seen ? {} : inBank) });
    if (r.isError) throw new Error(r.text.split('\n')[0]);
    return debugtext.bytes(r.text, n);
  };
  /** What the kit calls the bytes to write: data, on the ZX Spectrum and the PC hex. */
  const bytesArg = () => (((insp.tools.find((t) => t.name === 'write_memory') || {}).inputSchema || {}).properties || {}).hex ? 'hex' : 'data';
  const writeBytes = async (addr, b) => {
    const r = await call('write_memory', { addr: symbols.hex(addr, insp.sign), [bytesArg()]: investigate.bytesText(b), ...inBank });
    if (r.isError) throw new Error(r.text.split('\n')[0]);
  };
  insp.changes = new investigate.Changes();
  const showChanges = () => post({ kind: 'changes', rows: insp.changes.rows() });
  /** Frozen machines: in the project, out of git like the shots. */
  const freezeDir = () => path.join(shotStoreDir(), 'freezes', machine);
  const showFreezes = () => { if (investigate.MACHINES[machine]) post({ kind: 'freezes', rows: freezes.list(freezeDir()) }); };
  const program = () => freezes.fingerprint(targetOf(machine)?.program || '');
  const freeze = async (name) => {
    shotStore();                                                  // makes the folder with its .gitignore
    const dir = freezeDir();
    fs.mkdirSync(dir, { recursive: true });
    const id = freezes.newId(dir), saved = insp.changes.save();
    const r = await call('freeze', { path: freezes.files(dir, id).state });
    if (r.isError) throw new Error(r.text.split('\n')[0]);
    freezes.keep(dir, id, { name, program: program(), changes: saved });
    showFreezes();
    post({ kind: 'out', text: `frozen${name ? `: ${name}` : ''}` });
  };
  const restore = async (id, caps) => {
    const f = freezes.get(freezeDir(), id), stopped = await isStoppedNow();
    const r = await call('restore', { path: f.state });
    if (r.isError) throw new Error(r.text.split('\n')[0]);
    insp.changes.load(f.changes);
    showChanges();
    const other = f.program && program() && f.program !== program() ? ' (frozen with another version of the program: names and C lines may not fit)' : '';
    post({ kind: 'out', text: `restored${f.name ? `: ${f.name}` : ''}${other}` });
    if (stopped) await showStop(caps, 'restored: stopped');
    else if (insp.watch.length) await showWatch();
  };
  /** One round of a search: the first hits with their values, once there are few enough to look at. */
  const searchOn = async (m, caps) => {
    const v = /^\$[0-9a-f]+$/i.test(m.value || '') ? parseInt(m.value.slice(1), 16) : /^\d+$/.test(m.value || '') ? Number(m.value) : NaN;
    const last = m.fresh ? null : insp.search;
    if (!m.fresh && !last) throw new Error('nothing to search on in: New search first');
    investigate.search(last, [], m.how, v, m.size, known.big);              // what is wrong with the question comes before the reading
    const seen = await investigate.snapshot(machine, readBytes), off = investigate.hiddenIn(seen);
    const round = investigate.search(last, seen, m.how, v, m.size, known.big), n = round.hits.length;
    if (!n && last) { post({ kind: 'hits', error: true, text: 'nothing left: the search before is still there. Another question, or a new search (programs often keep one less, or a digit as a character)' }); return; }
    insp.search = n ? round : null;
    const { names } = await placed();
    const show = n <= 200 ? round.hits.slice(0, 20) : [];
    post({ kind: 'hits', size: round.size, more: n > 0, who: caps.watchpoint,
      text: (!n ? 'nothing found' : n === 1 ? 'one place is left' : `${n} places${show.length ? show.length < n ? `, the first ${show.length}` : '' : ': too many to show, play on and search on'}`) + (off ? `. A ROM lies over ${off} right now: not searched there` : ''),
      rows: show.map((a) => { const w = investigate.valueAt(round, a); return { address: symbols.hex(a, insp.sign), last: round.size > 1 && (known.big || known.pair) ? symbols.hex(a + round.size - 1, insp.sign) : null, name: symbols.exact(names, a) || '', value: `${w} = $${w.toString(16).toUpperCase().padStart(2 * round.size, '0')}` }; }) });
  };
  const change = async (addr, bytes, note) => {
    const no = investigate.refuse(machine, addr, bytes.length);
    if (no) throw new Error(no);
    const c = await insp.changes.apply(addr, bytes, readBytes, writeBytes, note);
    if (bank && !note) { const now = await readBytes(addr, bytes.length, true); if (now && now.some((b, i) => b !== bytes[i])) c.note = note = investigate.underText(machine, addr); }
    showChanges();
    post({ kind: 'out', text: `changed: ${investigate.hex(c.addr)} ${investigate.bytesText(c.old)} -> ${investigate.bytesText(c.bytes)}${note ? ` (${note})` : ''}` });
    if (insp.watch.length) await showWatch();
  };
  /** Disassembles at an address, or around the program counter: from its function's start, so that the lines before it are right. */
  const showCode = async (addr, pc, by = null) => {
    const n = await placed(), { names } = n;
    const near = addr === undefined && pc !== null ? symbols.nearest(names, pc) : null;
    const from = addr !== undefined ? addr : near && near.offset && near.offset < 48 ? symbols.hex(pc - near.offset, insp.sign) : null;
    const ask = async (args) => { const r = await call('disassemble', args); return { r, rows: r.isError ? [] : debugtext.disassembly(r.text) }; };
    // no names: what ran last, in one line up to here, comes before it (the instruction that hit a watched address)
    const said = by !== null && by < pc && pc - by <= Math.max(4, cpuhelp.longest(kit.desc.cpu));
    const ran = said ? by : !from && addr === undefined && pc !== null && canInvestigate(machine, insp.tools) && inspector.capabilities(insp.tools).history ? await ranBefore(pc) : null;
    let got = await ask(from ? { addr: from, count: addr !== undefined ? 20 : 64 } : ran ? { addr: symbols.hex(ran, insp.sign), count: 20 } : { count: 20 });
    if (ran && !got.rows.some((x) => x.addr === pc)) got = await ask({ count: 20 });
    if (addr === undefined && from && !got.rows.some((x) => x.addr === pc)) got = await ask({ count: 20 });   // data in between
    const rows = debugtext.listing(got.rows, pc, names, 6, addr !== undefined ? 20 : 14).map((x) => ({ ...x, address: symbols.hex(x.addr) }));
    // Fuse and the 68000's servers print no bytes: read them
    const cpu = kit.desc.cpu, most = cpuhelp.longest(cpu), words = cpuhelp.fromMemory(cpu);
    let seen = null;
    const start = rows.length ? Math.min(...rows.map((x) => x.addr)) : 0, end = rows.length ? Math.min(Math.max(...rows.map((x) => x.addr)) + most, Math.max(top, words ? 0x1000000 : 0x10000)) : 0;
    if (rows.length && (words || rows.some((x) => !cpuhelp.lineBytes(x.text).length)) && end - start <= 256) seen = await readBytes(start, end - start, true).catch(() => null);
    const bytesOf = (x) => { const b = cpuhelp.lineBytes(x.text); return b.length ? b : seen ? seen.slice(x.addr - start, x.addr - start + most) : []; };
    if (canInvestigate(machine, insp.tools)) {
      for (const x of rows) {
        const b = bytesOf(x), d = b.length && !investigate.refuse(machine, x.addr, 1) && investigate.disarm(b, known.cpu);
        if (d) x.disarm = d.what;
      }
      // what the processor sees there is a ROM: nothing to disarm
      const open = bank ? rows.filter((x) => x.disarm) : [];
      if (open.length) {
        const from = open[0].addr;
        const ram = await readBytes(from, Math.min(open.at(-1).addr + most, top) - from).catch((e) => { if (investigate.isHidden(e)) return null; throw e; });
        for (const x of open) if (!ram || bytesOf(x).some((b, i) => b !== ram[x.addr - from + i])) delete x.disarm;
      }
    }
    if (hasHelp(machine)) for (const x of rows) x.why = explain(machine, x.text, seen && seen.slice(x.addr - start, x.addr - start + most), x.addr);
    // the C line above its instructions
    let last = null;
    for (const x of rows) { const l = lineOf(n, x.addr); if (l && l.name !== last) x.source = `${l.name}  ${l.code}`; last = l && l.name; }
    const { setRegister, registers } = inspector.capabilities(insp.tools);
    post(rows.length ? { kind: 'dis', rows, go: !!(setRegister && registers) } : { kind: 'dis', error: true, text: got.r.text || 'nothing disassembled' });
  };
  /** After every stop: registers, the code around the program counter, the function, the watched values. */
  const showStop = async (caps, why, watch = '') => {
    if (!caps.registers) return;
    const r = await call(caps.registers);
    post({ kind: 'regs', text: r.isError ? r.text : debugtext.registers(r.text), error: r.isError, set: r.isError ? [] : debugtext.settable(r.text, caps.setRegister) });
    const pc = r.isError ? null : debugtext.pcOf(r.text);
    const n = await placed(), { names } = n;
    const near = pc === null ? null : symbols.nearest(names, pc);
    insp.source = null;
    const t = targetOf(machine), exact = pc === null ? null : lineOf(n, pc);
    if (exact) insp.source = { ...exact, name: near.plain, exact: true };
    else if (near && near.c && t && state.project) {
      const f = symbols.findFunction([path.join(state.project.root, 'core'), t.dir], near.plain, names.fold);
      if (f) insp.source = { ...f, name: near.plain };
    }
    post({ kind: 'where', text: pc === null ? '' : `${why} at ${symbols.hex(pc)}${near ? `, in ${near.plain}${near.offset ? ` + ${near.offset}` : ''}` : names ? ', outside the program (ROM or system)' : ''}${watch ? `. ${watch}` : ''}`,
      line: exact ? { name: exact.name, code: exact.code } : null,
      source: insp.source ? `${insp.source.name} in ${path.basename(insp.source.file)}${exact ? `, line ${exact.line + 1}` : ''}` : null });
    mark();
    const by = /by the instruction at \$([0-9A-F]{4,6})\b/.exec(watch);
    if (caps.disassemble) await showCode(undefined, pc, by ? parseInt(by[1], 16) : null);
    if (insp.watch.length) await showWatch();
    if (caps.chips) await showChips(caps).catch((e) => post({ kind: 'chips', error: true, text: e.message }));
  };
  /** The chips' registers; what differs from the last look is marked. */
  const showChips = async (caps) => {
    const r = await call('chips');
    if (r.isError) throw new Error(r.text.split('\n')[0]);
    const { chips, state: how } = JSON.parse(r.text), old = insp.chips, now = insp.chips = new Map();
    const { names } = await placed();
    for (const c of chips) {
      for (const x of c.registers) {
        const key = `${c.name} ${x.name} ${x.address}`;
        now.set(key, x.value); x.changed = !!old && old.get(key) !== x.value;
        if (x.by) x.writer = debugtext.writer(x.by, names);
      }
    }
    post({ kind: 'chips', chips, who: caps.watchpoint, text: how === 'running' ? 'The machine runs: this is one moment in the middle of a picture. What is new since the last look is in colour; point at a line for more.'
      : 'As they are now. What is new since the last look is in colour; point at a line for more.' });
  };
  /** Another value in a register, while the machine stands still; the program counter takes names and C lines too. */
  const setRegister = async (name, value, caps, address) => {
    if (!caps.setRegister) throw new Error("this kit's MCP server has no set_register");
    if (!await isStoppedNow()) throw new Error('the machine is running: Pause first, or set a breakpoint');
    const num = /^(\$|0x)[0-9a-f]+$/i.test(value) ? parseInt(value.replace(/^(\$|0x)/i, ''), 16) : /^\d+$/.test(value) ? Number(value) : null;
    if (num === null && !/^pc$/i.test(name)) throw new Error(`${name}: a number, please, like $05 or 5`);
    const v = num === null ? await address(value) : symbols.hex(num, insp.sign);
    const r = await call('set_register', { name, value: v });
    if (r.isError) throw new Error(r.text.split('\n')[0]);
    post({ kind: 'out', text: `${name} is ${v} now` });
    await showStop(caps, 'register set: stopped');
  };
  /** While the machine runs on: asks in short turns whether a breakpoint stopped it (Pause gets in between). */
  const waitForStop = async (caps) => {
    const me = insp.waiting = {};
    while (insp.waiting === me) {
      let r;
      try { r = await call('wait_for_stop', { timeout_ms: 500 }); } catch { if (insp.waiting === me) insp.waiting = null; return; }
      if (insp.waiting !== me) return;
      if (!r.isError && debugtext.isStopped(r.text)) { insp.waiting = null; insp.stopped = true; await showStop(caps, 'breakpoint: stopped', debugtext.watchOf(r.text)); return; }
      if (r.isError && !/time|timeout/i.test(r.text)) { insp.waiting = null; return; }       // e.g. no breakpoint set
      await new Promise((done) => setTimeout(done, 200));
    }
  };
  /** Is the machine stopped already? Its server knows; where it cannot say (no breakpoint yet), what happened here last. */
  const isStoppedNow = async () => {
    try { const r = await call('wait_for_stop', { timeout_ms: 50 }); if (!r.isError) return debugtext.isStopped(r.text); } catch { /* as below */ }
    return !!insp.stopped;
  };
  /** Runs on to the beginning of the next C line; called functions run as a whole. */
  const nextLine = async (caps) => {
    const n = await placed();
    if (!n.lines) throw new Error(n.names ? 'no C lines known: they come with projects and kits from 2026-12-29 on (README, "The C line")' : n.why);
    const g = await call(caps.registers), pc = g.isError ? null : debugtext.pcOf(g.text);
    if (pc === null || !await isStoppedNow()) throw new Error('the machine is running: Pause first, or set a breakpoint');
    const me = insp.waiting = {}, gone = () => insp.waiting !== me;
    const by = (how) => async () => {
      const r = await call(how.name, how.args);
      if (r.isError) throw new Error(r.text.split('\n')[0]);
      let at = debugtext.pcOf(r.text);
      if (/did not (return|come back) within/.test(r.text)) return { paused: at, text: 'the call did not come back within 5 s (does it wait for a key?): paused' };
      if (/"state": *"running"/.test(r.text)) {
        // still in the call: the machine runs on and stops by itself when it comes back
        post({ kind: 'where', text: 'running: the call has not come back yet (does it wait for a key?)', source: null });
        for (;;) {
          if (gone()) return { running: true };
          const w = await call('wait_for_stop', { timeout_ms: 500 });
          if (!w.isError && debugtext.isStopped(w.text)) { at = debugtext.pcOf(w.text); break; }
          await new Promise((done) => setTimeout(done, 200));
        }
      }
      if (at === null) at = debugtext.pcOf((await call(caps.registers)).text);
      if (at === null) throw new Error('no program counter in the answer');
      return { pc: at };
    };
    const name = (a) => { const l = clines.at(n.lines, a, n.names); return l ? `${path.basename(l.file)}:${l.line}` : null; };
    let r;
    try {
      r = await nextline.nextLine({ pc, over: by(caps.over), out: caps.out ? by(caps.out) : null, lineAt: name,
        starts: new Set(n.lines.filter((x) => x.file).map((x) => x.addr)), breaks: insp.breaks, cancelled: gone });
    } finally { if (!gone()) insp.waiting = null; }
    if (r.why === 'cancelled' || r.why === 'waiting') return;     // another button was pressed: that one shows what is
    insp.stopped = true;
    await showStop(caps, { line: 'next line: stopped', breakpoint: 'breakpoint: stopped', paused: r.text,
      slow: `this line takes long (${r.steps} instructions so far): press Next line again, or set a breakpoint behind it; stopped` }[r.why]);
  };
  insp.breaks = new Set();                                          // set here, as numbers: Next line stops at them
  insp.handle = async (m) => {
    const caps = inspector.capabilities(insp.tools);
    try {
      if (m.cmd === 'ready') { status(); post({ kind: 'watch', rows: insp.watch.map((w) => ({ expr: w.expr, address: '', hex: '', dec: '' })), names: programNames(machine, insp).why }); showChanges(); showFreezes(); return; }
      if (m.cmd === 'start') { insp.stopped = false; insp.search = null; insp.chips = null; insp.changes.forget(); showChanges(); await mcpStart(machine); await renderInspector(machine); return; }
      if (m.cmd === 'connect') { await renderInspector(machine); return; }
      if (m.cmd === 'help') {
        // the program counter only while the machine stands still: a running one is somewhere else already
        let pc = null;
        if (insp.stopped && caps.registers) try { const r = await call(caps.registers); if (!r.isError) pc = debugtext.pcOf(r.text); } catch { /* no emulator: the page works without */ }
        let names = null;
        if (insp.tools.length && relocate.moves((kit.desc.memory || {}).read)) try { names = await placed(); } catch { /* no emulator */ }
        post({ ...helpPage(machine, pc, names), open: true });
        return;
      }
      if (m.cmd === 'book') {
        const file = machinehelp.library(vscode.workspace.getConfiguration('retroWorkbench').get('libraryFolder', ''))[m.book];
        if (file) await vscode.env.openExternal(vscode.Uri.file(file));
        return;
      }
      if (m.cmd === 'screen' || m.cmd === 'screenshot') {
        const tool = m.cmd === 'screenshot' ? 'screenshot' : caps.screen;
        const r = await call(tool);
        const img = r.images[0];
        post({ kind: 'screen', text: tool === 'screen_text' || r.isError ? r.text : undefined, error: r.isError,
          image: img ? `data:${img.mimeType};base64,${img.data}` : undefined });
        return;
      }
      if (m.cmd === 'watch') { await showWatch(m.auto); return; }
      if (m.cmd === 'watchadd' || m.cmd === 'watchdel') {
        if (m.cmd === 'watchadd') insp.watch.push({ expr: m.expr, size: m.size === 'int' ? intSize : m.size }); else insp.watch.splice(m.index, 1);
        await ctx.workspaceState.update(`watch:${machine}`, insp.watch.map((w) => ({ expr: w.expr, size: w.size })));
        await showWatch();
        return;
      }
      /** The addresses a field means: a name, a number, or a C line ("main.c:24"), which can be in several functions. */
      const addresses = async (text) => {
        const n = await placed(), want = clines.typed(text);
        if (!want) return { all: [symbols.resolve(n.names, text, insp.sign).text] };
        if (!n.lines) throw new Error(n.names ? `no C lines known: they come with projects and kits from 2026-12-29 on (README, "The C line")` : n.why);
        const got = clines.find(n.lines, n.names, want);
        if (!got) throw new Error(`no code at ${text}`);
        return { all: got.addrs.map((a) => symbols.hex(a, insp.sign)), line: `${path.basename(got.file)}:${got.line}` };
      };
      const address = async (text) => (await addresses(text)).all[0];
      // $D400-$D401: a value in two registers (the C64's SID)
      // a register that is not in memory, as the Chips panel shows it (R4-R5 in the Atari ST's sound chip, port $FE on the Spectrum), goes to the kit as it is
      const inChip = (text) => /^(R\d+|port \$[0-9a-f]+)$/i.test(text) && [...(insp.chips || new Map()).keys()].some((k) => k.toUpperCase().endsWith(` ${text.toUpperCase()}`));
      const range = async (text) => { const p = text.trim().split('-'); if (p.length <= 2 && inChip(p[0])) return text.trim(); const r = /^(\S+)-(\$[0-9a-f]+)$/i.exec(text.trim()); return r ? `${await address(r[1])}-${r[2]}` : address(text); };
      if (m.cmd === 'disasm') { await showCode(await address(m.addr), null); return; }
      if (m.cmd === 'disasmpc') { const g = await call(caps.registers); await showCode(undefined, g.isError ? null : debugtext.pcOf(g.text)); return; }
      if (m.cmd === 'source') {
        if (!insp.source) return;
        const doc = await vscode.workspace.openTextDocument(insp.source.file);
        const at = new vscode.Position(insp.source.line, 0);
        await vscode.window.showTextDocument(doc, { viewColumn: insp.panel.viewColumn === vscode.ViewColumn.One ? vscode.ViewColumn.Two : vscode.ViewColumn.One,     // beside the inspector, not over it
          selection: new vscode.Range(at, at) });
        return;
      }
      if (m.cmd === 'search') { await searchOn(m, caps); return; }
      if (m.cmd === 'change') {
        await change(investigate.parseAddress(await address(m.addr)), investigate.parseBytes(m.bytes, m.size, known.big), '');
        return;
      }
      if (m.cmd === 'disarm') {
        const a = investigate.parseAddress(m.addr), most = Math.min(cpuhelp.longest(kit.desc.cpu), top - a), b = await readBytes(a, most, true), d = investigate.disarm(b, known.cpu);
        const ram = d && bank ? await readBytes(a, most).catch((e) => { if (investigate.isHidden(e)) return null; throw e; }) : b;
        if (d && (!ram || ram.slice(0, d.bytes.length).some((x, i) => x !== b[i]))) throw new Error(`${m.addr} is in the ROM: disarm the instruction that calls it`);
        if (!d) throw new Error(`nothing to disarm at ${m.addr}`);
        await change(a, d.bytes, `disarmed: ${d.what}`);
        await showCode(symbols.hex(a, insp.sign), null);
        return;
      }
      if (m.cmd === 'chips') { await showChips(caps); return; }
      if (m.cmd === 'setreg') { await setRegister(m.name, m.value, caps, address); return; }
      if (m.cmd === 'gohere') { await setRegister('pc', m.addr, caps, address); return; }
      if (m.cmd === 'freeze') { await freeze(m.name || ''); return; }
      if (m.cmd === 'restore') { await restore(m.id, caps); return; }
      if (m.cmd === 'thaw') {
        const f = freezes.get(freezeDir(), m.id);
        const go = m.sure || await vscode.window.showWarningMessage(`Delete the freeze ${f.name ? `"${f.name}"` : `of ${freezes.list(freezeDir()).find((x) => x.id === m.id)?.when || m.id}`}?`, { modal: true }, 'Delete');
        if (go) { freezes.remove(freezeDir(), m.id); showFreezes(); }
        return;
      }
      if (m.cmd === 'undo') {
        const c = await insp.changes.undo(m.id, writeBytes);
        showChanges();
        post({ kind: 'out', text: `taken back: ${investigate.hex(c.addr)} is ${investigate.bytesText(c.old)} again` });
        if (insp.watch.length) await showWatch();
        return;
      }
      if (['pause', 'continue', 'step', 'over', 'out', 'nextline'].includes(m.cmd)) insp.waiting = null;
      if (m.cmd === 'nextline') { await nextLine(caps); status(); return; }
      let r;
      if (m.cmd === 'key') r = await call('press_key', { key: m.key });
      else if (m.cmd === 'runprogram') {
        const text = inspector.startText((kit.desc.mcp || {}).type, (targetOf(machine) || {}).program);
        const enter = inspector.keyName(insp.tools.find((t) => t.name === 'press_key'), 'return');
        r = await call('type_text', { text: enter ? text : `${text}\n` });
        if (!r.isError && enter) r = await call('press_key', { key: enter });
      }
      else if (m.cmd === 'type') r = await call('type_text', { text: m.text });
      else if (m.cmd === 'joy') r = await call('joystick', m.args);
      else if (m.cmd === 'memory') {
        r = await call('read_memory', { addr: await address(m.addr), length: m.length });
        post({ kind: 'memory', text: r.text, error: r.isError });
        return;
      }
      else if (m.cmd === 'step') r = await call('step', { count: 1 });
      else if (m.cmd === 'over' || m.cmd === 'out') r = await call(caps[m.cmd].name, caps[m.cmd].args);
      else if (m.cmd === 'pause') r = await call('pause');
      else if (m.cmd === 'continue') r = await call(caps.continue);
      else if (m.cmd === 'registers') { await showStop(caps, 'registers'); return; }
      else if (m.cmd === 'bpadd') {
        // added while the machine runs: from now on look out for the stop, as after Continue
        const look = caps.waitForStop && !insp.waiting && !await isStoppedNow();
        const on = caps.watchpoint && /^(read|write|access)\s*:\s*(.+)$/i.exec(m.addr);
        const to = on ? { all: [] } : await addresses(m.addr);
        if (on) r = await call('breakpoint', { action: 'add', watch: `${on[1].toLowerCase()}:${await range(on[2])}` });
        for (const addr of to.all) { r = await call('breakpoint', { action: 'add', addr }); if (r.isError) break; if (/^(\$|0x)[0-9a-f]+$/i.test(addr)) insp.breaks.add(parseInt(addr.replace(/^(\$|0x)/i, ''), 16)); }
        if (to.line && !r.isError) r = { ...r, text: `${to.line} at ${to.all.join(', ')}\n${r.text}` };
        if (look && !r.isError && !insp.waiting) waitForStop(caps);
      }
      else if (m.cmd === 'bplist') r = await call('breakpoint', { action: 'list' });
      else if (m.cmd === 'bpclear') { r = await call('breakpoint', { action: 'clear' }); if (!r.isError) insp.breaks.clear(); }
      else return;
      post({ kind: 'out', text: `${m.cmd}: ${r.text || (r.isError ? 'error' : 'ok')}`, error: r.isError });
      if (!r.isError && ['pause', 'step', 'over', 'out'].includes(m.cmd)) insp.stopped = true;
      if (!r.isError && ['pause', 'step', 'over', 'out'].includes(m.cmd)) await showStop(caps, m.cmd === 'pause' ? 'paused' : 'stopped');
      if (!r.isError && m.cmd === 'continue') {
        insp.stopped = false;
        insp.source = null; mark();
        post({ kind: 'where', text: 'running', source: null });
        if (caps.waitForStop && caps.breakpoint) waitForStop(caps);
      }
      out.appendLine(`[${machine} inspector] ${m.cmd}${r.isError ? ' (error)' : ''}: ${r.text.split('\n')[0]}`);
    } catch (e) {
      const kind = m.cmd === 'search' ? 'hits' : m.cmd === 'screen' || m.cmd === 'screenshot' ? 'screen' : m.cmd === 'memory' ? 'memory' : m.cmd.startsWith('disasm') ? 'dis' : m.cmd === 'chips' ? 'chips' : 'out';
      post({ kind, text: `${m.cmd}: ${e.message}`, error: true });
    }
    status();
  };
  panel.webview.onDidReceiveMessage((m) => (m.cmd === 'wide' ? vscode.commands.executeCommand('workbench.action.toggleMaximizeEditorGroup') : insp.handle(m)));
  await renderInspector(machine);
  return insp;
}

// ---- project file -------------------------------------------------------------------------
async function initProject() {
  const folder = (vscode.workspace.workspaceFolders || [])[0];
  if (!folder) { vscode.window.showErrorMessage('Open a folder first.'); return; }
  const file = path.join(folder.uri.fsPath, project.FILE);
  if (fs.existsSync(file)) { vscode.window.showTextDocument(vscode.Uri.file(file)); return; }
  const picks = await vscode.window.showQuickPick(
    state.found.kits.map((k) => ({ label: k.desc.name, description: k.desc.machine, picked: false, kit: k })),
    { canPickMany: true, placeHolder: 'Target machines of this project' });
  if (!picks || !picks.length) return;
  const machines = {};
  for (const p of picks) {
    const ext = (p.kit.desc.program.formats || []).find((f) => /^\w+$/.test(f)) || 'bin';
    machines[p.kit.desc.machine] = { dir: `platforms/${p.kit.desc.machine}`, build: 'make', program: `platforms/${p.kit.desc.machine}/program.${ext}` };
  }
  const data = { retroworkbench: '0.1', name: path.basename(folder.uri.fsPath), shot: { ms: project.DEFAULT_SHOT_MS, keys: '' }, machines };
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  await vscode.window.showTextDocument(vscode.Uri.file(file));
  await refresh();
}

// ---- new project: the kits' make new ------------------------------------------------------
/** Add machines: kits with make new that the project does not have yet, into the open project. opts (tests): { machines } skips the dialogs. */
async function addMachine(opts = {}) {
  if (!state.project) {
    const go = await vscode.window.showInformationMessage('Add a machine needs a project (a folder with retroworkbench.json): make one first.', 'New project');
    if (go) return newProject();
    return null;
  }
  const root = state.project.root;
  const have = new Set(state.project.machines.map((m) => m.machine));
  const able = newproject.newKits(state.found.kits).filter((k) => !have.has(k.desc.machine));
  if (!able.length) {
    const go = await vscode.window.showInformationMessage(`Every kit found is in ${state.project.name} already (or has no make new). More machines: Get kits.`, 'Get kits');
    if (go) return getKits();
    return null;
  }
  const data = JSON.parse(fs.readFileSync(path.join(root, project.FILE), 'utf8'));
  const prog = newproject.programName(data);
  let list;
  if (opts.machines) list = able.filter((k) => opts.machines.includes(k.desc.machine));
  else {
    const picks = await vscode.window.showQuickPick(
      able.map((k) => ({ label: k.desc.name, description: `${k.desc.machine} -> ${k.desc.template.creates}${state.status.get(k.desc.machine) === 'not ready' ? ' (not set up yet)' : ''}`, picked: opts.preselect === k.desc.machine, kit: k })),
      { canPickMany: true, title: `Add machines to ${state.project.name} (program name ${prog})`, placeHolder: 'Each kit\'s make new writes its folder; files of core/ that are there stay' });
    if (!picks || !picks.length) return null;
    list = picks.map((p) => p.kit);
  }
  if (!list.length) return null;
  const no = newproject.refuseAdd(root, data, list);
  if (no) { vscode.window.showErrorMessage(`Add a machine: ${no}.`); return null; }
  const note = newproject.coreNote(root);
  if (note && !opts.machines) {
    const go = await vscode.window.showWarningMessage(`Add ${list.map((k) => k.desc.machine).join(', ')} to ${state.project.name}?`, { modal: true, detail: note }, 'Add anyway');
    if (!go) return null;
  }
  out.appendLine(`\nAdd to ${state.project.name}: ${list.map((k) => k.desc.machine).join(', ')}`);
  let r;
  try {
    r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Add machines to ${state.project.name}` },
      () => newproject.addMachines({ root, kits: list, run, log: (s) => out.append(s) }));
  } catch (e) { vscode.window.showErrorMessage(`Add a machine: ${e.message}`); return null; }
  for (const x of r.results) out.appendLine(`[${x.machine}] ${x.ok ? 'added: ' : ''}${x.text}`);
  const made = r.results.filter((x) => x.ok), failed = r.results.filter((x) => !x.ok);
  if (made.length) out.appendLine(`wrote ${r.file}${r.kitFolders.length ? ' and .vscode/settings.json (kit folders)' : ''}`);
  await refresh();
  if (failed.length) { out.show(true); vscode.window.showWarningMessage(`Add a machine: ${failed.map((x) => x.machine).join(', ')} failed (see the Retro Workbench output).`); }
  if (made.length && !opts.machines) {
    const go = await vscode.window.showInformationMessage(`Added ${made.map((x) => x.machine).join(', ')} to ${state.project.name}. Verify builds and shoots ${made.length === 1 ? 'it' : 'them'}.`, 'Verify');
    if (go) verify(made.map((x) => x.machine), { ask: true });
  }
  return r;
}

async function newProject() {
  const able = newproject.newKits(state.found.kits);
  if (!able.length) {
    vscode.window.showErrorMessage('No kit can start a project: kits with make new (retrokit.json commands.new) are needed. Update your kits, then Refresh.');
    return null;
  }
  // where: this folder (if it has no project yet) or a new folder
  const here = (vscode.workspace.workspaceFolders || [])[0];
  const places = [{ label: '$(new-folder) In a new folder...', place: 'new' }];
  if (here && !fs.existsSync(path.join(here.uri.fsPath, project.FILE)))
    places.unshift({ label: `$(folder) In this folder: ${path.basename(here.uri.fsPath)}`, description: here.uri.fsPath, place: 'here' });
  const place = places.length > 1 ? await vscode.window.showQuickPick(places, { title: 'New project', placeHolder: 'Where does the new project go?' }) : places[0];
  if (!place) return null;
  let root, name;
  if (place.place === 'here') {
    root = here.uri.fsPath;
    name = path.basename(root);
  } else {
    // next to this folder by default: the kits often lie there, and the new project finds them
    const start = here ? path.dirname(here.uri.fsPath) : os.homedir();
    const parent = await vscode.window.showOpenDialog({
      canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
      title: 'The folder the new project folder goes into', openLabel: 'Put the project here', defaultUri: vscode.Uri.file(start),
    });
    if (!parent || !parent[0]) return null;
    name = await vscode.window.showInputBox({
      title: 'New project', prompt: `Project name: the folder in ${parent[0].fsPath}`, placeHolder: 'my-game',
      validateInput: (v) => {
        if (!v.trim()) return 'A name, please';
        if (/[\/\\]/.test(v) || v.startsWith('.')) return 'One folder name, without / and not starting with a dot';
        const d = path.join(parent[0].fsPath, v.trim());
        const bad = newproject.badPath(d);
        if (bad) return bad;
        if (fs.existsSync(d) && fs.readdirSync(d).length) return `${d} exists and is not empty`;
        return null;
      },
    });
    if (!name) return null;
    name = name.trim();
    root = path.join(parent[0].fsPath, name);
  }
  const picks = await vscode.window.showQuickPick(
    able.map((k) => ({ label: k.desc.name, description: `${k.desc.machine}${state.status.get(k.desc.machine) === 'not ready' ? ' (not set up yet: it makes the files, building needs make check ready)' : ''}`, kit: k })),
    { canPickMany: true, title: `New project ${name} (program name ${newproject.slug(name)})`, placeHolder: 'The machines: each kit\'s make new writes its folder' });
  if (!picks || !picks.length) return null;
  const list = picks.map((p) => p.kit);
  const kinds = [{ label: 'No', detail: 'a hello program to start with; a server can come later', id: null }, ...starters.KINDS];
  const kind = await vscode.window.showQuickPick(kinds, { title: `New project ${name}`, placeHolder: 'With a server for the network? A small one in Python, and a program for it' });
  if (!kind) return null;
  const no = newproject.refuse(root, list) || (kind.id && starters.refuse(root));
  if (no) { vscode.window.showErrorMessage(`New project: ${no}.`); return null; }
  out.show(true);
  out.appendLine(`\nNew project ${name} in ${root}`);
  const r = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: `New project ${name}` },
    () => newproject.create({ root, name, kits: list, run, log: (s) => out.append(s), server: kind.id }));
  for (const x of r.results) out.appendLine(`[${x.machine}] ${x.ok ? 'made: ' : ''}${x.text}`);
  const made = r.results.filter((x) => x.ok), failed = r.results.filter((x) => !x.ok);
  if (!made.length) { vscode.window.showErrorMessage(`New project ${name}: no machine made (see the Retro Workbench output).`); return r; }
  newproject.writeProject(root, r.data, r.kitFolders);
  out.appendLine(`wrote ${path.join(root, project.FILE)}${r.kitFolders.length ? ' and .vscode/settings.json (kit folders)' : ''}`);
  if (failed.length) vscode.window.showWarningMessage(`New project ${name}: ${failed.map((x) => x.machine).join(', ')} failed (see the Retro Workbench output).`);
  if (place.place === 'here') {
    await refresh();
    const main = path.join(root, 'core', 'main.c');
    if (fs.existsSync(main)) vscode.window.showTextDocument(vscode.Uri.file(main));
    return r;
  }
  const open = await vscode.window.showInformationMessage(
    `New project ${name}: ${made.map((x) => x.machine).join(', ')}. Open it, then Verify all builds and shoots every machine.`,
    'Open', 'Open in a new window');
  if (open) vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(root), { forceNewWindow: open !== 'Open' });
  return r;
}

// ---- activation ---------------------------------------------------------------------------
// Every command but Welcome runs through guard: none of them runs in Restricted Mode (they call
// the kits' make commands), they say why instead.
async function untrusted() {
  const pick = await vscode.window.showWarningMessage(
    'Retro Workbench is switched off in Restricted Mode: it runs the kits\' make commands, and this folder is not trusted.',
    'Trust this folder');
  if (pick) vscode.commands.executeCommand('workbench.trust.manage');
}

function guard(fn) {
  return async (...a) => {
    if (!vscode.workspace.isTrusted) return untrusted();
    try { await ensureStarted(); return await fn(...a); } catch (e) {
      out.appendLine(`error: ${e.stack || e.message}`);
      vscode.window.showErrorMessage(`Retro Workbench: ${e.message}`);
      return undefined;
    }
  };
}

function onMachine(fn, prompt) {
  return guard(async (arg) => {
    const machine = machineArg(arg) || await pickMachine(prompt);
    if (!machine) return undefined;
    if (!kitOf(machine)) { vscode.window.showErrorMessage(`No kit for ${machine}.`); return undefined; }
    return fn(machine);
  });
}

// the first search for kits: at activation in a project or kit folder, otherwise on demand (activate)
let started = null;
let ensureStarted = () => Promise.resolve();

function activate(context) {
  extensionDir = context.extensionPath;
  ctx = context;
  out = report.recorder(vscode.window.createOutputChannel('Retro Workbench'));
  tree = new Tree();
  const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
  diagnostics = vscode.languages.createDiagnosticCollection('retro-workbench');
  treeView = vscode.window.createTreeView('retroWorkbench.machines', { treeDataProvider: tree, showCollapseAll: true, canSelectMany: true });
  context.subscriptions.push(out, diagnostics, treeView, treeView.onDidChangeVisibility(() => watchWeb()), { dispose: () => { clearInterval(webTimer); clearInterval(kitsTimer); webTimer = kitsTimer = null; } });

  reg('retroWorkbench.refresh', guard(refresh));
  reg('retroWorkbench.build', onMachine(async (m) => {
    const r = await build(m);
    if (r && r.code !== 0) buildFailed(m, r);
    tree.changed();
    return r;
  }, 'Build for which machine?'));
  reg('retroWorkbench.run', onMachine(async (m) => {
    const kit = kitOf(m);
    const file = await programFor(m);
    if (!file) return;
    const t = targetOf(m), own = t && t.run;       // the project's own (a bridge or driver around the emulator), else the kit's
    const term = vscode.window.createTerminal({ name: `Run: ${kit.desc.name}`, cwd: own ? t.dir : kit.dir });
    term.show(true);
    term.sendText(own || kits.fill(kit.desc.commands.run, { file }));
  }, 'Run on which machine?'));
  reg('retroWorkbench.shot', onMachine(async (m) => { showPanel(); return shot(m); }, 'Shot on which machine?'));
  reg('retroWorkbench.shotAll', guard(() => shotAll({ ask: true })));
  reg('retroWorkbench.addMachine', guard((arg) => addMachine({ preselect: machineArg(arg) })));
  reg('retroWorkbench.getKits', guard((arg) => getKits({ preselect: machineArg(arg) })));
  reg('retroWorkbench.setupKit', guard(async (arg) => {
    const sel = machineArg(arg);
    let list = sel ? [sel] : [];
    if (!list.length) {
      const items = state.found.kits.map((k) => ({ label: k.desc.name, description: `${k.desc.machine} - ${state.status.get(k.desc.machine) || ''}`, picked: state.status.get(k.desc.machine) === 'not ready', machine: k.desc.machine }));
      const picks = await vscode.window.showQuickPick(items, { canPickMany: true, title: 'Set up which kits? (their setup scripts, one after another, in a terminal)' });
      if (!picks) return null;
      list = picks.map((p) => p.machine);
    }
    return setupKits(list);
  }));
  reg('retroWorkbench.keepGood', onMachine((m) => keepGood(m), 'Keep the last shot of which machine as good?'));
  reg('retroWorkbench.keepAllGood', guard(async () => {
    const ok = [...state.shots.values()].filter((r) => r.state === 'ok');
    if (!ok.length) { vscode.window.showInformationMessage('No shots to keep: Verify first.'); return []; }
    const pick = await vscode.window.showWarningMessage(`Keep the last shots of ${ok.length} machines as good?`,
      { modal: true, detail: `${ok.map((r) => r.name).join(', ')}\n\nLater shots of these machines are compared with them. Kept in ${goodDir()}.` }, 'Keep as good');
    if (!pick) return [];
    const kept = [];
    for (const r of ok) if (await keepGood(r.machine, true)) kept.push(r.machine);
    vscode.window.setStatusBarMessage(`Kept as good: ${kept.length} shots`, 4000);
    return kept;
  }));
  reg('retroWorkbench.checkPorts', guard(async (node, nodes) => {
    let machines = (Array.isArray(nodes) && nodes.length ? nodes : [node]).map(machineArg).filter((m) => m && kitOf(m));
    if (!machines.length) machines = state.targets.filter((t) => t.kit).map((t) => t.machine);
    if (!machines.length) machines = state.found.kits.map((k) => k.desc.machine);
    const r = await portCheck(machines);
    const busy = r.filter((x) => !x.ok), none = r.filter((x) => x.none).map((x) => x.machine);
    const nameOf = (m) => kitOf(m)?.desc.name || m;
    const without = none.length ? ` (no port check in the kit: ${none.join(', ')})` : '';
    if (!busy.length) vscode.window.showInformationMessage(`Ports free for ${r.length - none.length} machines${without}.`);
    else {
      out.appendLine(`\nports taken:\n${ports.message(busy, nameOf)}`);
      vscode.window.showWarningMessage(`Ports taken: ${busy.map((b) => nameOf(b.machine)).join(', ')}`,
        { modal: true, detail: ports.message(busy, nameOf) });
    }
    return r;
  }));
  // the project's tests without building: on the machine, or on all of the project's
  reg('retroWorkbench.test', guard(async (node, nodes) => {
    if (!state.project || !state.project.tests.length) {
      vscode.window.showInformationMessage('No tests yet: write "tests": [{ "name": "...", "keys": "type A", "expect": ["TEXT"] }] into retroworkbench.json.', ...(state.project ? ['Open it'] : []))
        .then((a) => { if (a) vscode.window.showTextDocument(vscode.Uri.file(state.project.file)); });
      return [];
    }
    let machines = (Array.isArray(nodes) && nodes.length ? nodes : [node]).map(machineArg).filter((m) => m && kitOf(m) && targetOf(m));
    if (!machines.length) machines = state.targets.filter((t) => t.kit).map((t) => t.machine);
    return verify(machines, { ask: true, build: false });
  }));
  // Verify on one machine, on the machines selected in the tree (VS Code passes the clicked node
  // and the selection), or on the ones picked from a list
  reg('retroWorkbench.verify', guard(async (node, nodes) => {
    let machines = (Array.isArray(nodes) && nodes.length ? nodes : [node]).map(machineArg).filter((m) => m && kitOf(m));
    if (!machines.length) {
      const picks = await vscode.window.showQuickPick(
        [...state.targets.filter((t) => t.kit).map((t) => t.kit), ...state.otherKits]
          .map((k) => ({ label: k.desc.name, description: k.desc.machine, picked: !!targetOf(k.desc.machine), machine: k.desc.machine })),
        { canPickMany: true, placeHolder: 'Verify (build + shot) which machines?' });
      if (!picks) return [];
      machines = picks.map((p) => p.machine);
    }
    return verify(machines, { ask: true });
  }));
  reg('retroWorkbench.generateMcp', guard(generateMcp));
  reg('retroWorkbench.syncAgents', guard(syncAgents));
  reg('retroWorkbench.serverStart', guard(startServer));
  reg('retroWorkbench.serverStop', guard(stopServer));
  reg('retroWorkbench.serverLog', guard(async () => showServerLog()));
  reg('retroWorkbench.showShots', guard(async () => showPanel()));
  // what a kit has built, for a bug report: the machine, its kit folder and the make versions lines
  reg('retroWorkbench.copyVersions', onMachine(async (m) => {
    const kit = kitOf(m), vs = state.versions.get(m);
    if (!vs) { vscode.window.showInformationMessage(`${kit.desc.name}: no versions (the kit has no make versions, or make check failed).`); return null; }
    const text = `${kit.desc.name} (${m})\n${vs.map((v) => `${v.name}: ${v.version}`).join('\n')}\n${(state.notes.get(m) || []).map((n) => `note: ${n}\n`).join('')}`;
    await vscode.env.clipboard.writeText(text);
    vscode.window.setStatusBarMessage(`${kit.desc.name}: versions copied`, 3000);
    return text;
  }, 'Copy the versions of which kit?'));
  // a web link of the tree (its node), or one picked from the links of all kits
  reg('retroWorkbench.openWeb', guard(async (arg) => {
    if (arg && arg.machine && arg.web !== undefined) return openWeb(arg.machine, arg.web);
    const items = state.found.kits.flatMap((k) => webLinks(k.desc.machine).map((w) => ({
      label: `${k.desc.name}: ${w.what}`, description: w.folder || `${w.url}${w.up ? ' · running' : ''}`, machine: k.desc.machine, i: w.i })));
    if (!items.length) { vscode.window.showInformationMessage('No kit declares web links ("web" in retrokit.json).'); return null; }
    const p = await vscode.window.showQuickPick(items, { placeHolder: 'Open which web page (in your browser) or folder?' });
    return p ? openWeb(p.machine, p.i) : null;
  }));
  reg('retroWorkbench.stop', onMachine(async (m) => {
    const kit = kitOf(m);
    if (!kit.desc.commands.stop) { vscode.window.showInformationMessage(`${kit.desc.name}: the kit has no stop command.`); return; }
    await run(kit.desc.commands.stop, kit.dir, { log: logRun(m, kit.desc.commands.stop, kit.dir) });
  }, 'Stop which machine?'));
  reg('retroWorkbench.mcpStart', onMachine(mcpStart, 'Start which emulator for MCP?'));
  reg('retroWorkbench.mcpCall', onMachine(mcpCall, 'MCP tool on which machine?'));
  reg('retroWorkbench.inspect', onMachine((m) => openInspector(m), 'Inspect which machine?'));
  reg('retroWorkbench.investigate', guard(async (arg) => {
    const have = Object.keys(investigate.MACHINES).filter(kitOf);
    const m = machineArg(arg) || (have.length < 2 ? have[0] : (await vscode.window.showQuickPick(have.map((x) => ({ label: kitOf(x).desc.name, machine: x })), { placeHolder: 'The Investigator on which machine?' }))?.machine);
    if (!m) { if (!have.length) vscode.window.showInformationMessage('The Investigator needs the kit of a machine: Get kits.'); return null; }
    return openInvestigator(m);
  }));
  reg('retroWorkbench.checkUpdates', guard(async () => {
    const list = await checkUpdates({ show: true });
    return list;
  }));
  reg('retroWorkbench.update', guard((arg) => updateNow(arg)));
  reg('retroWorkbench.compare', compareCommand);
  reg('retroWorkbench.makeDisk', onMachine(makeDisk, 'Disk image of which machine?'));
  reg('retroWorkbench.report', guard(reportProblem));
  context.subscriptions.push(vscode.workspace.onDidSaveTextDocument((d) => { if (reports.has(d.uri.fsPath)) report.pack(path.dirname(d.uri.fsPath)); }));
  reg('retroWorkbench.sendReal', onMachine((m) => sendReal(m), 'Send to which real machine?'));
  reg('retroWorkbench.mcpDisconnect', onMachine(async (m) => { state.mcp.get(m)?.stop(); state.mcp.delete(m); tree.changed(); }));
  reg('retroWorkbench.openKit', onMachine(async (m) => {
    const readme = path.join(kitOf(m).dir, 'README.md');
    if (fs.existsSync(readme)) vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.file(readme));
  }));
  reg('retroWorkbench.initProject', guard(initProject));
  reg('retroWorkbench.newProject', guard(newProject));
  reg('retroWorkbench.welcome', () => openWelcome());
  // The Get Started page once, on the first start after installing (VS Code itself may already
  // have opened it on install: workbench.welcomePage.walkthroughs.openOnInstall). Not in tests.
  if (!context.globalState.get('welcomeShown') && context.extensionMode !== vscode.ExtensionMode.Test) {
    context.globalState.update('welcomeShown', true);
    openWelcome();
  }

  const watcher = vscode.workspace.createFileSystemWatcher(`**/${project.FILE}`);
  watcher.onDidChange(() => refresh()); watcher.onDidCreate(() => refresh()); watcher.onDidDelete(() => refresh());
  context.subscriptions.push(watcher,
    vscode.workspace.onDidChangeWorkspaceFolders(() => refresh()),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('retroWorkbench')) refresh(); }));

  const start = () => refresh().then(() => { try { loadSavedShots(); updatePanel(); } catch (e) { out.appendLine(`saved shots: ${e.message}`); } watchWeb(); autoCheck(); });
  ensureStarted = () => (started = started || start());
  // in Restricted Mode refresh() finds nothing; trusting the folder starts the workbench, no reload
  context.subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(() => { started = start(); }));
  // Also activated at every VS Code start (onStartupFinished, for the Get Started page above after
  // an install from the command line): the kits are looked for (make check in each) at once only
  // in a project or kit folder, otherwise when the view is shown or a command is used - a folder
  // that just happens to have kits next to it stays quiet.
  const folders = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
  const eager = folders.some((f) => fs.existsSync(path.join(f, project.FILE)) || fs.existsSync(path.join(f, 'retrokit.json')));
  let ready = Promise.resolve();
  if (eager || treeView.visible) ready = ensureStarted();
  else {
    const once = treeView.onDidChangeVisibility((e) => { if (e.visible) { once.dispose(); ensureStarted(); } });
    context.subscriptions.push(once);
  }
  out.appendLine(`Retro Workbench ${ctx.extension.packageJSON.version}`);
  // for the integration test and for other extensions
  return { ready, refresh, state, webLinks, pollWeb, pollKits, openWeb, newProject, addMachine, portCheck, keepGood, goodDir, getKits, setupKits, updateList, checkUpdates, updateNow, openInvestigator, diagnostics: () => diagnostics, checkMemory, sizeOverview, startServer, stopServer, openInspector, inspectors, compareShots: compareCommand, makeDisk, diskRun, sendReal, makeReport, build, shot, shotAll, verify, runTests, generateMcp, syncAgents, mcpConnect, kitOf, targetOf, shotStore };
}

// the walkthrough of package.json (contributes.walkthroughs), as VS Code's Help > Welcome shows it
function openWelcome() {
  return vscode.commands.executeCommand('workbench.action.openWalkthrough',
    `${ctx.extension.id}#welcome`, false);
}

function deactivate() {
  for (const c of state.mcp.values()) c.stop();
  state.mcp.clear();
  return state.server ? state.server.stop() : undefined;   // VS Code waits for it
}

module.exports = { activate, deactivate };
