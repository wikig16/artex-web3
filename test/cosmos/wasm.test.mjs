import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execute, CosmosInputError, LIMITS } from '../../modules/web3-cosmos/index.mjs';
import { wasm, section, simpleWasm, wasmName, uleb } from './fixtures.mjs';
const inspect = bytes => execute('inspect_wasm_artifact', { wasm_base64: bytes.toString('base64') });
const bad = bytes => assert.rejects(inspect(bytes), e => e instanceof CosmosInputError && e.code === 'INVALID_WASM');
test('finite parser reads actual Wasm imports, exports, memory and exact signatures', async () => {
  const bytes = simpleWasm(), r = await execute('inspect_wasm_artifact', { wasm_base64: bytes.toString('base64'), expected_checksum: createHash('sha256').update(bytes).digest('hex') });
  assert.equal(r.status, 'parsed'); assert.equal(r.checksum_match, true); assert.equal(r.imports[0].module, 'env'); assert.equal(r.imports[0].name, 'db_read'); assert.equal(r.exports[0].name, 'execute'); assert.equal(r.exports[0].index, '1'); assert.deepEqual(r.exports[0].signature, { params: [], results: [] }); assert.equal(r.memories[0].min, '1'); assert.equal(r.module_validity, 'unknown'); assert.equal(r.execution, 'not_performed');
});
test('empty Wasm header is parsed without claiming validity', async () => { const r = await inspect(wasm()); assert.equal(r.status, 'parsed'); assert.deepEqual(r.imports, []); assert.equal(r.module_validity, 'unknown'); });
test('unsupported value types/limits/proposals return null interfaces and unknown', async () => {
  for (const bytes of [wasm(section(1, [1, 0x60, 1, 0x7b, 0])), wasm(section(5, [1, 3, 1, 2])), wasm(section(13, [0]))]) { const r = await inspect(bytes); assert.equal(r.status, 'unsupported'); assert.equal(r.imports, null); assert.equal(r.exports, null); assert.equal(r.interface_coverage, 'unknown'); }
  const newer = wasm(); newer[4] = 2; assert.equal((await inspect(newer)).status, 'unsupported');
});
test('parser budget stops cleanly and reports partial/unknown instead of guessing', async () => {
  const r = await inspect(wasm(section(1, uleb(1025)))); assert.equal(r.status, 'unsupported'); assert.ok(r.unknowns.includes('parser_vector_budget')); assert.equal(r.exports, null);
  const many = wasm(...Array.from({ length: 129 }, () => section(0, [0]))); const s = await inspect(many); assert.equal(s.status, 'unsupported'); assert.equal(s.section_directory_coverage, 'partial');
});
test('rejects bad magic, truncated header, section length, LEB overflow and ordering', async () => {
  for (const bytes of [Buffer.alloc(8), Buffer.from([0, 97, 115]), wasm([1, 5, 0]), wasm([1, 0xff, 0xff, 0xff, 0xff, 0x1f]), wasm(section(1, [0]), section(1, [0])), wasm(section(7, [0]), section(1, [0]))]) await bad(bytes);
});
test('rejects invalid UTF8 names, dangling types/functions, exports and code counts', async () => {
  for (const bytes of [wasm(section(7, [1, 1, 0xff, 0, 0])), wasm(section(3, [1, 0]), section(10, [1, 2, 0, 0x0b])), wasm(section(1, [1, 0x60, 0, 0]), section(3, [1, 0])), wasm(section(7, [1, ...wasmName('execute'), 0, 0])), wasm(section(10, [1, 100, 0]))]) await bad(bytes);
});
test('code bodies are only framed and never represented as validated code', async () => {
  const bytes = wasm(section(1, [1, 0x60, 0, 0]), section(3, [1, 0]), section(10, [1, 1, 0xff])); const r = await inspect(bytes);
  assert.equal(r.status, 'parsed'); assert.equal(r.module_validity, 'unknown'); assert.ok(r.unknowns.includes('function_bodies_not_decoded_or_validated'));
});
test('all truncations inside a required final code body are rejected', async () => {
  const bytes = simpleWasm(), finalStart = bytes.length - 6;
  for (let n = finalStart + 1; n < bytes.length; n++) await bad(bytes.subarray(0, n));
});
test('base64 canonicality and hard decoded byte budgets are enforced', async () => {
  for (const b64 of ['AGFzbQEAAAA', 'AGFzbQEAAAA=\n', 'AA=A', 'AB==']) await assert.rejects(execute('inspect_wasm_artifact', { wasm_base64: b64 }), CosmosInputError);
  await assert.rejects(inspect(Buffer.alloc(LIMITS.wasmBytes + 1)), CosmosInputError);
});
