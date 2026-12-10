import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, access, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { PassThrough, Readable, Writable } from 'node:stream';
import { LazyGateway, StdioServer, FIXED_TOOLS } from '../src/gateway.mjs';
import { PRODUCTION_DEADLINES } from '../src/backend.mjs';
import { loadRegistry, validateRegistry } from '../src/registry.mjs';
import { JsonLineWriter, MAX_FRAME_BYTES, parseFrame, readFrames } from '../src/transport.mjs';

const project = dirname(dirname(fileURLToPath(import.meta.url)));
// Ordinary mocks need startup/scheduling headroom on loaded native Windows/Linux hosts.
// Only timeout-specific cases below inject shorter budgets; production stays 12/60/90s.
const mockDeadlines = Object.freeze({ discoveryMs: 5000, callMs: 3000, browserCallMs: 5000 });
const hangingDiscoveryDeadlines = Object.freeze({ ...mockDeadlines, discoveryMs: 2000 });
const hangingCallDeadlines = Object.freeze({ ...mockDeadlines, callMs: 1500 });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const mock = String.raw`import { appendFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
const [mode, marker] = process.argv.slice(2);
appendFileSync(marker, process.pid + '\n');
let count = 0;
const reply = (id, result) => process.stdout.write(JSON.stringify({jsonrpc:'2.0', id, result})+'\n');
const ready = stage => writeFileSync(marker + '.' + stage, String(process.pid));
const tools = [{name:'echo', description:'真实 schema 中文', inputSchema:{type:'object', properties:{text:{type:'string'}}, required:['text']}}];
const initialized = {protocolVersion:'2024-11-05',capabilities:{tools:{}},serverInfo:{name:'mock',version:'1'}};
let initializeId;
let clientReplies = 0;
if (mode === 'grandchild') {
  const child = spawn(process.execPath, ['-e','setInterval(()=>{},1000)'], {stdio:'ignore', env:{}});
  writeFileSync(marker + '.grandchild', String(child.pid));
}
createInterface({input:process.stdin}).on('line', line => {
  const message = JSON.parse(line);
  if (mode === 'client-requests' && !message.method && Object.hasOwn(message, 'id')) {
    appendFileSync(marker + '.client-responses', JSON.stringify(message) + '\n');
    if (++clientReplies === 2) reply(initializeId, initialized);
    return;
  }
  if (message.method === 'initialize') {
    ready('initialize');
    if (mode === 'client-requests') {
      initializeId = message.id;
      for (const request of [{id:message.id,method:'ping'}, {id:'unsupported',method:'roots/list'}, {method:'ping'}]) {
        process.stdout.write(JSON.stringify({jsonrpc:'2.0',...request}) + '\n');
      }
      return;
    }
    if (mode === 'hang-init') return;
    if (mode === 'bad') {
      process.stderr.write(process.env.TRUSTED_SECRET + '\n');
      process.stdout.write('broken ' + process.env.TRUSTED_SECRET + '\n');
      return;
    }
    if (mode === 'bad-envelope') {
      process.stdout.write(JSON.stringify({jsonrpc:'1.0',id:message.id,result:initialized}) + '\n');
      return;
    }
    return reply(message.id,initialized);
  }
  if (message.method === 'tools/list') {
    ready('list');
    if (mode === 'hang-list') return;
    if (mode === 'pages' && !message.params.cursor) return reply(message.id,{tools,nextCursor:'next'});
    if (mode === 'pages') return reply(message.id,{tools:[{name:'extra',inputSchema:{type:'object'}}]});
    return reply(message.id,{tools});
  }
  if (message.method === 'tools/call') {
    ready('call');
    appendFileSync(marker + '.calls', JSON.stringify({pid:process.pid,args:message.params.arguments}) + '\n');
    if (mode === 'hang-call') return;
    if (mode === 'missing-response' && message.params.arguments.write === 'first') {
      process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:message.id}) + '\n');
      return;
    }
    if (message.params.arguments.write === 'first') {
      if (mode === 'invalid-result-null') return reply(message.id,null);
      if (mode === 'invalid-result-content') return reply(message.id,{content:{}});
      if (mode === 'invalid-result-iserror') return reply(message.id,{content:[],isError:'true'});
    }
    const result = {name:message.params.name, args:message.params.arguments, count:++count, pid:process.pid,
      inherited:process.env.GATEWAY_SECRET ?? null, trusted:process.env.TRUSTED_SECRET ?? null};
    return reply(message.id,{content:[{type:'text',text:JSON.stringify(result)}]});
  }
});
setInterval(()=>{},1000);
`;

async function fixture(t, mode = 'normal', name = 'local', deadlines = mockDeadlines) {
  const dir = await mkdtemp(join(project, '.test-'));
  const script = join(dir, 'mock.mjs');
  const marker = join(dir, 'started');
  await writeFile(script, mock, 'utf8');
  const raw = {modules:[{name,command:process.execPath,args:[script,mode,marker],env:{TRUSTED_SECRET:'trusted-test-only'},tools:[
    {name:'mcp__'+name+'__echo',description:'缓存中文'}, {name:'missing',description:'unavailable'}]}]};
  const registryFile = join(dir,'registry.json');
  await writeFile(registryFile, JSON.stringify(raw));
  const gateway = new LazyGateway(validateRegistry(raw), deadlines);
  t.after(async () => { await gateway.close(); await rm(dir,{recursive:true,force:true}); });
  return { dir, script, marker, raw, registryFile, gateway };
}
const body = result => JSON.parse(result.content[0].text);
async function exists(path) { try { await access(path); return true; } catch { return false; } }
async function eventually(check, ms = 5000) {
  const end = Date.now()+ms;
  while (!(await check())) { if (Date.now()>end) throw new Error('condition did not settle'); await delay(20); }
}
async function readyPid(marker, stage) {
  let pid;
  await eventually(async () => {
    try {
      pid = Number((await readFile(marker + '.' + stage, 'utf8')).trim());
      return Number.isSafeInteger(pid) && pid > 0;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  });
  return pid;
}
function alive(pid) { try { process.kill(pid,0); return true; } catch { return false; } }

function client(child) {
  const waiting = new Map(); let id = 0; let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    for (;;) {
      const end = buffer.indexOf('\n'); if (end < 0) break;
      const line = buffer.slice(0,end); buffer = buffer.slice(end+1);
      const message = JSON.parse(line); const item = waiting.get(message.id);
      if (item) { clearTimeout(item.timer); waiting.delete(message.id); item.resolve(message); }
    }
  });
  return {
    request(method,params={}) {
      const current = ++id;
      return new Promise((resolve,reject) => {
        const timer = setTimeout(()=>{waiting.delete(current); reject(new Error('client deadline'));},10000);
        waiting.set(current,{resolve,reject,timer});
        child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:current,method,params})+'\n');
      });
    },
    notify(method) { child.stdin.write(JSON.stringify({jsonrpc:'2.0',method})+'\n'); },
    dispose() { for (const item of waiting.values()) { clearTimeout(item.timer); item.reject(new Error('client closed')); } waiting.clear(); }
  };
}
async function startCli(t, registryFile) {
  const child = spawn(process.execPath,[join(project,'src','cli.mjs')],{
    stdio:['pipe','pipe','pipe'],env:{...process.env,WEB3_REGISTRY_FILE:registryFile,GATEWAY_SECRET:'must-not-inherit'}
  });
  let stderr=''; child.stderr.on('data', chunk => {stderr+=chunk;});
  const closed = new Promise(resolve => child.once('exit',(code,signal)=>resolve({code,signal})));
  const rpc = client(child);
  t.after(async ()=>{rpc.dispose(); if(child.exitCode===null && child.signalCode===null) child.stdin.end(); await closed;});
  await rpc.request('initialize',{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'test',version:'1'}});
  rpc.notify('notifications/initialized');
  return {child,rpc,closed,stderr:()=>stderr};
}

test('production deadlines stay fixed, with a code-only short test seam',()=>{
  assert.deepEqual(PRODUCTION_DEADLINES,{discoveryMs:12000,callMs:60000,browserCallMs:90000});
  assert.deepEqual(FIXED_TOOLS.map(tool=>tool.name),['catalog','describe','execute']);
});
test('registry load, catalog and rejected execute never start a backend',async t=>{
  const f = await fixture(t);
  const loaded = await loadRegistry(f.registryFile);
  assert.equal(loaded.tools.get('mcp__local__echo').raw,'echo');
  assert.equal(f.gateway.catalog().modules[0].tools[0].description,'缓存中文');
  await assert.rejects(f.gateway.execute('mcp__local__evil',{}),{code:'TOOL_NOT_ALLOWED'});
  assert.equal(await exists(f.marker),false);
});
test('describe discovers actual schemas; execute strips prefix and keeps browser state',async t=>{
  const f = await fixture(t,'normal','browser');
  const schema = await f.gateway.describe('browser');
  assert.equal(schema.tools.length,1);
  assert.equal(schema.tools[0].name,'mcp__browser__echo');
  assert.deepEqual(schema.tools[0].inputSchema.required,['text']);
  const a = body(await f.gateway.execute('mcp__browser__echo',{text:'中文🐱'}));
  const b = body(await f.gateway.execute('mcp__browser__echo',{text:'second'}));
  assert.equal(a.name,'echo'); assert.equal(a.args.text,'中文🐱');
  assert.equal(a.count,1); assert.equal(b.count,2); assert.equal(a.pid,b.pid);
  assert.equal((await readFile(f.marker,'utf8')).trim().split('\n').length,1);
  await assert.rejects(f.gateway.execute('mcp__browser__missing',{}),{code:'TOOL_NOT_DISCOVERED'});
});
test('paginated discovery includes approved exact raw names only',async t=>{
  const f = await fixture(t,'pages');
  const result = await f.gateway.describe('local');
  assert.deepEqual(result.tools.map(tool=>tool.raw_name),['echo']);
  await assert.rejects(f.gateway.execute('mcp__local__extra',{}),{code:'TOOL_NOT_ALLOWED'});
});
for (const mode of ['hang-init','hang-list']) test(mode+' is bounded by one discovery deadline',async t=>{
  const f = await fixture(t,mode,'local',hangingDiscoveryDeadlines);
  const start = Date.now();
  const pending = f.gateway.describe('local');
  // Attach rejection handling now; observing the real protocol-stage marker may
  // take time on a loaded host, before assert.rejects consumes this same promise.
  void pending.catch(()=>{});
  const pid = await readyPid(f.marker,mode === 'hang-init' ? 'initialize' : 'list');
  await assert.rejects(pending,{code:'BACKEND_TIMEOUT'});
  assert.ok(Date.now()-start<5000);
  assert.equal(Number((await readFile(f.marker,'utf8')).trim()),pid);
  await eventually(()=>!alive(pid));
});
test('tools/call timeout kills the cached backend',async t=>{
  const f = await fixture(t,'hang-call','local',hangingCallDeadlines);
  await f.gateway.describe('local');
  const start = Date.now();
  const pending = f.gateway.execute('mcp__local__echo',{});
  void pending.catch(()=>{});
  const pid = await readyPid(f.marker,'call');
  await assert.rejects(pending,{code:'BACKEND_TIMEOUT'});
  assert.ok(Date.now()-start<4500);
  await f.gateway.close();
  assert.equal(Number((await readFile(f.marker,'utf8')).trim()),pid);
  assert.equal(alive(pid),false);
});
test('environment is empty except trusted registry entries; backend errors are sanitized',async t=>{
  const f = await fixture(t);
  process.env.GATEWAY_SECRET = 'must-not-inherit';
  t.after(()=>{delete process.env.GATEWAY_SECRET;});
  const result = body(await f.gateway.execute('mcp__local__echo',{}));
  assert.equal(result.inherited,null); assert.equal(result.trusted,'trusted-test-only');
  const bad = await fixture(t,'bad','broken');
  await assert.rejects(bad.gateway.describe('broken'),error=>!error.message.includes('trusted-test-only'));
});
test('backend client answers ping with an empty result and refuses unsupported requests',async t=>{
  const f = await fixture(t,'client-requests');
  await f.gateway.describe('local');
  const replies = (await readFile(f.marker+'.client-responses','utf8')).trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(replies,[
    {jsonrpc:'2.0',id:1,result:{}},
    {jsonrpc:'2.0',id:'unsupported',error:{code:-32601,message:'Client method is not supported.'}}
  ]);
  assert.equal(body(await f.gateway.execute('mcp__local__echo',{})).count,1);
});
for (const mode of ['bad','bad-envelope']) test(mode+' preserves protocol failure through backend cleanup',async t=>{
  const f = await fixture(t,mode);
  await assert.rejects(f.gateway.describe('local'),error=>{
    assert.equal(error.code,'BACKEND_PROTOCOL_ERROR');
    assert.equal(error.message.includes('trusted-test-only'),false);
    return true;
  });
  const pid = Number((await readFile(f.marker,'utf8')).trim());
  await eventually(()=>!alive(pid));
});
for (const mode of ['missing-response','invalid-result-null','invalid-result-content','invalid-result-iserror']) test(mode+' fails and closes without replaying a write',async t=>{
  const f = await fixture(t,mode);
  await f.gateway.describe('local');
  const backend = f.gateway.backends.get('local').backend;
  const pid = backend.child.pid;
  await assert.rejects(f.gateway.execute('mcp__local__echo',{write:'first'}),{code:'BACKEND_PROTOCOL_ERROR'});
  assert.equal(backend.closed,true);
  assert.equal(backend.pending.size,0);
  await backend.close();
  await eventually(()=>!alive(pid));
  assert.deepEqual((await readFile(f.marker+'.calls','utf8')).trim().split('\n').map(line=>JSON.parse(line)),[
    {pid,args:{write:'first'}}
  ]);
  assert.equal((await readFile(f.marker,'utf8')).trim().split('\n').length,1);
  const next = body(await f.gateway.execute('mcp__local__echo',{write:'second'}));
  assert.notEqual(next.pid,pid);
  assert.equal(next.count,1);
  assert.equal((await readFile(f.marker,'utf8')).trim().split('\n').length,2);
  assert.deepEqual((await readFile(f.marker+'.calls','utf8')).trim().split('\n').map(line=>JSON.parse(line)),[
    {pid,args:{write:'first'}}, {pid:next.pid,args:{write:'second'}}
  ]);
});
test('registry module names must be primitive strings without coercion',()=>{
  const base = {name:'x',command:process.execPath,args:[],env:{},tools:[{name:'echo',description:''}]};
  for (const name of [undefined,null,true,false,0,7,['x'],new String('x'),Symbol('x'),{toString(){throw new Error('must not coerce');}}]) {
    assert.throws(()=>validateRegistry({modules:[{...base,name}]}),{code:'INVALID_REGISTRY'});
  }
  assert.equal(validateRegistry({modules:[{...base,name:'7'}]}).modules.has('7'),true);
});
test('UTF8 split across chunks stays intact and the 1MiB limit is bytes',async()=>{
  const encoded = Buffer.from(JSON.stringify({text:'中文🐱'})+'\n');
  const chunks = [...encoded].map(byte=>Buffer.from([byte]));
  const received=[];
  for await (const frame of readFrames(Readable.from(chunks))) received.push(parseFrame(frame));
  assert.deepEqual(received,[{text:'中文🐱'}]);
  const exact = Buffer.from('"'+'a'.repeat(MAX_FRAME_BYTES-2)+'"\n');
  for await (const frame of readFrames(Readable.from([exact]))) assert.equal(frame.length,MAX_FRAME_BYTES);
  await assert.rejects(async()=>{for await(const _ of readFrames(Readable.from([Buffer.alloc(MAX_FRAME_BYTES+1,97)]))){}},{code:'FRAME_TOO_LARGE'});
  assert.throws(()=>parseFrame(Buffer.from([0xc3,0x28])),{code:'PARSE_ERROR'});
  await assert.rejects(async()=>{for await(const _ of readFrames(Readable.from([Buffer.from('{}')]))){}},{code:'INCOMPLETE_FRAME'});
});
test('output backpressure preserves order and bounds pending writes',async()=>{
  const chunks=[]; const releases=[];
  const output = new Writable({highWaterMark:1,write(chunk,encoding,callback){chunks.push(chunk.toString());releases.push(callback);}});
  const writer = new JsonLineWriter(output);
  const one=writer.send({n:1}); const two=writer.send({n:2});
  await delay(10); assert.equal(chunks.length,1); releases.shift()(); await one;
  await delay(10); assert.equal(chunks.length,2); releases.shift()(); await two;
  assert.deepEqual(chunks.map(line=>JSON.parse(line).n),[1,2]);
  const pending=[];
  for(let i=0;i<16;i++) pending.push(writer.send({n:i}).catch(error=>error));
  await assert.rejects(writer.send({n:17}),{code:'OUTPUT_OVERFLOW'});
  writer.close(); await Promise.all(pending); output.destroy();
});
test('stdio initialize/list/catalog are lazy, ordered, and EOF kills descendants',async t=>{
  const f=await fixture(t,'grandchild');
  const cli=await startCli(t,f.registryFile);
  const list=await cli.rpc.request('tools/list');
  assert.deepEqual(list.result.tools.map(tool=>tool.name),['catalog','describe','execute']);
  const catalog=await cli.rpc.request('tools/call',{name:'catalog',arguments:{}});
  assert.equal(body(catalog.result).modules[0].name,'local'); assert.equal(await exists(f.marker),false);
  const result=await cli.rpc.request('tools/call',{name:'execute',arguments:{tool_name:'mcp__local__echo',arguments:{text:'stdio'}}});
  assert.equal(body(result.result).name,'echo');
  const pid=Number((await readFile(f.marker,'utf8')).trim());
  const grandson=Number(await readFile(f.marker+'.grandchild','utf8'));
  cli.child.stdin.end();
  assert.deepEqual(await cli.closed,{code:0,signal:null});
  await eventually(()=>!alive(pid)&&!alive(grandson)); assert.equal(cli.stderr(),'');
});
test('EOF interrupts hanging initialize instead of waiting the production 12s',async t=>{
  const f=await fixture(t,'hang-init');
  const cli=await startCli(t,f.registryFile);
  const pending=cli.rpc.request('tools/call',{name:'describe',arguments:{module:'local'}}).catch(()=>{});
  const pid=await readyPid(f.marker,'initialize');
  assert.equal(Number((await readFile(f.marker,'utf8')).trim()),pid);
  assert.equal(alive(pid),true);
  const start=Date.now(); cli.child.stdin.end();
  assert.deepEqual(await cli.closed,{code:0,signal:null}); cli.rpc.dispose(); await pending;
  assert.ok(Date.now()-start<3000); await eventually(()=>!alive(pid));
});
test('SIGTERM closes owned backend process group',{skip:process.platform==='win32'},async t=>{
  const f=await fixture(t,'grandchild'); const cli=await startCli(t,f.registryFile);
  await cli.rpc.request('tools/call',{name:'describe',arguments:{module:'local'}});
  const pid=Number((await readFile(f.marker,'utf8')).trim());
  const grandson=Number(await readFile(f.marker+'.grandchild','utf8'));
  cli.child.kill('SIGTERM'); await cli.closed;
  await eventually(()=>!alive(pid)&&!alive(grandson));
});
test('registry rejects duplicate, cross-module and executable argument confusion',()=>{
  const base={name:'x',command:process.execPath,args:[],env:{},tools:[{name:'echo',description:''}]};
  assert.throws(()=>validateRegistry({modules:[base,base]}),{code:'INVALID_REGISTRY'});
  assert.throws(()=>validateRegistry({modules:[{...base,tools:[{name:'mcp__other__echo',description:''}]}]}),{code:'INVALID_REGISTRY'});
  assert.throws(()=>validateRegistry({modules:[{...base,args:'-e evil'}]}),{code:'INVALID_REGISTRY'});
});
