'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{readFileSync}=require('node:fs');
const {chromium}=require('playwright');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||chromium.executablePath()});
  try{for(const size of [600,480]){
    const page=await browser.newPage({viewport:{width:size,height:size}}),errors=[],requests=[];
    page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
    await page.setContent('<main id="mount"></main>');
    for(const file of ['content','adapters','shell','delivery','pagination','renderers'])await page.addScriptTag({path:path.join(__dirname,'..','viewers',file+'.js')});
    const result=await page.evaluate(async()=>{
      const api=JarvisViewerShell,root=document.getElementById('mount');let active=true;
      const scope=new api.Scope({identity:'synthetic-owner-a',isAuthorized:()=>active});
      const fragment=api.sanitizeHtml(document,'<div style="background: url(https://foreign.test/track);color: red"><h1>Newsletter</h1><img src="https://foreign.test/pixel"><a href="javascript:alert(1)" onclick="alert(1)">Read</a><svg><foreignObject><img src="https://foreign.test/x"></foreignObject></svg><script>alert(1)</script><form><input></form><p style="background-color:var(--unsafe);font-weight:bold">Safe body</p></div>');
      root.append(fragment);const safe={text:root.textContent,scripts:root.querySelectorAll('script,form,input,svg,img,[href],[src],[onclick]').length,styles:[...root.querySelectorAll('[style]')].map(n=>n.getAttribute('style'))};
      const registry=new JarvisVisualContent.Registry().register('document',{async mount(host,model){host.textContent=model.blocks[0].text;return {update(){},refresh(){},dispose(){host.replaceChildren();}};}});
      const shell=new api.Shell(root,{scope,registry,key:'document',onBack(){}});
      await shell.show(registry,{version:1,type:'document',title:'Brief',blocks:[{kind:'paragraph',text:'Actual visible document'}],coverage:{complete:true}});
      const rendered=shell.reader.textContent;active=false;scope.invalidate();return {safe,rendered,after:root.textContent,state:shell.state};
    });
    await page.addStyleTag({path:path.join(__dirname,'..','viewers','styles.css')});
    await page.addScriptTag({path:path.join(__dirname,'..','app.js')});
    const mailImages=await page.evaluate(async()=>{
      const host=document.getElementById('mount');
      const scope=new JarvisViewerShell.Scope({identity:'gmail-image-fixture',isAuthorized:()=>true});
      const registry=JarvisVisualRenderers.createRegistry();
      const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=600;
      const imageData=mime=>canvas.toDataURL(mime).split(',')[1].replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
      const model=JarvisVisualAdapters.legacyGoogle({email:{subject:'Pictures',html:'<p>Before</p><span data-gmail-image="mail-image-1">[Image]</span><img src="https://foreign.test/pixel"><p>After</p>',images:[
        {key:'mail-image-1',mime:'image/png',data:imageData('image/png'),attachment:false},
        {key:'mail-image-2',mime:'image/jpeg',data:imageData('image/jpeg'),attachment:true}
      ],blockedAttachment:true}});
      const shell=new JarvisViewerShell.Shell(host,{scope,registry,key:'gmail',onBack(){}});
      await shell.show(registry,model);
      const images=[...host.querySelectorAll('img')].map(img=>{
        const {left,right,height}=img.getBoundingClientRect();
        return {src:img.src,visible:img.naturalWidth===1200&&height>0&&height<=innerHeight*.36+1&&left>=0&&right<=innerWidth};
      });
      const content=host.textContent;
      scope.invalidate();
      const revoked=await Promise.all(images.map(async({src})=>{try{await fetch(src);return false;}catch{return true;}}));
      return {images,content,revoked,remaining:host.textContent};
    });
    assert.equal(mailImages.images.length,2);
    assert.ok(mailImages.images.every(img=>img.visible&&img.src.startsWith('blob:')));
    assert.match(mailImages.content,/Before.*\[Image\].*After/s);
    assert.deepEqual(mailImages.revoked,[true,true]);
    assert.equal(mailImages.remaining,'');
    const reuse=await page.evaluate(async()=>{
      const a=JarvisVisualAdapters,h=jarvisGlassesHud,scope=new JarvisViewerShell.Scope({identity:'synthetic-reuse',isAuthorized:()=>true});
      const registry=JarvisVisualRenderers.createRegistry({calendar:{layout:h.calendarLayout,displayRange:h.calendarDisplayRange,hourLabel:h.calendarHourLabel,displayTime:h.calendarDisplayTime}}),host=document.getElementById('mount'),coverage={coverage:{complete:true}};
      const models=[a.email('gmail',{subject:'Visible mail',from:'Team',to:'Owner',date:'Today',html:'<h2>Visible newsletter</h2><p>Body</p>'},coverage),a.email('outlook',{subject:'Visible mail',from:{emailAddress:{name:'Team'}},body:{contentType:'html',content:'<h2>Visible newsletter</h2><p>Body</p>'}},coverage),a.document('google',{title:'Visible document',blocks:[{kind:'heading',text:'Shared heading'}]},coverage),a.document('notion',{title:'Visible document',blocks:[{type:'heading_1',heading_1:{rich_text:[{plain_text:'Shared heading'}]}}]},coverage),a.contacts('google',{connections:[{names:[{displayName:'Taylor'}],emailAddresses:[{value:'owner@example.test'}]}]},coverage),a.contacts('microsoft',{value:[{displayName:'Taylor',emailAddresses:[{address:'owner@example.test'}]}]},coverage),...['google','todoist','microsoft'].map(provider=>a.tasks(provider,{items:[{title:'Visible task',notes:'Read-only notes',due:'2026-12-09'}]},coverage)),a.messages('slack',{messages:[{sender:'Taylor',text:'Visible message',timestamp:'10 AM'}]},coverage),a.messages('teams',{value:[{from:{user:{displayName:'Taylor'}},body:{content:'Visible message'},createdDateTime:'10 AM'}]},coverage),...['google','outlook'].map(provider=>a.calendar(provider,{date:'2026-12-09',timeZone:'America/Chicago',events:[{summary:'Visible event',start:'2026-12-09T10:00:00-06:00',end:'2026-12-09T11:00:00-06:00'}]},coverage))];
      const texts=[];for(const model of models){const instance=await registry.mount(host,model,{scope,isAuthorized:()=>scope.valid(),document,controls:()=>[]});const bounds=host.getBoundingClientRect();if(!host.textContent.trim()||bounds.width>innerWidth)throw Error('Content missing or clipped');texts.push({type:model.type,text:host.textContent});instance.dispose();if(host.textContent)throw Error('Disposal left protected text');}scope.invalidate();return texts;
    });
    await page.addScriptTag({path:path.join(__dirname,'..','vendor','mammoth-1.13.0','mammoth.browser.min.js')});
    await page.addScriptTag({path:path.join(__dirname,'..','staging-office-viewer.js')});
    const binary=await page.evaluate(async docxBytes=>{
      const scope=new JarvisViewerShell.Scope({identity:'binary-fixture',isAuthorized:()=>true}),registry=JarvisVisualRenderers.createRegistry(),host=document.getElementById('mount'),ref='r'.repeat(43),events=[];
      const blob=new Blob([new Uint8Array(docxBytes)],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
      const doc=await registry.mount(host,{version:1,type:'document',title:'Word',resource:ref,coverage:{complete:true}},{scope,isAuthorized:()=>scope.valid(),resource:async()=>({blob,mime:blob.type})});const word=host.textContent;doc.dispose();
      let images=0;for(const mime of ['image/png','image/jpeg','image/webp']){const canvas=document.createElement('canvas');canvas.width=20;canvas.height=20;canvas.getContext('2d').fillRect(0,0,20,20);const imageBlob=await new Promise(resolve=>canvas.toBlob(resolve,mime));const viewer=await registry.mount(host,{version:1,type:'image',title:'Synthetic image',resource:ref,coverage:{complete:true}},{scope,isAuthorized:()=>scope.valid(),resource:async()=>({blob:imageBlob,mime:imageBlob.type})});if(!host.querySelector('img')?.naturalWidth)throw Error('Image did not decode');images++;viewer.dispose();}
      for(const [provider,data] of [['google',{files:[{name:'Shared folder',mimeType:'application/vnd.google-apps.folder',selection:ref}]}],['onedrive',{value:[{name:'Shared folder',folder:{},selection:ref}]}],['dropbox',{entries:[{name:'Shared folder','.tag':'folder',selection:ref}]}]]){const files=await registry.mount(host,JarvisVisualAdapters.files(provider,data,{coverage:{complete:true}}),{scope,isAuthorized:()=>scope.valid(),select:selected=>{if(selected!==ref)throw Error('Invalid selection');events.push('folder');}});host.querySelector('button').click();files.dispose();}
      const media=await registry.mount(host,{version:1,type:'media',title:'Synthetic playback',resource:ref,coverage:{complete:true}},{scope,isAuthorized:()=>scope.valid(),openMedia:async()=>({play(){events.push('play');},pause(){events.push('pause');},close(){events.push('close');},active:true})});host.querySelector('button').click();media.dispose();scope.invalidate();return {word,images,events,remaining:host.textContent};
    },[...readFileSync(path.join(__dirname,'fixtures','single-paragraph.docx'))]);
    assert.match(binary.word,/Walking on imported air/);assert.equal(binary.images,3);assert.deepEqual(binary.events,['folder','folder','folder','play','close']);assert.equal(binary.remaining,'');
    const traversal=await page.evaluate(async()=>{
      const scope=new JarvisViewerShell.Scope({identity:'paged-content',isAuthorized:()=>true}),registry=JarvisVisualRenderers.createRegistry(),host=document.getElementById('mount');
      const model=page=>({version:1,type:'document',title:'Long document',blocks:[{kind:'paragraph',text:'Visible page '+page}],coverage:{complete:page===19},continuation:page===19?{end:true}:{next:'p'.repeat(40)+String(page+1).padStart(3,'0'),end:false}});
      const instance=await registry.mount(host,model(0),{scope,isAuthorized:()=>scope.valid(),loadPage:async cursor=>model(Number(cursor.slice(-3)))});window.pageFixture={scope,instance};return host.textContent;
    });assert.match(traversal,/Visible page 0/);
    for(let pageIndex=1;pageIndex<20;pageIndex++){await page.getByRole('button',{name:'MORE CONTENT',exact:true}).click();await page.getByText('Visible page '+pageIndex,{exact:true}).waitFor();}
    assert.equal(await page.getByRole('button',{name:'MORE CONTENT',exact:true}).isDisabled(),true);await page.getByRole('button',{name:'PREVIOUS CONTENT',exact:true}).click();await page.getByText('Visible page 18',{exact:true}).waitFor();await page.evaluate(()=>pageFixture.scope.invalidate());
    for(const type of ['html','contacts','tasks','messages','files']){
      await page.evaluate(async type=>{const scope=new JarvisViewerShell.Scope({identity:'page-'+type,isAuthorized:()=>true}),host=document.getElementById('mount'),registry=JarvisVisualRenderers.createRegistry();const model=next=>({version:1,type,title:'Paged '+type,...(type==='html'?{blocks:[{kind:'paragraph',text:next?'Last visible item':'First visible item'}]}:{items:[{title:next?'Last visible item':'First visible item',text:next?'Last visible item':'First visible item'}]}),coverage:{complete:next},continuation:next?{end:true}:{next:'next-content-page-00001',end:false}});window.incremental=await registry.mount(host,model(false),{scope,isAuthorized:()=>scope.valid(),loadPage:async()=>model(true)});},type);
      await page.getByRole('button',{name:'MORE CONTENT',exact:true}).click();await page.getByText('Last visible item',{exact:true}).first().waitFor();await page.getByRole('button',{name:'PREVIOUS CONTENT',exact:true}).click();await page.getByText('First visible item',{exact:true}).first().waitFor();await page.evaluate(()=>window.incremental.dispose());
    }
    assert.equal(reuse.length,13);for(const type of ['html','document','contacts','tasks','messages','calendar'])assert.ok(reuse.filter(row=>row.type===type).length>=2);
    assert.match(result.safe.text,/Newsletter/);assert.match(result.safe.text,/\[Image\]/);assert.equal(result.safe.scripts,0);assert.ok(result.safe.styles.every(v=>!/(url|var|foreign)/.test(v)));assert.equal(result.rendered,'Actual visible document');assert.equal(result.after,'');assert.equal(result.state,'disposed');assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);await page.close();
  }console.log('Universal shell: sanitized visible content, zero external resources, LOCK disposal at 600x600 and 480x480 passed.');}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
