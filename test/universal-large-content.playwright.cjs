'use strict';
const assert=require('node:assert/strict'),{createServer}=require('node:http'),{readFileSync}=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const root=path.join(__dirname,'..'),{pdfFixture}=require('./fixtures/visual-pdf-fixtures.cjs'),pdfs={contract:pdfFixture({pages:20,padding:600000}),scanned:pdfFixture({pages:3,scanned:true,padding:300000})};let ranges=0;
(async()=>{
 const server=createServer((request,response)=>{response.setHeader('Content-Security-Policy',readFileSync(path.join(root,'_headers'),'utf8').match(/Content-Security-Policy: (.+)/)[1]);const uri=new URL(request.url,'http://fixture.test');if(uri.pathname==='/fixture/pdf'){
   if(request.headers['x-fixture-scope']!=='owner-a'){response.writeHead(403).end();return;}const data=pdfs[uri.searchParams.get('kind')];if(!data){response.writeHead(404).end();return;}const hit=/^bytes=(\d+)-(\d+)$/.exec(request.headers.range||'');if(!hit){response.writeHead(400).end();return;}const start=Number(hit[1]),end=Math.min(data.length-1,Number(hit[2]));if(end<start||end-start+1>262144){response.writeHead(416).end();return;}ranges++;response.writeHead(206,{'Content-Type':'application/pdf','Content-Range':`bytes ${start}-${end}/${data.length}`,'Content-Length':end-start+1});response.end(data.subarray(start,end+1));return;
  }const relative=new URL(request.url,'http://fixture.test').pathname.slice(1),file=path.resolve(root,relative||'test/office-viewer.html');if(!file.startsWith(root+path.sep)){response.writeHead(403).end();return;}try{response.setHeader('Content-Type',file.endsWith('.css')?'text/css':/\.m?js$/.test(file)?'text/javascript':'text/html');response.end(readFileSync(file));}catch{response.writeHead(404).end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||chromium.executablePath()});
 try{for(const size of [600,480]){const page=await browser.newPage({viewport:{width:size,height:size}}),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto(base+'/test/office-viewer.html');
  for(const file of ['content','adapters','shell','delivery','pagination','renderers'])await page.addScriptTag({url:base+'/viewers/'+file+'.js'});await page.addStyleTag({url:base+'/viewers/styles.css'});
  for(const total of [128,500,1000]){
   await page.evaluate(async rows=>{
    window.testScope?.invalidate();const scope=new JarvisViewerShell.Scope({identity:'synthetic-sheet-'+rows,isAuthorized:()=>true}),registry=JarvisVisualRenderers.createRegistry();window.testScope=scope;window.windowReads=[];
    const load=({rowStart=1,columnStart=1,tabIndex=0}={})=>{window.windowReads.push([rowStart,columnStart,tabIndex]);return {version:1,type:'spreadsheet',title:'Synthetic workbook',sheet:{tabs:['Main','Other'],active:tabIndex,rowStart,columnStart,totalRows:rows,totalColumns:60,rows:Array.from({length:Math.min(50,rows-rowStart+1)},(_,r)=>Array.from({length:Math.min(26,60-columnStart+1)},(_,c)=>(tabIndex?'Other-':'')+'R'+(rowStart+r)+'C'+(columnStart+c)))},coverage:{complete:false,limitation:'Bounded cells from the selected worksheet.'}};};
    const shell=new JarvisViewerShell.Shell(document.getElementById('mount'),{scope,registry,key:'workbook',loadWindow:async request=>load(request),onBack(){window.backCalls=(window.backCalls||0)+1;}});window.testShell=shell;await shell.show(registry,load());
   },total);
   const grid=page.locator('.universal-sheet-grid');await grid.focus();await page.keyboard.press('ArrowDown');assert.ok(await grid.evaluate(n=>n.scrollTop>0));
   for(const row of [40,51,128,...(total>=500?[500]:[]),...(total>=1000?[1000]:[])]){
    await grid.evaluate((node,row)=>{node.scrollTop=(row-2)*34;node.dispatchEvent(new Event('scroll'));},row);
    const cell=page.locator(`[data-row="${row}"][data-column="1"]`);await cell.filter({hasText:'R'+row+'C1'}).waitFor();assert.ok(await cell.evaluate(n=>{const a=n.getBoundingClientRect(),b=n.closest('.universal-sheet-grid').getBoundingClientRect();return a.bottom>b.top&&a.top<b.bottom;}),'target cell actually visible');
   }
   await grid.evaluate(node=>{node.scrollLeft=27*112;node.dispatchEvent(new Event('scroll'));});await page.locator(`[data-row="${total}"][data-column="28"]`).filter({hasText:'R'+total+'C28'}).waitFor();
   await page.getByRole('button',{name:'Other',exact:true}).click();await page.locator('[data-row="1"][data-column="1"]').filter({hasText:'Other-R1C1'}).waitFor();
   await page.getByRole('button',{name:'Main',exact:true}).click();await page.locator('[data-row="1"][data-column="1"]').filter({hasText:'R1C1'}).waitFor();await grid.focus();await page.keyboard.press('ArrowUp');assert.ok(['REFRESH','BACK','MAIN MENU'].includes(await page.evaluate(()=>document.activeElement.textContent)),'grid exits without a focus trap');
   assert.equal(await page.getByRole('button',{name:'NEXT ROWS'}).count(),0);assert.ok(await page.locator('.universal-grid-cell').count()<250,'virtualized DOM remains bounded');
   await page.evaluate(()=>testScope.invalidate());assert.equal(await page.locator('.universal-sheet-grid').count(),0);
  }
  await page.addScriptTag({url:base+'/vendor/sheetjs-0.20.3/xlsx.full.min.js'});await page.addScriptTag({url:base+'/staging-office-viewer.js'});
  await page.evaluate(async()=>{
   window.testScope?.invalidate();const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(Array.from({length:1000},(_,row)=>Array.from({length:60},(_,column)=>'Excel-R'+(row+1)+'C'+(column+1)))),'Main');XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Other sheet'],['Actual value']]),'Other');
   const blob=new Blob([XLSX.write(book,{type:'array',bookType:'xlsx',compression:true})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),scope=new JarvisViewerShell.Scope({identity:'office-workbook',isAuthorized:()=>true}),registry=JarvisVisualRenderers.createRegistry(),ref='x'.repeat(43);
   const shell=new JarvisViewerShell.Shell(document.getElementById('mount'),{scope,registry,key:'office',resource:async requested=>{if(requested!==ref)throw Error('Denied');return {blob,mime:blob.type};}});window.testScope=scope;await shell.show(registry,{version:1,type:'spreadsheet',title:'Excel',resource:ref,coverage:{complete:false,limitation:'Bounded workbook windows.'}});
  });
  const excel=page.locator('.universal-sheet-grid');await excel.evaluate(node=>{node.scrollTop=998*34;node.scrollLeft=27*112;node.dispatchEvent(new Event('scroll'));});await page.locator('[data-row="1000"][data-column="28"]').filter({hasText:'Excel-R1000C28'}).waitFor();await page.getByRole('button',{name:'Other',exact:true}).click();await page.getByText('Actual value',{exact:true}).waitFor();await page.evaluate(()=>testScope.invalidate());
  await page.evaluate(async()=>{await import('/staging-pdf-viewer.js');});
  for(const kind of ['contract','scanned']){
   await page.evaluate(async kind=>{
    window.testScope?.invalidate();const scope=new JarvisViewerShell.Scope({identity:'pdf-owner-a',isAuthorized:()=>true}),delivery=new JarvisVisualDelivery.Delivery(scope),registry=JarvisVisualRenderers.createRegistry(),ref='p'.repeat(43);
    delivery.register(ref,{mime:'application/pdf',read:async(offset,length,{signal})=>{const r=await fetch('/fixture/pdf?kind='+kind,{signal,headers:{Range:'bytes='+offset+'-'+(offset+length-1),'X-Fixture-Scope':'owner-a'}});if(r.status!==206)throw Error('PDF provider fixture denied');const range=r.headers.get('Content-Range').match(/bytes (\d+)-(\d+)\/(\d+)/);return {bytes:new Uint8Array(await r.arrayBuffer()),mime:'application/pdf',start:Number(range[1]),end:Number(range[2]),total:Number(range[3])};}});
    const shell=new JarvisViewerShell.Shell(document.getElementById('mount'),{scope,registry,key:'pdf',rangeSource:async requested=>{if(requested!==ref)throw Error('Invalid reference');const first=await delivery.range(ref,0,262144);return {total:first.total,first:first.bytes,requestRange:(offset,length)=>delivery.range(ref,offset,length)};}});window.testScope=scope;window.testDelivery=delivery;await shell.show(registry,{version:1,type:'pdf',title:'Synthetic PDF',resource:ref,coverage:{complete:true}});
   },kind);
   const canvas=page.locator('canvas');await canvas.locator('xpath=.').waitFor();await page.locator('canvas[data-rendered="true"]').waitFor();
   const first=await canvas.evaluate(node=>{const pixels=node.getContext('2d').getImageData(0,node.height-20,Math.min(50,node.width),1).data;return Array.from(pixels).reduce((sum,n)=>sum+n,0);});
   await page.getByRole('button',{name:'NEXT PAGE',exact:true}).click();await page.getByText(/PAGE 2 OF/).waitFor();const second=await canvas.evaluate(node=>{const pixels=node.getContext('2d').getImageData(0,node.height-20,Math.min(50,node.width),1).data;return Array.from(pixels).reduce((sum,n)=>sum+n,0);});assert.notEqual(first,second,'actual PDF pixels change with the selected page');
   await page.getByRole('button',{name:'ZOOM IN',exact:true}).click();await page.getByText(/120%/).waitFor();assert.ok(await canvas.evaluate(node=>node.width<=1600&&node.height<=2200));
   if(kind==='contract'){for(let i=2;i<20;i++){await page.getByRole('button',{name:'NEXT PAGE',exact:true}).click();await page.getByText(new RegExp('PAGE '+(i+1)+' OF 20')).waitFor();}}
   assert.ok(await page.evaluate(()=>testDelivery.cache.size<=16));await page.evaluate(()=>testScope.invalidate());assert.equal(await page.locator('canvas').count(),0);
  }
  const rejected=await page.evaluate(async()=>{
   const scope=new JarvisViewerShell.Scope({identity:'malformed-pdf',isAuthorized:()=>true}),registry=JarvisVisualRenderers.createRegistry(),ref='m'.repeat(43),shell=new JarvisViewerShell.Shell(document.getElementById('mount'),{scope,registry,resource:async()=>({blob:new Blob(['This is not a PDF'],{type:'application/pdf'}),mime:'application/pdf'})});
   let denied=false;try{await shell.show(registry,{version:1,type:'pdf',title:'Malformed',resource:ref,coverage:{complete:true}});}catch{denied=true;}const result={denied,state:shell.state,rendered:document.querySelectorAll('canvas[data-rendered="true"]').length};scope.invalidate();return result;
  });assert.equal(rejected.denied,true);assert.equal(rejected.state,'error');assert.equal(rejected.rendered,0);
  assert.deepEqual(errors,[]);await page.close();
 }assert.ok(ranges>=4,'large PDFs use multiple bounded provider ranges');console.log('Actual PDF pixels, scanned pages, 20-page contract, zoom, bounded ranges/disposal; shared grid: visible rows 128/500/1000, columns beyond Z, worksheet selection, Back/focus exit and bounded DOM pass at 600x600 and 480x480.');}
 finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
