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
