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
const suggestionNow=Date.parse('2026-12-07T18:00Z');
function suggestionFixture(){
  const report={updatedAt:suggestionNow,timezoneOffset:0,temperature:25,feelsLike:20,windMph:8,id:600,location:'Fixture city',description:'snow',sunset:suggestionNow/1000+7200,intervals:[{time:suggestionNow/1000+86400,temperature:25,id:600,description:'snow',pop:.4}],days:[]};
  const days=Array.from({length:5},(_,i)=>({day:i?'DAY'+i:'TODAY',dateLabel:'12/'+(7+i),date:'2026-12-'+String(7+i).padStart(2,'0'),sampleCount:8,partial:i===0,low:20,high:30,windMph:null,pop:.4,snow:true,rain:false,storm:false,id:600}));return {report,days};
}
test('Suggestions prioritize today, deduplicate repeated actions and preserve underlying AI forecast data',()=>{
  const {report,days}=suggestionFixture();days[1].low=-5;const before=JSON.stringify(report);
  const tips=weather.suggestions(report,days,suggestionNow);assert.ok(tips.length>=3&&tips.length<=5);assert.match(tips[0],/TODAY/);assert.match(tips[1],/TODAY/);assert.ok(tips.some(s=>s.includes('DAY1')&&s.includes('Extreme cold')));assert.equal(tips.filter(s=>s.includes('Snow indicated')).length,1);assert.equal(JSON.stringify(report),before);assert.match(weather.reply(report,'Will it snow tomorrow?'),/Snow appears in the available samples/);
  days[2].storm=true;days[3].high=95;days[4].windMph=30;assert.equal(weather.suggestions(report,days,suggestionNow).length,5,'many supported signals remain capped at five');
});
test('Probability alone cannot create umbrella, snow-travel or thunderstorm advice',()=>{
  const {report,days}=suggestionFixture();Object.assign(report,{temperature:70,feelsLike:70,windMph:5,id:800});for(const d of days)Object.assign(d,{low:70,high:75,id:800,snow:false,rain:false,storm:false,pop:1});
  const tips=weather.suggestions(report,days,suggestionNow);assert.ok(tips.length>=3&&tips.length<=5);assert.doesNotMatch(tips.join(' '),/umbrella|extra travel|Thunderstorms|insulated|Strong wind/);assert.match(tips.join(' '),/Precipitation is possible/);
});
test('Actual storm, wind, heat and pleasant measurements produce appropriate day-specific advice',()=>{
  const {report,days}=suggestionFixture();for(const d of days)Object.assign(d,{low:65,high:75,id:800,snow:false,rain:false,storm:false,pop:.1});days[0].rain=true;Object.assign(report,{id:201,temperature:70,feelsLike:70,windMph:30});
  let tips=weather.suggestions(report,days,suggestionNow);assert.match(tips[0],/TODAY.*Thunderstorms/);assert.match(tips.join(' '),/TODAY.*secure loose outdoor items/);assert.doesNotMatch(tips.join(' '),/umbrella|Mild conditions/);
  Object.assign(report,{id:500,windMph:5});tips=weather.suggestions(report,days,suggestionNow);assert.match(tips.join(' '),/TODAY.*bring an umbrella/);days[0].rain=false;
  Object.assign(report,{id:800,temperature:90,feelsLike:95,windMph:5});tips=weather.suggestions(report,days,suggestionNow);assert.match(tips.join(' '),/TODAY.*stay hydrated/);
  Object.assign(report,{temperature:70,feelsLike:70});tips=weather.suggestions(report,days,suggestionNow);assert.match(tips.join(' '),/TODAY.*Mild conditions/);
});
test('Missing measurements do not generate invented weather advice or padded duplicate tips',()=>{
  const tips=weather.suggestions({},[{day:'TODAY',date:'2026-12-07',dateLabel:'12/7',partial:true,sampleCount:0}],suggestionNow);assert.equal(tips.length,1);assert.match(tips[0],/Forecast samples unavailable/);assert.doesNotMatch(tips[0],/warm|snow|storm|hydrated|umbrella|wind/i);
});

test('Suggestion groups label each date once and retain supported upcoming advice without repeated bullet dates',()=>{
  const {report,days}=suggestionFixture();days[1].low=-5;
  const groups=weather.suggestionGroups(report,days,suggestionNow);
  assert.deepEqual(groups.map(g=>g.heading),['TODAY 12/7','DAY1 12/8']);
  assert.equal(new Set(groups.map(g=>g.date)).size,groups.length);
  assert.ok(groups[0].tips.some(t=>t.includes('Snow indicated')));
  assert.ok(groups[1].tips.some(t=>t.includes('Extreme cold')));
  assert.ok(groups.flatMap(g=>g.tips).every(t=>!/TODAY|DAY1|12\/7|12\/8/.test(t)));
  assert.equal(groups.flatMap(g=>g.tips).filter(t=>t.includes('Snow indicated')).length,1);
});

test('Today-only presentation excludes upcoming hazards without changing forecast inputs or AI answers',()=>{
  const {report,days}=suggestionFixture();days[1].low=-5;days[2].storm=true;
  const before=JSON.stringify({report,days}),tips=weather.todaySuggestions(report,days,suggestionNow);
  assert.ok(tips.length>=3&&tips.length<=5);assert.match(tips.join(' '),/Snow indicated/);
  assert.doesNotMatch(tips.join(' '),/Extreme cold|Thunderstorms|DAY1|TODAY|12\/7/);
  assert.equal(JSON.stringify({report,days}),before);assert.match(weather.reply(report,'Will it snow tomorrow?'),/Snow appears/);
  assert.equal(weather.fullDate('2026-12-07'),'Monday, December 7, 2026');
  assert.equal(weather.fullDate('2026-01-01'),'Thursday, January 1, 2026');
});
