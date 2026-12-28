// The way to the real machine: a folder (a TNFS server's share, an SD card, a stick) or the CPC's M4 card
// over the network. No VS Code in here.
//
// The M4's web server as its author's own tool uses it (github.com/M4Duke/cpcxfer): POST /upload.html with the
// file as form field "upfile", its name = the path on the SD card; GET /config.cgi?run=/PATH starts it.
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');

/** A setting's value: { kind: 'm4', host, port, dir } from "m4://address/folder", { kind: 'folder', dir }, or { error }. */
function parse(value) {
  const v = String(value || '').trim();
  if (/^m4:/i.test(v)) {
    const m = /^m4:\/\/([A-Za-z0-9][A-Za-z0-9.-]*)(?::(\d{1,5}))?(\/[A-Za-z0-9_./-]*)?$/i.exec(v);
    if (!m || /(^|\/)\.\.(\/|$)/.test(m[3] || '')) return { error: `"${v}" is no M4 address, expected m4://192.168.1.50 or m4://192.168.1.50/folder` };
    return { kind: 'm4', host: m[1], port: m[2] ? parseInt(m[2], 10) : 80, dir: (m[3] || '').replace(/\/+/g, '/').replace(/^\/|\/$/g, '') };
  }
  if (!v) return { error: 'nothing set' };
  if (!path.isAbsolute(v)) return { error: `"${v}" is no full folder path` };
  return { kind: 'folder', dir: v };
}

function request(target, options, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: target.host, port: target.port, timeout: timeoutMs, agent: false, ...options }, (res) => {
      res.on('data', () => {});
      res.on('end', () => (res.statusCode === 200 ? resolve() : reject(new Error(`the M4 answered ${res.statusCode}`))));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error(`no answer from ${target.host} - is the CPC on and the M4 in the same network?`)));
    req.on('error', reject);
    req.end(body);
  });
}

/** Uploads a file to the M4's SD card; its path there. An existing file is replaced, the folder has to be there. */
async function upload(target, file, timeoutMs = 20000) {
  const name = path.basename(file).toUpperCase();
  if (!/^[A-Z0-9_-]{1,8}(\.[A-Z0-9_-]{1,3})?$/.test(name)) throw new Error(`${name} is no CPC file name (8 characters, 3 for the extension)`);
  const at = target.dir ? `${target.dir}/${name}` : name;
  const mark = '-------------retroworkbench123';
  const body = Buffer.concat([
    Buffer.from(`--${mark}\r\nContent-Disposition: form-data; name="upfile"; filename="${at}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
    fs.readFileSync(file), Buffer.from(`\r\n--${mark}--\r\n`)]);
  await request(target, { method: 'POST', path: '/upload.html', headers: { 'Content-Type': `multipart/form-data; boundary=${mark}`, 'Content-Length': body.length } }, body, timeoutMs);
  return `/${at}`;
}

/** Starts a program that is on the M4's SD card. */
function start(target, at, timeoutMs = 10000) { return request(target, { method: 'GET', path: `/config.cgi?run=${at}` }, undefined, timeoutMs); }

/** Copies a file into the folder: beside it first, then renamed, so that a server never hands out half a file. */
function copy(target, file) {
  if (!fs.existsSync(target.dir) || !fs.statSync(target.dir).isDirectory()) throw new Error(`the folder ${target.dir} is not there (not mounted?)`);
  const to = path.join(target.dir, path.basename(file)), part = `${to}.part`;
  try { fs.copyFileSync(file, part); fs.renameSync(part, to); } catch (e) { fs.rmSync(part, { force: true }); throw e; }
  return to;
}

module.exports = { parse, upload, start, copy };
