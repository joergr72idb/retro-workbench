// Compares a machine's text screen (shot.txt) with the reference machine's. No VS Code in here.
//
// The machines differ in width (22 to 80 columns), in case (the C64 shows lower case where the
// Apple shows upper case) and in graphics characters, so the comparison is by words, across line
// breaks: a line that wraps differently still matches. Lines without two letters or digits in a
// row (map rows, borders, a map row with a player's digit) are left out, and so are lines matching one of the project's ignore patterns (the
// machine's own name, a hero name, a clock).
'use strict';

/** A screen's words for the comparison: [{ word, line }], line = index into lines. */
function prepare(text, ignore = []) {
  const res = ignore.map((p) => (p instanceof RegExp ? p : new RegExp(p, 'i')));
  const lines = [];
  let unknown = 0, known = 0;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!/[\p{L}\p{N}]{2}/u.test(line)) {     // map rows with a player digit (#..4..#) are no text
      unknown += (line.match(/\?/g) || []).length;
      continue;
    }
    unknown += (line.match(/\?/g) || []).length;
    known += (line.match(/[\p{L}\p{N}]/gu) || []).length;
    if (res.some((r) => r.test(line))) continue;
    lines.push(line);
  }
  const words = [];
  lines.forEach((l, i) => { for (const w of l.toUpperCase().split(' ')) words.push({ word: w, line: i }); });
  // a screen of question marks: the kit could not read the characters (an own font, say)
  const unreadable = unknown > 0 && unknown >= 2 * known;
  return { lines, words, unreadable };
}

/** Longest common subsequence of two word lists: which indexes of a and b are matched. */
function lcs(a, b) {
  const n = a.length, m = b.length;
  const t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const ma = new Array(n).fill(false), mb = new Array(m).fill(false);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i] === b[j]) { ma[i] = mb[j] = true; i++; j++; }
    else if (t[i + 1][j] >= t[i][j + 1]) i++;
    else j++;
  }
  return { count: t[0][0], ma, mb };
}

/** The lines with at least one word that found no partner. */
function unmatchedLines(prep, matched) {
  const bad = new Set();
  prep.words.forEach((w, i) => { if (!matched[i]) bad.add(w.line); });
  return [...bad].sort((x, y) => x - y).map((i) => prep.lines[i]);
}

/**
 * compare(referenceText, otherText, { ignore }) ->
 *   { state: 'same'|'differs'|'unreadable'|'empty', percent, missing: [lines], extra: [lines] }
 * missing: reference lines the other screen lacks (in part); extra: lines only the other has.
 */
function compare(refText, otherText, { ignore = [] } = {}) {
  const r = prepare(refText, ignore), o = prepare(otherText, ignore);
  if (r.unreadable || o.unreadable) return { state: 'unreadable', percent: null, missing: [], extra: [], which: r.unreadable ? 'reference' : 'machine' };
  if (!r.words.length || !o.words.length)
    return { state: 'empty', percent: null, missing: [], extra: [], which: !r.words.length && !o.words.length ? 'both' : !r.words.length ? 'reference' : 'machine' };
  const a = r.words.map((w) => w.word), b = o.words.map((w) => w.word);
  const { count, ma, mb } = lcs(a, b);
  const percent = Math.round((200 * count) / (a.length + b.length));
  const missing = unmatchedLines(r, ma), extra = unmatchedLines(o, mb);
  return { state: missing.length || extra.length ? 'differs' : 'same', percent, missing, extra };
}

/** One text for the shots panel and the output. */
function summary(res, refName) {
  if (res.state === 'unreadable') return `vs ${refName}: the ${res.which === 'reference' ? 'reference\'s' : 'text'} screen is unreadable (question marks: an own font?)`;
  if (res.state === 'empty') return `vs ${refName}: ${res.which === 'both' ? 'both text screens are' : res.which === 'reference' ? 'the reference\'s text screen is' : 'the text screen is'} empty`;
  if (res.state === 'same') return `vs ${refName}: same text`;
  const list = (l) => l.slice(0, 5).map((s) => `  ${s}`).join('\n') + (l.length > 5 ? `\n  ... ${l.length - 5} more` : '');
  return [`vs ${refName}: ${res.percent} % of the words the same`,
    res.missing.length ? `missing here:\n${list(res.missing)}` : '',
    res.extra.length ? `only here:\n${list(res.extra)}` : ''].filter(Boolean).join('\n');
}

/** Checks the project's "compare" field: problems as strings. */
function validate(cmp, machines) {
  if (cmp === undefined) return [];
  const p = [];
  if (!cmp || typeof cmp !== 'object' || Array.isArray(cmp)) return ['compare must be an object: { "reference": "<machine>", "ignore": [...] }'];
  if (typeof cmp.reference !== 'string' || !machines.includes(cmp.reference)) p.push(`compare.reference must be one of the project's machines (${machines.join(', ')})`);
  if (cmp.ignore !== undefined) {
    if (!Array.isArray(cmp.ignore)) p.push('compare.ignore must be a list of patterns');
    else for (const s of cmp.ignore) {
      try { new RegExp(s, 'i'); } catch (e) { p.push(`compare.ignore: ${JSON.stringify(s)} is no valid pattern (${e.message})`); }
    }
  }
  return p;
}

module.exports = { compare, prepare, summary, validate, lcs };
