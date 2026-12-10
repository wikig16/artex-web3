import path from 'node:path';
import {mkdir,lstat,chmod,open,unlink,rmdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {catalog} from './catalog.mjs';
import {validateConfig,foundryEnvironment} from './config.mjs';
import {FOUNDRY_ENV_KEYS, ONLINE_ENV_KEYS, RPC_IDS} from './module-definitions.mjs';
import {absolute,endpoint,fail,keys,nodeAbsolute,object,proxyUrl,string} from './validation.mjs';
export const REPO_ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const ADVISORY='Advisory metadata only. Current hosts do not uniformly enforce authorization scope, URL/chain policy or resource limits.';
export function moduleEnv(id,config){
  if(RPC_IDS.includes(id))return {WEB3_RPC_URL:config.rpc[id].endpoint};
  if(['web3_solidity','web3_project_solidity','web3_medusa'].includes(id))return {WEB3_ROOT:config.toolchainRoot};
  if(id==='web3_foundry')return foundryEnvironment(config);
  if(id==='web3_browser_offline')return {WEB3_BROWSER_ROOT:config.web3BrowserRoot};
  if(id==='web3_browser'){
    const b=config.onlineBrowser;
    return {WEB3_BROWSER_MCP_CLI:b.mcpCli,WEB3_BROWSER_EXECUTABLE_PATH:b.executablePath,WEB3_BROWSER_BROWSERS_PATH:b.browsersPath,WEB3_BROWSER_WORK_DIR:b.workDir,...(b.proxy?{WEB3_BROWSER_PROXY:b.proxy}:{})};
  }
  return {};
}
export function buildRegistry(input,outDir,{repoRoot=REPO_ROOT,...options}={}){
  const config=validateConfig(input,options), artifactsDir=path.join(path.resolve(outDir),'artifacts');
  return {version:1,kind:'artex-web3-registry',metadata:{artifactsDir,advisoryScope:ADVISORY},modules:catalog().modules.filter(m=>config.modules[m.id]).map(m=>({
    name:m.id,command:config.nodeAbsolute,args:[path.resolve(repoRoot,m.entry)],env:moduleEnv(m.id,config),
    tools:m.tools.map(t=>({name:t.raw,description:t.description})),
    metadata:{entry:m.entry,effect:m.effect,platform:m.platform,dependencies:m.dependencies,implementedLimits:m.implementedLimits,advisoryScope:ADVISORY}
  }))};
}
function exactKeys(value,allowed,label){keys(value,allowed,label);if(Object.keys(value).length!==allowed.length)fail('INVALID_REGISTRY',label+' has missing fields.');}
export function validateGeneratedRegistry(value,{repoRoot=REPO_ROOT,platform=process.platform}={}){
  try{
    exactKeys(value,['version','kind','metadata','modules'],'registry');
    if(value.version!==1||value.kind!=='artex-web3-registry'||!Array.isArray(value.modules)||value.modules.length>20)fail();
    exactKeys(value.metadata,['artifactsDir','advisoryScope'],'registry metadata');
    absolute(value.metadata.artifactsDir,'artifactsDir',platform);
    if(value.metadata.advisoryScope!==ADVISORY)fail();
    const definitions=catalog().modules,seen=new Set();
    for(const entry of value.modules){
      exactKeys(entry,['name','command','args','env','tools','metadata'],'registry module');
      const def=definitions.find(m=>m.id===entry.name);if(!def||seen.has(entry.name))fail();seen.add(entry.name);
      nodeAbsolute(entry.command,platform);
      if(!Array.isArray(entry.args)||entry.args.length!==1||entry.args[0]!==path.resolve(repoRoot,def.entry))fail();
      const envKeys=RPC_IDS.includes(entry.name)?['WEB3_RPC_URL']:['web3_solidity','web3_project_solidity','web3_medusa'].includes(entry.name)?['WEB3_ROOT']:entry.name==='web3_foundry'?FOUNDRY_ENV_KEYS:entry.name==='web3_browser_offline'?['WEB3_BROWSER_ROOT']:entry.name==='web3_browser'?ONLINE_ENV_KEYS:[];
      keys(entry.env,envKeys,'registry environment');
      for(const required of envKeys.filter(k=>k!=='WEB3_BROWSER_PROXY'))if(!Object.hasOwn(entry.env,required))fail();
      for(const [key,v]of Object.entries(entry.env)){if(key==='WEB3_RPC_URL')endpoint(v);else if(key==='WEB3_BROWSER_PROXY')proxyUrl(v);else absolute(v,'registry environment path',platform);}
      if(!Array.isArray(entry.tools)||entry.tools.length!==def.tools.length)fail();
      const raw=new Set();
      for(const tool of entry.tools){exactKeys(tool,['name','description'],'registry tool');if(!def.tools.some(t=>t.raw===tool.name)||raw.has(tool.name)||!string(tool.description)||tool.description.length>16384)fail();raw.add(tool.name);}
      exactKeys(entry.metadata,['entry','effect','platform','dependencies','implementedLimits','advisoryScope'],'module metadata');
      if(entry.metadata.entry!==def.entry||entry.metadata.effect!==def.effect||entry.metadata.platform!==def.platform||entry.metadata.advisoryScope!==ADVISORY)fail();
      for(const key of ['dependencies','implementedLimits'])if(!Array.isArray(entry.metadata[key])||entry.metadata[key].some(v=>!string(v)))fail();
    }
    return value;
  }catch{fail('INVALID_REGISTRY','Registry does not match the fixed generated module/command/environment/tool contract.');}
}
async function absent(file){try{await lstat(file);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}}
async function trustedAncestors(dir){
  let current=path.resolve(dir);
  while(true){const st=await lstat(current);if(!st.isDirectory()||st.isSymbolicLink())fail('OUTPUT_UNSAFE','Output ancestors must be existing real directories.');const parent=path.dirname(current);if(parent===current)break;current=parent;}
}
// Require a new output leaf. This makes refusal on existing files atomic at mkdir;
// no chmod or file writes are performed on an existing output tree.
export async function configure(input,outDir,{force=false,...options}={}){
  if(force)fail('FORCE_UNSUPPORTED','--force is intentionally unsupported; no files were changed.');
  const out=path.resolve(outDir),registry=buildRegistry(input,out,options);
  if(!await absent(out))fail('OUTPUT_EXISTS','Output directory already exists; refusing to overwrite or modify it.');
  await trustedAncestors(path.dirname(out));
  const createdDirs=[];let createdRegistry=false;
  try{
    await mkdir(out,{mode:0o700});createdDirs.push(out);await chmod(out,0o700);
    const artifacts=path.join(out,'artifacts');await mkdir(artifacts,{mode:0o700});createdDirs.push(artifacts);await chmod(artifacts,0o700);
    for(const entry of registry.modules){const dir=path.join(artifacts,entry.name);await mkdir(dir,{mode:0o700});createdDirs.push(dir);await chmod(dir,0o700);}
    const file=path.join(out,'registry.json');let handle;
    try{handle=await open(file,'wx',0o600);createdRegistry=true;await handle.writeFile(JSON.stringify(registry,null,2)+'\n','utf8');await handle.chmod(0o600);await handle.sync();}finally{await handle?.close();}
    return {ok:true,registryFile:file,moduleCount:registry.modules.length,toolCount:registry.modules.reduce((n,m)=>n+m.tools.length,0),startedBackends:0,networkRequests:0,notice:'Environment values are written only to the private registry, never printed. POSIX modes requested; Windows ACLs require independent operator review.'};
  }catch(error){
    if(createdRegistry)await unlink(path.join(out,'registry.json')).catch(()=>{});
    for(const dir of createdDirs.reverse())await rmdir(dir).catch(()=>{});
    if(error?.code==='EEXIST')fail('OUTPUT_EXISTS','Output already exists; no existing files were overwritten.');
    if(error?.name==='ConfigError')throw error;
    fail('OUTPUT_FAILED','Could not create private output; partial output created by this invocation was cleaned where possible.');
  }
}
