'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const weather=require('../weather.js'),{createHud,MEDIA_APPS}=require('../app.js');
test('Weather local times distinguish midnight/noon and preserve fixed provider offset',()=>{assert.equal(weather.clock(86400,0),'12:00 AM');assert.equal(weather.clock(129600,0),'12:00 PM');assert.equal(weather.clock(86400,3600),'1:00 AM');assert.equal(weather.clock(null),'Not available');});
test('Weather glyphs distinguish drizzle from thunderstorms and never imply conditions for missing data',()=>{assert.equal(weather.icon(300),'☂');assert.equal(weather.icon(500),'☂');assert.equal(weather.icon(200),'ϟ');assert.equal(weather.icon(600),'❄');assert.equal(weather.icon(800),'☀');assert.equal(weather.icon(null),'?');});
test('Weather intent is deterministic, does not route creative prompts, and extracts explicit cities',()=>{for(const q of ["What's the weather today?",'Will it snow tomorrow?',"What's the weather this weekend?","What's the temperature in Minneapolis?",'Will it rain tonight?'])assert.equal(weather.intent(q),true,q);assert.equal(weather.intent('write a poem about weather'),false);assert.equal(weather.intent('read gmail'),false);assert.equal(weather.query('What is the temperature in Minneapolis today?'),'Minneapolis');});
test('Weather has a dedicated Media route with Back and Main Menu',()=>{const hud=createHud();while(hud.snapshot().item.id!=='media')hud.move(1);hud.select();hud.chooseMedia(MEDIA_APPS.findIndex(x=>x.id==='weather'));hud.select();assert.equal(hud.snapshot().screen,'weather');hud.back();assert.equal(hud.snapshot().screen,'media-apps');hud.select();hud.leaveWeather('menu');assert.equal(hud.snapshot().screen,'menu');});
test('Weather client deduplicates requests and never sends credentials to Connect; lock drops late results',async()=>{
  let unlocked=true,calls=0,release;const wait=new Promise(resolve=>release=resolve);
  const client=weather.createClient({isUnlocked:()=>unlocked,fetchImpl:async(url,init)=>{calls++;assert.ok(!url.includes('appid'));if(url.includes('/handoff')){assert.equal(init.credentials,'include');await wait;return Response.json({handoff:'synthetic'});}assert.equal(init.credentials,'omit');assert.equal(init.headers['X-Jarvis-Weather-Handoff'],'synthetic');return Response.json({temperature:25,days:[],intervals:[]});}});
  const first=client.read(),duplicate=client.read();assert.equal(first,duplicate);release();await first;assert.equal(calls,2);
  unlocked=false;await assert.rejects(client.read(),/LOCKED/);unlocked=true;const late=client.read();client.clear();await assert.rejects(late,/LOCKED/);
});
test('Five calendar columns start today in provider time even when the cached report predates midnight',()=>{
  const now=Date.parse('2026-12-08T06:05:00Z'),offset=-21600;
  const model={updatedAt:now-600000,timezoneOffset:offset,windMph:80,days:[],intervals:[{time:Date.parse('2026-12-08T09:00Z')/1000,temperature:25,low:24,high:26,pop:.6,id:600,description:'snow'},{time:Date.parse('2026-12-08T12:00Z')/1000,temperature:30,low:20,high:31,pop:.2,id:800,description:'clear sky'}]};
  const days=weather.forecastDays(model,now);assert.deepEqual(days.map(d=>d.date),['2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-12']);assert.equal(days[0].day,'TODAY');assert.equal(days[0].low,20);assert.equal(days[0].high,31);assert.equal(days[0].pop,.6);assert.equal(days[0].partial,true);assert.equal(days[0].windMph,null,'current wind is never copied into daily forecasts');assert.equal(days[1].sampleCount,0);assert.equal(days[1].high,null);
});
test('Weather outlook highlights only actual precipitation, snow, temperature and supplied wind samples',()=>{
  const days=[{day:'TODAY',dateLabel:'12/7',sampleCount:4,high:40,pop:.2,snow:false,rain:true,windMph:null},{day:'TUE',dateLabel:'12/8',sampleCount:8,high:20,pop:.8,snow:true,rain:false,windMph:25}];
  const bullets=weather.forecastSummary(days);assert.ok(bullets.some(s=>s.includes('80%')));assert.ok(bullets.some(s=>s.startsWith('Snow indicated')));assert.ok(bullets.some(s=>s.includes('drop 20°F')));assert.ok(bullets.some(s=>s.includes('Strong wind')));assert.ok(bullets.every(s=>!s.includes('snow probability')));assert.deepEqual(weather.forecastSummary([]),['Forecast samples unavailable. Current conditions only.']);
  assert.ok(weather.forecastSummary([40,37,34,31,28].map((high,i)=>({day:String(i),sampleCount:8,high}))).some(s=>s.includes('drop 12°F')),'gradual five-day changes are not lost');
});
