// A fake MCP server for the client test: two tools, one returns an image, one an error.
'use strict';
let buf = '';
process.stdin.on('data', (b) => {
  buf += b;
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const msg = JSON.parse(buf.slice(0, nl)); buf = buf.slice(nl + 1);
    if (msg.id === undefined) continue;
    let result;
    if (msg.method === 'initialize') result = { protocolVersion: msg.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } };
    else if (msg.method === 'tools/list') result = msg.params.cursor
      ? { tools: [{ name: 'screen', inputSchema: { type: 'object', properties: {} } }] }
      : { tools: [{ name: 'peek', inputSchema: { type: 'object', properties: { addr: { type: 'string' }, len: { type: 'integer' }, x: { type: 'string' } }, required: ['addr', 'len'] } }], nextCursor: 'p2' };
    else if (msg.method === 'tools/call' && msg.params.name === 'screen') result = { content: [{ type: 'text', text: 'READY.' }, { type: 'image', mimeType: 'image/png', data: 'iVBO' }] };
    else if (msg.method === 'tools/call') result = { content: [{ type: 'text', text: `peek ${msg.params.arguments.addr}` }], isError: true };
    else { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'no such method' } }) + '\n'); continue; }
    process.stderr.write(`log ${msg.method}\n`);
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n');
  }
});
process.stdin.on('end', () => process.exit(0));
