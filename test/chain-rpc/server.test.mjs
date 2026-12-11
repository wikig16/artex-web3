import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
function conversation(chain) {
  return new Promise((resolve,reject)=>{
    const env={...process.env};for(const key of ['SOLANA','TRON','COSMOS','COMET'])delete env['WEB3_'+key+'_RPC_URL'];
    const child=spawn(process.execPath,['modules/web3-chain-rpc/server.mjs','--chain='+chain],{env,stdio:['pipe','pipe','pipe']});
    const rows=[];let buffered='',stderr='';const timer=setTimeout(()=>{child.kill();reject(Error('server test deadline'));},3000);
    const send=value=>child.stdin.write(JSON.stringify(value)+'\n');
    child.stderr.on('data',chunk=>stderr+=chunk);child.stdout.on('data',chunk=>{
      buffered+=chunk;for(;;){const at=buffered.indexOf('\n');if(at<0)break;const row=JSON.parse(buffered.slice(0,at));buffered=buffered.slice(at+1);rows.push(row);
        if(row.id===1){send({jsonrpc:'2.0',method:'notifications/initialized'});send({jsonrpc:'2.0',id:2,method:'tools/list'});}
        if(row.id===2)send({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:chain+'_rpc_read',arguments:{operation:chain==='solana'?'get_slot':chain==='tron'?'get_latest_blocks':chain==='cosmos'?'node_info':'status'}}});
        if(row.id===3)child.stdin.end();
      }
    });child.once('error',error=>{clearTimeout(timer);reject(error);});child.once('close',status=>{clearTimeout(timer);resolve({rows,status,stderr});});
    send({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'chain-mock-test',version:'1'}}});
  });
}
test('each stdio server filters one fixed tool and missing endpoint fails without external network',async()=>{
  for(const chain of ['solana','tron','cosmos','comet']){
    const result=await conversation(chain);assert.equal(result.status,0,result.stderr);assert.equal(result.stderr,'');
    assert.deepEqual(result.rows[1].result.tools.map(tool=>tool.name),[chain+'_rpc_read']);
    assert.equal(result.rows[2].result.isError,true);assert.equal(JSON.parse(result.rows[2].result.content[0].text).code,'ENDPOINT_CONFIG');
  }
});
