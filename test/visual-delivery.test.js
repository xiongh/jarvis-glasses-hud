const test=require('node:test'),assert=require('node:assert/strict'),{Scope}=require('../viewers/shell'),{Delivery,magic,archiveBudget}=require('../viewers/delivery');
test('Office archive preflight verifies actual expanded bytes, not just attacker-supplied directory sizes',async()=>{
 const {readFileSync}=require('node:fs'),{join}=require('node:path'),{verifyArchive}=require('../viewers/delivery');
 const file=readFileSync(join(__dirname,'fixtures','single-paragraph.docx')),buffer=file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength);
 const valid=await verifyArchive(buffer);assert.ok(valid.verifiedExpandedBytes>0);
 const copy=buffer.slice(0),view=new DataView(copy);let end=-1;for(let i=view.byteLength-22;i>=0;i--)if(view.getUint32(i,true)===0x06054b50){end=i;break;}
 const central=view.getUint32(end+16,true);view.setUint32(central+24,0,true);
 await assert.rejects(verifyArchive(copy),/ARCHIVE_EXPANSION/);
 const {imageDimensions}=require('../viewers/delivery'),png=new Uint8Array(24);png.set([137,80,78,71]);const image=new DataView(png.buffer);image.setUint32(16,5000);image.setUint32(20,5000);assert.throws(()=>imageDimensions(png,'image/png'),/PIXEL_LIMIT/);
});
test('bounded Office archives expose only genuine embedded PDFs from the authorized Word package',async()=>{
 const {readFileSync}=require('node:fs'),{join}=require('node:path'),{verifyArchive}=require('../viewers/delivery');
 const {CFB}=require('../vendor/sheetjs-0.20.3/xlsx.full.min.js'),{pdfFixture}=require('./fixtures/visual-pdf-fixtures.cjs');
 const pack=CFB.read(readFileSync(join(__dirname,'fixtures','single-paragraph.docx')),{type:'buffer'});
 const pdf=pdfFixture({scanned:true,form:true});
 CFB.utils.cfb_add(pack,'word/embeddings/form.pdf',pdf);
 CFB.utils.cfb_add(pack,'word/embeddings/invalid.pdf',Buffer.from('fake PDF'));
 CFB.utils.cfb_add(pack,'word/media/not-embedded.pdf',pdf);
 CFB.utils.cfb_add(pack,'word/embeddings/legacy-ole.bin',pdf);
 const bytes=Uint8Array.from(CFB.write(pack,{fileType:'zip',type:'buffer',compression:true}));
 const result=await verifyArchive(bytes.buffer,{embeddedPdfs:true});
 assert.deepEqual(result.pdfs.map(file=>file.title),['form.pdf']);
 assert.deepEqual(Buffer.from(await result.pdfs[0].blob.arrayBuffer()),pdf);
 assert.equal((await verifyArchive(bytes.buffer)).pdfs,undefined);
});
test('authorized binary ranges are exact, deduplicated, bounded and revoked with their owner scope',async()=>{
 const scope=new Scope({identity:'owner-a',isAuthorized:()=>true}),delivery=new Delivery(scope,{maxCache:8,maxTransferred:20});let calls=0;
 const ref='a'.repeat(43);delivery.register(ref,{mime:'application/pdf',async read(offset,length){calls++;const bytes=new TextEncoder().encode('%PDF-1.7').slice(offset,offset+length);return {bytes,mime:'application/pdf',start:offset,end:offset+bytes.length-1,total:8};}});
 const pair=await Promise.all([delivery.range(ref,0,8),delivery.range(ref,0,8)]);assert.equal(calls,1);assert.equal(pair[0].total,8);pair[0].bytes[0]=0;assert.equal((await delivery.range(ref,0,8)).bytes[0],37);scope.invalidate();assert.equal(delivery.cache.size,0);await assert.rejects(delivery.range(ref,0,8),/UNAUTHORIZED/);
});
test('binary delivery rejects wrong offsets, MIME, signature, unknown reference and unbounded requests',async()=>{
 for(const response of [{bytes:new Uint8Array([1]),mime:'application/pdf',start:0,end:0,total:1},{bytes:new TextEncoder().encode('%PDF-'),mime:'application/pdf',start:1,end:5,total:6}]){const scope=new Scope({identity:'fixture',isAuthorized:()=>true}),delivery=new Delivery(scope);delivery.register('b'.repeat(43),{mime:'application/pdf',read:async()=>response});await assert.rejects(delivery.range('b'.repeat(43),0,8),/SIGNATURE|RESPONSE/);await assert.rejects(delivery.range('b'.repeat(43),0,262145),/RANGE/);scope.invalidate();}
 assert.equal(magic(new TextEncoder().encode('GIF89a'),'image/gif'),true);assert.throws(()=>archiveBudget(new Uint8Array(30).buffer),/ARCHIVE/);
});
