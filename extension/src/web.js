// Web links of a kit (retrokit.json "web"): the pages and folders that belong to a running machine,
// e.g. the web interface of the virtual FujiNet, whose port the user does not know. A link with a
// url is shown as running while its port answers on this computer. No VS Code in here.
//
//   "web": [ { "what": "FujiNet web UI", "url": "http://127.0.0.1:{WEB_PORT}/" },
//            { "what": "M4 SD card", "folder": "m4sd" } ]
//
// {NAME} in a url is the default of ports.NAME in the same retrokit.json, so the link follows the
// kit's port. Only pages on this computer (127.0.0.1 or localhost) and folders inside the kit.
// Pages open in the system's browser, folders in its file manager. A wrong entry is skipped and
// reported; it never stops the kit (build, run and shot do not need it).
'use strict';
const net = require('net');
const path = require('path');

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/;

/** The page's url with the port defaults filled in, or throws with what is wrong. */
function fillUrl(url, ports = {}) {
  const filled = String(url).replace(/\{(\w+)\}/g, (m, name) => {
    const p = ports && ports[name];
    if (!p || !Number.isInteger(p.default)) throw new Error(`{${name}} is no port with a default in "ports"`);
    return String(p.default);
  });
  if (!LOCAL.test(filled)) throw new Error(`${url}: only http://127.0.0.1 or http://localhost pages`);
  return filled;
}

/** Problems of entry i of a "web" field (empty list = fine). */
function entryProblems(w, i, ports) {
  const at = `web[${i}]`;
  if (!w || typeof w !== 'object' || Array.isArray(w)) return [`${at} is not an object`];
  const problems = [];
  if (typeof w.what !== 'string' || !w.what) problems.push(`${at} needs "what"`);
  if ((w.url === undefined) === (w.folder === undefined)) return [...problems, `${at} needs "url" or "folder" (one of them)`];
  if (w.url !== undefined) {
    try { fillUrl(w.url, ports); } catch (e) { problems.push(`${at}: ${e.message}`); }
  } else if (typeof w.folder !== 'string' || !w.folder || path.isAbsolute(w.folder) || w.folder.split(/[\\/]/).includes('..')) {
    problems.push(`${at}: folder must be a path inside the kit`);
  }
  return problems;
}

/** Problems of a "web" field (empty list = fine; no field = fine). Only its own entries suffer. */
function validate(desc) {
  const web = desc && desc.web;
  if (web === undefined) return [];
  if (!Array.isArray(web)) return ['web is not a list'];
  return web.flatMap((w, i) => entryProblems(w, i, desc.ports));
}

/**
 * The good links of a kit: [{ i, what, url, port } or { i, what, folder }] (folder absolute; i =
 * the entry's place in the field). Wrong entries are left out (validate() says why).
 */
function links(kit) {
  const desc = kit && kit.desc;
  if (!desc || !Array.isArray(desc.web)) return [];
  return desc.web.map((w, i) => {
    if (entryProblems(w, i, desc.ports).length) return null;
    if (w.folder !== undefined) return { i, what: w.what, folder: path.join(kit.dir, w.folder) };
    const url = fillUrl(w.url, desc.ports);
    const u = new URL(url);
    return { i, what: w.what, url, port: Number(u.port) || 80 };
  }).filter(Boolean);
}

/** Does something listen on 127.0.0.1:port? Resolves true or false, within timeoutMs. */
function probe(port, { host = '127.0.0.1', timeoutMs = 400 } = {}) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const done = (up) => { s.destroy(); resolve(up); };
    s.setTimeout(timeoutMs, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

module.exports = { LOCAL, fillUrl, validate, links, probe };
