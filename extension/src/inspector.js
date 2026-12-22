// The slim MCP inspector: one panel per machine, talking to the kit's MCP server (stdio) - text
// screen, keys and joystick, hex dump, breakpoints, pause/continue/step, registers.
// No VS Code in here: what a kit's server offers (from tools/list) and the panel's HTML.
'use strict';
const { esc } = require('./panel');

/** The tools a server offers, by what the inspector needs: { screen, type, key, ... } (null = none). */
function capabilities(tools) {
  const by = new Map((tools || []).map((t) => [t.name, t]));
  const has = (n) => (by.has(n) ? by.get(n) : null);
  const bp = has('breakpoint');
  const actions = bp ? (((bp.inputSchema || {}).properties || {}).action || {}).enum || ['add', 'remove', 'clear', 'list'] : [];
  return {
    screen: has('screen_text') ? 'screen_text' : has('screenshot') ? 'screenshot' : null,
    screenshot: !!has('screenshot'),
    type: !!has('type_text'),
    key: has('press_key'),
    joystick: has('joystick'),
    memory: !!has('read_memory'),
    registers: !!has('registers'),
    breakpoint: bp ? { add: actions.includes('add'), list: actions.includes('list'), clear: actions.includes('clear') } : null,
    pause: !!has('pause'),
    continue: !!has('continue'),
    step: !!has('step'),
  };
}

// the names a kit's press_key takes for the panel's key buttons, first match in its description
const KEY_NAMES = {
  return: ['return', 'RETURN', 'enter', 'ENTER'],
  space: ['space', 'SPACE'],
  esc: ['esc', 'ESC', 'runstop'],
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
function html({ name, machine, caps, keyTool, joyTool, nonce, cspSource }) {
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
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 10px; }
</style></head>
<body>
<section>
  <h2>${esc(name)} <span id="status">not connected</span></h2>
  <div class="row">
    <button class="primary" data-cmd="start" title="make mcp in a terminal (the emulator with its controller), then connect">Start emulator</button>
    <button data-cmd="connect" title="connect to an emulator that is already running">Connect</button>
    <button data-cmd="pause"${off(caps.pause, none('pause'))}>Pause</button>
    <button data-cmd="continue"${off(caps.continue, none('continue'))}>Continue</button>
    <button data-cmd="step"${off(caps.step, none('step'))}>Step</button>
    <button data-cmd="registers"${off(caps.registers, none('registers'))}>Registers</button>
  </div>
</section>
<div class="grid">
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
  <div class="row"><input id="addr" size="10" placeholder="$2000"${caps.memory ? '' : ' disabled'}>
    <input id="len" size="5" value="128"${caps.memory ? '' : ' disabled'}>
    <button data-cmd="memory"${off(caps.memory, none('read_memory'))}>Hex dump</button></div>
  <pre id="memory"></pre>
</section>
<section>
  <h3>Breakpoints</h3>
  <div class="row"><input id="bpaddr" size="10" placeholder="address or label"${bp && bp.add ? '' : ' disabled'}>
    <button data-cmd="bpadd"${off(bp && bp.add, none('breakpoint'))}>Add</button>
    <button data-cmd="bplist"${off(bp && bp.list, none('breakpoint list'))}>List</button>
    <button data-cmd="bpclear"${off(bp && bp.clear, none('breakpoint clear'))}>Clear</button></div>
  <pre id="out"></pre>
</section>
</div>
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  let busy = false;
  document.body.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cmd]');
    if (!b || b.disabled) return;
    const m = { cmd: b.dataset.cmd };
    if (m.cmd === 'key') m.key = b.dataset.key;
    if (m.cmd === 'keyfield') { m.cmd = 'key'; m.key = $('key').value.trim(); if (!m.key) return; }
    if (m.cmd === 'joy') m.args = JSON.parse(b.dataset.args);
    if (m.cmd === 'type') { m.text = $('text').value; if (!m.text) return; }
    if (m.cmd === 'memory') { m.addr = $('addr').value.trim(); m.length = parseInt($('len').value, 10) || 128; if (!m.addr) return; }
    if (m.cmd === 'bpadd') { m.addr = $('bpaddr').value.trim(); if (!m.addr) return; }
    vscode.postMessage(m);
  });
  $('text').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-cmd=type]').click(); });
  $('key').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-cmd=keyfield]').click(); });
  $('addr').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-cmd=memory]').click(); });
  setInterval(() => { if ($('auto').checked && !busy) { busy = true; vscode.postMessage({ cmd: 'screen', auto: true }); } }, 1000);
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (m.kind === 'status') { $('status').textContent = m.text; $('status').className = m.error ? 'err' : ''; }
    if (m.kind === 'screen') {
      busy = false;
      if (m.image) { $('screenimg').src = m.image; $('screenimg').style.display = 'block'; }
      if (m.text !== undefined) $('screen').textContent = m.text;
      $('screen').className = m.error ? 'err' : '';
      if (m.error) $('auto').checked = false;
    }
    if (m.kind === 'memory') { $('memory').textContent = m.text; $('memory').className = m.error ? 'err' : ''; }
    if (m.kind === 'out') { $('out').textContent = m.text; $('out').className = m.error ? 'err' : ''; }
  });
  vscode.postMessage({ cmd: 'ready' });
</script>
</body></html>`;
}

module.exports = { capabilities, keyName, joystickArgs, html, KEY_NAMES };
