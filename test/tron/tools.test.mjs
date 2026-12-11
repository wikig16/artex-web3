import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {tools,execute} from '../../modules/web3-tron/tools.mjs';
import {LIMITS} from '../../modules/web3-tron/validation.mjs';

const address = suffix => ({format:'hex21',value:'41' + suffix.toString(16).padStart(40,'0')});
const a = address(1), b = address(2);
const bitmap = (...types) => {const bytes = Buffer.alloc(32); for (const type of types) bytes[Math.floor(type/8)] |= 1 << (type%8); return bytes.toString('hex');};
const permission = (id,keys = [{address:a,weight:'2'},{address:b,weight:'1'}],threshold = '3') => ({id,threshold,keys,...(id >= 2 ? {operations:bitmap(1,8,31,46,255)} : {})});
const permissions = () => ({owner:permission(0),witness:permission(1,[{address:a,weight:'1'}],'1'),active:[permission(2)]});
const blockID = number => BigInt(number).toString(16).padStart(16,'0') + '1122334455667788' + 'ab'.repeat(16);
const txid = '11'.repeat(32);
const transaction = () => ({raw_json:{txID:txid,raw_data:{ref_block_bytes:'0002',ref_block_hash:'1122334455667788',timestamp:'1000',expiration:'2000',fee_limit:'9007199254740993',contract:[{type:'TransferContract',Permission_id:2,parameter:{value:{owner_address:a.value,to_address:b.value,amount:'9007199254740993'}}}]}},receipt:{id:txid,blockNumber:'3',blockTimeStamp:'1500',fee:'12',receipt:{result:'SUCCESS',energy_usage_total:'7',energy_fee:'3',net_usage:'100',net_fee:'9'}},reference_block:{number:'2',block_id:blockID(2)},block:{number:'3',block_id:blockID(3),timestamp:'1500'},solid:{number:'4',block_id:blockID(4),view:'solidified',same_chain:true},observed_at_ms:'2000'});
const reject = (name,input,code = 'INVALID_ARGUMENTS') => assert.rejects(execute(name,input),error => error.code === code);

test('five frozen read-only tools expose schemas without starting a server', () => {
  assert.deepEqual(tools.map(tool => tool.name),['inspect_tron_address','review_tron_permissions','inspect_tron_transaction','review_tvm_source','compare_tron_observations']);
  assert(Object.isFrozen(tools));
  for (const tool of tools) {assert.equal(tool.inputSchema.additionalProperties,false); assert.equal(tool.annotations.openWorldHint,false); assert(Object.isFrozen(tool.inputSchema));}
});

test('synthetic all-zero payload uses the known SHA256 Base58Check vector', async () => {
  const result = await execute('inspect_tron_address',{format:'hex21',value:'41'+'00'.repeat(20)});
  assert.equal(result.base58check,'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb');
  assert.equal(result.network,'unknown');
  const decoded = await execute('inspect_tron_address',{format:'base58check',value:result.base58check});
  assert.equal(decoded.hex21,result.hex21); assert.equal(decoded.checksum,'valid');
});

test('address conversion round trips independent SHA256-generated synthetic payloads', async () => {
  for (let i = 0; i < 40; i++) {
    const value = '41' + createHash('sha256').update('synthetic-tron-' + i).digest('hex').slice(0,40);
    const hex = await execute('inspect_tron_address',{format:'hex21',value:'0x'+value.toUpperCase()});
    const base58 = await execute('inspect_tron_address',{format:'base58check',value:hex.base58check});
    assert.equal(base58.hex21,value); assert.equal(base58.contract20,'0x'+value.slice(2));
  }
});

test('checksum mutation, lengths, prefix and ambiguous formats fail explicitly', async () => {
  const good = await execute('inspect_tron_address',a);
  const bad = await execute('inspect_tron_address',{format:'base58check',value:good.base58check.slice(0,-1)+(good.base58check.endsWith('1') ? '2' : '1')});
  assert.equal(bad.valid,false); assert.equal(bad.error,'CHECKSUM_MISMATCH');
  for (const [format,value] of [['hex21','00'.repeat(21)],['hex21','41'.repeat(22)],['hex21','00'.repeat(20)],['base58check','0OIl'],['base58check','1'],['contract20','41'+'00'.repeat(20)]]) assert.equal((await execute('inspect_tron_address',{format,value})).valid,false);
  await reject('inspect_tron_address',{value:a.value});
  await reject('inspect_tron_address',{format:'auto',value:a.value});
});

test('contract20 remains a distinct representation without invented account or network', async () => {
  const result = await execute('inspect_tron_address',{format:'contract20',value:'0x'+'11'.repeat(20)});
  assert.equal(result.valid,true); assert.equal(result.checksum,'not_applicable'); assert.equal(result.network,'unknown'); assert.equal(result.hex21,undefined); assert.equal(result.base58check,undefined);
});

test('weighted permission threshold differs from signature count; duplicate signers are not counted', async () => {
  const args = {permissions:permissions(),signers:[a,a],permission_id:2,contract_type:1};
  let result = await execute('review_tron_permissions',args);
  assert.equal(result.selection.feasible_candidate,false);
  assert.equal(result.permissions.find(p=>p.id===2).declared_signer_weight,'2');
  assert.equal(result.duplicate_signer_count,1);
  args.signers.push(b); result = await execute('review_tron_permissions',args);
  assert.equal(result.selection.feasible_candidate,true); assert.match(result.update_semantics,/replaces the complete/);
});

test('operations use LSB byte boundaries without guessing numeric type names or activation', async () => {
  const result = await execute('review_tron_permissions',{permissions:permissions(),signers:[a,b],permission_id:2,contract_type:46});
  assert.deepEqual(result.permissions.find(p=>p.id===2).operation_type_ids,[1,8,31,46,255]);
  assert.equal(result.selection.operation_authorized_candidate,true); assert.equal(result.operation_mapping.activation,'unknown');
  const denied = await execute('review_tron_permissions',{permissions:permissions(),signers:[a,b],permission_id:2,contract_type:7});
  assert.equal(denied.selection.feasible_candidate,false);
});

test('witness cannot sign normal transactions and missing signer context stays unknown', async () => {
  const witness = await execute('review_tron_permissions',{permissions:permissions(),signers:[a],permission_id:1,contract_type:1});
  assert.equal(witness.selection.feasible_candidate,false);
  const unknown = await execute('review_tron_permissions',{permissions:permissions(),permission_id:2,contract_type:1});
  assert.equal(unknown.selection.threshold_met_candidate,'unknown'); assert.equal(unknown.selection.feasible_candidate,'unknown');
  const unavailable = await execute('review_tron_permissions',{permissions:permissions(),permission_id:9});
  assert.equal(unavailable.selection.status,'unavailable');
});

test('duplicate keys across base58/hex representations make threshold arithmetic unknown', async () => {
  const alias = await execute('inspect_tron_address',a), input = permissions();
  input.active[0].keys = [{address:a,weight:'2'},{address:{format:'base58check',value:alias.base58check},weight:'2'}];
  const result = await execute('review_tron_permissions',{permissions:input,permission_id:2,contract_type:1,signers:[a]});
  assert.equal(result.permissions.find(p=>p.id===2).duplicate_key_count,1);
  assert.equal(result.selection.feasible_candidate,'unknown');
});

test('invalid permission structure, nonpositive weight and int64 overflow are rejected', async () => {
  for (const value of ['0','-1','01','9223372036854775808']) {const input=permissions(); input.owner.keys[0].weight=value; await reject('review_tron_permissions',{permissions:input});}
  const wrongOwner=permissions(); wrongOwner.owner.id=2; await reject('review_tron_permissions',{permissions:wrongOwner});
  const ids=permissions(); ids.active.push(permission(2)); await reject('review_tron_permissions',{permissions:ids});
  const noBitmap=permissions(); delete noBitmap.active[0].operations; await reject('review_tron_permissions',{permissions:noBitmap});
  const noWitness=permissions(); delete noWitness.witness; await reject('review_tron_permissions',{permissions:noWitness});
  const short=permissions(); short.active[0].operations='ff'; await reject('review_tron_permissions',{permissions:short});
});

test('transaction separates TAPOS, expired observation, execution, resources and solidified candidate', async () => {
  const result=await execute('inspect_tron_transaction',transaction());
  assert.equal(result.tapos.reference_match_candidate,true); assert.equal(result.expiry.expired_at_observation,true);
  assert.equal(result.expiry.included_before_expiration_candidate,true); assert.equal(result.execution.status,'reported_success');
  assert.equal(result.resources.energy.observed.energy_usage_total,'7'); assert.equal(result.resources.bandwidth.observed.net_usage,'100');
  assert.equal(result.amounts[0].value,'9007199254740993'); assert.equal(result.amounts[0].unit,'sun');
  assert.equal(result.finality.within_supplied_solid_height_candidate,true); assert.equal(result.finality.consensus_verified,false);
});

test('execution failure or conflict never becomes success because inclusion or solidification is reported', async () => {
  const input=transaction(); input.receipt.receipt.result='REVERT';
  let result=await execute('inspect_tron_transaction',input);
  assert.equal(result.execution.status,'reported_failure'); assert.equal(result.finality.within_supplied_solid_height_candidate,true);
  input.raw_json.ret=[{contractRet:'SUCCESS'}]; result=await execute('inspect_tron_transaction',input);
  assert.equal(result.execution.status,'conflicting');
});

test('missing receipt and reference data leave unknown without inferring protobuf defaults', async () => {
  const result=await execute('inspect_tron_transaction',{raw_json:{raw_data:{}}});
  assert.equal(result.tapos.reference_match_candidate,'unknown'); assert.equal(result.expiry.expired_at_observation,'unknown');
  assert.equal(result.execution.status,'unknown'); assert.equal(result.finality.within_supplied_solid_height_candidate,'unknown');
  assert.equal(result.resources.energy_fee_sun,null);
  const unknownResult=await execute('inspect_tron_transaction',{raw_json:{raw_data:{}},receipt:{receipt:{result:'UNKNOWN'}}});
  assert.equal(unknownResult.execution.status,'unknown');
});

test('receipt identity, block contradictions and latest view prevent a solidification candidate', async () => {
  const changed = [input=>input.receipt.id='22'.repeat(32),input=>input.solid.view='latest',input=>input.solid.same_chain=false,input=>input.block.number='5',input=>input.solid.block_id=blockID(9)];
  for (const change of changed) {const input=transaction(); change(input); const result=await execute('inspect_tron_transaction',input); assert.equal(result.finality.within_supplied_solid_height_candidate,'unknown');}
  const input=transaction(); input.solid.number='2'; input.solid.block_id=blockID(2);
  assert.equal((await execute('inspect_tron_transaction',input)).finality.within_supplied_solid_height_candidate,false);
});

test('TAPOS mismatch and independently supplied raw bytes hash mismatch are distinct', async () => {
  const input=transaction(); input.raw_json.raw_data.ref_block_bytes='0003';
  let result=await execute('inspect_tron_transaction',input); assert.equal(result.tapos.reference_match_candidate,false);
  input.raw_json.raw_data_hex='00'; result=await execute('inspect_tron_transaction',input);
  assert.equal(result.txid_hash_check,'mismatch'); assert.equal(result.execution.status,'unknown');
  input.raw_json.txID=createHash('sha256').update(Buffer.from('00','hex')).digest('hex');
  input.receipt.id=input.raw_json.txID; result=await execute('inspect_tron_transaction',input);
  assert.equal(result.txid_hash_check,'matches_supplied_raw_data_hex'); assert.equal(result.raw_json_to_protobuf_equivalence,'unknown');
});

test('transaction amount numbers, unknown keys, negative values and unknown protocol shapes are rejected', async () => {
  for (const value of [1,9007199254740992,'-1','01','9223372036854775808']) {const input=transaction(); input.raw_json.raw_data.contract[0].parameter.value.amount=value; await reject('inspect_tron_transaction',input);}
  const unknown=transaction(); unknown.raw_json.signature=[]; await reject('inspect_tron_transaction',unknown);
  const unknownValue=transaction(); unknownValue.raw_json.raw_data.contract[0].parameter.value.unrecognized='x'; await reject('inspect_tron_transaction',unknownValue);
});

test('source heuristics preserve file lines while ignoring comments and string literals', async () => {
  const result=await execute('review_tvm_source',{files:{'synthetic.sol':'// tx.origin target.delegatecall()\ncontract Example {\n string s = "tx.origin";\n function test() external { require(tx.origin == msg.sender); target.call(""); }\n}'}});
  const origin=result.candidates.filter(candidate=>candidate.rule==='origin_identity');
  assert.equal(origin.length,1); assert.equal(origin[0].line,4);
  assert.equal(result.coverage.compilation_performed,false); assert.equal(result.coverage.source_to_runtime_match,'unknown');
  assert(result.candidates.every(candidate=>candidate.status==='heuristic_candidate'));
});

test('TRON source extensions and raw runtime-only or ABI-only input remain explicitly bounded', async () => {
  const source=await execute('review_tvm_source',{files:{'synthetic.sol':'contract C { function f() public { x.freeze(); uint a=msg.tokenvalue; assembly { create2(0,0,0,0) } } }'},abi:[{type:'Function',name:'f',inputs:[],outputs:[]}],raw_runtime_code:'5bff00'});
  assert(source.candidates.some(candidate=>candidate.rule==='tron_resource_operation'));
  assert(source.candidates.some(candidate=>candidate.rule==='token_value_context'));
  assert.equal(source.runtime_code.status,'unsupported_semantic_analysis');
  const raw=await execute('review_tvm_source',{raw_runtime_code:'ff'}); assert.equal(raw.status,'unknown'); assert.deepEqual(raw.candidates,[]);
  const abi=await execute('review_tvm_source',{abi:[{type:'future_tvm_kind'}]}); assert.deepEqual(abi.abi.unsupported_entry_types,['future_tvm_kind']); assert.equal(abi.status,'unknown');
  const unsupported=await execute('review_tvm_source',{files:{'source.rs':'tx.origin'}}); assert.equal(unsupported.files[0].coverage,'unsupported_source_language');
});

test('candidate delivery is capped with omission counts and source-map path labels cannot traverse', async () => {
  const result=await execute('review_tvm_source',{files:{'synthetic.sol':'tx.origin;\n'.repeat(150)}});
  assert.equal(result.candidates.length,LIMITS.candidates); assert.equal(result.coverage.omitted_candidate_count,150-LIMITS.candidates);
  assert(Buffer.byteLength(JSON.stringify(result)) <= LIMITS.outputBytes);
  for (const name of ['../a.sol','/a.sol','a//b.sol','C:/a.sol']) await reject('review_tvm_source',{files:{[name]:'contract C {}'}});
  await reject('review_tvm_source',{});
  await reject('review_tvm_source',{files:{'a.sol':'a'.repeat(100000),'b.sol':'b'.repeat(100000)}});
});

test('observation compare normalizes key order and address representations; views stay separate', async () => {
  const alias=await execute('inspect_tron_address',a);
  const before={view:{kind:'latest',block_number:'3'},account:{address:a,balance:'10',permissions:permissions()},parameters:{energyFee:'100',enabled:true}};
  const after=structuredClone(before); after.account.address={format:'base58check',value:alias.base58check};
  after.account.permissions.owner.keys.reverse();
  let result=await execute('compare_tron_observations',{before,after}); assert.deepEqual(result.changes,[]);
  after.account.balance='11'; after.account.permissions.owner.threshold='2'; after.view.kind='solidified'; after.parameters.energyFee='200';
  result=await execute('compare_tron_observations',{before,after});
  assert(result.changes.some(change=>change.path==='/account/balance')); assert(result.changes.some(change=>change.path==='/account/permissions'));
  assert(result.changes.some(change=>change.path==='/parameters/energyFee')); assert.equal(result.view_context.same_view_kind,false); assert.equal(result.view_context.causal_state_transition,'unknown');
});

test('missing parameter input and different accounts are not treated as deletion or state transitions', async () => {
  const before={view:{kind:'solidified'},account:{address:a,balance:'1'},parameters:{energyFee:'100'}};
  const after={view:{kind:'solidified'},account:{address:b,balance:'0'}};
  const result=await execute('compare_tron_observations',{before,after});
  assert.equal(result.coverage.account_comparison,'different_account_skipped');
  assert.equal(result.coverage.parameter_comparison,'unknown_missing_snapshot'); assert.deepEqual(result.changes,[]);
});

test('nested unknown keys and explicit permission fields are validated for all tools', async () => {
  await reject('inspect_tron_address',{...a,network:'mainnet'});
  await reject('review_tron_permissions',{permissions:permissions(),endpoint:'http://127.0.0.1'});
  await reject('review_tvm_source',{abi:[{type:'function',inputs:[{type:'uint256',extra:true}]}]});
  await reject('compare_tron_observations',{before:{view:{kind:'latest'},parameters:{getKey:2}},after:{view:{kind:'latest'}}});
  await reject('compare_tron_observations',{before:{view:{kind:'latest',extra:true}},after:{view:{kind:'latest'}}});
});

test('prototype, accessor, symbol, hidden, sparse, cyclic and non-JSON values are rejected before effects', async () => {
  let getterCalls=0;
  const accessor={}; Object.defineProperty(accessor,'format',{get(){getterCalls++; return 'hex21';},enumerable:true});
  const hidden={...a}; Object.defineProperty(hidden,'extra',{value:1});
  const symbol={...a,[Symbol('bad')]:true};
  const cyclic={}; cyclic.self=cyclic;
  const polluted=JSON.parse('{"format":"hex21","value":"41","__proto__":{}}');
  for (const input of [accessor,hidden,symbol,cyclic,polluted,Object.assign(Object.create({x:true}),a),new Date(),undefined,{...a,value:1n},{...a,value:NaN},{...a,value:()=>1}]) await reject('inspect_tron_address',input);
  assert.equal(getterCalls,0);
  await reject('review_tvm_source',{abi:Array(1)});
  await reject('review_tvm_source',{abi:[{type:'function',constructor:'x'}]});
  assert.equal(Object.prototype.x,undefined);
});

test('global JSON structural limits, int64 range, output bounds and cancellation are enforced', async () => {
  await reject('review_tvm_source',{files:{'a.sol':'x'.repeat(LIMITS.stringBytes+1)}});
  let deep={}; for(let i=0;i<20;i++) deep={nested:deep};
  await reject('review_tvm_source',deep);
  await reject('review_tvm_source',{abi:Array.from({length:257},()=>({type:'function'}))});
  await reject('compare_tron_observations',{before:{view:{kind:'latest',block_number:'9223372036854775808'}},after:{view:{kind:'latest'}}});
  await reject('unrecognized',{},'UNKNOWN_TOOL');
  await assert.rejects(execute('inspect_tron_address',a,{signal:AbortSignal.abort()}),error=>error.code==='MODULE_CANCELLED');
  for (const [name,args] of [['inspect_tron_address',a],['review_tron_permissions',{permissions:permissions()}],['inspect_tron_transaction',transaction()],['review_tvm_source',{abi:[]}],['compare_tron_observations',{before:{view:{kind:'latest'}},after:{view:{kind:'latest'}}}]]) assert(Buffer.byteLength(JSON.stringify(await execute(name,args))) <= LIMITS.outputBytes);
});
