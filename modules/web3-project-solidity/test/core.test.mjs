import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { validate, LIMITS } from '../validation.mjs';
import { analysisSucceeded } from '../result.mjs';

const mapping=(source, extra={})=>({main:'src/Main.sol',files:{'src/Main.sol':source,...extra}});
test('resolves only supplied local imports including named forms',()=>{
  assert.doesNotThrow(()=>validate(mapping('import {X as Y} from "./lib/X.sol"; // import "bad"\ncontract A {}',{'src/lib/X.sol':'contract X {}'})));
  assert.throws(()=>validate(mapping('import "./missing.sol";')),/not supplied/);
});
test('rejects import traversal, absolute, package and escaped forms',()=>{
  for(const name of ['../x.sol','./../x.sol','/x.sol','x.sol','./a/../x.sol','./x\\x2esol']) assert.throws(()=>validate(mapping('import "'+name+'";')));
});
test('rejects unsafe mapping keys and bounded data',()=>{
  for(const name of ['/a.sol','../a.sol','a/../b.sol','C:/a.sol','a\\b.sol','-a.sol','a.sol/','aXsol']) assert.throws(()=>validate({main:name,files:{[name]:''}}));
  assert.throws(()=>validate(mapping('a'.repeat(LIMITS.fileBytes+1))));
  assert.throws(()=>validate({main:'a.sol',files:Object.fromEntries(Array.from({length:33},(_,i)=>[i+'.sol','']))}));
  assert.throws(()=>validate({...mapping(''),shell:'sh'}));
});
test('MCP initialize, discovery, rejection, parse error and fail closed platform',async()=>{
  const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),stdio:['pipe','pipe','pipe']});
  let output=''; child.stdout.setEncoding('utf8'); child.stdout.on('data',x=>output+=x);
  const messages=[{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'test',version:'1'}}},{jsonrpc:'2.0',method:'notifications/initialized'},{jsonrpc:'2.0',id:2,method:'tools/list'},{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'analyze_solidity',arguments:mapping('import "../x.sol";')}},{jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'analyze_solidity',arguments:mapping('contract A {}')}}];
  child.stdin.end(messages.map(x=>JSON.stringify(x)).join('\n')+'\n{bad}\n');
  await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve);});
  const responses=output.trim().split('\n').map(JSON.parse), byId=id=>responses.find(x=>x.id===id);
  assert.equal(byId(1).result.protocolVersion,'2024-11-05'); assert.equal(byId(2).result.tools.length,1); assert.equal(byId(3).result.isError,true); assert.ok(responses.some(x=>x.error?.code===-32700));
  if(process.platform!=='linux') assert.match(byId(4).result.content[0].text,/Linux/);
});
test('serial framing recovers from oversized messages and preserves response order',async()=>{
  const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),stdio:['pipe','pipe','pipe']});
  let out=''; child.stdout.setEncoding('utf8'); child.stdout.on('data',x=>out+=x);
  const init={jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05'}};
  child.stdin.write(JSON.stringify(init)+'\n');
  child.stdin.write('x'.repeat(LIMITS.lineBytes+1)+'\n');
  for(let i=2;i<102;i++) child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:i,method:'ping'})+'\n');
  child.stdin.end();
  const code=await new Promise((resolve,reject)=>{child.on('error',reject); child.on('close',resolve);});
  assert.equal(code,0);
  const result=out.trim().split('\n').map(JSON.parse);
  assert.equal(result.length,102);
  assert.equal(result[1].error.code,-32700);
  assert.deepEqual(result.slice(2).map(x=>x.id),Array.from({length:100},(_,i)=>i+2));
});
test('rejects source files that are ancestors of other source paths',()=>{
  for(const names of [['a.sol','a.sol/b.sol'],['a.sol/b.sol','a.sol'],['x/a.sol','x/a.sol/deep/b.sol']]) {
    assert.throws(()=>validate({main:names[0],files:Object.fromEntries(names.map(n=>[n,'']))}),/conflict/);
  }
  assert.doesNotThrow(()=>validate({main:'a.sol',files:{'a.sol':'','a.solx/b.sol':''}}));
});
test('success requires allowed exit, no signal, and success JSON',()=>{
  const ok={signal:null,exitCode:0,stdout:'{"success":true}'};
  assert.equal(analysisSucceeded(ok),true);
  assert.equal(analysisSucceeded({...ok,exitCode:255}),true);
  for(const change of [{exitCode:1},{exitCode:null},{exitCode:256},{signal:'SIGKILL'},{signal:undefined},{stdout:'invalid'},{stdout:'{"success":false}'},{stdout:'{"success":1}'}]) assert.equal(analysisSucceeded({...ok,...change}),false);
});
