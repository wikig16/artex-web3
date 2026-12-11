import test from 'node:test';
import assert from 'node:assert/strict';
import { execute, CosmosInputError } from '../../modules/web3-cosmos/index.mjs';
import { address, hash } from './fixtures.mjs';
const ibc = args => execute('inspect_ibc_observation', args);
const height = n => ({ revision_number: '1', revision_height: n });
test('IBC missing trust anchor stays unknown; ack declaration does not prove success', async () => {
  const r = await ibc({ protocol: 'classic', packet: { sequence: '9007199254740993', timeout_height: height('10') }, acknowledgement: { data_base64: 'AQ==', result: 'success' }, proof: { proof_base64: 'AQ==', kind: 'membership' } });
  assert.ok(r.unknowns.includes('missing_or_incomplete_trust_anchor')); assert.equal(r.proof.verification, 'not_performed'); assert.equal(r.timeout.threshold_reached_in_supplied_context, null); assert.equal(r.acknowledgement.semantic_result, 'unknown_payload_not_decoded'); assert.equal(r.packet.sequence, '9007199254740993');
  assert.doesNotThrow(() => JSON.stringify(r));
});
test('classic arithmetic respects explicit counterparty chain and u64 nanoseconds', async () => {
  const r = await ibc({ protocol: 'classic', client: { id: '07-tendermint-0', trusting_period_ns: '100', consensus_timestamp_ns: '9007199254740900' }, packet: { sequence: '1', source_port: 'transfer', source_channel: 'channel-0', destination_port: 'transfer', destination_channel: 'channel-1', timeout_height: height('10'), timeout_timestamp_ns: '9007199254740993', data_base64: '' }, trust_context: { trusted_height: height('1'), trusted_root_hex: hash, counterparty_chain_id: 'b-1' }, observation_context: { chain_id: 'b-1', height: height('10'), timestamp_ns: '9007199254741000' } });
  assert.equal(r.timeout.by_height.reached, true); assert.equal(r.timeout.by_timestamp.reached, true); assert.equal(r.timeout.protocol_valid_timeout, 'unknown_no_proof_or_consensus_verification'); assert.equal(r.client_trusting_period.elapsed_ns, '100'); assert.equal(r.client_trusting_period.expired, true); assert.equal(r.trust_anchor.status, 'supplied_unverified');
  const mismatch = await ibc({ protocol: 'classic', packet: { timeout_height: height('1') }, trust_context: { counterparty_chain_id: 'a' }, observation_context: { chain_id: 'b', height: height('100') } }); assert.equal(mismatch.timeout.by_height.reached, null);
});
test('IBC v2 has no classic timeout-height fields and preserves missing packet fields', async () => {
  const r = await ibc({ protocol: 'v2', packet: { sequence: '1', source_client: 'a', destination_client: 'b', timeout_timestamp_ns: '0' } }); assert.equal(r.timeout.by_height.status, 'not_applicable_v2'); assert.equal(r.timeout.by_timestamp.reached, false); assert.deepEqual(r.packet_missing_fields, []);
  await assert.rejects(ibc({ protocol: 'v2', packet: { timeout_height: height('1') } }), CosmosInputError);
  await assert.rejects(ibc({ protocol: 'classic', packet: { source_client: 'a' } }), CosmosInputError);
  await assert.rejects(ibc({ protocol: 'v2', proof: { proof_base64: 'AB==' } }), CosmosInputError);
});
test('source heuristics cover Go signer/keeper and Rust entrypoint/permission/reply', async () => {
  const r = await execute('review_cosmos_source', { files: { 'x/msg.go': 'func (m Msg) GetSigners() []string { return nil }\nfunc (k Keeper) SetOwner() {}', 'src/contract.rs': 'pub fn execute(info: MessageInfo) {\n if info.sender != owner { return Err(Unauthorized); }\n SubMsg::reply_on_success(msg, 1)\n}\npub fn migrate() {}' } });
  for (const kind of ['msg_signer_or_validation', 'keeper_access', 'wasm_entrypoint_name', 'wasm_permission_check_pattern', 'wasm_reply_mode']) assert.ok(r.candidates.some(x => x.kind === kind), kind);
  assert.ok(r.candidates.every(x => x.status === 'heuristic_candidate' && x.line > 0)); assert.equal(r.compilation, 'not_performed');
});
test('source ignores comment/string signals and rejects host path labels and source budgets', async () => {
  const r = await execute('review_cosmos_source', { files: { 'src/a.rs': '// info.sender\n/* assert_admin */\nlet s = "reply_on_success(info.sender)";\nlet raw = r#"ensure_eq!(info.sender)"#;' } }); assert.equal(r.candidates.length, 0);
  for (const name of ['../a.rs', '/tmp/a.go', 'C:/a.go', 'a.txt', 'a\\b.rs']) await assert.rejects(execute('review_cosmos_source', { files: { [name]: '' } }), CosmosInputError);
  await assert.rejects(execute('review_cosmos_source', { files: { 'a.rs': 'x'.repeat(65537) } }), CosmosInputError);
});
test('source output caps explicitly retain unknown coverage', async () => {
  const r = await execute('review_cosmos_source', { files: { 'a.rs': Array.from({ length: 400 }, () => 'info.sender;').join('\n') } }); assert.equal(r.candidates.length, 256); assert.equal(r.coverage.omitted_candidates, 144); assert.equal(r.coverage.complete, false);
});
test('compare exact decimal strings/denom deltas and omissions without treating missing as zero', async () => {
  const r = await execute('compare_cosmos_observations', { before: { profile: { chain_id: 'a' }, accounts: [{ address, sequence: '9007199254740993', balances: [{ denom: 'uatom', amount: '340282366920938463463374607431768211455' }, { denom: 'uosmo', amount: '2' }] }] }, after: { profile: { chain_id: 'a' }, accounts: [{ address, sequence: '9007199254740994', balances: [{ denom: 'uatom', amount: '340282366920938463463374607431768211454' }, { denom: 'new', amount: '1' }] }] } });
  const atom = r.changes.find(x => x.denom === 'uatom'); assert.equal(atom.delta_base_units, '-1'); assert.equal(atom.before, '340282366920938463463374607431768211455'); assert.equal(r.changes.find(x => x.denom === 'uosmo').status, 'not_observed_after'); assert.equal(r.changes.find(x => x.denom === 'uosmo').delta_base_units, null); assert.equal(r.changes.find(x => x.denom === 'new').delta_base_units, null);
});
test('compare canonical object ordering and balance order; detect config/admin changes', async () => {
  const a = { address, balances: [{ denom: 'a', amount: '1' }, { denom: 'b', amount: '2' }] }, b = { address, balances: [...a.balances].reverse() };
  const same = await execute('compare_cosmos_observations', { before: { accounts: [a] }, after: { accounts: [b] } }); assert.equal(same.changes.length, 0);
  const absent = await execute('compare_cosmos_observations', { before: { accounts: [] }, after: {} }); assert.equal(absent.changes[0].status, 'not_observed_after');
  const changed = await execute('compare_cosmos_observations', { before: { profile: { chain_id: 'a' }, contract: { address, contract_info: { code_id: '1', admin: address } } }, after: { profile: { chain_id: 'b' }, contract: { address, contract_info: { code_id: '2', admin: null } } } }); assert.equal(changed.changes.length, 3); assert.equal(changed.chain_context_comparison, 'different_supplied_chain_ids');
  await assert.rejects(execute('compare_cosmos_observations', { before: { accounts: [a, a] }, after: {} }), CosmosInputError);
});
