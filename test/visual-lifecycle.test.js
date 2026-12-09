const test=require('node:test'),assert=require('node:assert/strict'),{Scope,authorizedBlob}=require('../viewers/shell');
test('folder history is bounded, owner-scoped and revoked without a provider request on Back',async()=>{
  const {History}=require('../viewers/shell'),scope=new Scope({identity:'folder-owner',isAuthorized:()=>true}),history=new History(scope,{maxEntries:2});let calls=0;
  const load=async ref=>{calls++;return {version:1,type:'files',title:ref.at(-1),items:[],coverage:{complete:true}};};
  for(const suffix of ['a','b','c','d'])await history.open('r'.repeat(42)+suffix,load);
  assert.equal(history.trail.length,3);assert.equal(history.back().title,'c');assert.equal(calls,4);scope.invalidate();assert.equal(history.trail.length,0);assert.throws(()=>history.back(),/SESSION/);
});
test('LOCK cancels pending reads, disposes content and cannot accept a late response',async()=>{
  const scope=new Scope({identity:'owner-a:session-1',isAuthorized:()=>true});let resolve,disposed=0,signal;
  scope.register(()=>disposed++);const result=scope.request('read',s=>{signal=s;return new Promise(r=>resolve=r);});await Promise.resolve();scope.invalidate();resolve({private:'late'});await assert.rejects(result,/CANCELLED|UNAVAILABLE/);assert.equal(signal.aborted,true);assert.equal(disposed,1);assert.equal(scope.positions.size,0);await assert.rejects(scope.request('read',()=>({})),/SESSION/);
});
test('separate owner scopes cannot share pending results or scroll caches; requests deduplicate and time out',async()=>{
  const a=new Scope({identity:'owner-a',isAuthorized:()=>true,timeoutMs:15,maxConcurrent:1}),b=new Scope({identity:'owner-b',isAuthorized:()=>true});let release;
  const job=a.request('one',()=>new Promise(r=>release=r));assert.equal(job,a.request('one',()=>assert.fail()));await assert.rejects(a.request('two',()=>({})),/CONCURRENCY/);await assert.rejects(job,/CANCELLED/);
  a.remember('doc',{scrollTop:40,scrollLeft:2});const node={scrollTop:0,scrollLeft:0};b.restore('doc',node);assert.equal(node.scrollTop,0);release('late');a.invalidate();b.invalidate();
});
test('authorized binary resources reject URLs, unexpected MIME, oversized content and revoked sessions',async()=>{
  let valid=true;const context={scope:new Scope({identity:'test',isAuthorized:()=>valid}),resource:async()=>({blob:new Blob(['safe'],{type:'text/plain'}),mime:'text/plain'})};
  assert.equal((await authorizedBlob(context,'a'.repeat(43),{mimes:['text/plain']})).blob.size,4);
  await assert.rejects(authorizedBlob(context,'https://foreign.test',{mimes:['text/plain']}),/REFERENCE/);
  await assert.rejects(authorizedBlob(context,'a'.repeat(43),{mimes:['application/pdf']}),/FORMAT/);
  await assert.rejects(authorizedBlob(context,'a'.repeat(43),{mimes:['text/plain'],maxBytes:1}),/FORMAT/);
  valid=false;await assert.rejects(authorizedBlob(context,'a'.repeat(43),{mimes:['text/plain']}),/UNAUTHORIZED/);
});
