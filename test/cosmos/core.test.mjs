import test from 'node:test';
import assert from 'node:assert/strict';
import { execute, tools, CosmosInputError } from '../../modules/web3-cosmos/index.mjs';
import { decodeBech32 } from '../../modules/web3-cosmos/bech32.mjs';
import { bech32, address, contractAddress, hash } from './fixtures.mjs';
const call = (name, input) => execute(name, input);
const rejected = (name, input, code) => assert.rejects(call(name, input), e => e instanceof CosmosInputError && (!code || e.code === code));

test('harmless module exports six unique tools with strict schemas', () => {
  assert.equal(tools.length, 6); assert.equal(new Set(tools.map(t => t.name)).size, 6);
  for (const tool of tools) { assert.equal(tool.inputSchema.additionalProperties, false); assert.ok(tool.description.length > 20); }
});
test('profile does not default capabilities or infer from chain name/prefix', async () => {
  const p = await call('inspect_cosmos_profile', { chain_id: 'evm-wasm-ibc-1', bech32_prefixes: { account: 'cosmos' } });
  for (const cap of Object.values(p.capabilities)) assert.equal(cap.status, 'unknown');
});
test('profile classifies explicit SDK/Wasm/EVM/IBC independently with paths', async () => {
  const p = await call('inspect_cosmos_profile', { chain_id: 'a-1', genesis: { chain_id: 'b-1', app_state: { bank: {}, wasm: {}, ibc: {} } }, application: { modules: [{ name: 'evm', version: '1' }] }, versions: { cosmos_sdk: '0.50.10' } });
  for (const cap of Object.values(p.capabilities)) { assert.equal(cap.status, 'indicated'); assert.ok(cap.evidence.every(e => e.path.startsWith('$.'))); }
  assert.equal(p.chain_id_consistency, 'mismatch'); assert.equal(p.chain_state_verified, false);
});
test('Bech32 generated payloads retain exact bytes over non-20-byte lengths', async () => {
  for (const length of [0, 1, 2, 19, 20, 21, 31, 32, 40]) {
    const bytes = Buffer.from(Array.from({ length }, (_, i) => (i * 17 + length) & 255)); const value = bech32('cosmos', bytes);
    const d = decodeBech32(value); assert.equal(d.bytes_hex, bytes.toString('hex')); assert.equal(d.byte_length, length);
    assert.equal(decodeBech32(value.toUpperCase()).address, value);
    const p = await call('inspect_cosmos_profile', { addresses: [{ role: 'account', address: value }] }); assert.equal(p.addresses[0].byte_length, length);
  }
  assert.equal(decodeBech32('A12UEL5L').byte_length, 0); // published BIP-173 checksum vector
});
test('Bech32 rejects mixed case, checksum, alphabet, expectation and bad padding', async () => {
  const bads = [address.slice(0, -1) + (address.at(-1) === 'q' ? 'p' : 'q'), 'Cosmos' + address.slice(6), 'cosmos1bqqqqqq'];
  for (const value of bads) await rejected('inspect_cosmos_profile', { addresses: [{ role: 'account', address: value }] }, 'INVALID_BECH32');
  await rejected('inspect_cosmos_profile', { bech32_prefixes: { account: 'osmo' }, addresses: [{ role: 'account', address }] }, 'INVALID_BECH32');
  assert.throws(() => decodeBech32(bech32('cosmos', [], [1])), CosmosInputError);
});
test('every single checksum character mutation fails', () => {
  const abc = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  for (let pos = address.length - 6; pos < address.length; pos++) for (const char of abc) if (char !== address[pos]) assert.throws(() => decodeBech32(address.slice(0, pos) + char + address.slice(pos + 1)), CosmosInputError);
});
test('contract preserves u64/u128 strings, migration unknown, denom distinctions', async () => {
  const r = await call('inspect_cosmwasm_contract', { address: contractAddress, code_info: { code_id: '18446744073709551615', checksum: hash }, contract_info: { code_id: '18446744073709551615', admin: address }, artifact_checksum: hash.toUpperCase(), history: [{ operation: 'migrate', code_id: '18446744073709551615', updated: { block_height: '9007199254740993', tx_index: '0' } }], funds: [{ denom: 'uatom', amount: '340282366920938463463374607431768211455' }, { denom: 'ibc/' + hash.toUpperCase(), amount: '1' }] });
  assert.equal(r.checksum_match, true); assert.equal(r.admin.status, 'set_in_supplied_snapshot'); assert.equal(r.migration.can_migrate, 'unknown'); assert.equal(r.migration.supplied_migration_records[0].position.block_height, '9007199254740993'); assert.equal(r.funds[0].amount, '340282366920938463463374607431768211455'); assert.equal(r.funds[1].kind, 'ibc_hash_denom');
});
test('contract distinguishes explicit null admin from missing and checksum mismatch', async () => {
  const a = await call('inspect_cosmwasm_contract', { address: contractAddress }); assert.equal(a.admin.status, 'unknown');
  const b = await call('inspect_cosmwasm_contract', { address: contractAddress, contract_info: { code_id: '1', admin: null }, code_info: { code_id: '2', checksum: hash }, artifact_checksum: 'cd'.repeat(32) }); assert.equal(b.admin.status, 'unset_in_supplied_snapshot'); assert.equal(b.code_id_consistency, 'mismatch'); assert.equal(b.checksum_match, false);
});
test('contract rejects numeric/lossy/overflow/negative/leading-zero unsigned integers', async () => {
  for (const code_id of [1, 9007199254740992, '18446744073709551616', '-1', '01']) await rejected('inspect_cosmwasm_contract', { address, contract_info: { code_id } });
  for (const amount of ['340282366920938463463374607431768211456', '1.0', '1e10', 10]) await rejected('inspect_cosmwasm_contract', { address, funds: [{ denom: 'uatom', amount }] });
});
test('contract rejects duplicate denom and inconsistent instantiate permission', async () => {
  await rejected('inspect_cosmwasm_contract', { address, funds: [{ denom: 'uatom', amount: '1' }, { denom: 'uatom', amount: '2' }] });
  await rejected('inspect_cosmwasm_contract', { address, code_info: { code_id: '1', instantiate_permission: { permission: 'Everybody', addresses: [address] } } });
  await rejected('inspect_cosmwasm_contract', { address, code_info: { code_id: '1', instantiate_permission: { permission: 'AnyOfAddresses', addresses: [] } } });
});
test('unknown fields, inherited Object names and path/network/model options rejected', async () => {
  for (const key of ['path', 'url', 'rpc', 'model', 'toString', 'hasOwnProperty']) await rejected('inspect_cosmos_profile', { [key]: 'unread' });
  await rejected('inspect_cosmwasm_contract', { address, contract_info: { code_id: '1', hidden: true } });
});
test('direct call input rejects prototype pollution, custom prototypes, getters, cycles and holes', async () => {
  for (const value of [JSON.parse('{' + '"__proto__":{}}'), { genesis: { app_state: JSON.parse('{"bank":{"constructor":{}}}') } }, Object.create({ chain_id: 'a' })]) await rejected('inspect_cosmos_profile', value);
  let touched = false; const getter = Object.defineProperty({}, 'chain_id', { enumerable: true, get() { touched = true; return 'bad'; } }); await rejected('inspect_cosmos_profile', getter); assert.equal(touched, false);
  const cycle = {}; cycle.genesis = cycle; await rejected('inspect_cosmos_profile', cycle);
  const addresses = []; addresses.length = 1; await rejected('inspect_cosmos_profile', { addresses });
});
test('depth opaque data caps and unsafe integers are enforced', async () => {
  let d = {}; for (let i = 0; i < 26; i++) d = { d }; await rejected('inspect_cosmos_profile', { genesis: { app_state: { bank: d } } }, 'INPUT_LIMIT');
  await rejected('inspect_cosmos_profile', { genesis: { app_state: { bank: { memo: 'x'.repeat(65537) } } } }, 'INPUT_LIMIT');
  await rejected('inspect_cosmos_profile', { genesis: { app_state: { bank: { n: 9007199254740992 } } } });
});
test('unknown tool and pre-aborted signal fail', async () => {
  await rejected('unknown', {}, 'UNKNOWN_TOOL'); const ac = new AbortController(); ac.abort(); await assert.rejects(execute('inspect_cosmos_profile', {}, { signal: ac.signal }), e => e.code === 'CANCELLED');
});
