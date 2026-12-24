'use strict';
const assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{join,extname}=require('node:path'),{chromium}=require('playwright');
const origin='https://jarvis-hud-staging.hlao-xiong.workers.dev',snapshotNow=Date.parse('2026-12-07T18:00:00Z');
(async()=>{const browser=await chromium.launch();try{
  const page=await browser.newPage({viewport:{width:Number(process.env.WEATHER_TEST_WIDTH||600),height:Number(process.env.WEATHER_TEST_HEIGHT||600)}}),errors=[];page.on('pageerror',e=>errors.push(e.message));let reads=0,failure=false,upcoming=false,glm=0;
  await page.addInitScript(now=>{Date.now=()=>now;},snapshotNow);
  await page.route(origin+'/**',async route=>{const path=new URL(route.request().url()).pathname.slice(1)||'index.html';if(path.includes('..'))return route.abort();try{let body=readFileSync(join(__dirname,'..',path));if(path==='index.html')body=String(body).replace('<script src="./connectors.js"></script>','<script>window.JARVIS_AUTH_CONFIG={enabled:true,sessionRestore:true,hudOrigin:location.origin,workerUrl:"https://jarvis-auth-staging.hlao-xiong.workers.dev"};</script><script src="./connectors.js"></script>');await route.fulfill({body,contentType:({'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png'})[extname(path)]||'application/json'});}catch{await route.fulfill({status:404,body:''});}});
  await page.route('https://jarvis-auth-staging.hlao-xiong.workers.dev/v1/connect/weather-read/handoff',route=>route.fulfill({status:201,headers:{'access-control-allow-origin':origin,'access-control-allow-credentials':'true'},json:{handoff:'synthetic'}}));
  await page.route('https://jarvis-connect-staging.hlao-xiong.workers.dev/v1/device/weather/read',route=>{reads++;assert.equal(route.request().headers()['x-jarvis-weather-handoff'],'synthetic');return route.fulfill({status:failure?503:200,headers:{'access-control-allow-origin':origin},json:failure?{code:'WEATHER_NETWORK'}:{location:'Minneapolis, Minnesota, US',id:600,updatedAt:snapshotNow,timezoneOffset:-21600,temperature:25,description:'light snow',feelsLike:15,humidity:70,windMph:8,precipitationProbability:.4,sunrise:snapshotNow/1000-18000,sunset:snapshotNow/1000+14400,days:[{date:'2026-12-07',low:20,high:30,pop:.4,samples:8,description:'light snow'}],intervals:Array.from({length:40},(_,i)=>({time:snapshotNow/1000+i*10800,temperature:25-Math.floor(i/8)*3,low:25-Math.floor(i/8)*3,high:30-Math.floor(i/8)*3,id:upcoming&&i>=4&&i<12?201:600,pop:.4,description:upcoming&&i>=4&&i<12?'thunderstorm':'light snow'})),limitations:'Three-hour sampled forecasts; partial days.'}});});
  await page.route(url=>url.pathname.includes('/chat'),route=>{glm++;return route.abort();});
  // Exercise the HUD's real session gate using synthetic browser responses.
  await page.route('https://jarvis-auth-staging.hlao-xiong.workers.dev/v1/hud/session/{restore,status,activity}',async route=>{
    const now=Math.floor(await page.evaluate(()=>Date.now())/1000);
    return route.fulfill({headers:{'access-control-allow-origin':origin,'access-control-allow-credentials':'true'},json:{
      authorized:true,session:'restored',expiresAt:now+3600,assertion:'fixture.only.test',assertionExpiresAt:now+60
    }});
  });
  await page.goto(origin);await page.getByRole('button',{name:'OPEN JARVIS MENU'}).click();await page.getByRole('button',{name:/^MEDIA/}).click();await page.locator('[data-media-app="weather"]').click();
  const reader=page.getByRole('article',{name:'Weather details'});await reader.getByText('25\u00b0F',{exact:true}).waitFor();assert.match(await page.locator('.weather-metrics').innerText(),/Humidity\s+70%[\s\S]*Wind\s+8 MPH/);assert.equal(await page.locator('.weather-attribution img').evaluate(n=>n.complete&&n.naturalWidth>0),true);
  await page.screenshot({path:`test-results/weather-compact-four-day-initial-${page.viewportSize().width}.png`});
  assert.equal(await page.locator('.weather-day').count(),4);
  assert.deepEqual(await page.locator('.weather-day').evaluateAll(nodes=>nodes.map(n=>n.dataset.weatherDay)),['2026-12-08','2026-12-09','2026-12-10','2026-12-11']);
  for(const card of await page.locator('.weather-day').all())assert.match(await card.innerText(),/Hi -?\d+\u00b0\s+Lo -?\d+\u00b0/,'each rendered day contains actual sample values, not an empty placeholder');
  assert.doesNotMatch(await page.locator('.weather-days').innerText(),/TODAY/);
  assert.match(await page.locator('.weather-metrics').innerText(),/Sampled hi \/ lo\s+30\u00b0 \/ 25\u00b0/);assert.match(await page.locator('.weather-current').innerText(),/PARTIAL/);
  assert.equal(await reader.getByRole('heading',{name:'4-DAY FORECAST',exact:true}).count(),1);
  assert.doesNotMatch(await reader.innerText(),/Left \/ Right|Up \/ Down|Updated .*local/);
  assert.equal(await page.locator('.weather-day').filter({hasText:'Wind N/A'}).count(),0);
  assert.equal(await reader.getByRole('heading',{name:'THREE-HOUR FORECAST',exact:true}).count(),0);
  assert.equal(await reader.getByRole('heading',{name:'WEATHER OUTLOOK',exact:true}).count(),0);
  assert.equal(await reader.getByRole('heading',{name:"TODAY'S JARVIS SUGGESTIONS",exact:true}).count(),1);
  const tips=await page.locator('.weather-suggestions li').allTextContents();assert.ok(tips.length>=3&&tips.length<=5);assert.ok(tips.every(tip=>!/TODAY|12\/7/.test(tip)),'bullets do not repeat day/date');
  assert.equal(await page.locator('.weather-suggestions>p').first().innerText(),'Monday, December 7, 2026');assert.equal(await reader.locator(':scope>section').count(),3);assert.equal(await page.locator('.weather-limits').count(),0);
  assert.equal(await reader.locator('.weather-suggestions').evaluate(n=>n===n.parentElement.lastElementChild),true,'suggestions are at the bottom of the reader');
  assert.ok(await page.locator('.weather-summary li').count()>0);
  assert.equal(await page.locator('.weather-current-header h2').innerText(),'Minneapolis, Minnesota, US');assert.equal(await page.locator('.weather-current-header .weather-date').innerText(),'Monday, December 7, 2026');assert.ok(await reader.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'reader has no horizontal overflow');
  await reader.focus();for(let i=0;i<8;i++){if(await page.locator('.weather-sun').evaluate(n=>{const r=n.getBoundingClientRect(),v=n.closest('article').getBoundingClientRect();return r.top>=v.top&&r.bottom<=v.bottom;}))break;await page.keyboard.press('ArrowDown');}
  assert.match(await page.locator('.weather-sun').innerText(),/Sunrise\s+7:00 AM[\s\S]*Sunset\s+4:00 PM/);
  assert.ok(await page.locator('.weather-sun').evaluate(n=>{const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}),'sunrise and sunset row is visible by vertical scrolling');
  assert.ok(await page.locator('.weather-sun').evaluate(n=>{const [a,b]=[...n.children].map(x=>x.getBoundingClientRect());return Math.abs(a.top-b.top)<1&&a.right<=b.left;}),'sunrise and sunset are side by side');
  await page.screenshot({path:`test-results/weather-current-details-${page.viewportSize().width}.png`});
  await page.locator('.weather-days').evaluate(n=>n.scrollIntoView({block:'center'}));
  assert.ok(await page.locator('.weather-days').evaluate(n=>{const rail=n.getBoundingClientRect(),reader=n.closest('article').getBoundingClientRect();return [...n.children].every(card=>{const r=card.getBoundingClientRect();return r.left>=rail.left-1&&r.right<=rail.right+1&&r.top>=reader.top&&r.bottom<=reader.bottom;});}),'all four days are simultaneously visible inside the reader');
  assert.ok(await page.locator('.weather-days').evaluate(n=>[n,...n.querySelectorAll('*')].every(x=>x.scrollWidth<=x.clientWidth+1)),'no forecast label or value is clipped');
  assert.ok(await page.locator('.weather-day').evaluateAll(nodes=>Math.max(...nodes.map(n=>n.clientWidth))-Math.min(...nodes.map(n=>n.clientWidth))<=1),'equal forecast column widths');
  await page.screenshot({path:`test-results/weather-four-days-fitted-${page.viewportSize().width}.png`});

  await reader.focus();
  for(let i=0;i<4;i++){
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.weather-day').nth(i).evaluate(n=>n===document.activeElement),true);
    assert.ok(await page.locator('.weather-day').nth(i).evaluate(n=>{const r=n.getBoundingClientRect(),rail=n.parentElement.getBoundingClientRect();return r.left>=rail.left-1&&r.right<=rail.right+1&&r.top>=0&&r.bottom<=innerHeight;}),'focused day stays inside the horizontal viewport');
  }
  assert.equal(await page.locator('.weather-days').evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.scrollLeft===0),true,'four-day rail has no horizontal scrolling');
  const beforeBrowse=reads;await page.keyboard.press('ArrowLeft');assert.equal(await page.locator('.weather-day').nth(2).evaluate(n=>n===document.activeElement),true);await page.keyboard.press('ArrowRight');assert.equal(reads,beforeBrowse,'browsing forecast columns never requests new data');
  await page.screenshot({path:`test-results/weather-compact-four-day-last-column-${page.viewportSize().width}.png`});
  await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
  assert.equal(await page.getByRole('button',{name:'REFRESH',exact:true}).evaluate(n=>n===document.activeElement),true,'columns do not trap focus');
  await page.screenshot({path:`test-results/weather-compact-four-day-${page.viewportSize().width}.png`});
  await reader.focus();await page.keyboard.press('ArrowDown');assert.ok(await reader.evaluate(n=>n.scrollTop>0));for(let i=0;i<6;i++)await page.keyboard.press('ArrowRight');assert.equal(await page.getByRole('button',{name:'REFRESH',exact:true}).evaluate(n=>n===document.activeElement),true);
  await reader.focus();
  for(let i=0;i<12;i++){if(await reader.evaluate(n=>n.scrollTop+n.clientHeight>=n.scrollHeight-1))break;await page.keyboard.press('ArrowDown');}
  assert.ok(await reader.evaluate(n=>n.scrollTop+n.clientHeight>=n.scrollHeight-1),'Neural Band scrolling reaches the suggestions at the bottom');
  await page.screenshot({path:`test-results/weather-suggestions-${page.viewportSize().width}.png`});
  await page.getByRole('button',{name:'REFRESH',exact:true}).focus();
  failure=true;await page.keyboard.press('Enter');await page.getByText('Weather network request failed. Refresh to retry.').waitFor();assert.equal(await reader.count(),0);failure=false;upcoming=true;
  await page.getByRole('button',{name:'REFRESH',exact:true}).click();await reader.waitFor();assert.equal(await page.locator('.weather-suggestions>p').first().innerText(),'Monday, December 7, 2026');assert.doesNotMatch(await page.locator('.weather-suggestions').innerText(),/Thunderstorms indicated|Tuesday|12\/8/);assert.deepEqual(await page.locator('.weather-suggestions li').allTextContents(),tips);assert.ok((await page.locator('.weather-suggestions li').allTextContents()).every(tip=>!/TODAY|TUE|12\/7|12\/8/.test(tip)));await page.keyboard.press('Escape');await page.locator('[data-media-app="weather"]').waitFor();await page.locator('[data-media-app="weather"]').click();await page.getByRole('button',{name:'MAIN MENU',exact:true}).click();await page.getByRole('button',{name:/^AI(?: |$)/}).click();
  for(const question of ["What's the weather today?",'Will it snow tomorrow?',"What's the weather this weekend?","What's the temperature in Minneapolis?",'Will it rain tonight?']){await page.getByRole('textbox',{name:'Message for JARVIS'}).fill(question);await page.getByRole('button',{name:'SEND',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.status')?.textContent==='OPENWEATHER · READ-ONLY · THREE-HOUR FORECAST');}
  assert.equal(glm,0);assert.ok(reads>=7);assert.match(await page.locator('.chat-log').innerText(),/Weather data provided by OpenWeather/);await page.evaluate(()=>{document.body.dataset.jarvisSession='locked';document.dispatchEvent(new Event('jarvis-session-locked'));});assert.deepEqual(errors,[]);console.log('Weather HUD browser: visible data, local logo, focus, scrolling, errors, Back and five direct chat questions passed; no GLM requests.');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
