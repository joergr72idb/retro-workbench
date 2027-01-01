'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { html } = require('../../src/panel');

test('panel: cards, escaped text, image URIs, no scripts', () => {
  const h = html([
    { machine: 'c64', name: 'Commodore 64', state: 'ok', when: '12:00', png: '/s/c64/shot.png', txt: 'READY.\n<b>&' },
    { machine: 'cpc', name: 'CPC', state: 'failed', detail: 'exit 2' },
    { machine: 'zx', name: 'ZX', state: 'mcp', image: 'data:image/png;base64,iVBO' },
  ], { cspSource: 'vscode-resource:', imageUri: (p) => `uri:${p}` });
  assert.match(h, /src="uri:\/s\/c64\/shot.png"/);
  assert.match(h, /READY\.\n&lt;b&gt;&amp;/);
  assert.match(h, /class="card failed"/);
  assert.match(h, /src="data:image\/png;base64,iVBO"/);
  assert.match(h, /img-src vscode-resource: data:/);
  assert.doesNotMatch(h, /<script/i);
  assert.match(html([]), /No shots yet/);
});

const { toolchain } = require('../../src/panel');
const fs = require('fs');
const path = require('path');

test('panel: the toolchain and the credits on a card, links only for http(s)', () => {
  const tc = toolchain({ emulator: 'VICE x64sc', languages: [{ id: 'c', tool: 'cc65' }, { id: 'asm', tool: 'ca65' }],
    credits: [{ name: 'cc65', by: 'the cc65 team', role: 'the C compiler', url: 'https://github.com/cc65/cc65' },
      { name: '<Toolkit II>', by: 'Tony Tebby', role: 'extensions' }, { name: 'bad', url: 'javascript:alert(1)' }] });
  assert.deepStrictEqual(tc.tools, ['C: cc65', 'Assembler: ca65']);
  const h = html([{ machine: 'c64', name: 'C64', state: 'ok', toolchain: tc }]);
  assert.match(h, /Emulator: VICE x64sc/);
  assert.match(h, /<a href="https:\/\/github.com\/cc65\/cc65">cc65<\/a> <span class="by">by the cc65 team<\/span> - the C compiler/);
  assert.match(h, /&lt;Toolkit II&gt;/);
  assert.doesNotMatch(h, /javascript:/);
  assert.doesNotMatch(html([{ machine: 'x', name: 'X', state: 'ok', toolchain: toolchain({}) }]), /class="tools"|class="credits"/);
});

test('every kit here names a vendor with a sign, and credits with name, role and a web address', () => {
  const family = path.resolve(__dirname, '../../../..');
  const signs = fs.readdirSync(path.join(__dirname, '../../media/vendors')).map((f) => f.replace(/\.svg$/, ''));
  for (const d of fs.readdirSync(family).filter((x) => x.startsWith('development-kit-'))) {
    const f = path.join(family, d, 'retrokit.json');
    if (!fs.existsSync(f)) continue;
    const desc = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert.ok(signs.includes(String(desc.vendor).toLowerCase().replace(/[^a-z0-9]/g, '')), `${d}: vendor ${desc.vendor} has no sign`);
    assert.ok(Array.isArray(desc.credits) && desc.credits.length, `${d}: no credits`);
    for (const c of desc.credits) {
      assert.ok(c.name && c.role, `${d}: ${JSON.stringify(c)}`);
      if (c.url) assert.match(c.url, /^https?:\/\//, `${d}: ${c.name}`);
    }
  }
});

test('panel: Run and the big view, only with a script', () => {
  const s = [{ machine: 'c64', name: 'C64', state: 'ok', png: '/s/shot.png' }];
  const h = html(s, { nonce: 'n0' });
  assert.match(h, /<button data-go="c64"/);
  assert.match(h, /<section [^>]*data-run="c64"/);
  assert.match(h, /big\.id = 'big'/);
  assert.doesNotMatch(html(s), /data-go|data-run|#big|<script/);
  assert.doesNotThrow(() => new Function(h.match(/<script nonce="n0">([\s\S]*?)<\/script>/)[1]));     // the page's code is code
});
