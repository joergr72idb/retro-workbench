// HTML of the shots panel: one card per machine with screenshot and text screen. No VS Code in
// here: the caller passes imageUri() to turn a file path into a webview URI.
'use strict';
const { COLUMNS } = require('./memory');
const bigview = require('./bigview');

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/**
 * What a card says about the kit's tools, from its retrokit.json: { emulator, tools: [lines],
 * credits: [{ name, by, role, url }] } - the emulator, the compiler or assembler per language, and
 * the projects the kit is built on (they are not the kit's: the card names them).
 */
function toolchain(desc) {
  const tools = (Array.isArray(desc.languages) ? desc.languages : [])
    .filter((l) => l && l.tool).map((l) => `${({ c: 'C', asm: 'Assembler', basic: 'BASIC' })[l.id] || l.id}: ${l.tool}`);
  const credits = (Array.isArray(desc.credits) ? desc.credits : []).filter((c) => c && c.name);
  return { emulator: typeof desc.emulator === 'string' ? desc.emulator : '', tools, credits };
}

/** The size overview above the cards (memory.overview's rows): one line per machine and area. */
function overviewTable(rows) {
  if (!rows || !rows.length) return '';
  return `<table class="sizes"><caption>Size and memory after the last build</caption>
<tr>${COLUMNS.map(([, title]) => `<th>${esc(title)}</th>`).join('')}</tr>
${rows.map((r) => `<tr class="${esc(r.level)}" title="${esc(r.note)}">${COLUMNS.map(([k]) => `<td>${esc(r[k])}</td>`).join('')}</tr>`).join('\n')}
</table>`;
}

/**
 * shots: [{ machine, name, state: 'ok'|'failed'|'running'|'mcp', when, png, txt, image, detail,
 *           tests: [{ name, ok, text, png, txt }], testsText (tests.js: the project's tests on this machine),
 *           good: { state: same|differs|none, text, png },
 *           web: [{ i, what, url, up } or { i, what, folder }],
 *           versions: [{ name, version }] (the kit's make versions), notes: [text] (its make check) }]
 *   png: a file path (shown through imageUri), image: a data: URI (MCP screenshots); good: the
 *   comparison with the machine's good shot (good.js), good.png the good screenshot's path.
 * overview: memory.overview's rows, shown as a table above the cards (none: no table).
 * nonce: with one, ok cards get a "Keep as good" button and the page a script (that nonce only)
 * that posts { cmd: 'keepGood', machine } to the extension; without, the page has no script. Then
 * a click on a picture shows it big (bigview.js), and Run posts { cmd: 'run', machine }.
 * web: the kit's web links (web.js): with a nonce they post { cmd: 'openWeb', machine, web: i }
 * (the extension opens only the kit's own links, in the system's browser), without: plain text.
 */
function html(shots, { cspSource = '', imageUri = (p) => p, title = 'Shots', nonce = '', overview = [] } = {}) {
  const cards = shots.map((s) => {
    const img = s.image ? `<img src="${esc(s.image)}" alt="${esc(s.name)} screen">`
      : s.png ? `<img src="${esc(imageUri(s.png))}" alt="${esc(s.name)} screen">`
      : `<div class="noimg">${s.state === 'running' ? 'running...' : 'no screenshot'}</div>`;
    const txt = s.txt != null && s.txt !== '' ? `<details><summary>text screen</summary><pre>${esc(s.txt)}</pre></details>` : '';
    const when = s.when ? `<span class="when">${esc(s.when)}</span>` : '';
    const detail = s.detail ? `<div class="detail">${esc(s.detail)}</div>` : '';
    const cmp = s.compare ? `<div class="compare ${esc(s.compare.state)}">${esc(s.compare.text)}</div>` : '';
    const good = s.good && s.state === 'ok' ? `<div class="good ${esc(s.good.state)}">${esc(s.good.text)}</div>`
      + (s.good.state === 'differs' && s.good.png ? `<details><summary>good shot</summary><img src="${esc(imageUri(s.good.png))}" alt="${esc(s.name)} good screen"></details>` : '') : '';
    const tests = s.state === 'ok' && Array.isArray(s.tests) && s.tests.length ? `<div class="tests ${s.tests.every((t) => t.ok) ? 'passed' : 'missed'}">${esc(s.testsText || '')}${s.tests.map((t) =>
      `<div class="test">${t.ok ? '\u2713' : '\u2717'} ${esc(t.name)}${t.ok || !t.text ? '' : `<div class="why">${esc(t.text)}</div>`}${
        !t.ok && (t.png || t.txt) ? `<details><summary>its screen</summary>${t.png ? `<img src="${esc(imageUri(t.png))}" alt="${esc(s.name)}, ${esc(t.name)}">` : ''}${t.txt ? `<pre>${esc(t.txt)}</pre>` : ''}</details>` : ''}</div>`).join('')}</div>` : '';
    const keep = nonce && s.state === 'ok' && (s.png || s.txt != null) ? `<button data-keep="${esc(s.machine)}" title="this shot becomes the one later shots are compared with">Keep as good</button>` : '';
    const go = nonce ? `<button data-go="${esc(s.machine)}" title="opens the emulator in its own window; the program starts from its beginning">Run</button>` : '';
    const tc = s.toolchain;
    const tools = tc && (tc.emulator || tc.tools.length) ? `<div class="tools">${tc.emulator ? `<div>Emulator: ${esc(tc.emulator)}</div>` : ''}${tc.tools.map((t) => `<div>${esc(t)}</div>`).join('')}</div>` : '';
    const credits = tc && tc.credits.length ? `<details class="credits"><summary>Built on the work of others: ${esc(tc.credits.map((c) => c.name).join(', '))} - thank you!</summary><ul>${tc.credits.map((c) =>
      `<li>${c.url && /^https?:\/\//.test(c.url) ? `<a href="${esc(c.url)}">${esc(c.name)}</a>` : esc(c.name)}${c.by ? ` <span class="by">by ${esc(c.by)}</span>` : ''}${c.role ? ` - ${esc(c.role)}` : ''}</li>`).join('')}</ul></details>` : '';
    const links = (Array.isArray(s.web) ? s.web : []).map((w) => {
      const at = `data-machine="${esc(s.machine)}" data-web="${esc(w.i)}"`;
      const name = nonce ? `<a href="#" ${at} title="${w.folder ? 'open the folder' : 'open it in your browser'}">${esc(w.what)}</a>` : esc(w.what);
      if (w.folder) return `<div class="web folder">${name} <span class="where">${esc(w.folder)}</span></div>`;
      return `<div class="web ${w.up ? 'up' : 'down'}">${name} <span class="where">${esc(w.url)} · ${w.up ? 'running' : 'starts with Run'}</span></div>`;
    }).join('');
    const notes = (Array.isArray(s.notes) ? s.notes : []).map((n) => `<div class="note">${esc(n)}</div>`).join('');
    const vs = Array.isArray(s.versions) ? s.versions : [];
    const versions = vs.length ? `<details class="versions"><summary>Versions on this computer</summary><pre>${vs.map((v) => `${esc(v.name)}: ${esc(v.version)}`).join('\n')}</pre></details>` : '';
    return `<section class="card ${esc(s.state)}" data-machine="${esc(s.machine)}"${nonce ? ` data-run="${esc(s.machine)}"` : ''}>
  <h2>${esc(s.name)} <span class="state">${esc(s.state)}</span> ${when} ${go}${keep}</h2>
  ${img}${txt}${tests}${good}${cmp}${detail}${links}${notes}${tools}${versions}${credits}
</section>`;
  }).join('\n');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${cspSource} data:; style-src 'unsafe-inline';${nonce ? ` script-src 'nonce-${esc(nonce)}';` : ''}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); margin: 12px; }
  main { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 12px; }
  .card { border: 1px solid var(--vscode-panel-border, #8884); border-radius: 6px; padding: 8px; }
  .card.failed { border-color: var(--vscode-errorForeground, #c33); }
  h2 { font-size: 1em; margin: 0 0 6px; }
  .state { font-weight: normal; font-size: .85em; padding: 0 5px; border-radius: 3px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .failed .state { background: var(--vscode-errorForeground, #c33); color: #fff; }
  .when { font-weight: normal; font-size: .8em; opacity: .7; }
  img { width: 100%; aspect-ratio: 4 / 3; object-fit: fill; image-rendering: pixelated; background: #000; display: block; }  /* every one of these machines was seen on a 4:3 monitor */
  .noimg { aspect-ratio: 4 / 3; display: grid; place-items: center; background: #0003; opacity: .7; }
  details { margin-top: 6px; } summary { cursor: pointer; font-size: .85em; opacity: .8; }
  pre { font-family: var(--vscode-editor-font-family, monospace); font-size: 11px; line-height: 1.25; background: #0002; padding: 6px; overflow-x: auto; margin: 6px 0 0; }
  .detail { white-space: pre-wrap; font-size: .85em; opacity: .85; margin-top: 6px; }
  .empty { opacity: .7; }
  .compare { white-space: pre-wrap; font-size: .85em; margin-top: 6px; padding: 4px 6px; border-left: 3px solid var(--vscode-testing-iconPassed, #3a3); }
  .compare.differs, .compare.unreadable, .compare.empty { border-left-color: var(--vscode-editorWarning-foreground, #c90); }
  .compare.reference, .compare.none { border-left-color: var(--vscode-panel-border, #8884); opacity: .8; }
  .tests { font-size: .85em; margin-top: 6px; padding: 4px 6px; border-left: 3px solid var(--vscode-testing-iconPassed, #3a3); }
  .tests.missed { border-left-color: var(--vscode-testing-iconFailed, #c33); }
  .tests .why { white-space: pre-wrap; padding-left: 1.4em; }
  .good { white-space: pre-wrap; font-size: .85em; margin-top: 6px; padding: 4px 6px; border-left: 3px solid var(--vscode-testing-iconPassed, #3a3); }
  .good.differs { border-left-color: var(--vscode-editorWarning-foreground, #c90); }
  .good.none { border-left-color: var(--vscode-panel-border, #8884); opacity: .8; }
  .tools { font-size: .78em; opacity: .75; margin-top: 6px; line-height: 1.35; }
  .credits ul { margin: 4px 0 0; padding-left: 18px; font-size: .8em; line-height: 1.4; }
  .credits .by { opacity: .75; }
  a { color: var(--vscode-textLink-foreground); }
  .web { font-size: .85em; margin-top: 6px; padding: 2px 6px; border-left: 3px solid var(--vscode-panel-border, #8884); }
  .web.up { border-left-color: var(--vscode-testing-iconPassed, #3a3); }
  .web.down .where { opacity: .6; }
  .web .where { font-size: .9em; opacity: .8; }
  .note { font-size: .85em; margin-top: 6px; padding: 2px 6px; border-left: 3px solid var(--vscode-editorWarning-foreground, #c90); }
  .sizes { border-collapse: collapse; margin-bottom: 12px; font-size: .85em; }
  .sizes caption { text-align: left; font-weight: bold; padding-bottom: 4px; }
  .sizes th, .sizes td { text-align: left; padding: 2px 12px 2px 6px; border-bottom: 1px solid var(--vscode-panel-border, #8884); }
  .sizes .warning { color: var(--vscode-editorWarning-foreground, #c90); }
  .sizes .error { color: var(--vscode-errorForeground, #c33); }
  .sizes .none { opacity: .7; }
  .versions pre { font-size: 10px; }
  h2 button { float: right; font-size: .8em; padding: 1px 6px; color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); border: none; border-radius: 2px; cursor: pointer; margin-left: 4px; }${nonce ? bigview.css() : ''}
</style></head>
<body>
${overviewTable(overview)}
${shots.length ? `<main>\n${cards}\n</main>` : '<p class="empty">No shots yet: use Shot on a machine, or "Build and shot all target machines".</p>'}
${nonce ? `<script nonce="${esc(nonce)}">
  const vscode = acquireVsCodeApi();
  document.addEventListener('click', (e) => {
    const m = e.target.closest('button[data-keep]');
    if (m) vscode.postMessage({ cmd: 'keepGood', machine: m.dataset.keep });
    const g = e.target.closest('button[data-go]');
    if (g) vscode.postMessage({ cmd: 'run', machine: g.dataset.go });
    const w = e.target.closest('a[data-web]');
    if (w) { e.preventDefault(); vscode.postMessage({ cmd: 'openWeb', machine: w.dataset.machine, web: Number(w.dataset.web) }); }
  });${bigview.script('.card img')}
</script>` : ''}
</body></html>`;
}

module.exports = { html, esc, toolchain };
