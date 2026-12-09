const test=require('node:test'),assert=require('node:assert/strict'),{Scope}=require('../viewers/shell'),{Pages,columnName}=require('../viewers/pagination');
test('common continuation traverses long content, retains bounded pages, restores backwards and rejects loops',async()=>{
 const scope=new Scope({identity:'pages-owner',isAuthorized:()=>true}),calls=[];
 const pages=new Pages(scope,async({cursor})=>{const page=cursor?Number(cursor.slice(-3)):0;calls.push(page);return {version:1,type:'document',title:'Long document',blocks:[{kind:'paragraph',text:'Visible paragraph '+page}],coverage:{complete:page===19},continuation:page===19?{end:true}:{next:'cursor-'.padEnd(40,'x')+String(page+1).padStart(3,'0'),end:false}};});
 for(let i=0;i<20;i++){const model=await pages.next();assert.equal(model.blocks[0].text,'Visible paragraph '+i);assert.ok(pages.cache.size<=3);}assert.equal(await pages.next(),null);assert.equal((await pages.previous()).blocks[0].text,'Visible paragraph 18');assert.equal((await pages.at(0)).blocks[0].text,'Visible paragraph 0');scope.invalidate();assert.equal(pages.cache.size,0);await assert.rejects(pages.next(),/SESSION/);assert.ok(calls.length>=20);
 assert.equal(columnName(26),'Z');assert.equal(columnName(27),'AA');assert.equal(columnName(52),'AZ');assert.equal(columnName(53),'BA');
});
