import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { ModuleServer } from '../../runtime/stdio.mjs';
import { tools, execute } from '../../modules/web3-solana/tools.mjs';
import { account, idl, legacy, accountRecord, context } from './fixtures.mjs';
const request = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
async function server() {
  const instance = new ModuleServer({ name: 'artex-solana', version: '0.2.0', tools, execute }, new PassThrough(), new PassThrough());
  await instance.dispatch(request(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'offline-test', version: '1' } }));
  await instance.dispatch({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return instance;
}
test('shared runtime lists five tools and calls every offline tool with bounded JSON', async () => {
  const instance = await server();
  try {
    const listed = await instance.dispatch(request(2, 'tools/list', {}));
    assert.deepEqual(listed.result.tools, tools);
    const calls = [
      ['inspect_solana_account', account()], ['inspect_anchor_idl', idl()], ['inspect_solana_transaction', legacy()],
      ['review_solana_source', { files: { 'src/lib.rs': 'pub fn inert() {}' } }],
      ['compare_solana_observations', { before: { context, accounts: [accountRecord()] }, after: { context, accounts: [accountRecord()] } }],
    ];
    for (const [name, args] of calls) {
      const response = await instance.dispatch(request(3, 'tools/call', { name, arguments: args }));
      assert.equal(response.result.isError, false, name + ': ' + JSON.stringify(response));
      const out = JSON.parse(response.result.content[0].text); assert.equal(out.schemaVersion, '0.2.0');
    }
  } finally { instance.close(); }
});
test('runtime errors return stable codes without echoing supplied path or secret text', async () => {
  const instance = await server();
  try {
    const response = await instance.dispatch(request(3, 'tools/call', { name: 'review_solana_source', arguments: { files: { '/private/sentinel-do-not-echo.rs': 'sentinel-do-not-echo' } } }));
    assert.equal(response.result.isError, true); assert.equal(JSON.parse(response.result.content[0].text).code, 'INVALID_INPUT');
    assert.ok(!JSON.stringify(response).includes('sentinel-do-not-echo'));
  } finally { instance.close(); }
});
