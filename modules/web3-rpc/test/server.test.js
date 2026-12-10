import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {spawn} from 'node:child_process';
import {createHandler} from '../src/server.js';
import {parseEndpoint,publicIPv4,publicIPv6,resolvePublic,transport,LIMIT} from '../src/rpc.js';
const endpoint='https://rpc.example/key-secret?token=secret-value';
const addr='0x'+'12'.repeat(20), hash='0x'+'ab'.repeat(32);
const req=(name,args={})=>({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}});
const lookup=async()=>[{address:'8.8.8.8',family:4}];
function fake(status, body, headers={}) {return (url,options,callback)=>{const request=new EventEmitter();request.destroy=()=>{};request.end=()=>{const res=new PassThrough();res.statusCode=status;res.headers=headers;callback(res);res.end(body);};return request;};}
const response=(result)=>JSON.stringify({jsonrpc:'2.0',id:1,result});
test('endpoint policy and reserved networks',()=>{
 for(const url of ['http://rpc.example','https://127.0.0.1','https://[::1]','https://rpc.example:444','https://user:pass@rpc.example','https://localhost','https://rpc.example/#x']) assert.throws(()=>parseEndpoint(url));
 assert.equal(parseEndpoint('https://rpc.example:443/key').hostname,'rpc.example');
 for(const ip of ['127.0.0.1','10.1.1.1','169.254.169.254','100.64.0.1','168.63.129.16','100.100.100.200','192.0.2.1','198.51.100.1','203.0.113.1','224.0.0.1','::1']) assert.equal(publicIPv4(ip),false,ip);
 assert.equal(publicIPv4('8.8.8.8'),true);
});
test('reject mixed and rebound DNS results',async()=>{
 await assert.rejects(resolvePublic('rpc.example',async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]));
 assert.equal(await resolvePublic('rpc.example',async()=>[{address:'2001:4860:4860::8888',family:6}]),'2001:4860:4860::8888');
 let connected=false;
 await assert.rejects(transport(endpoint,'eth_chainId',[],{lookup:async()=>[{address:'127.0.0.1',family:4}],request:()=>{connected=true;}}));assert.equal(connected,false);
});
test('IPv6 public addresses and special-purpose ranges',()=>{
 for (const ip of ['2001:4860:4860::8888','2606:4700:4700::1111','2a00:1450:4001::1']) assert.equal(publicIPv6(ip),true,ip);
 for (const ip of ['::','::1','::ffff:8.8.8.8','::ffff:808:808','::8.8.8.8','64:ff9b::808:808','64:ff9b:1::1','100::1','2001::1','2001:20::1','2001:db8::1','2002:0808:0808::1','3ffe::1','3fff::1','fc00::1','fd00:ec2::254','fe80::1','fe80::1%1','ff02::1','garbage']) assert.equal(publicIPv6(ip),false,ip);
});
test('mixed DNS validates every record and pins the selected family',async()=>{
 const v4={address:'8.8.8.8',family:4}, v6={address:'2606:4700:4700::1111',family:6};
 for (const records of [[v4,v6],[v6,v4]]) {
  let calls=0;
  assert.equal(await transport(endpoint,'eth_chainId',[],{lookup:async()=>{calls++;return records;},request:(url,options,cb)=>{
   assert.equal(options.family,records[0].family);assert.equal(options.servername,'rpc.example');
   options.lookup('rpc.example',{},(err,ip,family)=>{assert.equal(err,null);assert.equal(ip,records[0].address);assert.equal(family,records[0].family);});
   return fake(200,response('0x1'))(url,options,cb);
  }}),'0x1');assert.equal(calls,1);
 }
 for (const records of [[v4,{address:'::1',family:6}],[v6,{address:'10.0.0.1',family:4}],[v4,{address:'::ffff:808:808',family:6}],[v4,{address:'8.8.8.8',family:6}],[v4,{address:'2606:4700:4700::1111',family:4}],[],[null]]) {
  let connected=false;await assert.rejects(transport(endpoint,'eth_chainId',[],{lookup:async()=>records,request:()=>{connected=true;}}));assert.equal(connected,false);
 }
});
test('fixed tool calls validate inputs and never forward signing',async()=>{
 const calls=[];const handle=createHandler({endpoint,send:async(...args)=>{calls.push(args);return '0x1';}});
 for(const [name,args,expected] of [['eth_chainId',{},[]],['eth_getCode',{address:addr},[addr,'latest']],['eth_getBalance',{address:addr,block:'0x10'},[addr,'0x10']],['eth_getTransactionReceipt',{hash},[hash]]]) {assert.equal((await handle(req(name,args))).result.content[0].text,'"0x1"');assert.deepEqual(calls.at(-1).slice(1),[name,expected]);}
 for(const [name,args] of [['eth_sendRawTransaction',{data:'0xab'}],['eth_sign',{}],['eth_getBalance',{address:addr,block:'0x00'}],['eth_getCode',{address:'bad'}],['eth_chainId',{extra:1}]]) assert.equal((await handle(req(name,args))).error.code,-32602);
 assert.equal(calls.length,4);
});
test('pins resolved address and rejects redirect, large response and leaked secret',async()=>{
 let seen;const request=fake(200,response('0x1'));
 assert.equal(await transport(endpoint,'eth_chainId',[],{lookup,request:(url,options,cb)=>{options.lookup('rpc.example',{},(err,ip,family)=>{seen=[ip,family]});assert.equal(url.hostname,'rpc.example');return request(url,options,cb);}}),'0x1');assert.deepEqual(seen,['8.8.8.8',4]);
 for(const [status,body] of [[302,''],[200,response('x'.repeat(LIMIT))],[200,response({value:'secret-value'})],[200,'not json']]) await assert.rejects(transport(endpoint,'eth_getTransactionReceipt',[],{lookup,request:fake(status,body)}),/RPC request failed/);
});
test('DNS timeout and secret errors are sanitized',async()=>{
 await assert.rejects(transport(endpoint,'eth_chainId',[],{timeout:10,lookup:()=>new Promise(()=>{})}),/RPC request failed/);
 const handle=createHandler({endpoint,send:async()=>{throw new Error(endpoint);}});
 const output=JSON.stringify(await handle(req('eth_chainId')));assert(!output.includes('secret'));
});
test('stdio process handles initialization and malformed lines offline',async()=>{
 const child=spawn(process.execPath,['src/index.js'],{cwd:new URL('..',import.meta.url),env:{...process.env,WEB3_RPC_URL:endpoint}});let out='',err='';child.stdout.on('data',v=>out+=v);child.stderr.on('data',v=>err+=v);
 child.stdin.end(JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'test',version:'1'}}})+'\n'+JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list'})+'\n{bad\n');
 const code=await new Promise(resolve=>child.on('close',resolve));assert.equal(code,0);assert.equal(err,'');const lines=out.trim().split('\n').map(JSON.parse);assert.equal(lines[0].result.protocolVersion,'2024-11-05');assert.equal(lines[1].result.tools.length,6);assert.equal(lines[2].error.code,-32700);assert(!out.includes('secret'));
});

test('storage and block queries enforce fixed arguments and method whitelist',async()=>{
 const calls=[];const handle=createHandler({endpoint,send:async(...args)=>{calls.push(args);return null;}});
 for(const [name,args,params] of [
  ['eth_getStorageAt',{address:addr,position:'0x0'},[addr,'0x0','latest']],
  ['eth_getStorageAt',{address:addr,position:'0x'+'f'.repeat(64),block:'safe'},[addr,'0x'+'f'.repeat(64),'safe']],
  ['eth_getBlockByNumber',{block:'pending'},['pending',false]],
  ['eth_getBlockByNumber',{block:'0x0'},['0x0',false]],
 ]) {assert.ok((await handle(req(name,args))).result);assert.deepEqual(calls.at(-1).slice(1),[name,params]);}
 for(const [name,args] of [
  ['eth_getStorageAt',{address:addr}],['eth_getStorageAt',{address:'bad',position:'0x0'}],
  ...['0x','0x00','0x01','-1','0xg','0x'+'1'.repeat(65),1,null].map(position=>['eth_getStorageAt',{address:addr,position}]),
  ['eth_getStorageAt',{address:addr,position:'0x0',block:null}],
  ['eth_getBlockByNumber',{}], ...['0x00','0x'+'1'.repeat(65),null,1].map(block=>['eth_getBlockByNumber',{block}]),
  ['eth_getBlockByNumber',{block:'latest',fullTransactions:true}],['eth_sendTransaction',{}],['personal_sign',{}],
 ]) assert.equal((await handle(req(name,args))).error.code,-32602,JSON.stringify([name,args]));
 assert.equal(calls.length,4);
});

test('storage and block results validate necessary fields offline',async()=>{
 const call=async(method,result)=>transport(endpoint,method,[],{lookup,request:fake(200,response(result))});
 assert.equal(await call('eth_getStorageAt',hash),hash);
 for(const bad of [null,'0x','0x0','0x'+'f'.repeat(63),'0x'+'g'.repeat(64),42]) await assert.rejects(call('eth_getStorageAt',bad));
 for(const valid of [null,{number:'0x1',hash,transactions:[hash]},{number:null,hash:null,transactions:[],extra:'accepted'}]) assert.deepEqual(await call('eth_getBlockByNumber',valid),valid);
 for(const bad of [[],{}, {number:'0x00',hash,transactions:[]},{number:'0x1',hash:'0x1',transactions:[]},{number:'0x1',hash,transactions:[{}]},{number:'0x1',hash,transactions:['0xab']},{number:'0x1',hash,transactions:null}]) await assert.rejects(call('eth_getBlockByNumber',bad));
});
