import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execute } from '../../modules/web3-solana/tools.mjs';
import { idl, SYSTEM, TOKEN } from './fixtures.mjs';
const inspect = args => execute('inspect_anchor_idl', args);
const rejected = promise => assert.rejects(promise, { code: 'INVALID_INPUT' });
const disc = name => [...createHash('sha256').update(name).digest().subarray(0, 8)];

test('legacy IDL inventory marks missing discriminators as unknown with candidates', async () => {
  const out = await inspect(idl({ accounts: [{ name: 'Vault', type: { kind: 'struct', fields: [{ name: 'balance', type: 'u64' }] } }] }));
  assert.equal(out.formatCandidate, 'legacy-or-unspecified-anchor-style');
  assert.equal(out.instructions[0].discriminator.status, 'missing-unknown');
  assert.deepEqual(out.instructions[0].discriminator.conventionalCandidates[0].bytes, disc('global:initialize'));
  assert.equal(out.accounts[0].discriminator.status, 'missing-unknown');
  assert.equal(out.instructions[0].accounts[0].signer, true); assert.equal(out.assessment, 'schema-and-declaration-candidates-only');
});
test('current IDL preserves explicit custom, empty and null discriminators', async () => {
  const out = await inspect({ idl: { address: SYSTEM, metadata: { name: 'custom', version: '1.0.0', spec: '0.1.0' },
    instructions: [{ name: 'custom', discriminator: [9, 8, 7], accounts: [], args: [] },
      { name: 'empty', discriminator: [], accounts: [], args: [] }, { name: 'unknown', discriminator: null, accounts: [], args: [] }],
    accounts: [{ name: 'Vault', discriminator: disc('account:Vault') }] } });
  assert.equal(out.formatCandidate, 'current-anchor-style');
  assert.deepEqual(out.instructions[0].discriminator.declared, [9, 8, 7]); assert.equal(out.instructions[0].discriminator.matchesConventionalCandidate, false);
  assert.equal(out.instructions[1].discriminator.status, 'explicit-empty'); assert.equal(out.instructions[2].discriminator.status, 'null-unknown');
  assert.equal(out.accounts[0].discriminator.matchesConventionalCandidate, true);
});
test('nested account flags and PDA declarations remain unverified metadata', async () => {
  const out = await inspect(idl({ instructions: [{ name: 'initialize', accounts: [{ name: 'group', accounts: [{ name: 'vault', writable: true, signer: false, optional: true,
    address: TOKEN, pda: { seeds: [{ kind: 'const', value: [1, 2] }] } }] }], args: [{ name: 'values', type: { vec: { option: { defined: { name: 'Value', generics: [{ kind: 'type', type: 'u64' }] } } } } }] }] }));
  const leaf = out.instructions[0].accounts[0].accounts[0];
  assert.equal(leaf.pda.derivationPerformed, false); assert.equal(leaf.optional, true);
  assert.ok(out.unknowns.some(value => value.includes('PDA')));
});
test('declared discriminator collisions and address contradictions are observations', async () => {
  const out = await inspect(idl({ address: SYSTEM, metadata: { address: TOKEN }, instructions: [
    { name: 'one', discriminator: [1], accounts: [], args: [] }, { name: 'two', discriminator: [1], accounts: [], args: [] },
  ] }));
  assert.ok(out.warnings.some(value => value.includes('collision'))); assert.ok(out.warnings.some(value => value.includes('addresses differ')));
});
test('reject malformed discriminator, duplicate identifiers and unknown declaration keys', async () => {
  for (const discriminator of ['0102', [-1], [256], [0.5], new Array(33).fill(0)]) await rejected(inspect(idl({ instructions: [{ name: 'x', discriminator, accounts: [], args: [] }] })));
  for (const input of [{}, { idl: {} }, idl({ endpoint: 'anything' }), idl({ instructions: [null] }), idl({ instructions: [{ name: 'x', accounts: [], args: [], trusted: true }] }),
    idl({ instructions: [{ name: 'x', accounts: [{ name: 'a', writable: true, isMut: false }], args: [] }] }),
    idl({ instructions: [{ name: 'x', accounts: [], args: [{ name: 'a', type: { vec: { evil: 'u64' } } }] }] }),
    idl({ types: [{ name: 'x', type: { kind: 'struct', fields: [{ name: 'f', type: 'u64', evil: true }] } }] })]) await rejected(inspect(input));
  await rejected(inspect(idl({ accounts: [{ name: 'x' }, { name: 'x' }] })));
});
test('unknown but bounded type declarations are reported without a security verdict', async () => {
  const out = await inspect(idl({ types: [{ name: 'Mystery', type: { kind: 'future_format' } }], instructions: [{ name: 'read', accounts: [], args: [{ name: 'x', type: 'NamedAlias' }] }] }));
  assert.ok(out.unknowns.some(value => value.includes('unrecognized type kind')));
  assert.ok(out.unknowns.some(value => value.includes('unresolved definitions')));
});
