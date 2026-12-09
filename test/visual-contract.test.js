'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validate,TYPES,Registry,fromConnect}=require('../viewers/content');
const model=type=>({version:1,type,title:'Synthetic content',coverage:{complete:true}});
test('all visual content families use one closed, bounded provider-neutral contract',()=>{
  for(const type of TYPES)assert.equal(validate(model(type)).type,type);
  for(const value of [{...model('document'),url:'https://foreign.test'},{...model('unknown')},{...model('document'),coverage:{complete:false}},{...model('document'),items:[{title:'x',providerId:'private'}]}])assert.throws(()=>validate(value));
  const getter=model('document');Object.defineProperty(getter,'html',{get(){assert.fail('must never execute getters');},enumerable:true});assert.throws(()=>validate(getter),/CONTENT_NOT_JSON/);
  assert.throws(()=>validate({...model('document'),blocks:Array.from({length:101},()=>({kind:'paragraph',text:'x'}))}),/LIMIT/);
  assert.throws(()=>validate({...model('document'),continuation:{next:'https://foreign.test',end:false}}),/REFERENCE/);
});
test('Connect presentation is additive and explicitly labels bounded previews',()=>{
  const input={schema:'jarvis-connect/v1',app:'notion',items:[{title:'Heading',text:'Preview',type:'page',due:'',selection:'a'.repeat(43)}],next:'',untrusted:true};
  const before=JSON.stringify(input),output=fromConnect(input);assert.equal(JSON.stringify(input),before);assert.equal(output.type,'document');assert.equal(output.coverage.complete,false);assert.match(output.coverage.limitation,/preview/);
});
test('registry selects by validated type and enforces authorization before and after mount',async()=>{
  const registry=new Registry();let mounted=0,disposed=0,authorized=true;
  registry.register('document',{async mount(){mounted++;return {update(){},refresh(){},dispose(){disposed++;}};}});
  await assert.rejects(registry.mount({},model('document'),{isAuthorized:()=>false}),/AUTHORIZATION/);assert.equal(mounted,0);
  await assert.rejects(registry.mount({},model('image'),{isAuthorized:()=>true}),/UNAVAILABLE/);
  await registry.mount({},model('document'),{isAuthorized:()=>authorized});assert.equal(mounted,1);
  const racing=new Registry().register('document',{async mount(){authorized=false;return {update(){},refresh(){},dispose(){disposed++;}};}});
  await assert.rejects(racing.mount({},model('document'),{isAuthorized:()=>authorized}),/AUTHORIZATION/);assert.equal(disposed,1);
  assert.throws(()=>registry.register('document',{mount(){}}),/REGISTRATION/);
});
