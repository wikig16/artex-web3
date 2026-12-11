import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../../modules/web3-solana/tools.mjs';
import { accountRecord, context, SYSTEM, TOKEN } from './fixtures.mjs';
const review = args => execute('review_solana_source', args);
const compare = args => execute('compare_solana_observations', args);
const rejected = promise => assert.rejects(promise, { code: 'INVALID_INPUT' });
const snap = (accounts, ctx = context) => ({ context: ctx, accounts });

test('source text inventories candidates but excludes comments and string contents', async () => {
  const text = '// pub fn fake() {} invoke_signed(\n/* #[program] /* pub fn hidden() {} */ */\n' +
    'const TEXT: &str = r#"pub fn fake_string() {} invoke("#;\n' +
    'const EMOJI: &str = "😀";\n#[program]\npub fn initialize(ctx: Context<Initialize>) { invoke_signed(x); }\n' +
    'declare_id!("' + SYSTEM + '");\n#[account(seeds = [], bump)]\npub struct Initialize { payer: Signer<Info>, vault: UncheckedAccount<Info> }';
  const out = await review({ files: { 'src/lib.rs': text, 'Cargo.toml': '[package]\nname="inert"' } });
  assert.equal(out.files.length, 2); assert.equal(out.assessment, 'heuristic-candidates-only');
  assert.deepEqual(out.candidates.filter(c => c.kind === 'public-function').map(c => c.detail), ['initialize']);
  assert.equal(out.candidates.find(c => c.kind === 'public-function').line, 6);
  assert.equal(out.candidates.filter(c => c.kind === 'cpi-api-spelling').length, 1);
  assert.ok(out.candidates.some(c => c.kind === 'program-id-declaration' && c.detail.includes(SYSTEM)));
});
test('source rejects path-like, traversal, unsupported and byte-overflow labels', async () => {
  for (const file of ['/tmp/a.rs', '../a.rs', 'src/../a.rs', 'C:/a.rs', 'src\\lib.rs', 'https://a.rs', 'a.js', 'src//a.rs']) await rejected(review({ files: { [file]: 'text' } }));
  await rejected(review({ files: { 'a.rs': '😀'.repeat(17000) } }));
  await rejected(review({ files: Object.fromEntries(Array.from({ length: 33 }, (_, i) => ['a' + i + '.rs', ''])) }));
  await rejected(review({ files: Object.fromEntries(Array.from({ length: 5 }, (_, i) => ['a' + i + '.rs', 'x'.repeat(65536)])) }));
});
test('source candidate cap is explicit and source is never evaluated', async () => {
  const out = await review({ files: { 'inert.rs': 'pub fn x() {}\n'.repeat(250) + 'process.exit(99); fetch("http://example.invalid");' } });
  assert.equal(out.candidates.length, 200); assert.equal(out.coverage.candidatesOmitted, 50); assert.equal(out.coverage.truncated, true);
});
test('snapshot comparison records exact deltas and slot/commitment/cluster changes', async () => {
  const out = await compare({ before: snap([accountRecord({ lamports: '18446744073709551615' })]),
    after: snap([accountRecord({ owner: TOKEN, executable: true, lamports: '0', base64data: 'AQ==' })], { slot: '9007199254740994', commitment: 'finalized', cluster: 'other-label' }) });
  assert.equal(out.context.slotRelation, 'increased'); assert.equal(out.context.differences.length, 3); assert.equal(out.context.clusterRelation, 'different-declared-labels');
  assert.equal(out.changes[0].lamportsDelta, '-18446744073709551615'); assert.equal(out.changes[0].fields.length, 4);
  assert.ok(out.unknowns.some(value => value.includes('causality')));
});
test('snapshot identity and reverse-delta properties hold across bounded u64 values', async () => {
  for (let i = 0; i < 40; i++) {
    const before = snap([accountRecord({ lamports: (BigInt(i) ** 5n).toString() })]);
    const after = snap([accountRecord({ lamports: (BigInt(i + 1) ** 5n).toString() })]);
    const same = await compare({ before, after: before }); assert.equal(same.changes.length, 0); assert.equal(same.coverage.unchangedCompared, 1);
    const forward = await compare({ before, after }), reverse = await compare({ before: after, after: before });
    assert.equal(BigInt(forward.changes[0].lamportsDelta), -BigInt(reverse.changes[0].lamportsDelta));
  }
});
test('membership differences are only observations, not creation or closure', async () => {
  const out = await compare({ before: { ...snap([accountRecord()]), complete: true }, after: snap([accountRecord({ pubkey: TOKEN })], {}) });
  assert.deepEqual(new Set(out.changes.map(c => c.status)), new Set(['only-before', 'only-after']));
  assert.equal(out.context.slotRelation, 'unknown'); assert.equal(out.coverage.beforeCompleteClaim, true);
  await rejected(compare({ before: snap([accountRecord(), accountRecord()]), after: snap([]) }));
  await rejected(compare({ before: snap([]), after: { context, accounts: [], unknown: true } }));
});
test('complexity, forbidden nested keys and sparse arrays reject as input errors', async () => {
  let value = {}; for (let i = 0; i < 24; i++) value = { nested: value };
  await rejected(execute('inspect_solana_transaction', { context, transaction: { version: 'legacy', message: { accountKeys: [], instructions: [] }, meta: { err: value } } }));
  const sparse = Array(2); sparse[1] = SYSTEM;
  await rejected(execute('inspect_solana_transaction', { context, transaction: { version: 'legacy', message: { accountKeys: sparse, instructions: [] } } }));
});
