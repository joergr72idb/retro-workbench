'use strict';
// Tool descriptions are the kits' own (tools/list, 2026-12-22).
const test = require('node:test');
const assert = require('node:assert');
const I = require('../../src/inspector');

const key = (description) => ({ name: 'press_key', description });
const KEYS = {
  'atari-xl': key('Press a key: a character, a name (return space esc tab backspace delete help up down left right clear insert caps atari break), a console key (start select option) or combinations with + (ctrl+c, shift+delete, option+start).'),
  c64: key('Press a key in the keyboard matrix: a character, a name (return space del inst home clr up down left right f1-f8 runstop restore ctrl cbm shift pound leftarrow uparrow) or combinations with + (runstop+restore, shift+cbm, ctrl+a).'),
  apple2: key('Press one key: RETURN ESC TAB BACKSPACE DELETE LEFT RIGHT UP DOWN SPACE, a character, or CTRL-x (CTRL-RESET: use reset).'),
  pc: key('One key: enter esc space tab backspace up down left right home end pgup pgdn ins del ctrl alt shift f1-f10, a character, or a set-1 scan code (0x1c). action: press, down or up.'),
  zx: key('Keys: a-z 0-9 enter space caps sym, several with + (caps+5 = cursor left). action: press (held 4 frames), down or up.'),
  ql: key('Press one key: a character, RETURN SPACE ESC TAB UP DOWN LEFT RIGHT F1-F5 BACKSPACE, or with CTRL+/ALT+/SHIFT+ (e.g. CTRL+SPACE = break, ALT+RETURN, CTRL+C).'),
  amiga: key('One key: a character, RETURN ENTER SPACE ESC TAB BACKSPACE DEL HELP UP DOWN LEFT RIGHT F1-F10, or with CTRL+/SHIFT+/ALT+/AMIGA+/RAMIGA+ (e.g. CTRL+C = break in the shell).'),
  'atari-st': key('Press one key: a character, a name (return space esc backspace tab delete insert home undo help up down left right f1-f10) or a scan code (2-3 digits), with modifiers shift+ ctrl+ alt+ (e.g. ctrl+c, alt+x). Only while running.'),
};

test('key buttons take each kit\'s own name from press_key\'s description', () => {
  const got = Object.fromEntries(Object.entries(KEYS).map(([m, t]) => [m, ['return', 'space', 'esc'].map((w) => I.keyName(t, w))]));
  assert.deepStrictEqual(got, {
    'atari-xl': ['return', 'space', 'esc'],
    c64: ['return', 'space', 'runstop'],
    apple2: ['RETURN', 'SPACE', 'ESC'],
    pc: ['enter', 'space', 'esc'],
    zx: ['enter', 'space', null],            // no Esc on the Spectrum: the button is off
    ql: ['RETURN', 'SPACE', 'ESC'],
    amiga: ['RETURN', 'SPACE', 'ESC'],
    'atari-st': ['return', 'space', 'esc'],
  });
  assert.strictEqual(I.keyName(null, 'return'), null);
});

test('joystick: fire as a flag (Atari, C64), as a direction (Amiga), none on the Apple paddles', () => {
  const xl = { name: 'joystick', description: 'Move a joystick (direction up/down/left/right/up+left/none) and/or press fire.', inputSchema: { properties: { direction: {}, fire: {}, frames: {}, port: {} } } };
  const amiga = { name: 'joystick', description: 'Joystick: up down left right fire, or combined (up+fire). Port 2 is the game port.', inputSchema: { properties: { direction: {}, frames: {}, port: {} } } };
  const apple = { name: 'joystick', description: 'Hold the joystick (paddles 0/1): left right up down upleft upright downleft downright center.', inputSchema: { properties: { direction: {}, frames: {} } } };
  assert.deepStrictEqual(I.joystickArgs(xl, 'up', false), { direction: 'up' });
  assert.deepStrictEqual(I.joystickArgs(xl, null, true), { direction: 'none', fire: true });
  assert.deepStrictEqual(I.joystickArgs(amiga, null, true), { direction: 'fire' });
  assert.strictEqual(I.joystickArgs(apple, null, true), null);
  assert.deepStrictEqual(I.joystickArgs(apple, 'none', false), { direction: 'center' });
  assert.strictEqual(I.joystickArgs(null, 'up', false), null);
});

const tools = (names, extra = {}) => names.map((n) => ({ name: n, ...(extra[n] || {}) }));

test('capabilities: screen text or screenshot, breakpoint actions from the schema', () => {
  const c64 = I.capabilities(tools(['screen_text', 'screenshot', 'type_text', 'press_key', 'joystick', 'read_memory', 'registers', 'breakpoint', 'pause', 'continue', 'step'],
    { breakpoint: { inputSchema: { properties: { action: { enum: ['add', 'remove', 'clear', 'list'] } } } } }));
  assert.strictEqual(c64.screen, 'screen_text');
  assert.deepStrictEqual(c64.breakpoint, { add: true, list: true, clear: true });
  const ql = I.capabilities(tools(['screenshot', 'type_text', 'press_key', 'read_memory', 'breakpoint'], { breakpoint: { inputSchema: { properties: { action: { enum: ['add', 'del', 'clear', 'list'] } } } } }));
  assert.strictEqual(ql.screen, 'screenshot');
  assert.strictEqual(ql.joystick, null);
  const amiga = I.capabilities(tools(['screen_text', 'pause', 'read_memory']));
  assert.strictEqual(amiga.breakpoint, null);
  assert.strictEqual(amiga.continue, false);
  assert.strictEqual(I.capabilities([]).screen, null);
});

test('the page: what a server lacks is off with the reason, the script carries the nonce', () => {
  const caps = I.capabilities(tools(['screen_text', 'press_key', 'read_memory']));
  const h = I.html({ name: 'ZX Spectrum', machine: 'zx-spectrum', caps, keyTool: KEYS.zx, joyTool: null, nonce: 'abc123', cspSource: 'vscode-resource:' });
  assert.ok(h.includes("script-src 'nonce-abc123'") && h.includes('<script nonce="abc123">'));
  assert.match(h, /data-cmd="key" data-key="enter">Return</);
  assert.match(h, /data-cmd="key" data-key="" disabled title="no Esc key name in press_key&#39;s description: use the key field">Esc</);
  assert.match(h, /data-cmd="bpadd" disabled title="this kit&#39;s MCP server has no breakpoint">/);
  assert.match(h, /data-cmd="joy" data-args='null' disabled title="this kit&#39;s MCP server has no joystick">/);
  assert.match(h, /data-cmd="memory">Hex dump/);
  assert.ok(!/<script>/.test(h), 'no script without the nonce');
});

test('the page has the chips and the register field only where the kit can', () => {
  const page = (names) => { const caps = I.capabilities(tools(names)); return I.html({ name: 'X', machine: 'x', caps, keyTool: null, joyTool: null, investigate: false, nonce: 'n', cspSource: 'c' }); };
  assert.match(page(['read_memory', 'chips']), /data-cmd="chips"/);
  assert.doesNotMatch(page(['read_memory']), /data-cmd="chips"/);
  for (const p of [page(['chips']), page([])]) {
    const script = /<script nonce="n">([\s\S]*)<\/script>/.exec(p)[1];
    assert.doesNotThrow(() => new Function('acquireVsCodeApi', script), 'the page\'s script is well-formed');
  }
});
