import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLosslessJson } from '../../modules/web3-chain-rpc/lossless.mjs';
const code = expected => error => error?.code === expected;
test('preserves unsafe integers and all decimal/exponent lexemes before Number conversion',()=>{
  const value=parseLosslessJson('{"a":9007199254740993,"b":9007199254740992,"c":9007199254740991,"d":-9007199254740993,"e":18446744073709551615,"f":1.0000000000000001,"g":9.007199254740993e15,"h":1e400,"i":0,"j":-0,"k":1e0}');
  assert.deepEqual(value,{a:'9007199254740993',b:'9007199254740992',c:9007199254740991,d:'-9007199254740993',e:'18446744073709551615',f:'1.0000000000000001',g:'9.007199254740993e15',h:'1e400',i:0,j:'-0',k:'1e0'});
});
test('strings escapes punctuation and nested JSON remain structurally intact',()=>{
  const expected={text:'9007199254740993, } [ "quoted" \\ path',a:[true,false,null,42],escaped:'unicode 中文 \\u1234'};
  assert.deepEqual(parseLosslessJson(JSON.stringify(expected)),expected);
  for(const key of ['__proto__','prototype','constructor']) assert.throws(()=>parseLosslessJson('{"'+key+'":1}'),code('INVALID_RESPONSE'));
  assert.equal({}.polluted,undefined);
});
test('rejects malformed tokens duplicate keys and parser limits',()=>{
  for(const text of ['', ' ', 'NaN','Infinity','01','-01','1.','1e','[1,]','{"a":1,}','{"a":1,"a":2}','{"a":1,"\\u0061":2}','{}{}','"unterminated','"bad\\x20"','[true false]']) assert.throws(()=>parseLosslessJson(text),code('INVALID_RESPONSE'),text);
  assert.throws(()=>parseLosslessJson('[[[0]]]',{maxDepth:2}),code('RESPONSE_LIMIT'));
  assert.throws(()=>parseLosslessJson('[1,2,3]',{maxNodes:3}),code('RESPONSE_LIMIT'));
});
test('round trips deterministic integer domain',()=>{
  let x=123456789n;
  for(let i=0;i<500;i++) {x=(x*6364136223846793005n+1442695040888963407n)&((1n<<80n)-1n);const n=(i%2?-1n:1n)*x;assert.equal(parseLosslessJson(n.toString()),n>9007199254740991n||n< -9007199254740991n?n.toString():Number(n));}
});
