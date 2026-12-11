import {writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateToolManifest,generateConfigSchema,generateRegistrySchema,SOURCE_ROOT} from '../../lib/generated-artifacts.mjs';

// Maintenance entry: harmless new-module metadata imports and recorded legacy
// schemas only. Never initializes a backend or invokes a tool.
export async function renderArtifacts({check=false,root=SOURCE_ROOT}={}) {
  const artifacts=[['config/tool-manifest.json',await generateToolManifest({root})],['schemas/config.schema.json',generateConfigSchema()],['schemas/registry.schema.json',generateRegistrySchema()]];
  for(const [relative,value] of artifacts) {
    const file=resolve(root,relative),body=JSON.stringify(value,null,2)+String.fromCharCode(10);
    // Read before replace. A deterministic --check never writes anything.
    let before;try{before=await readFile(file,'utf8');}catch(error){if(error.code!=='ENOENT')throw error;}
    if(check){if(before!==body)throw Error('Generated artifact is stale: '+relative);}
    else if(before!==body)await writeFile(file,body,'utf8');
  }
  const manifest=artifacts[0][1];
  return {ok:true,check,modules:manifest.modules.length,tools:manifest.modules.reduce((n,m)=>n+m.tools.length,0),spawnedProcesses:0,networkRequests:0};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])) {
  if(process.argv.slice(2).some(arg=>arg!=='--check')||process.argv.slice(2).length>1)throw Error('Usage: node test/config/capture-descriptors.mjs [--check]');
  console.log(JSON.stringify(await renderArtifacts({check:process.argv.includes('--check')})));
}
