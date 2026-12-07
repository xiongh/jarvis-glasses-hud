'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const weather=require('../weather.js'),{createHud,MEDIA_APPS}=require('../app.js');
test('Weather local times distinguish midnight/noon and preserve fixed provider offset',()=>{assert.equal(weather.clock(86400,0),'12:00 AM');assert.equal(weather.clock(129600,0),'12:00 PM');assert.equal(weather.clock(86400,3600),'1:00 AM');assert.equal(weather.clock(null),'Not available');});
test('Weather intent is deterministic, does not route creative prompts, and extracts explicit cities',()=>{for(const q of ["What's the weather today?",'Will it snow tomorrow?',"What's the weather this weekend?","What's the temperature in Minneapolis?",'Will it rain tonight?'])assert.equal(weather.intent(q),true,q);assert.equal(weather.intent('write a poem about weather'),false);assert.equal(weather.intent('read gmail'),false);assert.equal(weather.query('What is the temperature in Minneapolis today?'),'Minneapolis');});
test('Weather has a dedicated Media route with Back and Main Menu',()=>{const hud=createHud();while(hud.snapshot().item.id!=='media')hud.move(1);hud.select();hud.chooseMedia(MEDIA_APPS.findIndex(x=>x.id==='weather'));hud.select();assert.equal(hud.snapshot().screen,'weather');hud.back();assert.equal(hud.snapshot().screen,'media-apps');hud.select();hud.leaveWeather('menu');assert.equal(hud.snapshot().screen,'menu');});
test('Weather client deduplicates requests and never sends credentials to Connect; lock drops late results',async()=>{
  let unlocked=true,calls=0,release;const wait=new Promise(resolve=>release=resolve);
  const client=weather.createClient({isUnlocked:()=>unlocked,fetchImpl:async(url,init)=>{calls++;assert.ok(!url.includes('appid'));if(url.includes('/handoff')){assert.equal(init.credentials,'include');await wait;return Response.json({handoff:'synthetic'});}assert.equal(init.credentials,'omit');assert.equal(init.headers['X-Jarvis-Weather-Handoff'],'synthetic');return Response.json({temperature:25,days:[],intervals:[]});}});
  const first=client.read(),duplicate=client.read();assert.equal(first,duplicate);release();await first;assert.equal(calls,2);
  unlocked=false;await assert.rejects(client.read(),/LOCKED/);unlocked=true;const late=client.read();client.clear();await assert.rejects(late,/LOCKED/);
});
