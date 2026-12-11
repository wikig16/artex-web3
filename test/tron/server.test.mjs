import test from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {ModuleServer} from '../../runtime/stdio.mjs';
import {tools,execute} from '../../modules/web3-tron/tools.mjs';
import {assertJSON,boundedResult,LIMITS} from '../../modules/web3-tron/validation.mjs';

test('shared stdio runtime advertises artex-tron 0.2.0 and returns plain bounded results', async () => {
  const input=new PassThrough(), output=new PassThrough();
  const server=new ModuleServer({name:'artex-tron',version:'0.2.0',tools,execute},input,output);
  try {
    const initial=await server.dispatch({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'synthetic-test',version:'0'}}});
    assert.deepEqual(initial.result.serverInfo,{name:'artex-tron',version:'0.2.0'});
    await server.dispatch({jsonrpc:'2.0',method:'notifications/initialized'});
    const listed=await server.dispatch({jsonrpc:'2.0',id:2,method:'tools/list'});
    assert.equal(listed.result.tools.length,5);
    const called=await server.dispatch({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'inspect_tron_address',arguments:{format:'contract20',value:'00'.repeat(20)}}});
    assert.equal(called.result.isError,false);
    const result=JSON.parse(called.result.content[0].text);
    assert.equal(result.version,'0.2.0'); assert.equal(result.mode,'offline'); assert.equal(result.network,'unknown');
  } finally {server.close(); input.destroy(); output.destroy();}
});

test('shared stdio runtime hides rejected argument values behind safe error codes', async () => {
  const input=new PassThrough(), output=new PassThrough();
  const server=new ModuleServer({name:'artex-tron',version:'0.2.0',tools,execute},input,output);
  try {
    await server.dispatch({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{}}});
    await server.dispatch({jsonrpc:'2.0',method:'notifications/initialized'});
    const response=await server.dispatch({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'inspect_tron_address',arguments:{format:'hex21',value:'synthetic-only',unexpected:'must-not-echo'}}});
    assert.equal(response.result.isError,true);
    const message=response.result.content[0].text; assert(!message.includes('must-not-echo')); assert(!message.includes('synthetic-only'));
    assert.equal(JSON.parse(message).code,'INVALID_ARGUMENTS');
  } finally {server.close(); input.destroy(); output.destroy();}
});

test('serialized output cap and cumulative input cap are enforced independently of schema limits', () => {
  assert.throws(()=>boundedResult({text:'x'.repeat(LIMITS.outputBytes)}),error=>error.code==='OUTPUT_LIMIT');
  const under={text:'x'.repeat(LIMITS.outputBytes-64)}; assert.equal(boundedResult(under),under);
  assert.throws(()=>assertJSON({a:'x'.repeat(180000),b:'x'.repeat(180000),c:'x'.repeat(180000)}),error=>error.code==='INVALID_ARGUMENTS');
  assert.throws(()=>assertJSON({a:'\u0000'.repeat(100000)}),error=>error.code==='INVALID_ARGUMENTS');
});

test('every tool reports usable source URLs and unpinned offline evidence limits', async () => {
  const samples=[['inspect_tron_address',{format:'contract20',value:'00'.repeat(20)}],['review_tron_permissions',{permissions:{owner:{id:0,threshold:'1',keys:[{address:{format:'hex21',value:'41'+'00'.repeat(20)},weight:'1'}]},witness:null,active:[]}}],['inspect_tron_transaction',{raw_json:{raw_data:{}}}],['review_tvm_source',{abi:[]}],['compare_tron_observations',{before:{view:{kind:'unknown'}},after:{view:{kind:'unknown'}}}]];
  for(const [name,args] of samples) {const result=await execute(name,args); assert(result.source_urls.every(url=>url.startsWith('https://github.com/tronprotocol/'))); assert.match(result.source_limit,/unpinned/); assert.equal(result.evidence_refs,undefined);}
});
