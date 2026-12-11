import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import {mkdtemp,rm,readFile,writeFile,mkdir,stat,chmod} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {catalog} from '../../lib/catalog.mjs';
import {DEFINITIONS,DEFAULT_MODULE_IDS,ONLINE_TOOL_NAMES,RPC_IDS,CHAIN_RPC,CHAIN_RPC_IDS} from '../../lib/module-definitions.mjs';
import {validateConfig} from '../../lib/config.mjs';
import {buildRegistry,buildGatewayConfig,configure,validateGeneratedRegistry,REPO_ROOT,GATEWAY_NAME} from '../../lib/registry.mjs';
import {doctor} from '../../lib/doctor.mjs';
import {absolute,chainEndpoint} from '../../lib/validation.mjs';
import {addonSummary} from '../../lib/addon-summary.mjs';
import {generateToolManifest,generateConfigSchema,generateRegistrySchema} from '../../lib/generated-artifacts.mjs';
import {renderArtifacts} from './capture-descriptors.mjs';
import {pathToFileURL} from 'node:url';
import {main} from '../../bin/artex-web3.mjs';
const linux={platform:'linux',execPath:'/usr/bin/node'};
const expectedToolCount=()=>DEFINITIONS.reduce((n,m)=>n+m.rawTools.length,0);
const expectedDefaultToolCount=()=>DEFINITIONS.filter(m=>m.defaultEnabled).reduce((n,m)=>n+m.rawTools.length,0);
const chainRpcFixture=()=>Object.fromEntries(CHAIN_RPC_IDS.map(id=>[id,{endpoint:'https://rpc.operator-host.com/'}]));
async function temporary(t){const dir=await mkdtemp(path.join(os.tmpdir(),'artex-config-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
function memory(){const values={out:'',err:''};return {values,io:{stdout:{write:v=>{values.out+=v;}},stderr:{write:v=>{values.err+=v;}}}};}
test('catalog inventory follows fixed definitions and unique logical tool names',()=>{
 const c=catalog();assert.equal(c.moduleCount,DEFINITIONS.length);assert.equal(c.toolCount,expectedToolCount());assert.equal(c.defaultModuleCount,DEFAULT_MODULE_IDS.length);
 assert.deepEqual(c.modules.filter(m=>m.defaultEnabled).map(m=>m.id),DEFAULT_MODULE_IDS);
 assert.equal(new Set(c.modules.flatMap(m=>m.tools.map(t=>t.fullName))).size,expectedToolCount());
 assert.deepEqual(c.modules.find(m=>m.id==='web3_browser').tools.map(t=>t.raw),ONLINE_TOOL_NAMES);
 assert.equal(ONLINE_TOOL_NAMES.length,25);assert.match(c.advisoryScope,/do not uniformly enforce/);
 for(const m of c.modules){assert.ok(m.dependencies.length);assert.ok(m.implementedLimits.length);for(const t of m.tools){assert.equal(t.moduleId,m.id);assert.ok(t.description);if(m.id==='web3_browser'){assert.equal(t.inputSchema,undefined);assert.match(t.schemaSource,/not vendored/);}else assert.equal(t.inputSchema.type,'object');}}
});
test('catalog schemas match backend-generated contract snapshot',async()=>{
 const captured=JSON.parse(await readFile(path.join(REPO_ROOT,'modules/tool-contracts.json'),'utf8'));
 for(const m of catalog().modules.filter(m=>m.id!=='web3_browser')){const def=DEFINITIONS.find(d=>d.id===m.id);const same=def.metadataEntry?await import(pathToFileURL(path.join(REPO_ROOT,def.metadataEntry)).href):captured.modules.find(x=>'modules/'+x.directory+'/'+x.entry===m.entry);assert.ok(same,m.id);for(const t of m.tools){const descriptor=same.tools.find(x=>x.name===t.raw);assert.ok(descriptor,t.raw);assert.deepEqual(t.inputSchema,descriptor.inputSchema);assert.equal(t.description,descriptor.description);}}
});
test('default config activates only declared pure builtin offline modules',()=>{
 const c=validateConfig({version:1});assert.equal(c.nodeAbsolute,process.execPath);
 assert.deepEqual(Object.keys(c.modules).filter(id=>c.modules[id]),DEFAULT_MODULE_IDS);
 const registry=buildRegistry({version:1},path.join(os.tmpdir(),'never-written'));
 assert.equal(registry.modules.length,DEFAULT_MODULE_IDS.length);assert.ok(registry.modules.every(m=>Object.keys(m.env).length===0));
 validateGeneratedRegistry(registry);
});
test('unknown fields, object impostors and arbitrary commands/env fail closed',()=>{
 for(const value of [null,[],true,'x',{version:1,command:'/bin/sh'},{version:1,args:['-c','x']},{version:1,env:{PATH:'/tmp'}},{version:1,env:{NODE_OPTIONS:'x'}},{version:1,modules:{unknown:true}},{version:1,modules:[]},{version:1,modules:{web3_offline:1}},{version:1,nodeAbsolute:'/bin/sh'},JSON.parse('{"version":1,"__proto__":{}}'),{version:1,rpc:{web3_ethereum:{endpoint:'https://rpc.example/',extra:1}}},{version:1,onlineBrowser:{mcpCli:'/x/cli.js',executablePath:'/x/chrome',browsersPath:'/x/b',workDir:'/x/w',args:[]}}])assert.throws(()=>validateConfig(value,linux));
});
test('paths are fully qualified absolute and reject control characters',()=>{
 for(const v of ['node','./node','../node','/bin/node\n','C:node'])assert.throws(()=>absolute(v,'path','win32'));
 assert.equal(absolute('C:\\trusted\\node.exe','path','win32'),'C:\\trusted\\node.exe');
 assert.throws(()=>validateConfig({version:1,toolchainRoot:'relative'},linux));
});
test('RPC requires each explicitly enabled HTTPS endpoint and never accepts endpoint model overrides',()=>{
 assert.throws(()=>validateConfig({version:1,modules:{web3_ethereum:true}},linux));
 for(const endpoint of ['http://rpc.example/','https://127.0.0.1/','https://[::1]/','https://rpc.local/','https://rpc.internal/','https://user:pass@rpc.example/','https://rpc.example:8443/','https://rpc.example/#x'])assert.throws(()=>validateConfig({version:1,rpc:{web3_ethereum:{endpoint}}},linux));
 const config={version:1,modules:Object.fromEntries(RPC_IDS.map(id=>[id,true])),rpc:Object.fromEntries(RPC_IDS.map(id=>[id,{endpoint:'https://rpc.example.invalid/'}]))};
 const c=validateConfig(config,linux);assert.equal(c.modules.web3_discovery,false);
 const r=buildRegistry(config,'unused',linux);for(const m of r.modules.filter(m=>RPC_IDS.includes(m.name))){assert.deepEqual(m.env,{WEB3_RPC_URL:'https://rpc.example.invalid/'});assert.equal(m.tools.length,6);assert.ok(m.tools.every(t=>!t.inputSchema));}
});
test('full opt-in configuration builds exact fixed entries and known per-module environment',()=>{
 const all={version:1,nodeAbsolute:'/usr/bin/node',modules:Object.fromEntries(DEFINITIONS.map(m=>[m.id,true])),toolchainRoot:'/trusted/root',web3BrowserRoot:'/trusted/offline',chainRpc:chainRpcFixture(),rpc:Object.fromEntries(RPC_IDS.map(id=>[id,{endpoint:'https://rpc.example.invalid/'}])),onlineBrowser:{mcpCli:'/trusted/mcp/cli.js',executablePath:'/trusted/chrome',browsersPath:'/trusted/browsers',workDir:'/trusted/work',proxy:'http://127.0.0.1:8080'}};
 const config=validateConfig(all,linux),r=buildRegistry(config,'unused',linux);assert.equal(r.modules.length,DEFINITIONS.length);assert.equal(r.modules.reduce((n,m)=>n+m.tools.length,0),expectedToolCount());
 const f=r.modules.find(m=>m.name==='web3_foundry');assert.equal(f.env.FOUNDRY_FORGE,path.join('/trusted/root','toolchains/foundry-v1.10.1/forge'));assert.equal(f.env.FOUNDRY_BWRAP,'/usr/bin/bwrap');
 assert.equal(r.modules.find(m=>m.name==='web3_browser').tools.length,25);
 assert.throws(()=>validateConfig({version:1,modules:{web3_medusa:true}},linux));
 assert.throws(()=>validateConfig({version:1,modules:{web3_browser_offline:true}},linux));
 assert.throws(()=>validateConfig({version:1,modules:{web3_browser:true}},linux));
});
test('configure creates private registry/artifact leaf and refuses every existing output or force before writes',async t=>{
 const root=await temporary(t),out=path.join(root,'out');const result=await configure({version:1},out);
 assert.equal(result.moduleCount,DEFAULT_MODULE_IDS.length);assert.equal(result.toolCount,expectedDefaultToolCount());assert.equal(result.startedBackends,0);assert.equal(result.networkRequests,0);
 const file=path.join(out,'registry.json'),before=await readFile(file,'utf8');assert.equal(JSON.parse(before).modules.length,DEFAULT_MODULE_IDS.length);
 for(const id of DEFAULT_MODULE_IDS)assert.ok((await stat(path.join(out,'artifacts',id))).isDirectory());
 if(process.platform!=='win32'){assert.equal((await stat(file)).mode&0o777,0o600);for(const d of [out,path.join(out,'artifacts')])assert.equal((await stat(d)).mode&0o777,0o700);}
 await assert.rejects(configure({version:1},out),e=>e.code==='OUTPUT_EXISTS');assert.equal(await readFile(file,'utf8'),before);
 await assert.rejects(configure({version:1},path.join(root,'force'),{force:true}),e=>e.code==='FORCE_UNSUPPORTED');
 await assert.rejects(stat(path.join(root,'force')),e=>e.code==='ENOENT');
 const empty=path.join(root,'existing-empty');await mkdir(empty);await assert.rejects(configure({version:1},empty),e=>e.code==='OUTPUT_EXISTS');
});
test('doctor performs stat checks only and redacts endpoint/environment values',async t=>{
 const root=await temporary(t),out=path.join(root,'out');await configure({version:1},out);
 const report=await doctor(path.join(out,'registry.json'));assert.equal(report.ok,true,JSON.stringify(report.checks.filter(c=>c.status==='fail')));assert.equal(report.mode,'stat-only');assert.equal(report.spawnedProcesses,0);assert.equal(report.networkRequests,0);
 const r=buildRegistry({version:1,modules:{web3_ethereum:true},rpc:{web3_ethereum:{endpoint:'https://rpc.example.invalid/private-key?token=keep-secret'}}},out);
 const file=path.join(root,'registry.json');await writeFile(file,JSON.stringify(r),{mode:0o600});await chmod(file,0o600);
 const secretReport=await doctor(file);assert.equal(JSON.stringify(secretReport).includes('keep-secret'),false);assert.equal(JSON.stringify(secretReport).includes('private-key'),false);assert.equal(secretReport.spawnedProcesses,0);
});
test('doctor explicitly validates readonly root-owned executor group without relaxing private default',{skip:process.platform==='win32'},async t=>{
 const root=await temporary(t),out=path.join(root,'out');await configure({version:1},out);const file=path.join(out,'registry.json');
 const check=async change=>{const lstatFn=async p=>{if(p===file)return {isFile:()=>true,isDirectory:()=>false,isSymbolicLink:()=>false,uid:0,gid:10001,mode:0o100640,...change?.file};return {isFile:()=>false,isDirectory:()=>true,isSymbolicLink:()=>false,uid:0,gid:0,mode:0o40755,...change?.parent};};return doctor(file,{platform:'linux',sharedExecutorGid:10001,lstatFn});};
 assert.equal((await check()).checks.find(x=>x.check==='private-registry').detail.includes('Explicit root-owned'),true);
 for(const bad of [{file:{uid:10001}},{file:{gid:1}},{file:{mode:0o100660}},{file:{isSymbolicLink:()=>true}},{parent:{mode:0o40775}},{parent:{uid:10001}},{parent:{isSymbolicLink:()=>true}}])assert.equal((await check(bad)).checks.find(x=>x.check==='private-registry').detail.includes('Explicit root-owned'),false);
 await assert.rejects(doctor(file,{sharedExecutorGid:0}));await assert.rejects(doctor(file,{sharedExecutorGid:'10001'}));
});
test('doctor rejects injected registry commands/args/env/tools rather than executing them',async t=>{
 const root=await temporary(t);for(const edit of [r=>{r.modules[0].command='/bin/sh'},r=>{r.modules[0].args.push('--eval','bad')},r=>{r.modules[0].env.NODE_OPTIONS='bad'},r=>{r.modules[0].tools.push({name:'arbitrary',description:'bad'})}]){const r=buildRegistry({version:1},root);edit(r);const file=path.join(root,'bad.json');await writeFile(file,JSON.stringify(r));await assert.rejects(doctor(file),e=>e.code==='INVALID_REGISTRY');}
});
test('CLI has strict verbs/options, never echoes rejected config secrets and catalog requires no backend spawn',async t=>{
 const io=memory();assert.equal(await main(['catalog'],io.io),0);assert.equal(JSON.parse(io.values.out).toolCount,expectedToolCount());
 for(const args of [['shell'],['catalog','--config','x'],['configure','--config','a','--config','b'],['doctor'],['configure','--force']]){const m=memory();assert.equal(await main(args,m.io),1);}
 const root=await temporary(t),file=path.join(root,'bad.json');await writeFile(file,JSON.stringify({version:1,env:{API_KEY:'do-not-print'}}));const m=memory();assert.equal(await main(['configure','--config',file,'--out',path.join(root,'out')],m.io),1);assert.equal((m.values.out+m.values.err).includes('do-not-print'),false);
 const child=spawnSync(process.execPath,[path.join(REPO_ROOT,'bin/artex-web3.mjs'),'catalog'],{env:{},encoding:'utf8',shell:false});assert.equal(child.status,0);assert.equal(JSON.parse(child.stdout).moduleCount,DEFINITIONS.length);
});


test('generated artifacts reproduce from recorded legacy and harmless new metadata',async()=>{
 const manifest=JSON.parse(await readFile(path.join(REPO_ROOT,'config/tool-manifest.json'),'utf8'));
 assert.deepEqual(await generateToolManifest(),manifest);
 assert.deepEqual(generateConfigSchema(),JSON.parse(await readFile(path.join(REPO_ROOT,'schemas/config.schema.json'),'utf8')));
 assert.deepEqual(generateRegistrySchema(),JSON.parse(await readFile(path.join(REPO_ROOT,'schemas/registry.schema.json'),'utf8')));
 assert.equal((await renderArtifacts({check:true})).networkRequests,0);
});
test('version 1 remains compatible, version 2 optional, old registries still validate',()=>{
 for(const version of [1,2]){const c=validateConfig({version});assert.equal(c.version,version);assert.deepEqual(Object.keys(c.modules).filter(id=>c.modules[id]),DEFAULT_MODULE_IDS);}
 for(const version of [0,3,'2'])assert.throws(()=>validateConfig({version}));
 const legacy=buildRegistry({version:1},'unused');legacy.modules=legacy.modules.filter(m=>!DEFINITIONS.find(d=>d.id===m.name).metadataEntry);validateGeneratedRegistry(legacy);
 for(const id of ['web3_solana','web3_tron','web3_cosmos','web3_node_review'])assert.ok(DEFAULT_MODULE_IDS.includes(id));
});
test('chain RPC configuration restricts endpoints and isolates fixed instance args env and tools',()=>{
 for(const id of CHAIN_RPC_IDS)assert.throws(()=>validateConfig({version:2,modules:{[id]:true}}));
 for(const v of ['http://rpc.operator-host.com/','https://127.0.0.1/','https://[::1]/','https://rpc.local/','https://rpc.invalid/','https://user:pass@rpc.operator-host.com/','https://rpc.operator-host.com/api','https://rpc.operator-host.com/?apiKey=secret','https://rpc.operator-host.com/#x','https://rpc.operator-host.com:0/','https://rpc.operator-host.com/../','https://rpc.operator-host.com/?','https://rpc.corp/','https://rpc.arpa/','https://例子.com/','https://rpc.operator-host.com:000443/'])assert.throws(()=>chainEndpoint(v));
 for(const v of ['https://rpc.operator-host.com/','https://rpc.operator-host.com:8443/'])assert.equal(chainEndpoint(v),v);
 const r=buildRegistry({version:2,modules:Object.fromEntries(CHAIN_RPC_IDS.map(id=>[id,true])),chainRpc:chainRpcFixture()},'unused');validateGeneratedRegistry(r);
 for(const id of CHAIN_RPC_IDS){const m=r.modules.find(m=>m.name===id),d=CHAIN_RPC[id];assert.deepEqual(m.args,[path.join(REPO_ROOT,'modules/web3-chain-rpc/server.mjs'),'--chain='+d.chain]);assert.deepEqual(m.env,{[d.envKey]:'https://rpc.operator-host.com/'});assert.deepEqual(m.tools.map(t=>t.name),[d.rawTool]);
  for(const mutate of [x=>{x.args[1]='--chain=other'},x=>{x.env.WEB3_RPC_URL='https://rpc.operator-host.com/'},x=>{x.tools[0].name='arbitrary_rpc'}]){const invalid=structuredClone(r);mutate(invalid.modules.find(m=>m.name===id));assert.throws(()=>validateGeneratedRegistry(invalid));}}
 assert.throws(()=>validateConfig({version:2,chainRpc:{web3_solana_rpc:{endpoint:'https://rpc.operator-host.com/',headers:{}}}}));
});
test('configure outputs visible registry argv and empty host environment without overwriting either file',async t=>{
 const root=await temporary(t),out=path.join(root,'new-out');const result=await configure({version:2},out);
 const raw=await readFile(result.gatewayConfigFile,'utf8'),gateway=JSON.parse(raw);
 assert.equal(gateway.name,GATEWAY_NAME);assert.deepEqual(gateway.env,{});assert.deepEqual(gateway.args,['--max-old-space-size=256',path.join(REPO_ROOT,'gateway/src/cli.mjs'),'--registry',result.registryFile]);assert.equal(result.setup.automaticApply,false);
 assert.deepEqual(buildGatewayConfig({version:2},result.registryFile),gateway);
 await assert.rejects(configure({version:2},out),e=>e.code==='OUTPUT_EXISTS');assert.equal(await readFile(result.gatewayConfigFile,'utf8'),raw);
 if(process.platform!=='win32')assert.equal((await stat(result.gatewayConfigFile)).mode&0o777,0o600);
});
test('doctor covers every native dependency with stat reads and rejects missing actual paths',async t=>{
 const root=await temporary(t),out=path.join(root,'out');await configure({version:1},out);
 const bad=buildRegistry({version:1},out,{repoRoot:path.join(root,'missing')});const badFile=path.join(root,'missing-registry.json');await writeFile(badFile,JSON.stringify(bad),{mode:0o600});
 const missing=await doctor(badFile,{repoRoot:path.join(root,'missing')});assert.equal(missing.ok,false);assert.ok(missing.checks.some(c=>c.check==='backend-entry'&&c.status==='fail'));assert.equal(missing.spawnedProcesses,0);
 const c={version:2,toolchainRoot:path.join(root,'toolchain'),web3BrowserRoot:path.join(root,'browser'),env:{FOUNDRY_BWRAP:path.join(root,'system/bwrap'),FOUNDRY_PRLIMIT:path.join(root,'system/prlimit')},modules:Object.fromEntries(['web3_solidity','web3_project_solidity','web3_medusa','web3_foundry','web3_browser_offline'].map(id=>[id,true]))};
 const r=buildRegistry(c,out),file=path.join(root,'all-native.json');await writeFile(file,JSON.stringify(r),{mode:0o600});const paths=[];
 const report=await doctor(file,{statFn:async file=>{paths.push(file);return {isFile:()=>true,isDirectory:()=>true,mode:0o100700};}});
 for(const relative of ['slither-0.11.6/bin/python','slither-0.11.6/bin/python3','solc-0.8.30/solc','medusa-v1.5.1/medusa','foundry-v1.10.1/forge'])assert.ok(paths.includes(path.join(root,'toolchain/toolchains',relative)),relative);
 for(const binary of ['bwrap','prlimit','taskset','flock','node'])assert.ok(paths.includes('/usr/bin/'+binary),binary);
 assert.ok(report.checks.some(c=>c.check==='harmless-metadata-entry'));assert.ok(report.checks.some(c=>c.check==='literal-module-dependencies'));assert.equal(report.spawnedProcesses,0);assert.equal(report.networkRequests,0);
});
test('addon diagnostics reject version drift and path escape without spawning',async()=>{
 const original=JSON.parse(await readFile(path.join(REPO_ROOT,'manifest.json'),'utf8')),pkg=JSON.parse(await readFile(path.join(REPO_ROOT,'package.json'),'utf8'));
 const manifest=structuredClone(original);manifest.version='999.0.0';manifest.entrypoints.gateway='../private/secret';const accessed=[];
 const report=await addonSummary({readJsonFn:async file=>path.basename(file)==='package.json'?pkg:manifest,statFn:async file=>{accessed.push(file);return {isFile:()=>true};}});
 assert.equal(report.compatibility.status,'fail');assert.ok(report.checks.some(c=>c.check==='addon-package-identity'&&c.status==='fail'));assert.ok(report.checks.some(c=>c.check==='declared-entrypoints'&&c.status==='fail'));assert.ok(accessed.every(p=>!p.includes('private')));assert.equal(report.compatibility.configuredNodeVersion,'unverified');
});
