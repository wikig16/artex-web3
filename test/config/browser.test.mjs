import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {launchPlan,FIXED_FLAGS,PIN,browserConfigFromEnv,preflight,launchOnline} from '../../modules/web3-browser/launch.mjs';
const config={mcpCli:'/trusted/mcp/cli.js',executablePath:'/trusted/chrome',browsersPath:'/trusted/browsers',workDir:'/trusted/private'};
test('online browser pins exact package and fixed sandbox/isolation options',()=>{
 assert.deepEqual(PIN,{name:'@playwright/mcp',version:'0.0.83'});
 const p=launchPlan(config,'/private/session','/usr/bin/node');assert.equal(p.command,'/usr/bin/node');assert.equal(p.args[1],config.mcpCli);
 for(const flag of ['--headless','--sandbox','--isolated','--no-webmcp','--block-service-workers'])assert.ok(p.args.includes(flag));
 for(const bad of ['--no-sandbox','--config','--extension','--cdp-endpoint','--caps'])assert.equal(p.args.includes(bad),false);
 assert.equal(p.options.shell,false);assert.equal(p.options.detached,false);assert.equal(p.args.includes('--proxy-server'),false);
 assert.equal(p.args[p.args.indexOf('--output-max-size')+1],'52428800');
});
test('clean environment is reconstructed, never inherits secrets, node injection, PATH or proxy',()=>{
 const p=launchPlan(config,'/private/session');
 for(const key of ['PATH','NODE_OPTIONS','NODE_PATH','OPENAI_API_KEY','ARTEX_MGMT_TOKEN','WEB3_REGISTRY_FILE','HTTP_PROXY','HTTPS_PROXY'])assert.equal(Object.hasOwn(p.options.env,key),false);
 assert.equal(p.options.env.PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD,'1');
 const proxied=launchPlan({...config,proxy:'http://127.0.0.1:8080'},'/private/session');assert.equal(proxied.options.env.HTTPS_PROXY,'http://127.0.0.1:8080');assert.equal(proxied.args[proxied.args.indexOf('--proxy-server')+1],'http://127.0.0.1:8080');
});
test('wrapper accepts only known configured paths, no argument override or inherited env contract',()=>{
 const win=process.platform==='win32',prefix=win?'C:\\trusted':'/trusted';
 const c=browserConfigFromEnv({WEB3_BROWSER_MCP_CLI:path.join(prefix,'mcp','cli.js'),WEB3_BROWSER_EXECUTABLE_PATH:path.join(prefix,'chrome'),WEB3_BROWSER_BROWSERS_PATH:path.join(prefix,'browsers'),WEB3_BROWSER_WORK_DIR:path.join(prefix,'work'),NODE_OPTIONS:'--eval bad',OPENAI_API_KEY:'secret'});
 assert.equal(Object.hasOwn(c,'NODE_OPTIONS'),false);assert.equal(Object.hasOwn(c,'OPENAI_API_KEY'),false);
 assert.throws(()=>browserConfigFromEnv({}));
});
test('native browser preflight refuses Windows, root and WSL without spawning anything',async()=>{
 await assert.rejects(preflight(config,{platform:'win32',uid:1000}),e=>e.code==='LINUX_REQUIRED');
 await assert.rejects(preflight(config,{platform:'linux',uid:0}),e=>e.code==='UNPRIVILEGED_REQUIRED');
 await assert.rejects(preflight(config,{platform:'linux',uid:1000,releaseReader:async()=> '6.0-microsoft-standard-WSL2'}),e=>e.code==='LINUX_REQUIRED');
});
function mockChild(){const child=new EventEmitter();Object.assign(child,{pid:123,exitCode:null,signalCode:null,stdin:new PassThrough(),stdout:new PassThrough()});child.kill=()=>true;return child;}
async function fixture(t){const workDir=await mkdtemp(path.join(os.tmpdir(),'artex-browser-mock-'));t.after(()=>rm(workDir,{recursive:true,force:true}));return {workDir};}
test('mock backend exit forwards protocol, propagates exit status, removes session and never signals after exit',async t=>{
 const {workDir}=await fixture(t),child=mockChild(),host=new EventEmitter(),input=new PassThrough(),output=new PassThrough(),signals=[];let data='',observed;
 output.on('data',b=>{data+=b});
 const done=launchOnline({...config,workDir},{skipPreflight:true,input,output,host,spawnFn:(command,args,options)=>{observed={command,args,options};setImmediate(()=>{child.stdout.write('protocol\n');child.exitCode=7;child.emit('exit',7,null);host.emit('SIGTERM');child.emit('close',7,null);host.emit('exit');});return child;},signalChild:(_c,s)=>signals.push(s)});
 const r=await done;assert.equal(r.code,7);assert.equal(r.cleanup,true);assert.equal(data,'protocol\n');assert.deepEqual(signals,[]);assert.equal(observed.options.detached,false);assert.deepEqual(await readdir(workDir),[]);assert.equal(host.listenerCount('SIGTERM'),0);
});
test('mock signal only targets live owned child and no later reused PID/group',async t=>{
 const {workDir}=await fixture(t),child=mockChild(),host=new EventEmitter(),signals=[];
 const r=await launchOnline({...config,workDir},{skipPreflight:true,input:new PassThrough(),output:new PassThrough(),host,spawnFn:()=>{setImmediate(()=>{host.emit('SIGINT');child.signalCode='SIGTERM';child.emit('exit',null,'SIGTERM');host.emit('exit');child.emit('close',null,'SIGTERM');});return child;},signalChild:(c,s)=>{assert.equal(c,child);signals.push(s)}});
 assert.deepEqual(signals,['SIGTERM']);assert.equal(r.code,130);assert.equal(r.cleanup,true);host.emit('SIGTERM');host.emit('exit');assert.deepEqual(signals,['SIGTERM']);
});
