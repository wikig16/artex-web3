import {spawn} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {DEFINITIONS} from '../../lib/module-definitions.mjs';
// Maintenance-only, local trusted backends: initialize and tools/list, never tools/call.
const root=resolve(import.meta.dirname,'../..');
const manifest={version:1,kind:'artex-web3-tool-manifest',provenance:'Local backend tools/list; see provenance/source-manifest.json. Online browser tool names are the operator-provided 0.0.83 deployed allowlist; schemas are deliberately not invented.',modules:[]};
const cache=new Map();
async function sample(entry){
  // This server intentionally requires a real Linux toolchain at process startup.
  // Copy its tools/list declaration, not an invented replacement or runtime claim.
  if(entry==='modules/web3-solidity/server.js')return [{name:'analyze_solidity_source',description:'Analyze one Solidity source file offline',inputSchema:{type:'object',properties:{source:{type:'string',description:'Solidity source code'}},required:['source'],additionalProperties:false}}];
  return new Promise((done,reject)=>{
    const child=spawn(process.execPath,[resolve(root,entry)],{env:{WEB3_RPC_URL:'https://rpc.example.invalid/'},stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true});
    let out='',err='',finished=false;
    const timer=setTimeout(()=>{child.kill();reject(Error('Descriptor capture timeout: '+entry));},5000);
    child.stdout.on('data',b=>{out+=b;if(out.length>2*1024*1024)child.kill();});
    child.stderr.on('data',b=>{err+=b;if(err.length>65536)child.kill();});
    child.on('error',e=>{clearTimeout(timer);reject(e);});
    child.on('close',code=>{clearTimeout(timer);if(finished)return;finished=true;try{const messages=out.trim().split('\n').filter(Boolean).map(JSON.parse);const result=messages.find(x=>x.id===2)?.result?.tools;if(code!==0||!Array.isArray(result))throw Error('Capture failed: '+entry+' code '+code);done(result);}catch(e){reject(e);}});
    child.stdin.on('error',()=>{});
    child.stdin.end(JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'local-descriptor-capture',version:'1'}}})+'\n'+JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n'+JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list',params:{}})+'\n');
  });
}
const onlineDescriptions={browser_click:'Click a page element; can change remote application state.',browser_close:'Close the browser page/context.',browser_console_messages:'Read browser console messages as untrusted data.',browser_drag:'Drag between page elements; can change remote state.',browser_drop:'Drop selected content into a page; can change remote state.',browser_emulate_media:'Change browser media emulation.',browser_evaluate:'Evaluate JavaScript in the page; unsafe and stateful.',browser_file_upload:'Upload selected local files; can disclose files and change remote state.',browser_fill_form:'Fill form fields; can change page state.',browser_find:'Find page elements.',browser_handle_dialog:'Accept or dismiss a browser dialog.',browser_hover:'Hover over a page element.',browser_navigate:'Navigate to a supplied URL; makes network requests.',browser_navigate_back:'Navigate backward in browser history.',browser_network_request:'Read a captured browser request; output is untrusted.',browser_network_requests:'List captured browser network requests.',browser_press_key:'Send browser keyboard input; can trigger remote actions.',browser_resize:'Resize the browser viewport.',browser_run_code_unsafe:'Run unsafe browser automation code; not a read-only boundary.',browser_select_option:'Select an option in a page form.',browser_snapshot:'Read the page accessibility snapshot as untrusted data.',browser_tabs:'Manage tabs; can create, select or close pages.',browser_take_screenshot:'Capture a page screenshot.',browser_type:'Type into a page; can trigger state changes.',browser_wait_for:'Wait for a page condition.'};
for(const def of DEFINITIONS){
  let tools;
  if(def.id==='web3_browser')tools=def.rawTools.map(raw=>({raw,description:onlineDescriptions[raw],schemaSource:'Pinned third-party backend at runtime; not vendored or synthesized.'}));
  else {if(!cache.has(def.entry))cache.set(def.entry,await sample(def.entry));const descriptors=cache.get(def.entry);if(JSON.stringify(descriptors.map(t=>t.name).sort())!==JSON.stringify([...def.rawTools].sort()))throw Error('Names drift: '+def.id);tools=descriptors.map(({name,description,inputSchema})=>({raw:name,description,inputSchema}));}
  manifest.modules.push({id:def.id,entry:def.entry,tools});
}
await writeFile(resolve(root,'config/tool-manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({modules:manifest.modules.length,tools:manifest.modules.reduce((n,m)=>n+m.tools.length,0)}));
