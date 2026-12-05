'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join,extname}=require('node:path');
const {chromium}=require('playwright');
const root=join(__dirname,'..'),origin='https://jarvis-hud-staging.hlao-xiong.workers.dev';
(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:600,height:600}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route(origin+'/**',async route=>{
      const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
      if(path.includes('..'))return route.fulfill({status:404,body:''});
      try{
        let body=readFileSync(join(root,path));
        if(path==='index.html')body=String(body).replace('<script src="./connectors.js"></script>','<script>window.JARVIS_AUTH_CONFIG={enabled:false};</script><script src="./connectors.js"></script>');
        await route.fulfill({body,contentType:({'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json'})[extname(path)]||'application/octet-stream'});
      }catch{await route.fulfill({status:404,body:''});}
    });
    let handoffs=0,reads=0,channelReads=0;
    await page.route('https://jarvis-auth-staging.hlao-xiong.workers.dev/v1/connect/slack-read/handoff',route=>{handoffs++;return route.fulfill({status:201,headers:{'access-control-allow-origin':origin,'access-control-allow-credentials':'true'},json:{handoff:'synthetic-one-use'}});});
    await page.route('https://jarvis-connect-staging.hlao-xiong.workers.dev/v1/device/slack/read',route=>{
      reads++;const input=route.request().postDataJSON();
      if(!input.selection&&++channelReads>1)return route.fulfill({status:429,headers:{'access-control-allow-origin':origin},json:{code:'PROVIDER_LOCAL_LIMIT'}});
      return route.fulfill({headers:{'access-control-allow-origin':origin},json:input.selection?{kind:'messages',items:Array.from({length:15},(_,i)=>({text:'Visible read-only message '+i+' '+('long content '.repeat(20))})),next:null}:{kind:'channels',items:Array.from({length:15},(_,i)=>({title:i===0?'general':'channel-'+i,selection:'a'.repeat(43)})),next:null}});
    });
    await page.goto(origin,{waitUntil:'networkidle'});
    await page.evaluate(()=>document.body.dataset.jarvisSession='authenticated');
    await page.getByRole('button',{name:'OPEN JARVIS MENU'}).click();
    await page.getByRole('button',{name:/^MEDIA/}).click();
    await page.locator('[data-media-app="slack"]').click();
    await page.getByRole('button',{name:'# general',exact:true}).waitFor();
    for(let i=0;i<14;i++)await page.keyboard.press('ArrowDown');
    const last=page.getByRole('button',{name:'# channel-14',exact:true});
    assert.equal(await last.evaluate(node=>node===document.activeElement),true);
    assert.ok(await last.evaluate(node=>{const r=node.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'last channel scrolls into the glasses viewport');
    await page.getByRole('button',{name:'# general',exact:true}).click();
    const reader=page.getByRole('article',{name:'Slack messages'});
    await reader.waitFor();assert.match(await reader.innerText(),/Visible read-only message 14/);
    await reader.focus();await page.keyboard.press('ArrowDown');
    assert.ok(await reader.evaluate(node=>node.scrollTop>0),'Neural Band Down scrolls the message viewport');
    await page.getByRole('button',{name:'REFRESH',exact:true}).click();await reader.waitFor();
    await page.getByRole('button',{name:'BACK TO CHANNELS'}).click();
    await page.getByRole('button',{name:'# general',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-media-app="slack"]').waitFor();
    assert.equal(handoffs,reads);assert.equal(channelReads,1,'Back reuses the current approved collection rather than hitting the provider quota');assert.ok(reads>=3);assert.deepEqual(errors,[]);
    console.log('Slack visible channels, messages, scrolling, refresh and Back passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
