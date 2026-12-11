import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { simpleWasm } from './fixtures.mjs';
test('real stdio handshake/list/call uses v0.2.0 and bounded safe errors', { timeout: 10000 }, async t => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../../modules/web3-cosmos/server.mjs', import.meta.url))], { stdio: ['pipe', 'pipe', 'pipe'] });
  const pending = new Map(); let buffer = '', stderr = '', nextId = 1;
  const closed = new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })));
  child.stderr.on('data', b => { stderr += b.toString(); });
  child.stdout.on('data', chunk => {
    buffer += chunk.toString(); let n;
    while ((n = buffer.indexOf('\n')) >= 0) { const value = JSON.parse(buffer.slice(0, n)); buffer = buffer.slice(n + 1); pending.get(value.id)?.(value); pending.delete(value.id); }
  });
  t.after(async () => { if (child.exitCode === null) child.kill('SIGKILL'); await closed; });
  const request = (method, params) => { const id = nextId++; return new Promise(resolve => { pending.set(id, resolve); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); }); };
  const init = await request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'cosmos-test', version: '1' } });
  assert.equal(init.result.serverInfo.name, 'artex-cosmos'); assert.equal(init.result.serverInfo.version, '0.2.0');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const listed = await request('tools/list', {}); assert.equal(listed.result.tools.length, 6);
  const good = await request('tools/call', { name: 'inspect_wasm_artifact', arguments: { wasm_base64: simpleWasm().toString('base64') } }); assert.equal(good.result.isError, false); assert.equal(JSON.parse(good.result.content[0].text).exports[0].name, 'execute');
  const bad = await request('tools/call', { name: 'inspect_cosmwasm_contract', arguments: { address: 'DO_NOT_ECHO_THIS_SECRET_INPUT' } });
  assert.equal(bad.result.isError, true); assert.equal(JSON.parse(bad.result.content[0].text).code, 'INVALID_BECH32'); assert.ok(!JSON.stringify(bad).includes('DO_NOT_ECHO'));
  assert.equal(stderr, '');
  child.kill('SIGTERM');
  const deadline=setTimeout(()=>child.kill('SIGKILL'),2000);
  const stopped=await closed;clearTimeout(deadline);
  if(process.platform!=='win32'){assert.equal(stopped.code,0);assert.equal(stopped.signal,null);}
});
