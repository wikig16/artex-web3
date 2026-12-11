import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { tools, execute } from '../../modules/web3-solana/tools.mjs';
import { decodeBase58, encodeBase58, LIMITS } from '../../modules/web3-solana/validation.mjs';
import { LOADER_V4 } from '../../modules/web3-solana/account.mjs';
import { account, SYSTEM, TOKEN, LOADER } from './fixtures.mjs';
const inspect = args => execute('inspect_solana_account', args);
const rejected = promise => assert.rejects(promise, { code: 'INVALID_INPUT' });

test('catalog exports exactly five bounded tools and is immutable', () => {
  assert.deepEqual(tools.map(t => t.name), ['inspect_solana_account', 'inspect_anchor_idl', 'inspect_solana_transaction', 'review_solana_source', 'compare_solana_observations']);
  assert.ok(Object.isFrozen(tools));
  for (const tool of tools) { assert.equal(tool.inputSchema.additionalProperties, false); assert.ok(tool.description.length > 30); }
});
test('canonical known Base58 keys decode to exactly 32 bytes', () => {
  assert.equal(decodeBase58(SYSTEM, '$', 32, 32).toString('hex'), '00'.repeat(32));
  assert.equal(encodeBase58(Buffer.alloc(32, 255)), 'JEKNVnkbo3jma5nREBBJCDoXFVeKkD56V3xKrvRmWxFG');
  for (const key of [SYSTEM, TOKEN, LOADER, LOADER_V4]) assert.equal(encodeBase58(decodeBase58(key, '$', 32, 32)), key);
});
test('generated public-key roundtrips preserve 32 bytes including leading zeros', async () => {
  for (let i = 0; i < 128; i++) {
    const bytes = createHash('sha256').update(String(i)).digest();
    bytes.fill(0, 0, i % 33);
    const key = encodeBase58(bytes);
    assert.deepEqual(decodeBase58(key, '$', 32, 32), bytes);
    const out = await inspect(account({ pubkey: key }));
    assert.equal(out.account.pubkey, key);
    assert.ok(!('offCurve' in out.account));
  }
});
test('reject invalid alphabet, wrong decoded lengths and extra leading-zero keys', async () => {
  for (const key of ['', '0'.repeat(32), 'O'.repeat(32), '1'.repeat(31), '1'.repeat(33), '1' + TOKEN, 'z'.repeat(44), TOKEN + ' ']) await rejected(inspect(account({ pubkey: key })));
});
test('lamports and slot remain lossless u64 strings and SOL decimal is exact', async () => {
  const out = await inspect(account());
  assert.equal(out.account.lamports, '18446744073709551615');
  assert.equal(out.account.solDecimal, '18446744073.709551615');
  assert.equal(out.context.slot, '9007199254740993');
  assert.equal(JSON.parse(JSON.stringify(out)).account.lamports, out.account.lamports);
  for (const value of ['0', '1', '1000000000', '9007199254740993']) assert.equal((await inspect(account({ lamports: value }))).account.lamports, value);
});
test('reject noncanonical, overflow, number and BigInt monetary inputs', async () => {
  for (const value of ['00', '01', '-1', '+1', '1e3', ' 1', '1.0', '18446744073709551616', 1, 9007199254740992, 1n, null]) await rejected(inspect(account({ lamports: value })));
  await rejected(inspect(account({ context: { slot: '18446744073709551616' } })));
  await rejected(inspect(account({ context: { slot: 1 } })));
});
test('canonical Base64 roundtrips bytes; padding, alphabet and pad bits are strict', async () => {
  for (let i = 0; i < 67; i++) {
    const bytes = Buffer.alloc(i, i);
    const out = await inspect(account({ base64data: bytes.toString('base64') }));
    assert.equal(out.account.data.byteLength, i);
    assert.equal(out.account.data.sha256, createHash('sha256').update(bytes).digest('hex'));
  }
  for (const text of ['AA', 'AA=', 'AB==', 'AAF=', '_w==', 'AA==\n', 'A===', '====', '!!!!']) await rejected(inspect(account({ base64data: text })));
});
test('account data byte cap applies to decoded length and is inclusive', async () => {
  assert.equal((await inspect(account({ base64data: Buffer.alloc(LIMITS.accountDataBytes).toString('base64') }))).account.data.byteLength, LIMITS.accountDataBytes);
  await rejected(inspect(account({ base64data: Buffer.alloc(LIMITS.accountDataBytes + 1).toString('base64') })));
});
test('v3 Program fixed layout decodes ProgramData pointer without verifying association', async () => {
  const bytes = Buffer.alloc(36); bytes.writeUInt32LE(2); decodeBase58(TOKEN, '$', 32, 32).copy(bytes, 4);
  const out = await inspect(account({ owner: LOADER, executable: true, base64data: bytes.toString('base64') }));
  assert.equal(out.loader.state, 'Program'); assert.equal(out.loader.programDataAddress, TOKEN); assert.equal(out.loader.programDataLinkVerified, false);
  bytes[0] = 0; assert.equal((await inspect(account({ owner: LOADER, base64data: bytes.toString('base64') }))).loader.state, 'Uninitialized');
});
test('v3 ProgramData/Buffer Option and u64 slot follow fixed payload offsets', async () => {
  const bytes = Buffer.alloc(48); bytes.writeUInt32LE(3); bytes.writeBigUInt64LE(18446744073709551615n, 4); bytes[12] = 1;
  decodeBase58(TOKEN, '$', 32, 32).copy(bytes, 13); bytes.set([1, 2, 3], 45);
  let out = await inspect(account({ owner: LOADER, base64data: bytes.toString('base64') }));
  assert.equal(out.loader.lastModifiedSlot, '18446744073709551615'); assert.equal(out.loader.authority.address, TOKEN); assert.equal(out.loader.payload.prefixHex, '010203');
  bytes[12] = 0; out = await inspect(account({ owner: LOADER, base64data: bytes.toString('base64') }));
  assert.equal(out.loader.authority.address, null); assert.equal(out.loader.payload.byteLength, 3);
  const buffer = Buffer.alloc(39); buffer.writeUInt32LE(1); buffer[4] = 1; decodeBase58(TOKEN, '$', 32, 32).copy(buffer, 5); buffer[37] = 8;
  out = await inspect(account({ owner: LOADER, base64data: buffer.toString('base64') }));
  assert.equal(out.loader.metadataBytes, 37); assert.equal(out.loader.authority.address, TOKEN); assert.equal(out.loader.payload.prefixHex, '0800');
});
test('malformed or unknown loader data remains explicit layout evidence', async () => {
  for (const bytes of [Buffer.alloc(0), Buffer.from([2, 0, 0, 0]), Buffer.alloc(37, 2)]) assert.equal((await inspect(account({ owner: LOADER, base64data: bytes.toString('base64') }))).loader.status, bytes.length === 37 ? 'unknown' : 'invalid-layout');
  const badOption = Buffer.alloc(45); badOption.writeUInt32LE(3); badOption[12] = 2;
  assert.equal((await inspect(account({ owner: LOADER, base64data: badOption.toString('base64') }))).loader.status, 'invalid-layout');
  assert.equal((await inspect(account({ owner: LOADER_V4, base64data: badOption.toString('base64') }))).loader.status, 'unknown');
});
test('unknown keys, prototypes, accessors, cycles, forbidden keys and non-JSON values reject before use', async () => {
  await rejected(inspect({ ...account(), endpoint: 'http://127.0.0.1' }));
  await rejected(inspect(account({ context: { slot: '1', unknown: true } })));
  await rejected(inspect(Object.assign(Object.create({ inherited: true }), account())));
  let called = false; const accessor = account(); Object.defineProperty(accessor, 'lamports', { enumerable: true, get() { called = true; return '0'; } });
  await rejected(inspect(accessor)); assert.equal(called, false);
  await rejected(inspect(JSON.parse('{"__proto__":{}}')));
  await rejected(inspect(account({ context: JSON.parse('{"constructor":"x"}') })));
  const cycle = account(); cycle.context = cycle; await rejected(inspect(cycle));
  await rejected(inspect(account({ base64data: undefined })));
  await rejected(inspect(account({ lamports: Number.NaN })));
});
test('direct output is independent of later caller mutations and missing context is explicit', async () => {
  const input = account({ context: {} }); const out = await inspect(input); input.lamports = '0';
  assert.equal(out.account.lamports, '18446744073709551615'); assert.equal(out.context.slot, null); assert.equal(out.context.commitment, null);
  await assert.rejects(execute('not_a_tool', {}), { code: 'UNKNOWN_TOOL' });
});
