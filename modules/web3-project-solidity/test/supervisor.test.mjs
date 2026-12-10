import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { acquire, supervise } from '../supervisor.mjs';
function fake() { const c=new EventEmitter(); c.stdout=new EventEmitter(); c.stderr=new EventEmitter(); c.stdio=[]; return c; }
test('output overflow waits for close before reporting and releasing',async()=>{
  const child=fake(), release=acquire(); let kills=0, settled=false;
  const promise=supervise(child,[],release,{outputLimit:3,cleanupLimit:1000,kill:()=>kills++});
  promise.catch(()=>{settled=true});
  child.stdout.emit('data',Buffer.from('long'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(kills,1); assert.equal(settled,false); assert.throws(acquire,/cleanup/);
  child.emit('close',null,'SIGKILL');
  await assert.rejects(promise,/output limit/);
  acquire()();
});
test('cleanup deadline returns error but lease remains until late close',async()=>{
  const child=fake(), release=acquire(); let kills=0;
  const promise=supervise(child,[],release,{timeLimit:5,cleanupLimit:10,kill:()=>kills++});
  await assert.rejects(promise,/timed out; cleanup not confirmed/);
  assert.equal(kills,1); assert.throws(acquire,/cleanup/);
  child.emit('close',null,'SIGKILL');
  acquire()();
});
test('spawn error waits for close and normal close releases',async()=>{
  const child=fake(), release=acquire();
  const promise=supervise(child,[],release,{cleanupLimit:1000,kill:()=>{}});
  child.emit('error',Error('spawn failure')); assert.throws(acquire,/cleanup/);
  child.emit('close',-1,null); await assert.rejects(promise,/could not start/);
  const next=fake(), second=supervise(next,[],acquire(),{kill:()=>{}});
  next.stdout.emit('data',Buffer.from('ok')); next.emit('close',0,null);
  assert.equal((await second).stdout,'ok'); acquire()();
});
