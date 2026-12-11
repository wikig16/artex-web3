import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../../modules/web3-solana/tools.mjs';
import { legacy, context, SYSTEM, TOKEN, LOADER } from './fixtures.mjs';
const inspect = args => execute('inspect_solana_transaction', args);
const rejected = promise => assert.rejects(promise, { code: 'INVALID_INPUT' });
function v0() { return { context, transaction: { version: 0, message: { accountKeys: [SYSTEM],
  header: { numRequiredSignatures: 1, numReadonlySignedAccounts: 0, numReadonlyUnsignedAccounts: 0 },
  addressTableLookups: [{ accountKey: LOADER, writableIndexes: [2], readonlyIndexes: [4] }],
  instructions: [{ programIdIndex: 2, accounts: [0, 1], data: '' }] },
  meta: { loadedAddresses: { writable: [TOKEN], readonly: [LOADER] }, innerInstructions: [{ index: 0, instructions: [{ programIdIndex: 2, accounts: [1], data: '1', stackHeight: 2 }] }],
    err: null, fee: '18446744073709551615', preBalances: ['9007199254740993', '3', '0'], postBalances: ['9007199254740992', '4', '0'] } } }; }

test('legacy message indexes and header privilege flags are resolved', async () => {
  const out = await inspect(legacy());
  assert.equal(out.instructions[0].program.pubkey, TOKEN); assert.equal(out.accountKeys[0].signer, true);
  assert.equal(out.accountKeys[0].writable, true); assert.equal(out.accountKeys[1].writable, false);
  assert.equal(out.outcome.status, 'unknown'); assert.equal(out.metaStatus, 'missing');
});
test('v0 loaded order, CPI and lossless balance deltas are preserved', async () => {
  const out = await inspect(v0());
  assert.equal(out.instructions[0].program.pubkey, LOADER); assert.equal(out.accountKeys[1].pubkey, TOKEN);
  assert.equal(out.innerInstructionsStatus, 'supplied'); assert.equal(out.innerInstructions[0].instructions[0].stackHeight, 2);
  assert.equal(out.balances[0].deltaLamports, '-1'); assert.equal(out.balances[1].deltaLamports, '1');
  assert.equal(out.feeLamports, '18446744073709551615'); assert.equal(out.outcome.status, 'caller-reports-success');
});
test('missing v0 loaded addresses leave unresolved indexes instead of guessing', async () => {
  const input = v0(); delete input.transaction.meta;
  const out = await inspect(input);
  assert.equal(out.keyCoverage, 'loaded-addresses-missing-or-null'); assert.deepEqual(out.unresolvedIndexes, [1, 2]);
  assert.equal(out.instructions[0].program.pubkey, null);
  input.transaction.meta = { loadedAddresses: null, innerInstructions: null };
  const nullOut = await inspect(input); assert.equal(nullOut.loadedAddressesStatus, 'null'); assert.equal(nullOut.innerInstructionsStatus, 'null');
});
test('missing, null and supplied-empty CPI are distinct and never prove absence', async () => {
  const values = [undefined, null, []], expected = ['missing', 'null', 'supplied-empty'];
  for (let i = 0; i < values.length; i++) {
    const out = await inspect(legacy({ meta: values[i] === undefined ? {} : { innerInstructions: values[i] } }));
    assert.equal(out.innerInstructionsStatus, expected[i]); assert.ok(out.unknowns.some(value => /CPI|inner instructions/.test(value)));
  }
});
test('caller parsed expanded keys are not appended a second time', async () => {
  const input = v0(); input.transaction.message.accountKeys = [{ pubkey: SYSTEM, signer: true, writable: true, source: 'transaction' },
    { pubkey: TOKEN, signer: false, writable: true, source: 'lookupTable' }, { pubkey: LOADER, signer: false, writable: false, source: 'lookupTable' }];
  input.transaction.message.instructions = [{ programId: LOADER, program: 'caller-label', parsed: { type: 'custom', info: { amount: '1' } } }];
  const out = await inspect(input); assert.equal(out.accountKeys.length, 3); assert.equal(out.instructions[0].parsedDataAuthenticated, false);
});
test('reject inconsistent lookups, indexes, CPI groups, balances and unsafe values', async () => {
  let input = v0(); input.transaction.meta.loadedAddresses.writable = []; await rejected(inspect(input));
  input = legacy(); input.transaction.message.instructions[0].programIdIndex = 2; await rejected(inspect(input));
  input = legacy({ meta: { innerInstructions: [{ index: 1, instructions: [] }] } }); await rejected(inspect(input));
  input = legacy({ meta: { innerInstructions: [{ index: 0, instructions: [] }, { index: 0, instructions: [] }] } }); await rejected(inspect(input));
  input = legacy({ meta: { preBalances: ['1'], postBalances: ['2'] } }); await rejected(inspect(input));
  await rejected(inspect(legacy({ meta: { fee: 9007199254740992 } })));
  await rejected(inspect(legacy({ meta: { fee: '18446744073709551616' } })));
  input = legacy(); input.transaction.message.instructions[0].data = '0'; await rejected(inspect(input));
  input = legacy(); input.transaction.message.accountKeys = [SYSTEM, { pubkey: TOKEN, signer: false, writable: false }]; await rejected(inspect(input));
  input = legacy(); input.transaction.message.header.numReadonlySignedAccounts = 2; await rejected(inspect(input));
  input = legacy(); input.transaction.message.addressTableLookups = [{ accountKey: SYSTEM, writableIndexes: [], readonlyIndexes: [0] }]; await rejected(inspect(input));
  input = legacy(); input.transaction.endpoint = 'http://example.invalid'; await rejected(inspect(input));
});
test('return data is decoded only with explicit canonical base64', async () => {
  const out = await inspect(legacy({ meta: { returnData: { programId: TOKEN, data: ['AQI=', 'base64'] }, err: { InstructionError: [0, 'Custom'] } } }));
  assert.equal(out.returnData.data.prefixHex, '0102'); assert.equal(out.outcome.status, 'caller-reports-error');
  await rejected(inspect(legacy({ meta: { returnData: { programId: TOKEN, data: ['AQI=', 'base58'] } } })));
});
