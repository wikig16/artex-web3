import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { inspect, SLOTS } from '../src/decoder.js';
const zeros='0'.repeat(64), addr='12'.repeat(20);
const input=()=>({chainId:'1',contractAddress:'0x'+addr,block:{number:'123'},code:'0x6000',storage:{implementation:'0x'+'0'.repeat(24)+addr,admin:'0x'+zeros,beacon:null}});
test('decode candidates, empty and missing evidence',()=>{const out=inspect(input()); assert.equal(out.evidence.storage.implementation.address,'0x'+addr); assert.equal(out.evidence.storage.implementation.status,'candidate'); assert.equal(out.evidence.storage.admin.address,null); assert.equal(out.evidence.storage.admin.status,'empty'); assert.equal(out.evidence.storage.beacon.status,'unknown'); assert.equal(out.evidence.code.byteLength,2); assert.equal(Object.values(SLOTS).every(v=>v.length===66),true);});
test('nonzero high bytes are unknown and never yield an address',()=>{const x=input(); x.storage.implementation='0x01'+'0'.repeat(22)+addr; const v=inspect(x).evidence.storage.implementation; assert.equal(v.status,'unknown'); assert.equal(v.address,null);});
test('reject malformed byte lengths, characters and ambiguous blocks',()=>{for(const [path,value] of [['contractAddress','0x12'],['code','0x1'],['code','0xzz'],['implementation','0x00'],['implementation','0x']]) {const x=input(); if(path==='implementation') x.storage[path]=value; else x[path]=value; assert.throws(()=>inspect(x));} const x=input(); x.block={number:'1',hash:'0x'+'00'.repeat(32)}; assert.throws(()=>inspect(x));});
test('fixed block hash and large quantities retain exact value',()=>{const x=input();x.chainId='9007199254740993';x.block={hash:'0x'+'ab'.repeat(32)};assert.equal(inspect(x).evidence.chainId,x.chainId);assert.deepEqual(inspect(x).evidence.block,x.block);});
test('uint256 and code byte boundaries',()=>{
  const max=(2n**256n-1n).toString();
  for (const field of ['chainId','number']) {
    const set=(x,v)=>{if(field==='chainId') x.chainId=v; else x.block.number=v;};
    for(const good of [max,'0x'+'f'.repeat(64)]) {const x=input();set(x,good);assert.doesNotThrow(()=>inspect(x));}
    for(const bad of [(2n**256n).toString(),'1'.repeat(79),'0x1'+'0'.repeat(64)]) {const x=input();set(x,bad);assert.throws(()=>inspect(x));}
  }
  const x=input();x.code='0x'+'ab'.repeat(128*1024);assert.equal(inspect(x).evidence.code.byteLength,128*1024);x.code+='ab';assert.throws(()=>inspect(x));
});
test('stdio bounded byte framing recovers after oversized line',async()=>{
  const proc=spawn(process.execPath,['src/server.js'],{cwd:new URL('..',import.meta.url),stdio:['pipe','pipe','pipe']});let data='';proc.stdout.setEncoding('utf8');proc.stdout.on('data',x=>data+=x);
  const valid=JSON.stringify({jsonrpc:'2.0',id:7,method:'ping'});
  proc.stdin.write('x'.repeat(1024*1024));proc.stdin.write('x\n'+valid.slice(0,10));proc.stdin.end(valid.slice(10)+'\n');
  const code=await new Promise(resolve=>proc.on('close',resolve));assert.equal(code,0);
  const lines=data.trim().split('\n').map(JSON.parse);assert.equal(lines.length,2);assert.match(lines[0].error.message,/exceeds/);assert.equal(lines[1].id,7);
});
test('stdio resumes ordered responses after stdout backpressure',async()=>{
  const proc=spawn(process.execPath,['src/server.js'],{cwd:new URL('..',import.meta.url),stdio:['pipe','pipe','pipe']});
  proc.stdout.pause(); let data='';proc.stdout.setEncoding('utf8');proc.stdout.on('data',x=>data+=x);
  const requests=Array.from({length:600},(_,id)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/list'})).join('\n')+'\n';
  proc.stdin.end(requests);
  await new Promise(resolve=>setTimeout(resolve,150));proc.stdout.resume();
  const code=await new Promise(resolve=>proc.on('close',resolve));assert.equal(code,0);
  const replies=data.trim().split('\n').map(JSON.parse);assert.equal(replies.length,600);assert.deepEqual(replies.map(x=>x.id),Array.from({length:600},(_,i)=>i));
});
test('stdio JSON-RPC initialization and tool call',async()=>{const proc=spawn(process.execPath,['src/server.js'],{cwd:new URL('..',import.meta.url),stdio:['pipe','pipe','pipe']});let data='';proc.stdout.setEncoding('utf8');proc.stdout.on('data',x=>data+=x);proc.stdin.end([JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05'}}),JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'}),JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'inspect_eip1967',arguments:input()}})].join('\n')+'\n');const code=await new Promise(resolve=>proc.on('close',resolve));assert.equal(code,0);const lines=data.trim().split('\n').map(JSON.parse);assert.equal(lines.length,2);assert.equal(lines[0].result.serverInfo.name,'web3-proxy-offline');assert.equal(lines[1].result.structuredContent.evidence.storage.implementation.status,'candidate');});
