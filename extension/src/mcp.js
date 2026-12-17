// A small MCP client over stdio (newline-delimited JSON-RPC 2.0), for the kits' MCP servers.
// No VS Code in here.
'use strict';
const { spawn } = require('child_process');

const PROTOCOL = '2025-06-18';

class McpClient {
  /** command: a shell command line run in cwd (the kit's mcp.command). */
  constructor(command, cwd, opts = {}) {
    this.command = command;
    this.cwd = cwd;
    this.timeoutMs = opts.timeoutMs || 30000;
    this.log = opts.log || (() => {});
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = '';
    this.child = null;
    this.serverInfo = null;
    this.closed = false;
  }

  async start(clientName = 'retro-workbench', clientVersion = '0.1.0') {
    this.child = spawn('/bin/sh', ['-c', this.command], { cwd: this.cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout.on('data', (b) => this._data(b.toString()));
    this.child.stderr.on('data', (b) => this.log(b.toString()));
    this.child.stdin.on('error', () => {});  // a server that is gone: 'close' below fails the requests
    this.child.on('error', (e) => this._fail(new Error(`MCP server did not start: ${e.message}`)));
    this.child.on('close', (code) => {
      this.closed = true;
      this._fail(new Error(`MCP server ended (exit ${code})`));
    });
    const init = await this.request('initialize', {
      protocolVersion: PROTOCOL,
      capabilities: {},
      clientInfo: { name: clientName, version: clientVersion },
    });
    this.serverInfo = init.serverInfo || null;
    this.notify('notifications/initialized', {});
    return init;
  }

  async listTools() {
    const tools = [];
    let cursor;
    do {
      const res = await this.request('tools/list', cursor ? { cursor } : {});
      tools.push(...(res.tools || []));
      cursor = res.nextCursor;
    } while (cursor);
    return tools;
  }

  /** Returns the result ({ content: [...], isError }); a JSON-RPC error throws. */
  callTool(name, args = {}, timeoutMs) {
    return this.request('tools/call', { name, arguments: args }, timeoutMs);
  }

  request(method, params, timeoutMs = this.timeoutMs) {
    if (this.closed || !this.child) return Promise.reject(new Error('MCP server is not running'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`no answer to ${method} within ${timeoutMs} ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this._send({ jsonrpc: '2.0', id, method, params });
    });
  }

  notify(method, params) {
    if (!this.closed && this.child) this._send({ jsonrpc: '2.0', method, params });
  }

  stop() {
    if (this.child && !this.closed) {
      this.child.stdin.end();
      const c = this.child;
      setTimeout(() => { if (!this.closed) c.kill('SIGTERM'); }, 1000).unref();
    }
  }

  _send(msg) { this.child.stdin.write(JSON.stringify(msg) + '\n'); }

  _data(text) {
    this.buffer += text;
    let nl;
    while ((nl = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { this.log(`not JSON from the MCP server: ${line}\n`); continue; }
      const p = msg.id !== undefined ? this.pending.get(msg.id) : undefined;
      if (!p) continue;  // notifications and requests from the server are not used yet
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(`${msg.error.message || 'error'} (${msg.error.code})`));
      else p.resolve(msg.result);
    }
  }

  _fail(err) {
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(err); }
    this.pending.clear();
  }
}

/** Text and images of a tool result: { text, images: [{ mimeType, data }] }. */
function contentOf(result) {
  const text = [], images = [];
  for (const c of (result && result.content) || []) {
    if (c.type === 'text') text.push(c.text);
    else if (c.type === 'image') images.push({ mimeType: c.mimeType, data: c.data });
  }
  return { text: text.join('\n'), images, isError: !!(result && result.isError) };
}

/** Starting arguments for a tool from its input schema: required fields get an empty value. */
function argTemplate(tool) {
  const schema = (tool && tool.inputSchema) || {};
  const out = {};
  for (const [k, s] of Object.entries(schema.properties || {})) {
    if (!(schema.required || []).includes(k)) continue;
    out[k] = s.default !== undefined ? s.default
      : s.type === 'integer' || s.type === 'number' ? 0
      : s.type === 'boolean' ? false
      : s.type === 'array' ? [] : s.type === 'object' ? {} : '';
  }
  return out;
}

module.exports = { McpClient, PROTOCOL, contentOf, argTemplate };
