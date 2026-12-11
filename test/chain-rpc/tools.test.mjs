import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tools, ENV_NAMES, buildReadPlan, createExecutor } from '../../modules/web3-chain-rpc/tools.mjs';
import { cosmosAddress, tronAddress } from '../../modules/web3-chain-rpc/validation.mjs';
import { createHttpsTransport } from '../../modules/web3-chain-rpc/transport.mjs';
import { mockHttps, pins, rpc } from './mock-https.mjs';
const sol='11111111111111111111111111111111',sig='1'.repeat(64),tron='410000000000000000000000000000000000000000';
const env=Object.fromEntries(Object.values(ENV_NAMES).map(name=>[name,'https://rpc.public-provider.com']));
const code=expected=>error=>error?.code===expected;
function bech32(prefix,bytes=20) {
  const charset='qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  const words=Array(Math.ceil(bytes*8/5)).fill(0);
  const values=[...prefix].map(ch=>ch.charCodeAt(0)>>5).concat([0],[...prefix].map(ch=>ch.charCodeAt(0)&31),words,Array(6).fill(0));
  let chk=1;for(const v of values){const top=chk>>>25;chk=((chk&0x1ffffff)<<5)^v;for(let i=0;i<5;i++)if((top>>>i)&1)chk^=[0x3b6a57b2,0x26508e6d,0x1ea119fa,0x3d4233dd,0x2a1462b3][i];}chk^=1;
  return prefix+'1'+words.map(n=>charset[n]).join('')+Array.from({length:6},(_,i)=>charset[(chk>>>(5*(5-i)))&31]).join('');
}
const cosmos=bech32('cosmos'),contract=bech32('wasm',32);
function plan(chain,args){return buildReadPlan(chain+'_rpc_read',args).plan;}
test('metadata imports harmlessly with native network APIs replaced by throwing sentinels',()=>{
  const script="import https from 'node:https';import dns from 'node:dns/promises';https.request=()=>{throw Error('network forbidden')};dns.lookup=()=>{throw Error('network forbidden')};const m=await import('./modules/web3-chain-rpc/tools.mjs');process.stdout.write(m.tools.map(x=>x.name).join(','));";
  const child=spawnSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8'});
  assert.equal(child.status,0,child.stderr);assert.equal(child.stdout,'solana_rpc_read,tron_rpc_read,cosmos_rpc_read,comet_rpc_read');
  assert.equal(tools.length,4);for(const tool of tools){assert.equal(tool.annotations.readOnlyHint,true);assert.equal(tool.inputSchema.oneOf.length>0,true);}
});
test('Solana fixed operation map includes only bounded reads and metadata-only account bytes',()=>{
  assert.deepEqual(plan('solana',{operation:'get_balance',address:sol}).body,{jsonrpc:'2.0',id:1,method:'getBalance',params:[sol,{commitment:'finalized'}]});
  const map=[['get_account_info',{address:sol},'getAccountInfo'],['get_multiple_accounts',{addresses:[sol]},'getMultipleAccounts'],['get_token_account_balance',{address:sol},'getTokenAccountBalance'],['get_signatures_for_address',{address:sol,limit:50,before:sig},'getSignaturesForAddress'],['get_signature_statuses',{signatures:[sig]},'getSignatureStatuses'],['get_slot',{},'getSlot'],['get_block_height',{},'getBlockHeight'],['get_latest_blockhash',{},'getLatestBlockhash'],['get_transaction',{signature:sig},'getTransaction']];
  for(const [operation,args,method]of map){const p=plan('solana',{operation,...args});assert.equal(p.method,'POST');assert.equal(p.path,'/');assert.equal(p.body.method,method);}
  assert.deepEqual(plan('solana',{operation:'get_account_info',address:sol}).body.params[1].dataSlice,{offset:0,length:0});
  assert.equal(plan('solana',{operation:'get_signature_statuses',signatures:[sig]}).body.params[1].searchTransactionHistory,false);
});
test('TRON endpoints are explicit POST wallet or walletsolidity reads with validated address checksums',()=>{
  assert.equal(tronAddress('T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb'),tron);
  for(const view of ['wallet','walletsolidity'])for(const [operation,args,path]of [['get_account',{address:tron},'getaccount'],['get_contract',{address:tron},'getcontract'],['get_transaction_info',{txid:'ab'.repeat(32)},'gettransactioninfobyid'],['get_latest_blocks',{count:20},'getblockbylatestnum']]){
    const p=plan('tron',{operation,...args,view});assert.equal(p.method,'POST');assert.equal(p.path,'/'+view+'/'+path);assert.ok(p.body);
  }
  assert.equal(plan('tron',{operation:'get_account',address:tron}).path,'/walletsolidity/getaccount');
  assert.throws(()=>tronAddress('T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWxz'),code('INVALID_ARGUMENT'));
});
test('Cosmos routes encode validated Bech32 addresses and use fixed bounded pagination',()=>{
  assert.equal(cosmosAddress(cosmos),cosmos);assert.equal(cosmosAddress(contract),contract);
  const p=plan('cosmos',{operation:'balances',address:cosmos,limit:50,page_key:'+/8='});
  assert.equal(p.path,'/cosmos/bank/v1beta1/balances/'+cosmos+'?pagination.limit=50&pagination.count_total=false&pagination.key=%2B%2F8%3D');
  assert.equal(plan('cosmos',{operation:'node_info'}).path,'/cosmos/base/tendermint/v1beta1/node_info');
  assert.equal(plan('cosmos',{operation:'block',height:'9007199254740993'}).path,'/cosmos/base/tendermint/v1beta1/blocks/9007199254740993');
  assert.equal(plan('cosmos',{operation:'block'}).path,'/cosmos/base/tendermint/v1beta1/blocks/latest');
  assert.equal(plan('cosmos',{operation:'account',address:cosmos}).path,'/cosmos/auth/v1beta1/accounts/'+cosmos);
  assert.equal(plan('cosmos',{operation:'contract_info',address:contract}).path,'/cosmwasm/wasm/v1/contract/'+contract);
  assert.equal(plan('cosmos',{operation:'code_info',code_id:'42'}).path,'/cosmwasm/wasm/v1/code/42');
  for(const address of [cosmos+'/../status',cosmos+'%2f',cosmos.toUpperCase(),cosmos.slice(0,-1)+'x',bech32('cosmos',21)])assert.throws(()=>cosmosAddress(address),code('INVALID_ARGUMENT'));
});
test('Comet only maps status block commit validators and abci_info; safe height is decimal string',()=>{
  for(const operation of ['status','block','commit','validators','abci_info'])assert.equal(plan('comet',{operation}).body.method,operation);
  assert.deepEqual(plan('comet',{operation:'validators',height:'9007199254740993',page:100,per_page:50}).body.params,{height:'9007199254740993',page:'100',per_page:'50'});
});
test('invalid operation inputs fail before injected transport config or network access',async()=>{
  let calls=0;const execute=createExecutor({env:{},transport:async()=>{calls++;throw Error('unexpected');}});
  const cases=[
    ['solana',{operation:'sendTransaction'}],['solana',{operation:'get_balance',address:sol,method:'getBalance'}],['solana',{operation:'get_balance',address:sol,url:'https://bad'}],['solana',{operation:'get_balance',address:'abc'}],['solana',{operation:'get_balance',address:sol,commitment:'processed'}],['solana',{operation:'get_signatures_for_address',address:sol,limit:51}],['solana',{operation:'get_signatures_for_address',address:sol,limit:1.5}],['solana',{operation:'get_multiple_accounts',addresses:Array(21).fill(sol)}],['solana',{operation:'get_multiple_accounts',addresses:[sol,sol]}],['solana',{operation:'get_signature_statuses',signatures:[]}],
    ['tron',{operation:'triggerconstantcontract',address:tron}],['tron',{operation:'get_account',address:tron,view:'../wallet'}],['tron',{operation:'get_latest_blocks',count:21}],['tron',{operation:'get_account',address:'41123'}],['tron',{operation:'get_transaction_info',txid:'xyz'}],
    ['cosmos',{operation:'balances',address:cosmos,limit:51}],['cosmos',{operation:'balances',address:cosmos,page_key:'../'}],['cosmos',{operation:'block',height:9007199254740992}],['cosmos',{operation:'block',height:'../latest'}],['cosmos',{operation:'block',height:'9223372036854775808'}],['cosmos',{operation:'code_info',code_id:'0'}],['cosmos',{operation:'contract_smart',address:contract,query:'{}'}],
    ['comet',{operation:'abci_query',path:'/store'}],['comet',{operation:'broadcast_tx_sync'}],['comet',{operation:'validators',page:101}],['comet',{operation:'validators',per_page:51}],['comet',{operation:'status',height:'10'}],
  ];
  for(const [chain,args] of cases)await assert.rejects(execute(chain+'_rpc_read',args),code('INVALID_ARGUMENT'),JSON.stringify(args));
  for(const args of [null,[],()=>{},Object.assign(Object.create({operation:'get_slot'}),{})])await assert.rejects(execute('solana_rpc_read',args),code('INVALID_ARGUMENT'));
  const getters={};Object.defineProperty(getters,'operation',{get(){throw Error('getter invoked');},enumerable:true});await assert.rejects(execute('solana_rpc_read',getters),code('INVALID_ARGUMENT'));
  const list=[];Object.defineProperty(list,'0',{get(){throw Error('getter invoked');},enumerable:true});await assert.rejects(execute('solana_rpc_read',{operation:'get_multiple_accounts',addresses:list}),code('INVALID_ARGUMENT'));
  await assert.rejects(execute('unknown',{operation:'status'}),code('INVALID_ARGUMENT'));assert.equal(calls,0);
});
test('network is off without operator endpoint; endpoint tokens paths headers are never accepted from args',async()=>{
  let calls=0;const execute=createExecutor({env:{},transport:async()=>{calls++;return rpc(1);}});
  await assert.rejects(execute('solana_rpc_read',{operation:'get_slot'}),code('ENDPOINT_CONFIG'));assert.equal(calls,0);
});
test('Solana result projection preserves exact lamports while excluding account data and transaction messages/logs',async()=>{
  const mock=mockHttps({text:'{"jsonrpc":"2.0","id":1,"result":{"context":{"slot":9007199254740993},"value":{"lamports":18446744073709551615,"owner":"11111111111111111111111111111111","executable":false,"rentEpoch":9007199254740992,"data":["secret payload","base64"],"space":128}}}'});
  const execute=createExecutor({env,transport:createHttpsTransport({lookup:async()=>pins,request:mock.request})});
  const value=await execute('solana_rpc_read',{operation:'get_account_info',address:sol});
  assert.equal(value.data.context.slot,'9007199254740993');assert.equal(value.data.value.lamports,'18446744073709551615');assert.equal(value.data.value.rentEpoch,'9007199254740992');assert.ok(!JSON.stringify(value).includes('secret'));
  const tx=createExecutor({env,transport:async()=>rpc({slot:1,meta:{fee:1,err:null,logMessages:['secret'],innerInstructions:['secret']},transaction:{message:'secret'}})});
  assert.ok(!JSON.stringify(await tx('solana_rpc_read',{operation:'get_transaction',signature:sig})).includes('secret'));
});
test('TRON output omits ABI bytecode account names tx payloads and logs',async()=>{
  for(const [args,raw]of [[{operation:'get_contract',address:tron},{contract_address:tron,bytecode:'secret',abi:'secret',name:'secret'}],[{operation:'get_transaction_info',txid:'ab'.repeat(32)},{id:'ab'.repeat(32),fee:1,contractResult:['secret'],log:['secret'],resMessage:'secret',receipt:{result:'SUCCESS'}}],[{operation:'get_account',address:tron},{address:tron,balance:'9007199254740993',account_name:'secret',owner_permission:'secret'}],[{operation:'get_latest_blocks',count:1},{block:[{blockID:'ab',block_header:{raw_data:{number:1}},transactions:[{raw_data:'secret'}]}]}]]){
    const execute=createExecutor({env,transport:async()=>raw});assert.ok(!JSON.stringify(await execute('tron_rpc_read',args)).includes('secret'));
  }
});
test('Cosmos outputs metadata and bounded balance pages without Wasm code or block transaction bytes',async()=>{
  for(const [args,raw]of [[{operation:'code_info',code_id:'42'},{code_info:{code_id:'42',creator:cosmos,data_hash:'ab'},data:'secret'}],[{operation:'block'},{block_id:{hash:'ab'},block:{header:{height:'1',chain_id:'provider-chain'},data:{txs:['secret']}}}],[{operation:'account',address:cosmos},{account:{'@type':'/cosmos.auth.v1beta1.BaseAccount',address:cosmos,account_number:'18446744073709551615',sequence:'3',pub_key:'secret'}}]]){
    const execute=createExecutor({env,transport:async()=>raw});assert.ok(!JSON.stringify(await execute('cosmos_rpc_read',args)).includes('secret'));
  }
  const execute=createExecutor({env,transport:async()=>({balances:[{denom:'uatom',amount:'18446744073709551615'}],pagination:{next_key:'+/8=',total:'0'}})});
  assert.equal((await execute('cosmos_rpc_read',{operation:'balances',address:cosmos,limit:1})).data.balances[0].amount,'18446744073709551615');
});
test('response envelope structure and pagination caps reject malformed upstream data with sanitized errors',async()=>{
  const cases=[['solana',{operation:'get_slot'},{jsonrpc:'2.0',id:2,result:1},'INVALID_RESPONSE'],['solana',{operation:'get_slot'},{jsonrpc:'2.0',id:1,error:{message:'secret payload'}},'UPSTREAM_ERROR'],['solana',{operation:'get_balance',address:sol},rpc({context:{slot:1}}),'INVALID_RESPONSE'],['tron',{operation:'get_account',address:tron},{Error:'secret'},'UPSTREAM_ERROR'],['cosmos',{operation:'node_info'},{code:12,message:'secret'},'UPSTREAM_ERROR'],['cosmos',{operation:'balances',address:cosmos,limit:1},{balances:[{denom:'a',amount:'1'},{denom:'b',amount:'2'}],pagination:{next_key:null}},'INVALID_RESPONSE'],['comet',{operation:'validators',per_page:1},rpc({validators:[{},{}]}),'INVALID_RESPONSE']];
  for(const [chain,args,raw,expected]of cases){const execute=createExecutor({env,transport:async()=>raw});await assert.rejects(execute(chain+'_rpc_read',args),error=>error.code===expected&&!String(error).includes('secret'));}
  const execute=createExecutor({env,transport:async()=>{throw Error('secret endpoint path');}});await assert.rejects(execute('comet_rpc_read',{operation:'status'}),error=>error.code==='TRANSPORT'&&!String(error).includes('secret'));
});
test('executor forwards abort signal and limits simultaneous outbound calls',async()=>{
  const pending=[];const execute=createExecutor({env,transport:(_endpoint,_plan,{signal})=>{assert.ok(signal);return new Promise(resolve=>pending.push(resolve));}});const controller=new AbortController();
  const calls=Array.from({length:4},()=>execute('solana_rpc_read',{operation:'get_slot'},{signal:controller.signal}));
  await assert.rejects(execute('solana_rpc_read',{operation:'get_slot'}),code('BUSY'));for(const resolve of pending)resolve(rpc(1));await Promise.all(calls);
  controller.abort();await assert.rejects(execute('solana_rpc_read',{operation:'get_slot'},{signal:controller.signal}),code('TIMEOUT'));
});
