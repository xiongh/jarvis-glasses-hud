'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join,extname}=require('node:path');
const {chromium}=require('playwright');
const root=join(__dirname,'..'),origin='https://jarvis-hud-staging.hlao-xiong.workers.dev';
(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:Number(process.env.SLACK_TEST_WIDTH||600),height:Number(process.env.SLACK_TEST_HEIGHT||600)}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route(origin+'/**',async route=>{
      const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
      if(path.includes('..'))return route.fulfill({status:404,body:''});
      try{
        let body=readFileSync(join(root,path));
        if(path==='index.html')body=String(body).replace('<script src="./connectors.js"></script>','<script>window.JARVIS_AUTH_CONFIG={enabled:true,sessionRestore:true,hudOrigin:location.origin,workerUrl:"https://jarvis-auth-staging.hlao-xiong.workers.dev"};</script><script src="./connectors.js"></script>');
        await route.fulfill({body,contentType:({'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json'})[extname(path)]||'application/octet-stream'});
      }catch{await route.fulfill({status:404,body:''});}
    });
    let handoffs=0,reads=0,channelReads=0,historyFailure=null;const historySelections=[];
    await page.route('https://jarvis-auth-staging.hlao-xiong.workers.dev/v1/connect/slack-read/handoff',route=>{handoffs++;return route.fulfill({status:201,headers:{'access-control-allow-origin':origin,'access-control-allow-credentials':'true'},json:{handoff:'synthetic-one-use'}});});
    await page.route('https://jarvis-connect-staging.hlao-xiong.workers.dev/v1/device/slack/read',route=>{
      reads++;const input=route.request().postDataJSON();
      if(input.selection){
        historySelections.push(input.selection);
        if(historyFailure==='membership')return route.fulfill({status:409,headers:{'access-control-allow-origin':origin},json:{code:'SLACK_NOT_IN_CHANNEL',diagnostic:{stage:'slack-history',http:200,category:'not_in_channel'}}});
        if(historyFailure==='rate')return route.fulfill({status:429,headers:{'access-control-allow-origin':origin,'access-control-expose-headers':'Retry-After','retry-after':'7'},json:{code:'PROVIDER_RATE_LIMITED',diagnostic:{stage:'slack-history',http:429,category:'PROVIDER_RATE_LIMITED'}}});
      }
      if(!input.selection&&++channelReads>1)return route.fulfill({status:429,headers:{'access-control-allow-origin':origin},json:{code:'PROVIDER_LOCAL_LIMIT'}});
      const channels=Array.from({length:15},(_,i)=>({key:String(i).padStart(43,'k'),title:i===0?'general':i<3?'Team4X':'channel-'+i,isMember:i!==3&&i!==4,...(i===4?{canRead:true}:{}),selection:String(i).padStart(43,'s')}));
      return route.fulfill({headers:{'access-control-allow-origin':origin},json:input.selection?{kind:'messages',items:Array.from({length:15},(_,i)=>({text:'Visible read-only message '+i+' '+('long content '.repeat(20))})),next:null}:{kind:'channels',items:[...channels,{...channels[1],selection:'duplicate-selection'}],next:null}});
    });
    // Exercise the HUD's real session gate using synthetic browser responses.
  await page.route('https://jarvis-auth-staging.hlao-xiong.workers.dev/v1/hud/session/{restore,status,activity}',async route=>{
    const now=Math.floor(await page.evaluate(()=>Date.now())/1000);
    return route.fulfill({headers:{'access-control-allow-origin':origin,'access-control-allow-credentials':'true'},json:{
      authorized:true,session:'restored',expiresAt:now+3600,assertion:'fixture.only.test',assertionExpiresAt:now+60
    }});
  });
  await page.goto(origin,{waitUntil:'networkidle'});
    await page.getByRole('button',{name:'OPEN JARVIS MENU'}).click();
    await page.getByRole('button',{name:/^MEDIA/}).click();
    await page.locator('[data-media-app="slack"]').click();
    await page.getByRole('button',{name:'# general',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'# Team4X',exact:true}).count(),2,'same-ID duplicate removed, distinct same-name channels retained');
    assert.equal(await page.getByRole('button',{name:'# channel-3 · BOT NOT IN CHANNEL',exact:true}).count(),0,'non-member records are separately discoverable, not mixed with joined channels');
    assert.equal(await page.getByRole('button',{name:'# channel-4 · PUBLIC CHANNEL',exact:true}).count(),0,'readable non-joined channels stay organized under Other public channels');
    for(let i=0;i<12;i++)await page.keyboard.press('ArrowDown');
    const last=page.getByRole('button',{name:'# channel-14',exact:true});
    assert.equal(await last.evaluate(node=>node===document.activeElement),true);
    assert.ok(await last.evaluate(node=>{const r=node.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'last channel scrolls into the glasses viewport');
    await page.getByRole('button',{name:'# general',exact:true}).click();
    const reader=page.getByRole('article',{name:'Slack messages'});
    await page.getByText(/^Visible read-only message 14/).waitFor();assert.match(await reader.innerText(),/Visible read-only message 14/);
    await reader.focus();await page.keyboard.press('ArrowDown');
    const colors=await reader.evaluate(node=>({background:getComputedStyle(node).backgroundColor,color:getComputedStyle(node).color,outline:getComputedStyle(node).outlineWidth}));
    assert.equal(colors.background,'rgba(0, 0, 0, 0)');assert.equal(colors.color,'rgb(234, 255, 241)');assert.equal(colors.outline,'2px');
    assert.notEqual(await page.evaluate(()=>{const node=document.createElement('article');node.className='google-viewer';document.body.append(node);const color=getComputedStyle(node).backgroundColor;node.remove();return color;}),'rgba(0, 0, 0, 0)','Google viewer styling is unchanged');
    assert.ok(await reader.evaluate(node=>node.scrollTop>0),'Neural Band Down scrolls the message viewport');
    await page.getByRole('button',{name:'REFRESH',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(node=>node.textContent==='REFRESH'&&!node.disabled));
    await page.getByRole('button',{name:'BACK TO CHANNELS'}).click();
    await page.getByRole('button',{name:'# general',exact:true}).waitFor();
    for(let index=0;index<2;index++){
      await page.getByRole('button',{name:'# Team4X',exact:true}).nth(index).click();
      await page.getByText(/^Visible read-only message 14/).waitFor();
      await page.getByRole('button',{name:'BACK TO CHANNELS'}).click();
    }
    assert.equal(new Set(historySelections).size,3,'all three joined fixture channels preserve distinct history selections');
    await page.getByRole('button',{name:'BACK TO MEDIA',exact:true}).focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-media-app="slack"]').waitFor();
    await page.locator('[data-media-app="slack"]').click();
    await page.getByRole('button',{name:'MAIN MENU',exact:true}).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button',{name:/^MEDIA/}).waitFor({timeout:2000});
    await page.getByRole('button',{name:/^MEDIA/}).click();
    await page.locator('[data-media-app="slack"]').click();
    await page.keyboard.press('Escape');
    await page.locator('[data-media-app="slack"]').waitFor();
    await page.locator('[data-media-app="slack"]').click();
    await page.getByRole('button',{name:'OTHER PUBLIC CHANNELS (2)',exact:true}).click();
    const publicChannel=page.getByRole('button',{name:'# channel-4 · PUBLIC CHANNEL',exact:true});
    await publicChannel.focus();await page.keyboard.press('Enter');
    await page.getByText(/^Visible read-only message 14/).waitFor();
    assert.equal(historySelections.at(-1),'4'.padStart(43,'s'),'organized non-joined user channel retains its original authorized selection');
    await page.getByRole('button',{name:'BACK TO CHANNELS'}).click();
    await publicChannel.waitFor();
    assert.equal(await page.getByRole('button',{name:'OTHER PUBLIC CHANNELS (2)',exact:true}).getAttribute('aria-expanded'),'true','Back preserves expanded organization state');
    historyFailure='membership';
    await page.getByRole('button',{name:'# channel-3 · BOT NOT IN CHANNEL',exact:true}).click();
    await page.getByText(/The Slack bot is not in this channel/).waitFor();
    assert.match(await page.locator('.status').filter({hasText:'The Slack bot'}).innerText(),/HTTP 200.*not_in_channel/);
    await page.getByRole('button',{name:'BACK TO CHANNELS'}).waitFor();
    const selected=historySelections.at(-1);historyFailure=null;
    await page.getByRole('button',{name:'REFRESH',exact:true}).click();
    await page.getByText(/^Visible read-only message 14/).waitFor();assert.equal(historySelections.at(-1),selected,'Refresh retries the failed channel, not discovery');
    historyFailure='rate';
    await page.getByRole('button',{name:'REFRESH',exact:true}).click();
    await page.getByText(/Slack cooldown: wait 7 seconds/).waitFor();
    const beforeCooldown=reads;
    await page.getByRole('button',{name:'REFRESH',exact:true}).click();
    assert.equal(reads,beforeCooldown,'Retry-After prevents repeated live requests');
    await page.getByRole('button',{name:'BACK TO CHANNELS'}).click();
    await page.getByRole('button',{name:'# general',exact:true}).waitFor();
    assert.equal(handoffs,reads);assert.equal(channelReads,1,'Back reuses the current approved collection rather than hitting the provider quota');assert.ok(reads>=3);assert.deepEqual(errors,[]);
    console.log('Slack visible channels, messages, scrolling, refresh and Back passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
