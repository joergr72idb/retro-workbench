// The slim MCP inspector: one panel per machine, talking to the kit's MCP server (stdio) - text
// screen, keys and joystick, hex dump, breakpoints, pause/continue/step, registers, disassembly, a watch list.
// No VS Code in here: what a kit's server offers (from tools/list) and the panel's HTML.
'use strict';
const { esc } = require('./panel');
const { HOWS } = require('./investigate');
const bigview = require('./bigview');

/** The tools a server offers, by what the inspector needs: { screen, type, key, ... } (null = none). */
function capabilities(tools) {
  const by = new Map((tools || []).map((t) => [t.name, t]));
  const has = (n) => (by.has(n) ? by.get(n) : null);
  const bp = has('breakpoint');
  // the kits' own servers say registers and continue, the CPC's emulator and the Amiga use other names
  const first = (...names) => names.find((n) => by.has(n)) || false;
  const step = has('step'), sp = step ? (step.inputSchema || {}).properties || {} : {};
  const modes = (sp.mode || {}).enum || [];
  const how = (mode, own) => (has(own) ? { name: own, args: {} }
    : modes.includes(mode) ? { name: 'step', args: { mode } }
    : mode === 'over' && sp.over ? { name: 'step', args: { over: true } } : null);
  const actions = bp ? (((bp.inputSchema || {}).properties || {}).action || {}).enum || ['add', 'remove', 'clear', 'list'] : [];
  return {
    screen: has('screen_text') ? 'screen_text' : has('screenshot') ? 'screenshot' : null,
    screenshot: !!has('screenshot'),
    type: !!has('type_text'),
    key: has('press_key'),
    joystick: has('joystick'),
    memory: !!has('read_memory'),
    registers: first('registers', 'get_registers'),
    disassemble: !!has('disassemble'),
    waitForStop: !!has('wait_for_stop'),
    breakpoint: bp ? { add: actions.includes('add'), list: actions.includes('list'), clear: actions.includes('clear') } : null,
    pause: !!has('pause'),
    continue: first('continue', 'resume'),
    step: !!step,
    over: how('over', 'step_over'),
    out: how('out', 'step_out'),
    write: !!has('write_memory'),
    history: !!has('history'),
    freeze: !!(has('freeze') && has('restore')),
    setRegister: has('set_register'),
    chips: !!has('chips'),
    watchpoint: !!(bp && ((bp.inputSchema || {}).properties || {}).watch),       // stop when an address is read or written
  };
}

// the names a kit's press_key takes for the panel's key buttons, first match in its description
const KEY_NAMES = {
  return: ['return', 'RETURN', 'enter', 'ENTER', 'Enter'],
  space: ['space', 'SPACE', 'Space'],
  esc: ['esc', 'ESC', 'runstop', 'Escape'],
};

/** The kit's name for a key button (return, space, esc) from press_key's description, or null. */
function keyName(keyTool, which) {
  const d = (keyTool && keyTool.description) || '';
  for (const n of KEY_NAMES[which] || []) if (new RegExp(`(^|[\\s,(/])${n.replace('+', '\\+')}([\\s,)/.]|$)`).test(d)) return n;
  return null;
}

/**
 * Arguments for a joystick move or fire, from the tool's schema and description: kits with a fire
 * flag (Atari XL, C64) get { direction, fire }; kits with "fire" as a direction (Amiga) get that;
 * the Apple II's paddles have no fire (null).
 */
function joystickArgs(joyTool, direction, fire) {
  if (!joyTool) return null;
  const props = (joyTool.inputSchema || {}).properties || {};
  const d = joyTool.description || '';
  if (fire) {
    if (props.fire) return { direction: 'none', fire: true };
    if (/\bfire\b/.test(d)) return { direction: 'fire' };
    return null;
  }
  if (direction === 'none') return /\bnone\b/.test(d) ? { direction: 'none' } : /\bcenter\b/.test(d) ? { direction: 'center' } : null;
  return { direction };
}

/** The panel's page: everything static, the script asks the extension and shows the answers. */
/** What starts the program at the machine's prompt (retrokit.json mcp.type), or null: it starts by itself. */
function startText(type, program) {
  if (typeof type !== 'string' || !program) return null;
  const file = program.split(/[\\/]/).pop();
  return type.replace(/\{file\}/g, () => file).replace(/\{NAME\}/g, () => file.replace(/\.[^.]*$/, '').toUpperCase());
}

function html({ name, machine, caps, typed, keyTool, joyTool, investigate, noFreeze, goto, help, nonce, cspSource }) {
  const off = (ok, why) => (ok ? '' : ` disabled title="${esc(why)}"`);
  const none = (tool) => `this kit's MCP server has no ${tool}`;
  const keyBtn = (which, label) => {
    const n = caps.key ? keyName(keyTool, which) : null;
    return `<button data-cmd="key" data-key="${esc(n || '')}"${off(n, caps.key ? `no ${label} key name in press_key's description: use the key field` : none('press_key'))}>${esc(label)}</button>`;
  };
  const joyBtn = (dir, label) => {
    const a = joystickArgs(joyTool, dir, dir === 'fire');
    return `<button data-cmd="joy" data-args='${esc(JSON.stringify(a))}'${off(a, joyTool ? `the joystick has no ${dir}` : none('joystick'))}>${esc(label)}</button>`;
  };
  const bp = caps.breakpoint;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${cspSource} data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<title>Inspector: ${esc(name)}</title>
<style>
  body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); margin: 10px; }
  section { border: 1px solid var(--vscode-panel-border, #8884); border-radius: 6px; padding: 8px; margin-bottom: 10px; }
  h2 { font-size: 1em; margin: 0 0 6px; } h3 { font-size: .9em; margin: 0 0 6px; opacity: .8; }
  .row { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin: 4px 0; }
  button { background: var(--vscode-button-secondaryBackground, #444); color: var(--vscode-button-secondaryForeground, #fff); border: 0; padding: 3px 8px; border-radius: 3px; cursor: pointer; }
  button:hover:not([disabled]) { background: var(--vscode-button-secondaryHoverBackground, #555); }
  button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  button[disabled] { opacity: .4; cursor: default; }
  input { background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border, #8884); padding: 2px 4px; }
  pre { font-family: var(--vscode-editor-font-family, monospace); font-size: 12px; line-height: 1.2; background: #0003; padding: 6px; overflow: auto; margin: 4px 0 0; white-space: pre; }
  #screen { min-height: 8em; } #screenimg { max-width: 100%; image-rendering: pixelated; display: none; }
  #status { font-size: .85em; opacity: .85; } .err { color: var(--vscode-errorForeground, #e55); }
  select { background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); border: 1px solid var(--vscode-dropdown-border, #8884); }
  #where { margin: 4px 0; } #names { font-size: .85em; opacity: .75; margin-top: 4px; }
  .src { color: var(--vscode-descriptionForeground, #999); margin-top: 2px; } #cline { background: var(--vscode-editor-stackFrameHighlightBackground, #ffff0033); }
  .label { color: var(--vscode-symbolIcon-functionForeground, #b180d7); font-weight: bold; } .pc { background: var(--vscode-editor-stackFrameHighlightBackground, #ffff0033); }
  table { border-collapse: collapse; font-family: var(--vscode-editor-font-family, monospace); font-size: 12px; } td { padding: 2px 10px 2px 0; } .changed { color: var(--vscode-charts-orange, #d18616); font-weight: bold; }
  .wide { grid-column: 1 / -1; } .gap { display: inline-block; width: 5em; } .gap button, #chips button { padding: 0 5px; font-size: 11px; } .two { width: 10.5em; } #chips summary { cursor: pointer; margin: 8px 0 2px; font-weight: 600; } #chips .writer { opacity: .75; white-space: nowrap; } .swatch { display: inline-block; width: 1em; height: 1em; margin-right: 5px; vertical-align: -2px; border: 1px solid #888; } #chips td { vertical-align: top; padding-right: 8px; } #chips td:nth-child(-n+3) { white-space: nowrap; } #chips { columns: 330px; column-gap: 16px; } #chips.broad { columns: 540px; } #chips:not(.broad) > details { break-inside: avoid-column; } #chips button { white-space: nowrap; visibility: hidden; } #chips tr:hover button, #chips button:focus { visibility: visible; } #chips tr:hover { background: #8882; } .half { display: inline-block; width: 5.2em; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 10px; }${bigview.css()}
  #why { min-height: 4.2em; font-size: .85em; margin-top: 4px; white-space: pre-line; } #why b { font-family: var(--vscode-editor-font-family, monospace); } #helpon { float: right; } #help td { vertical-align: top; } #help summary { cursor: pointer; margin: 8px 0 4px; font-weight: 600; }
  #hlist { max-height: 24em; overflow: auto; } #hover, #hmap, #hset, #hport, #hrst { font-family: var(--vscode-font-family); } #hset .form { font-family: var(--vscode-editor-font-family, monospace); } #hset td.mono { white-space: normal; max-width: 9em; } #hset .form div { display: inline-block; min-width: 12.5em; padding-right: .8em; white-space: pre; } .mono { font-family: var(--vscode-editor-font-family, monospace); white-space: nowrap; }
  #help .source { opacity: .65; font-size: .9em; } #hmap tr.yours { background: var(--vscode-editor-stackFrameHighlightBackground, #ffff0033); } #hmap .io, #hport .io { color: var(--vscode-charts-orange, #d18616); } #hmap .rom { opacity: .75; } #help a { color: var(--vscode-textLink-foreground); }
</style></head>
<body>
<section>
  <h2>${esc(name)} <span id="status">not connected</span>${help ? ` <button data-cmd="help" id="helpon" title="the machine in short, its memory map, the CPU's instructions">?</button>` : ''}</h2>
  <div class="row">
    <button class="primary" data-cmd="start" title="make mcp in a terminal (the emulator with its controller), then connect">Start emulator</button>
    <button data-cmd="connect" title="connect to an emulator that is already running">Connect</button>${typed ? `
    <button data-cmd="runprogram"${off(caps.type, none('type_text'))} title="types ${esc(typed)}">Start program</button>` : ''}
    <button data-cmd="pause"${off(caps.pause, none('pause'))}>Pause</button>
    <button data-cmd="continue"${off(caps.continue, none('continue'))}>Continue</button>
    <button data-cmd="nextline"${off(caps.over && caps.registers && caps.waitForStop, none('step over'))} title="run to the beginning of the next C line; called functions run as a whole">Next line</button>
    <button data-cmd="step"${off(caps.step, none('step'))} title="one machine instruction">Step</button>
    <button data-cmd="over"${off(caps.over, none('step over'))} title="one machine instruction; a called subroutine runs as one step">Step over</button>
    <button data-cmd="out"${off(caps.out, none('step out'))} title="run to the end of this subroutine">Step out</button>
    <button data-cmd="registers"${off(caps.registers, none('registers'))}>Registers</button>
  </div>
  <div id="where"></div>${goto === 'investigator' && !investigate ? `
  <div id="later">${esc(caps.memory ? 'The Investigator needs a newer kit: Check for updates finds it.' : 'The Investigator needs the running emulator: press Start emulator.')}</div>` : ''}
  <pre id="cline" hidden></pre>
  <pre id="regs" hidden></pre>
  <div class="row" id="setrow" hidden><select id="rname" title="register or flag"></select> <input id="rvalue" size="10" title="$05, 5, or for the program counter also a name or main.c:24">
    <button data-cmd="setreg" title="only while the machine stands still">Set</button></div>
</section>
${help ? `<section id="help" hidden>
  <h3>${esc(name)} in short <button id="helpoff">Close</button></h3>
  <table id="hover"></table>
  <details open id="hmapbox"><summary>Memory map</summary><table id="hmap"></table></details>
  <details id="hportbox" hidden><summary>Ports</summary><table id="hport"></table></details>
  <details id="hrstbox" hidden><summary id="hrsthead">Restarts</summary><table id="hrst"></table></details>
  <details open><summary>Instructions of the ${esc(help.cpu)}</summary>
    <div class="row"><input id="hfind" size="24" placeholder="${esc(help.find)}"> <span id="hcount"></span></div>
    <div id="hlist"><table id="hset"></table></div>
    <div class="src">${esc(help.legend)}</div></details>
</section>
` : ''}<div class="grid">
<section>
  <h3>Program</h3>
  <div class="row"><input id="daddr" size="16" placeholder="name, main.c:24, address"${caps.disassemble ? '' : ' disabled'}>
    <button data-cmd="disasm"${off(caps.disassemble, none('disassemble'))}>Show</button>
    <button data-cmd="disasmpc"${off(caps.disassemble, none('disassemble'))}>At the program counter</button>
    <button data-cmd="source" id="source" hidden>Open the source</button></div>
  <pre id="dis"></pre>${help && caps.disassemble ? `
  <div id="why">Point at an instruction: what it does, its flags and cycles.</div>` : ''}
</section>
<section>
  <h3>Watch</h3>
  <div class="row"><input id="waddr" size="16" placeholder="name or address"${caps.memory ? '' : ' disabled'}>
    <select id="wsize"${caps.memory ? '' : ' disabled'}><option value="int" title="4 bytes on the 68000 machines, 2 on the others" selected>int</option><option value="1">1 byte</option><option value="2">2 bytes</option><option value="4">4 bytes</option><option value="8">8 bytes</option><option value="16">16 bytes</option></select>
    <button data-cmd="watchadd"${off(caps.memory, none('read_memory'))}>Add</button>
    <button data-cmd="watch"${off(caps.memory, none('read_memory'))}>Refresh</button>
    <label><input type="checkbox" id="wauto"${caps.memory ? '' : ' disabled'}> every second</label></div>
  <table id="watch"></table>
  <div id="names"></div>
</section>
<section>
  <h3>Screen${caps.screen === 'screenshot' ? ' (screenshot: no text screen tool)' : ''}</h3>
  <div class="row">
    <button data-cmd="screen"${off(caps.screen, none('screen_text or screenshot'))}>Refresh</button>
    <label><input type="checkbox" id="auto"${caps.screen ? '' : ' disabled'}> every second</label>
    <button data-cmd="screenshot"${off(caps.screenshot, none('screenshot'))}>Screenshot</button>
  </div>
  <pre id="screen"></pre><img id="screenimg" alt="screen">
</section>
<section>
  <h3>Keys and joystick</h3>
  <div class="row"><input id="text" size="24" placeholder="text to type"${caps.type ? '' : ' disabled'}>
    <button data-cmd="type"${off(caps.type, none('type_text'))}>Type</button></div>
  <div class="row"><input id="key" size="14" placeholder="key name"${caps.key ? ` title="${esc((keyTool && keyTool.description) || '')}"` : ' disabled'}>
    <button data-cmd="keyfield"${off(caps.key, none('press_key'))}>Press</button>
    ${keyBtn('return', 'Return')} ${keyBtn('space', 'Space')} ${keyBtn('esc', 'Esc')}</div>
  <div class="row">${joyBtn('up', '↑')} ${joyBtn('down', '↓')} ${joyBtn('left', '←')} ${joyBtn('right', '→')} ${joyBtn('fire', 'Fire')}</div>
</section>
<section>
  <h3>Memory</h3>
  <div class="row"><input id="addr" size="12" placeholder="$2000 or a name"${caps.memory ? '' : ' disabled'}>
    <input id="len" size="5" value="128"${caps.memory ? '' : ' disabled'}>
    <button data-cmd="memory"${off(caps.memory, none('read_memory'))}>Hex dump</button></div>
  <pre id="memory"></pre>
</section>
<section>
  <h3>Breakpoints</h3>
  <div class="row"><input id="bpaddr" size="16" placeholder="name, main.c:24, address"${bp && bp.add ? '' : ' disabled'}${caps.watchpoint ? ' title="also write:lives or read:$D00C: stops when something writes or reads there"' : ''}>
    <button data-cmd="bpadd"${off(bp && bp.add, none('breakpoint'))}>Add</button>
    <button data-cmd="bplist"${off(bp && bp.list, none('breakpoint list'))}>List</button>
    <button data-cmd="bpclear"${off(bp && bp.clear, none('breakpoint clear'))}>Clear</button></div>
  <pre id="out"></pre>
</section>${investigate ? `
<section class="wide" id="investigator">
  <h3 title="for any program, without its source">Investigator</h3>
  <div class="row">The value
    <select id="ihow">${Object.entries(HOWS).map(([k, h]) => `<option value="${k}">${esc(h.label)}</option>`).join('')}</select>
    <input id="ivalue" size="6" placeholder="3 or $03" hidden>
    <select id="isize" title="for a new search"><option value="1" selected>1 byte</option><option value="2">2 bytes</option></select>
    <button data-cmd="search" data-new="1" title="looks through the whole memory">New search</button>
    <button data-cmd="search" id="ion" title="only what the search before has found" disabled>Search on</button></div>
  <div id="iinfo">Search for the lives you see, lose one, search on.</div>
  <table id="hits"></table>
  <div class="row"><input id="caddr" size="12" placeholder="name or address"><input id="cbytes" size="14" placeholder="=9 or A9 00 EA">
    <button data-cmd="change" title="writes into the memory; Undo brings the old bytes back">Change</button></div>
  <table id="changes"></table>
${noFreeze ? `  <div class="small">No Freeze and Restore on this machine: ${esc(noFreeze)}.</div>` : `  <div class="row"><input id="fname" size="28" maxlength="60" placeholder="a name, like: before the boss"${off(caps.freeze, 'needs a newer kit: get-kits.sh fetches it')}>
    <button data-cmd="freeze"${off(caps.freeze, 'needs a newer kit: get-kits.sh fetches it')} title="saves the whole machine as it is now; Restore brings it back, tomorrow too">Freeze</button></div>
  <table id="freezes"></table>`}
</section>` : ''}${caps.chips ? `
<section class="wide">
  <h3 title="most of these registers cannot be read: the memory shows something else at their addresses">Chips: what the program has written into them</h3>
  <div class="row"><button data-cmd="chips">Refresh</button> <span id="cinfo">After every stop too. What is new since the last look is in colour; point at a line for more.</span></div>
  <div id="chips"></div>
</section>` : ''}
</div>
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  let busy = false;
  document.body.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cmd]');
    if (!b || b.disabled) return;
    const m = { cmd: b.dataset.cmd };
    if (m.cmd === 'help' && !$('help').hidden) { $('help').hidden = true; return; }
    if (m.cmd === 'look') { $('addr').value = b.dataset.addr; $('addr').scrollIntoView({ block: 'center' }); m.cmd = 'memory'; m.addr = b.dataset.addr; m.length = parseInt($('len').value, 10) || 128; vscode.postMessage(m); return; }
    if (m.cmd === 'key') m.key = b.dataset.key;
    if (m.cmd === 'keyfield') { m.cmd = 'key'; m.key = $('key').value.trim(); if (!m.key) return; }
    if (m.cmd === 'joy') m.args = JSON.parse(b.dataset.args);
    if (m.cmd === 'type') { m.text = $('text').value; if (!m.text) return; }
    if (m.cmd === 'memory') { m.addr = $('addr').value.trim(); m.length = parseInt($('len').value, 10) || 128; if (!m.addr) return; }
    if (m.cmd === 'disasm') { m.addr = $('daddr').value.trim(); if (!m.addr) return; }
    if (m.cmd === 'watchadd') { m.expr = $('waddr').value.trim(); m.size = $('wsize').value === 'int' ? 'int' : parseInt($('wsize').value, 10); if (!m.expr) return; $('waddr').value = ''; }
    if (m.cmd === 'watchdel') m.index = parseInt(b.dataset.index, 10);
    if (m.cmd === 'search') { m.fresh = !!b.dataset.new; m.how = $('ihow').value; m.value = $('ivalue').value.trim(); m.size = parseInt($('isize').value, 10); $('iinfo').textContent = 'searching...'; }
    if (m.cmd === 'change') { m.addr = $('caddr').value.trim(); m.bytes = $('cbytes').value.trim(); m.size = b.dataset.size ? parseInt(b.dataset.size, 10) : 1; if (!m.addr || !m.bytes) return; }
    if (m.cmd === 'freeze') { m.name = $('fname').value.trim(); $('fname').value = ''; }
    if (m.cmd === 'restore' || m.cmd === 'thaw') m.id = b.dataset.id;
    if (m.cmd === 'undo') m.id = parseInt(b.dataset.id, 10);
    if (m.cmd === 'disarm' || m.cmd === 'gohere') m.addr = b.dataset.addr;
    if (m.cmd === 'setreg') { m.name = $('rname').value; m.value = $('rvalue').value.trim(); if (!m.name || !m.value) return; }
    if (m.cmd === 'hitset') { $('caddr').value = b.dataset.addr; $('cbytes').value = '='; document.querySelector('[data-cmd=change]').dataset.size = b.dataset.size; $('cbytes').focus(); return; }
    if (m.cmd === 'hitwatch') { m.cmd = 'watchadd'; m.expr = b.dataset.addr; m.size = parseInt(b.dataset.size, 10); }
    if (m.cmd === 'hitwho') { m.cmd = 'bpadd'; m.addr = 'write:' + b.dataset.addr + (b.dataset.last ? '-' + b.dataset.last : ''); }
    if (m.cmd === 'bpadd' && !m.addr) { m.addr = $('bpaddr').value.trim(); if (!m.addr) return; }
    vscode.postMessage(m);
  });
  $('text').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-cmd=type]').click(); });
  $('key').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-cmd=keyfield]').click(); });
  $('addr').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-cmd=memory]').click(); });
  $('daddr').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-cmd=disasm]').click(); });
  $('waddr').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-cmd=watchadd]').click(); });
  $('rvalue').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-cmd=setreg]').click(); });
  $('rname').addEventListener('change', () => { $('rvalue').value = $('rname').selectedOptions[0].dataset.value; });
  if ($('ihow')) {
    const how = () => { $('ivalue').hidden = $('ihow').value !== 'is'; };
    $('ihow').value = 'is'; how(); $('ihow').addEventListener('change', how);
    $('ivalue').addEventListener('keydown', (e) => { if (e.key === 'Enter') ($('ion').disabled ? document.querySelector('[data-new]') : $('ion')).click(); });
    $('cbytes').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-cmd=change]').click(); });
    $('caddr').addEventListener('input', () => { delete document.querySelector('[data-cmd=change]').dataset.size; });
  }
  const goto = (id) => { const s = $(id); if (s) { s.scrollIntoView({ block: 'start' }); const f = s.querySelector('select, input, button'); if (f) f.focus({ preventScroll: true }); } };${goto ? `
  goto(${JSON.stringify(goto)});` : ''}${bigview.script('#screenimg')}
  if ($('help')) {
    $('helpoff').addEventListener('click', () => { $('help').hidden = true; });
    $('hfind').addEventListener('input', () => {
      const q = $('hfind').value.trim().toLowerCase(); let n = 0;
      for (const tr of $('hset').rows) { tr.hidden = !!q && !tr.dataset.find.includes(q); if (!tr.hidden) n++; }
      $('hcount').textContent = q ? n + ' found' : '';
    });
    const why = (e) => {
      const l = e.target.closest && e.target.closest('#dis [data-why]'); if (!l) return;
      const w = JSON.parse(l.dataset.why); $('why').textContent = '';
      $('why').append(el('b', w.name), ' ' + w.does + '\\n' + w.facts + (w.where ? '\\n' + w.where : ''));
    };
    $('dis').addEventListener('mouseover', why); $('dis').addEventListener('focusin', why);
    $('help').addEventListener('click', (e) => { const a = e.target.closest('a[data-book]'); if (a) { e.preventDefault(); vscode.postMessage({ cmd: 'book', book: a.dataset.book }); } });
  }
  const source = (s) => { const td = el('td', undefined, 'source'); if (s.book) { const a = el('a', s.text); a.href = '#'; a.dataset.book = s.book; a.title = 'opens the PDF'; td.append(a); } else td.textContent = s.text; return td; };
  const folded = {};       // the chips' groups that are closed
  const small = (label, cmd, data, title) => { const x = el('button', label); x.dataset.cmd = cmd; Object.assign(x.dataset, data); x.title = title; return x; };
  let wbusy = false;
  setInterval(() => { if ($('wauto').checked && !wbusy) { wbusy = true; vscode.postMessage({ cmd: 'watch', auto: true }); } }, 1000);
  const el = (tag, text, cls) => { const x = document.createElement(tag); if (text !== undefined) x.textContent = text; if (cls) x.className = cls; return x; };
  setInterval(() => { if ($('auto').checked && !busy) { busy = true; vscode.postMessage({ cmd: 'screen', auto: true }); } }, 1000);
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (m.kind === 'status') { $('status').textContent = m.text; $('status').className = m.error ? 'err' : ''; }
    if (m.kind === 'goto') goto(m.id);
    if (m.kind === 'screen') {
      busy = false;
      if (m.image) { $('screenimg').src = m.image; $('screenimg').style.display = 'block'; }
      if (m.text !== undefined) $('screen').textContent = m.text;
      $('screen').className = m.error ? 'err' : '';
      if (m.error) $('auto').checked = false;
    }
    if (m.kind === 'help' && $('help')) {
      const again = !$('help').hidden && !m.open;
      for (const id of ['hover', 'hmap', 'hport', 'hrst']) $(id).textContent = '';
      for (const r of m.overview) { const tr = el('tr'); tr.append(el('td', r.what, 'label'), el('td', r.text), source(r.source)); $('hover').append(tr); }
      for (const r of m.map) {
        const tr = el('tr', undefined, r.yours ? 'yours' : ''), t = el('td', r.text), look = el('td');
        if (r.yours) t.append(el('div', 'your program: ' + r.yours)); if (r.pc) t.append(el('div', 'the program counter: ' + r.pc, 'changed'));
        if (r.kind !== 'io') look.append(small('Look', 'look', { addr: r.from }, 'the bytes there now'));
        tr.append(el('td', r.from + '-' + r.to.slice(1), 'mono'), el('td', r.name, r.kind), t, look, source(r.source)); $('hmap').append(tr);
      }
      if (m.place) { const tr = el('tr'), td = el('td', m.place); td.colSpan = 5; tr.append(td); $('hmap').append(tr); }
      $('hrsthead').textContent = m.calls || 'Restarts';
      for (const r of m.ports || []) { const tr = el('tr'); tr.append(el('td', r.ports, 'mono'), el('td', r.name, 'io'), el('td', r.text), source(r.source)); $('hport').append(tr); }
      for (const r of m.restarts || []) { const tr = el('tr'); tr.append(el('td', r.name, 'mono'), el('td', r.text), source(r.source)); $('hrst').append(tr); }
      $('hportbox').hidden = !$('hport').rows.length; $('hrstbox').hidden = !$('hrst').rows.length;
      if (!$('hset').rows.length) for (const r of m.set) {
        const tr = el('tr'); tr.dataset.find = (r.name + ' ' + r.does + ' ' + r.forms.map((f) => f.form + ' ' + (f.all || f.op)).join(' ')).toLowerCase();
        const f = el('td', undefined, 'form'); for (const x of r.forms) { const d = el('div', x.op + ' ' + r.name + (x.form[0] === '.' ? '' : ' ') + x.form.padEnd(8) + ' ' + x.cycles + (x.note ? ' *' : '')); d.title = [x.all, x.note].filter(Boolean).join('\\n'); f.append(d); }
        tr.append(el('td', r.name, 'label'), el('td', r.does + (r.isNew ? ' (not on a 6502)' : '')), el('td', r.flags || 'no flags', 'mono'), f); $('hset').append(tr);
      }
      $('help').hidden = false; if (!again) $('help').scrollIntoView({ block: 'start' });
    }
    if (m.kind === 'memory') { $('memory').textContent = m.text; $('memory').className = m.error ? 'err' : ''; }
    if (m.kind === 'where') { $('where').textContent = m.text; $('cline').hidden = !m.line; $('cline').textContent = m.line ? m.line.name + '   ' + m.line.code : ''; $('source').hidden = !m.source; if (m.source) $('source').textContent = 'Open ' + m.source; }
    if (m.kind === 'regs') { $('regs').hidden = false; $('regs').textContent = m.text; $('regs').className = m.error ? 'err' : '';
      const was = $('rname').value, set = m.set || []; $('setrow').hidden = !set.length; $('rname').textContent = '';
      for (const r of set) { const o = el('option', r.name); o.value = r.name; o.dataset.value = r.value; $('rname').append(o); }
      if (set.some((r) => r.name === was)) $('rname').value = was;
      if (set.length) $('rvalue').value = $('rname').selectedOptions[0].dataset.value;
    }
    if (m.kind === 'dis') {
      $('dis').className = m.error ? 'err' : ''; $('dis').textContent = m.error ? m.text : '';
      for (const r of m.rows || []) {
        if (r.label) $('dis').append(el('div', r.label + ':', 'label'));
        if (r.source) $('dis').append(el('div', r.source, 'src'));
        const line = el('div', undefined, r.pc ? 'pc' : '');
        if ($('ihow') || m.go) { const g = el('span', undefined, m.go && $('ihow') ? 'gap two' : 'gap'); if (m.go) { const h = el('span', undefined, 'half'); g.append(h); if (!r.pc) h.append(small('Go here', 'gohere', { addr: r.address }, 'sets the program counter: the program goes on at this instruction, what is in between is left out once')); } if (r.disarm) g.append(small('Disarm', 'disarm', { addr: r.address }, 'in the memory only: ' + r.disarm + '; Undo is in the Investigator')); line.append(g); }
        line.append((r.pc ? '> ' : '  ') + r.address + '  ' + r.text);
        if (r.why) { line.dataset.why = JSON.stringify(r.why); line.tabIndex = -1; }
        $('dis').append(line);
      }
    }
    if (m.kind === 'watch') {
      wbusy = false; $('watch').textContent = '';
      m.rows.forEach((r, i) => {
        const tr = el('tr'); const del = el('button', 'x'); del.dataset.cmd = 'watchdel'; del.dataset.index = i; del.title = 'remove';
        tr.append(el('td', r.expr), el('td', r.address), r.error ? el('td', r.error, 'err') : el('td', r.hex, r.changed ? 'changed' : ''), el('td', r.dec, r.changed ? 'changed' : ''));
        const td = el('td'); td.append(del); tr.append(td); $('watch').append(tr);
      });
      $('names').textContent = m.names;
      if (m.failed) $('wauto').checked = false;
    }
    if (m.kind === 'hits') {
      $('iinfo').textContent = m.text; $('iinfo').className = m.error ? 'err' : '';
      if (!m.error) {
        $('hits').textContent = ''; $('ion').disabled = !m.more;
        for (const h of m.rows) {
          const tr = el('tr'), td = el('td'), d = { addr: h.address, size: m.size, last: h.last || '' };
          td.append(small('Watch', 'hitwatch', d, 'into the watch list'), ' ', small('Change', 'hitset', d, 'another value'));
          if (m.who) td.append(' ', small('Who writes?', 'hitwho', d, 'stops the machine when something writes there'));
          tr.append(el('td', h.address), el('td', h.name), el('td', h.value), td); $('hits').append(tr);
        }
      }
    }
    if (m.kind === 'changes') {
      $('changes').textContent = '';
      for (const c of m.rows) {
        const tr = el('tr'), td = el('td'); td.append(small('Undo', 'undo', { id: c.id }, 'the old bytes again'));
        tr.append(el('td', c.address), el('td', c.old + ' → ' + c.now), el('td', c.note), td); $('changes').append(tr);
      }
    }
    if (m.kind === 'freezes' && $('freezes')) {
      $('freezes').textContent = '';
      for (const f of m.rows) {
        const tr = el('tr'), td = el('td');
        td.append(small('Restore', 'restore', { id: f.id }, 'the whole machine as it was then'), ' ', small('Delete', 'thaw', { id: f.id }, 'deletes this freeze'));
        tr.append(el('td', f.name || '(no name)'), el('td', f.when), td); $('freezes').append(tr);
      }
    }
    if (m.kind === 'chips' && $('chips')) {
      $('cinfo').className = m.error ? 'err' : ''; if (m.text) $('cinfo').textContent = m.text;
      if (!m.error) { for (const d of $('chips').querySelectorAll('details')) folded[d.id] = !d.open; $('chips').textContent = ''; $('chips').className = m.chips.some((c) => c.registers.some((r) => r.writer)) ? 'broad' : ''; }
      for (const c of m.chips || []) {
        const box = el('details'), t = el('table'), head = el('summary', c.name + ': ' + c.does), fresh = c.registers.filter((r) => r.changed).length;
        box.id = 'chip ' + c.name; box.open = !(box.id in folded ? folded[box.id] : c.closed);
        if (fresh) head.append(el('span', '  ' + fresh + ' new', 'changed'));
        box.append(head, t);
        for (const r of c.registers) {
          const tr = el('tr'), n = el('td', r.name), td = el('td');
          n.title = r.title ? r.title : r.read ? 'read from the chip' : r.shadow ? 'the system copies ' + r.shadow + ' into it: change that one' : 'written by the program';
          if (m.who && !r.read) td.append(small('Who writes?', 'hitwho', { addr: r.last ? r.address + '-' + r.last : r.address }, 'stops the machine at the next instruction that writes there'));
          const value = el('td', r.value, r.changed ? 'changed' : '');
          if (r.colour) { const c = el('span', '', 'swatch'); c.style.background = r.colour; value.prepend(c); }
          tr.append(n, el('td', r.last ? r.address + '-' + r.last.slice(1) : r.address), value, el('td', r.means + (r.shadow ? ' (' + r.shadow + ')' : '')));
          if (r.writer) { const w = el('td', r.writer.text, 'writer'); w.title = r.writer.title; tr.append(w); }
          tr.append(td); t.append(tr);
        }
        $('chips').append(box);
      }
    }
    if (m.kind === 'out') { $('out').textContent = m.text; $('out').className = m.error ? 'err' : ''; }
  });
  vscode.postMessage({ cmd: 'ready' });
</script>
</body></html>`;
}

module.exports = { startText, capabilities, keyName, joystickArgs, html, KEY_NAMES };
