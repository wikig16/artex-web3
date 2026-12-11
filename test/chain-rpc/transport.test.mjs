import test from 'node:test';
import assert from 'node:assert/strict';
import { isPublicIp, parseEndpoint, validateDnsRecords, createPinnedLookup, createHttpsTransport, MAX_BYTES, TIMEOUT_MS } from '../../modules/web3-chain-rpc/transport.mjs';
import { mockHttps, endpoint, pins, IPV4, IPV6 } from './mock-https.mjs';
const code = expected => error => error?.code === expected;
const read={method:'GET',path:'/cosmos/base/tendermint/v1beta1/node_info'};

test('endpoint accepts HTTPS public hostname origins only without credentials or path',()=>{
  assert.deepEqual(parseEndpoint('https://RPC.public-provider.com:8443/'),{hostname:'rpc.public-provider.com',port:8443});
  for(const value of [undefined,'http://rpc.public-provider.com','https://127.0.0.1','https://2130706433','https://[::1]','https://[2606:4700:4700::1111]','https://localhost','https://rpc.local','https://rpc.example','https://rpc.public-provider.com./','https://u:p@rpc.public-provider.com','https://rpc.public-provider.com?key=secret','https://rpc.public-provider.com?','https://rpc.public-provider.com#','https://rpc.public-provider.com/token','https://rpc.public-provider.com/a/../','https://rpc.public-provider.com//','https://rpc.public-provider.com:0','https://rpc.public-provider.com:65536','https://rpc.public-provider.com:','https://rpc.public-provider.com'+String.fromCharCode(92)+'evil','https://rpc.public-provider.com/'+String.fromCharCode(10)]) assert.throws(()=>parseEndpoint(value),code('ENDPOINT_CONFIG'),String(value));
});
test('public IP policy rejects private reserved transition and IPv6-mapped representations',()=>{
  for(const address of ['8.8.8.8',IPV4,IPV6,'2001:4860:4860::8888'])assert.equal(isPublicIp(address),true,address);
  for(const address of ['0.0.0.0','10.1.2.3','100.64.0.1','127.0.0.1','169.254.169.254','172.16.1.1','192.0.0.1','192.0.2.1','192.31.196.1','192.168.0.1','198.18.0.1','198.51.100.1','203.0.113.1','224.1.1.1','255.255.255.255','::','::1','fc00::1','fe80::1','ff02::1','::ffff:8.8.8.8','::ffff:808:808','64:ff9b::808:808','2001::1','2001:db8::1','2002:0808:0808::1','3fff::1','2620:4f:8000::1','2606:4700:4700::1111%eth0','not-ip'])assert.equal(isPublicIp(address),false,address);
});
test('all DNS records must pass validation including family agreement',()=>{
  assert.deepEqual(validateDnsRecords([...pins,{address:IPV6,family:6}]),[...pins,{address:IPV6,family:6}]);
  for(const records of [[],[...pins,{address:'127.0.0.1',family:4}],[{address:IPV4,family:6}],[{address:'::ffff:8.8.8.8',family:6}],Array(65).fill(pins[0])])assert.throws(()=>validateDnsRecords(records),code('DNS_REJECTED'));
});
test('pinned lookup honors family/all and never re-resolves DNS',async()=>{
  const lookup=createPinnedLookup(endpoint.hostname,[...pins,{address:IPV6,family:6}]);
  const call=options=>new Promise((resolve,reject)=>lookup(endpoint.hostname,options,(error,address,family)=>error?reject(error):resolve({address,family})));
  assert.deepEqual(await call({family:4}),{address:IPV4,family:4});
  assert.deepEqual(await call(6),{address:IPV6,family:6});
  assert.deepEqual(await call({all:true,family:6}),{address:[{address:IPV6,family:6}],family:undefined});
  await assert.rejects(new Promise((resolve,reject)=>lookup('other.public-provider.com',{},error=>error?reject(error):resolve())),code('DNS_REJECTED'));
  await assert.rejects(call({family:5}),code('DNS_REJECTED'));
  const only4=createPinnedLookup(endpoint.hostname,pins);
  await assert.rejects(new Promise((resolve,reject)=>only4(endpoint.hostname,{family:6},error=>error?reject(error):resolve())),code('DNS_REJECTED'));
});
test('built-in HTTPS options pin DNS and keep TLS hostname verification on',async()=>{
  let resolutions=0;
  const mock=mockHttps({text:'{"value":9007199254740993}',onRequest:options=>{
    assert.equal(options.protocol,'https:');assert.equal(options.hostname,endpoint.hostname);assert.equal(options.servername,endpoint.hostname);
    assert.equal(options.rejectUnauthorized,true);assert.equal(options.minVersion,'TLSv1.2');assert.equal(options.agent,false);
    assert.equal(options.family,4);assert.equal(options.headers['accept-encoding'],'identity');
    options.lookup(endpoint.hostname,{family:4},(error,address,family)=>{assert.ifError(error);assert.equal(address,IPV4);assert.equal(family,4);});
  }});
  const transport=createHttpsTransport({request:mock.request,lookup:async(host,options)=>{resolutions++;assert.equal(host,endpoint.hostname);assert.deepEqual(options,{all:true,verbatim:true});return pins;}});
  assert.deepEqual(await transport(endpoint,read),{value:'9007199254740993'});assert.equal(resolutions,1);assert.equal(mock.calls.length,1);
});
test('IPv6 pins connect without mapping and peer canonicalization tolerates spelling',async()=>{
  const mock=mockHttps({remote:'2606:4700:4700:0:0:0:0:1111'});
  const transport=createHttpsTransport({request:mock.request,lookup:async()=>[{address:IPV6,family:6}]});
  assert.deepEqual(await transport(endpoint,read),{});assert.equal(mock.calls[0].options.family,6);
});
test('rejects mixed public/private DNS before any HTTPS request',async()=>{
  const mock=mockHttps();
  const transport=createHttpsTransport({request:mock.request,lookup:async()=>[...pins,{address:'10.0.0.1',family:4}]});
  await assert.rejects(transport(endpoint,read),code('DNS_REJECTED'));assert.equal(mock.calls.length,0);
});
test('rechecks actual connected IP and TLS authorization without trusting original DNS alone',async()=>{
  for(const options of [{remote:'8.8.8.8'},{remote:'127.0.0.1'},{remote:'::ffff:93.184.216.34'},{authorized:false}]){
    const mock=mockHttps(options);const transport=createHttpsTransport({request:mock.request,lookup:async()=>pins});
    await assert.rejects(transport(endpoint,read),code('DNS_REJECTED'));
  }
});
test('redirects and unsuccessful status reject without following Location or returning bodies',async()=>{
  for(const status of [201,204,301,302,307,308,400,404,429,500]){
    const mock=mockHttps({status,text:'secret response body',headers:{location:'https://private.test/token=secret'}});
    const transport=createHttpsTransport({request:mock.request,lookup:async()=>pins});
    await assert.rejects(transport(endpoint,read),error=>error.code==='HTTP_STATUS'&&!String(error).includes('secret'));
    assert.equal(mock.calls.length,1);
  }
});
test('enforces byte cap advertised cap content encoding media type UTF8 and completion',async()=>{
  const cases=[
    [{chunks:[Buffer.alloc(MAX_BYTES),Buffer.from('x')]},'RESPONSE_LIMIT'],
    [{headers:{'content-length':String(MAX_BYTES+1)}},'RESPONSE_LIMIT'],
    [{headers:{'content-length':'garbage'}},'RESPONSE_LIMIT'],
    [{headers:{'content-length':'10'}},'INVALID_RESPONSE'],
    [{headers:{'content-encoding':'gzip'}},'INVALID_RESPONSE'],
    [{headers:{'content-type':'text/html'}},'INVALID_RESPONSE'],
    [{chunks:[Buffer.from([0xff])]},'INVALID_RESPONSE'],
    [{text:'[] trailing'},'INVALID_RESPONSE'],
    [{complete:false},'INVALID_RESPONSE'],
  ];
  for(const [options,expected] of cases){const mock=mockHttps(options);const transport=createHttpsTransport({request:mock.request,lookup:async()=>pins});await assert.rejects(transport(endpoint,read),code(expected));}
  const text='{"pad":"'+'x'.repeat(MAX_BYTES-10)+'"}';assert.equal(Buffer.byteLength(text),MAX_BYTES);
  const mock=mockHttps({text});const transport=createHttpsTransport({request:mock.request,lookup:async()=>pins});assert.equal((await transport(endpoint,read)).pad.length,MAX_BYTES-10);
});
test('overall timeout covers DNS and socket response waits and never starts late HTTPS',async()=>{
  assert.equal(TIMEOUT_MS,15000);
  let resolveDns;const mock=mockHttps();
  const transport=createHttpsTransport({request:mock.request,lookup:()=>new Promise(resolve=>{resolveDns=resolve;}),timeoutMs:20});
  await assert.rejects(transport(endpoint,read),code('TIMEOUT'));resolveDns(pins);await new Promise(resolve=>setImmediate(resolve));assert.equal(mock.calls.length,0);
  const hanging=mockHttps({hang:true});const wait=createHttpsTransport({request:hanging.request,lookup:async()=>pins,timeoutMs:20});
  await assert.rejects(wait(endpoint,read),code('TIMEOUT'));assert.ok(hanging.state.destroyed>0);
});
test('runtime cancellation aborts pinned socket and pending DNS',async()=>{
  const mock=mockHttps({hang:true});const controller=new AbortController();
  const transport=createHttpsTransport({request:mock.request,lookup:async()=>pins});
  const pending=transport(endpoint,read,{signal:controller.signal});await new Promise(resolve=>setImmediate(resolve));controller.abort();
  await assert.rejects(pending,code('TIMEOUT'));assert.ok(mock.state.destroyed>0);
  const aborted=new AbortController();aborted.abort();await assert.rejects(transport(endpoint,read,{signal:aborted.signal}),code('TIMEOUT'));
});
test('native errors never expose endpoint secret body or request details',async()=>{
  for(const opts of [{requestError:'https://rpc.public-provider.com?token=secret'},{responseError:'secret payload'}]){
    const mock=mockHttps(opts);const transport=createHttpsTransport({request:mock.request,lookup:async()=>pins});
    await assert.rejects(transport(endpoint,read),error=>error.code==='TRANSPORT'&&!String(error).includes('secret')&&!String(error).includes('public-provider'));
  }
});
