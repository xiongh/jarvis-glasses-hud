'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||chromium.executablePath()});
  try{for(const size of [600,480]){
    const page=await browser.newPage({viewport:{width:size,height:size}}),errors=[],requests=[];
    page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
    await page.setContent('<main id="mount"></main>');
    for(const file of ['content','adapters','shell'])await page.addScriptTag({path:path.join(__dirname,'..','viewers',file+'.js')});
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
    assert.match(result.safe.text,/Newsletter/);assert.match(result.safe.text,/\[Image\]/);assert.equal(result.safe.scripts,0);assert.ok(result.safe.styles.every(v=>!/(url|var|foreign)/.test(v)));assert.equal(result.rendered,'Actual visible document');assert.equal(result.after,'');assert.equal(result.state,'disposed');assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);await page.close();
  }console.log('Universal shell: sanitized visible content, zero external resources, LOCK disposal at 600x600 and 480x480 passed.');}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
