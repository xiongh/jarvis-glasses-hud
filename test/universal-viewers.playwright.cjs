'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||chromium.executablePath()});
  try{for(const size of [600,480]){
    const page=await browser.newPage({viewport:{width:size,height:size}}),errors=[],requests=[];
    page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
    await page.setContent('<main id="mount"></main>');
    for(const file of ['content','adapters','shell','renderers'])await page.addScriptTag({path:path.join(__dirname,'..','viewers',file+'.js')});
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
    const reuse=await page.evaluate(async()=>{
      const a=JarvisVisualAdapters,h=jarvisGlassesHud,scope=new JarvisViewerShell.Scope({identity:'synthetic-reuse',isAuthorized:()=>true});
      const registry=JarvisVisualRenderers.createRegistry({calendar:{layout:h.calendarLayout,displayRange:h.calendarDisplayRange,hourLabel:h.calendarHourLabel,displayTime:h.calendarDisplayTime}}),host=document.getElementById('mount'),coverage={coverage:{complete:true}};
      const models=[a.email('gmail',{subject:'Visible mail',from:'Team',to:'Owner',date:'Today',html:'<h2>Visible newsletter</h2><p>Body</p>'},coverage),a.email('outlook',{subject:'Visible mail',from:{emailAddress:{name:'Team'}},body:{contentType:'html',content:'<h2>Visible newsletter</h2><p>Body</p>'}},coverage),a.document('google',{title:'Visible document',blocks:[{kind:'heading',text:'Shared heading'}]},coverage),a.document('notion',{title:'Visible document',blocks:[{type:'heading_1',heading_1:{rich_text:[{plain_text:'Shared heading'}]}}]},coverage),a.contacts('google',{connections:[{names:[{displayName:'Taylor'}],emailAddresses:[{value:'owner@example.test'}]}]},coverage),a.contacts('microsoft',{value:[{displayName:'Taylor',emailAddresses:[{address:'owner@example.test'}]}]},coverage),...['google','todoist','microsoft'].map(provider=>a.tasks(provider,{items:[{title:'Visible task',notes:'Read-only notes',due:'2026-12-09'}]},coverage)),a.messages('slack',{messages:[{sender:'Taylor',text:'Visible message',timestamp:'10 AM'}]},coverage),a.messages('teams',{value:[{from:{user:{displayName:'Taylor'}},body:{content:'Visible message'},createdDateTime:'10 AM'}]},coverage),...['google','outlook'].map(provider=>a.calendar(provider,{date:'2026-12-09',timeZone:'America/Chicago',events:[{summary:'Visible event',start:'2026-12-09T10:00:00-06:00',end:'2026-12-09T11:00:00-06:00'}]},coverage))];
      const texts=[];for(const model of models){const instance=await registry.mount(host,model,{scope,isAuthorized:()=>scope.valid(),document,controls:()=>[]});const bounds=host.getBoundingClientRect();if(!host.textContent.trim()||bounds.width>innerWidth)throw Error('Content missing or clipped');texts.push({type:model.type,text:host.textContent});instance.dispose();if(host.textContent)throw Error('Disposal left protected text');}scope.invalidate();return texts;
    });
    assert.equal(reuse.length,13);for(const type of ['html','document','contacts','tasks','messages','calendar'])assert.ok(reuse.filter(row=>row.type===type).length>=2);
    assert.match(result.safe.text,/Newsletter/);assert.match(result.safe.text,/\[Image\]/);assert.equal(result.safe.scripts,0);assert.ok(result.safe.styles.every(v=>!/(url|var|foreign)/.test(v)));assert.equal(result.rendered,'Actual visible document');assert.equal(result.after,'');assert.equal(result.state,'disposed');assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);await page.close();
  }console.log('Universal shell: sanitized visible content, zero external resources, LOCK disposal at 600x600 and 480x480 passed.');}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
