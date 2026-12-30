// A click on a picture shows it as large as the page: for the shots panel and the inspector. The
// page adds css() to its style and script(...) to its own script. No VS Code in here.
'use strict';

function css() {
  return `
  #big { position: fixed; inset: 0; z-index: 10; background: var(--vscode-editor-background, #000); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; }
  #big[hidden] { display: none; }
  #big img { display: block; width: min(98vw, calc((100vh - 4em) * 4 / 3)); max-width: none; aspect-ratio: 4 / 3; object-fit: fill; image-rendering: pixelated; background: #000; cursor: zoom-out; }
  #bigbar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; justify-content: center; }
  #bigbar button { font-size: .9em; padding: 2px 8px; color: var(--vscode-button-secondaryForeground, #fff); background: var(--vscode-button-secondaryBackground, #444); border: 0; border-radius: 2px; cursor: pointer; }
  img.canbig { cursor: zoom-in; }`;
}

/**
 * script(selector) -> page code: needs vscode (acquireVsCodeApi) in the page. selector: the
 * pictures that open. Esc, a click or Close goes back, the arrow keys go to the next picture. In a
 * card with data-run (a machine) there is a Run button too: { cmd: 'run', machine }.
 */
function script(selector) {
  return `
  {
    const PICS = ${JSON.stringify(selector)};
    const big = document.createElement('div'); big.id = 'big'; big.hidden = true;
    const pic = document.createElement('img'), bar = document.createElement('div'), name = document.createElement('span');
    bar.id = 'bigbar';
    const button = (text, title, fn) => { const b = document.createElement('button'); b.textContent = text; b.title = title; b.addEventListener('click', fn); return b; };
    let from = null;
    const all = () => [...document.querySelectorAll(PICS)].filter((i) => i.offsetParent);
    const show = (img) => {
      from = img; pic.src = img.src; pic.alt = img.alt; name.textContent = img.alt;
      const card = img.closest('[data-run]');
      run.hidden = !card; run.dataset.at = card ? card.dataset.run : '';
      const many = all().length > 1; prev.hidden = next.hidden = !many;
      big.hidden = false; close.focus();
    };
    const hide = () => { big.hidden = true; if (from) from.focus(); };
    const go = (n) => { const l = all(); if (l.length) show(l[(l.indexOf(from) + n + l.length) % l.length]); };
    const prev = button('\\u2190', 'the picture before (left arrow)', () => go(-1)), next = button('\\u2192', 'the next picture (right arrow)', () => go(1));
    const run = button('Run', 'opens the emulator in its own window; the program starts from its beginning', () => vscode.postMessage({ cmd: 'run', machine: run.dataset.at }));
    const wide = button('Whole window', 'this page over all editors, and back', () => vscode.postMessage({ cmd: 'wide' }));
    const close = button('Close', 'Esc', hide);
    bar.append(prev, name, next, run, wide, close); big.append(pic, bar); document.body.append(big);
    pic.addEventListener('click', hide);
    const mark = () => { for (const i of document.querySelectorAll(PICS)) { i.classList.add('canbig'); i.tabIndex = 0; i.title = 'click: big'; } };
    mark();
    document.addEventListener('click', (e) => { if (e.target.matches && e.target.matches(PICS)) show(e.target); });
    document.addEventListener('keydown', (e) => {
      if (big.hidden) { if (e.key === 'Enter' && e.target.matches && e.target.matches(PICS)) { e.preventDefault(); show(e.target); } return; }
      if (e.key === 'Escape') hide();
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    });
  }`;
}

module.exports = { css, script };
