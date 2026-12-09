(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.jarvisWeather=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  'use strict';
  const auth='https://jarvis-auth-staging.hlao-xiong.workers.dev',connect='https://jarvis-connect-staging.hlao-xiong.workers.dev';
  const labels={WEATHER_LOCATION_REQUIRED:'Set your Weather location on the phone Connections page.',WEATHER_LOCATION_AMBIGUOUS:'More than one city matches. Include the state and country, or select a location on the phone.',WEATHER_NOT_CONFIGURED:'Weather is awaiting staging configuration.',WEATHER_KEY_REJECTED:'Weather provider configuration was rejected. Contact the owner.',WEATHER_LOCATION_NOT_FOUND:'Location not found. Try a city, state and country or a US ZIP code.',WEATHER_LOADING:'Weather is already refreshing. Wait a moment, then Refresh.',WEATHER_LOCATION_CHANGED:'Phone location changed. Refresh to use the new location.',WEATHER_SHARED_LIMIT:'Shared weather allowance reached. Please try later.',WEATHER_OWNER_LIMIT:'Too many refreshes. Wait one minute.',WEATHER_PROVIDER_LIMIT:'Weather provider limit reached. Please try later.',SESSION_UNAVAILABLE:'The approved glasses session is unavailable. Unlock JARVIS through the phone.',WEATHER_DEVICE_DENIED:'The approved glasses session could not be validated. Unlock JARVIS through the phone.',WEATHER_LOCKED:'Unlock JARVIS before reading weather.',WEATHER_NETWORK:'Weather network request failed. Refresh to retry.'};
  const errorText=code=>labels[code]||'Weather is temporarily unavailable. Refresh to retry.';
  const value=(n,suffix='')=>typeof n==='number'&&Number.isFinite(n)?Math.round(n)+suffix:'Not available';
  const probability=n=>typeof n==='number'?Math.round(n*100)+'%':'Not available';
  const clock=(seconds,offset=0)=>{if(!Number.isFinite(seconds))return 'Not available';const d=new Date((seconds+offset)*1000),h=d.getUTCHours();return `${h%12||12}:${String(d.getUTCMinutes()).padStart(2,'0')} ${h<12?'AM':'PM'}`;};
  const date=(seconds,offset=0)=>new Date((seconds+offset)*1000).toISOString().slice(0,10);
  const icon=id=>!Number.isFinite(id)?'?':id>=600&&id<700?'❄':id>=300&&id<600?'☂':id>=200&&id<300?'ϟ':id===800?'☀':'☁';
  function intent(text){return typeof text==='string'&&text.length<=1000&&!/\b(write|code|poem|story|pretend|imagine)\b/i.test(text)&&(/\b(weather|forecast)\b/i.test(text)||/\b(temperature|rain|snow)\b/i.test(text)&&/\b(what|will|is|does|how|today|tomorrow|tonight|weekend)\b/i.test(text));}
  function query(text){const match=text.match(/\bin\s+(.+?)(?:[?!]|$)/i);if(!match)return undefined;const q=match[1].replace(/\s+(?:today|tomorrow|tonight|this weekend|right now)\b.*$/i,'').trim();return q||undefined;}
  function reply(report,question){
    const offset=report.timezoneOffset,now=report.updatedAt/1000,today=date(now,offset),tomorrow=date(now+86400,offset);
    let intervals=report.intervals||[];
    if(/tomorrow/i.test(question))intervals=intervals.filter(x=>date(x.time,offset)===tomorrow);
    else if(/tonight/i.test(question))intervals=intervals.filter(x=>date(x.time,offset)===today&&new Date((x.time+offset)*1000).getUTCHours()>=18);
    else if(/weekend/i.test(question)){const local=new Date((now+offset)*1000),day=local.getUTCDay(),start=new Date(local);start.setUTCDate(start.getUTCDate()+(day===0?-1:day===6?0:6-day));const saturday=start.toISOString().slice(0,10),sunday=new Date(start.getTime()+86400000).toISOString().slice(0,10);intervals=intervals.filter(x=>[saturday,sunday].includes(date(x.time,offset)));}
    else intervals=intervals.filter(x=>date(x.time,offset)===today);
    let text=`${report.location}: ${value(report.temperature,'°F')}, ${report.description}. Feels like ${value(report.feelsLike,'°F')}. Updated ${clock(report.updatedAt/1000,offset)} local time.`;
    if(intervals.length){const pops=intervals.map(x=>x.pop).filter(x=>typeof x==='number');text+=` Available 3-hour forecast samples: ${value(Math.min(...intervals.map(x=>x.low??x.temperature)),'°F')}–${value(Math.max(...intervals.map(x=>x.high??x.temperature)),'°F')}; highest precipitation probability ${pops.length?probability(Math.max(...pops)):'not available'}.`;if(/snow/i.test(question))text+=intervals.some(x=>x.snow>0||x.id>=600&&x.id<700)?' Snow appears in the available samples.':'Snow is not indicated in the available samples; this is not a guarantee.';}
    else text+=' Requested forecast samples are not available within the five-day, three-hour forecast.';
    return text+' Probabilities concern precipitation, not specifically rain or snow. Samples may cover only part of a day. Weather data provided by OpenWeather (openweathermap.org).';
  }
  function createClient({fetchImpl=fetch,isUnlocked=()=>false}={}){
    let generation=0;const pending=new Map(),controllers=new Set();
    const request=async(url,options,timeout)=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);controllers.add(controller);try{const response=await fetchImpl(url,{...options,signal:controller.signal});return {response,data:await response.json()};}finally{clearTimeout(timer);controllers.delete(controller);}};
    return {clear(){generation++;for(const controller of controllers)controller.abort();controllers.clear();pending.clear();},read(query){
      if(!isUnlocked())return Promise.reject(Error('WEATHER_LOCKED'));
      const key=query||'',epoch=generation;if(pending.has(key))return pending.get(key);
      const task=(async()=>{
        const {response,data:handoff}=await request(auth+'/v1/connect/weather-read/handoff',{method:'POST',credentials:'include',headers:{'X-Jarvis-HUD':'weather-read'},cache:'no-store',referrerPolicy:'no-referrer'},10000);
        if(!response.ok||!handoff.handoff)throw Error(handoff.code||'SESSION_UNAVAILABLE');
        if(epoch!==generation||!isUnlocked())throw Error('WEATHER_LOCKED');
        const {response:weather,data:result}=await request(connect+'/v1/device/weather/read',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json','X-Jarvis-Weather-Handoff':handoff.handoff},body:JSON.stringify(query?{query}:{}),cache:'no-store',referrerPolicy:'no-referrer'},30000);
        if(!weather.ok)throw Error(result.code||'WEATHER_NETWORK');
        if(epoch!==generation||!isUnlocked())throw Error('WEATHER_LOCKED');
        if(typeof result.temperature!=='number'||!Array.isArray(result.intervals)||!Array.isArray(result.days))throw Error('WEATHER_INVALID_RESPONSE');return result;
      })().catch(error=>{throw Error(labels[error.message]?error.message:'WEATHER_NETWORK');}).finally(()=>{if(pending.get(key)===task)pending.delete(key);});pending.set(key,task);return task;
    }};
  }
  function attribution(document){const a=document.createElement('a');a.href='https://openweathermap.org';a.target='_blank';a.rel='noopener noreferrer';a.className='weather-attribution';a.dataset.appFocus='true';const img=document.createElement('img');img.src='./openweather-logo.png';img.alt='OpenWeather';img.width=100;img.height=43;a.append(img,document.createTextNode('Weather data provided by OpenWeather'));return a;}
  const finite=n=>typeof n==='number'&&Number.isFinite(n);
  function forecastDays(report,now=Date.now()){
    const offset=finite(report.timezoneOffset)?report.timezoneOffset:0,today=date(now/1000,offset),start=Date.parse(today+'T00:00:00Z');
    const samples=(report.intervals||[]).slice(0,40).filter(x=>finite(x.time));
    return Array.from({length:5},(_,index)=>{
      const iso=new Date(start+index*86400000).toISOString().slice(0,10),daySamples=samples.filter(x=>date(x.time,offset)===iso);
      const saved=(report.days||[]).find(x=>x.date===iso),conditions=new Map();
      for(const sample of daySamples){const key=sample.id??sample.description;const condition=conditions.get(key)||{id:sample.id,description:sample.description,count:0};condition.count++;conditions.set(key,condition);}
      const common=[...conditions.values()].sort((a,b)=>b.count-a.count)[0];
      const lows=daySamples.map(x=>finite(x.low)?x.low:x.temperature).filter(finite),highs=daySamples.map(x=>finite(x.high)?x.high:x.temperature).filter(finite);
      const pops=daySamples.map(x=>x.pop).filter(x=>finite(x)&&x>=0&&x<=1),winds=daySamples.map(x=>x.windMph).filter(x=>finite(x)&&x>=0);
      const count=new Set(daySamples.map(x=>x.time)).size||(Number.isInteger(saved?.samples)?saved.samples:0);
      const d=new Date(start+index*86400000);
      return {date:iso,day:index===0?'TODAY':['SUN','MON','TUE','WED','THU','FRI','SAT'][d.getUTCDay()],dateLabel:`${d.getUTCMonth()+1}/${d.getUTCDate()}`,sampleCount:count,partial:index===0||count<8,
        low:lows.length?Math.min(...lows):finite(saved?.low)?saved.low:null,high:highs.length?Math.max(...highs):finite(saved?.high)?saved.high:null,
        pop:pops.length?Math.max(...pops):finite(saved?.pop)&&saved.pop>=0&&saved.pop<=1?saved.pop:null,
        // Current wind is never substituted for a missing forecast wind field.
        windMph:winds.length?Math.max(...winds):finite(saved?.windMph)&&saved.windMph>=0?saved.windMph:null,
        id:common?.id??null,description:common?.description||saved?.description||'Forecast unavailable',
        storm:daySamples.some(x=>x.id>=200&&x.id<300),snow:daySamples.some(x=>x.snow>0||x.id>=600&&x.id<700),rain:daySamples.some(x=>x.rain>0||x.id>=300&&x.id<600)};
    });
  }
  function forecastSummary(days){
    const available=days.filter(d=>d.sampleCount>0),out=[];
    if(!available.length)return ['Forecast samples unavailable. Current conditions only.'];
    const wet=available.filter(d=>finite(d.pop)).sort((a,b)=>b.pop-a.pop)[0];
    if(wet)out.push(`Peak precipitation sample: ${probability(wet.pop)} · ${wet.day} ${wet.dateLabel}.`);
    for(const [field,label] of [['snow','Snow'],['rain','Rain / drizzle']]){const matches=available.filter(d=>d[field]);if(matches.length)out.push(`${label} indicated in samples: ${matches.map(d=>d.day+' '+d.dateLabel).join(', ')}.`);}
    let change=null;for(let i=0;i<available.length;i++)for(let j=i+1;j<available.length;j++){const before=available[i],after=available[j];if(!finite(before.high)||!finite(after.high))continue;const delta=after.high-before.high;if(Math.abs(delta)>=10&&(!change||Math.abs(delta)>Math.abs(change.delta)))change={before,after,delta};}
    if(change)out.push(`Sampled highs ${change.delta>0?'rise':'drop'} ${value(Math.abs(change.delta),'°F')}: ${change.before.day} → ${change.after.day}.`);
    const windy=available.filter(d=>finite(d.windMph)&&d.windMph>=20);if(windy.length)out.push(`Strong wind samples (20+ MPH): ${windy.map(d=>d.day+' '+d.dateLabel).join(', ')}.`);
    if(out.length===0)out.push('No precipitation or wind detail supplied for these forecast samples.');
    return out;
  }
  function suggestionItems(report,days=forecastDays(report),now=Date.now()){
    const candidates=[],fallback=[],today=days[0],offset=report.timezoneOffset||0;
    if(!today)return [];
    const add=(day,index,kind,rank,glyph,text)=>{if(index===0||rank>=20)candidates.push({index,kind,rank,text:`${glyph} ${text}`});};
    for(const [index,day] of days.entries()){
      const current=index===0,storm=day.storm||current&&report.id>=200&&report.id<300;
      const snow=day.snow||current&&report.id>=600&&report.id<700,rain=day.rain||current&&report.id>=300&&report.id<600;
      const temperatures=[day.low,day.high,...(current?[report.temperature,report.feelsLike]:[])].filter(finite);
      const low=temperatures.length?Math.min(...temperatures):null,high=temperatures.length?Math.max(...temperatures):null;
      const winds=[day.windMph,...(current?[report.windMph]:[])].filter(finite),wind=winds.length?Math.max(...winds):null;
      if(storm)add(day,index,'storm',100,'ϟ','Thunderstorms indicated—avoid outdoor activities during storms.');
      if(low!==null&&low<=0)add(day,index,'extreme-cold',90,'❄','Extreme cold—wear insulated clothing; limit prolonged outdoor exposure.');
      else if(low!==null&&low<=60)add(day,index,'cold',50,'❄',low<=50?'Cold conditions—dress warmly.':'Cool conditions—bring an extra layer.');
      if(snow)add(day,index,'snow',80,'❄','Snow indicated—allow extra travel time.');
      if(wind!==null&&wind>=25)add(day,index,'wind',70,'≋','Strong wind readings—secure loose outdoor items.');
      if(high!==null&&high>=85)add(day,index,'heat',60,'☀','Hot conditions—stay hydrated and wear light clothing.');
      if(rain&&!storm)add(day,index,'rain',55,'☂','Rain / drizzle indicated—bring an umbrella.');
      if(!rain&&!snow&&!storm&&finite(day.pop)&&day.pop>=.4)add(day,index,'precip-plan',20,'◌','Precipitation is possible—keep outdoor plans flexible.');
      const fair=current?report.id>=800&&report.id<=804:day.id>=800&&day.id<=804;
      if(fair&&!rain&&!snow&&!storm&&low!==null&&low>60&&high<=80&&wind!==null&&wind<15&&finite(day.pop)&&day.pop<=.2)add(day,index,'pleasant',10,'☀','Mild conditions—good conditions to consider outdoor activities.');
      else if(!rain&&!snow&&!storm&&low!==null&&low>60&&high<85)add(day,index,'mild',5,'◌','Mild temperatures—choose light layers for outdoor plans.');
    }
    // Action kinds are deduplicated across days, with today before significant
    // future changes. Extreme cold is a distinct upgrade over warm-layer advice.
    candidates.sort((a,b)=>(a.index===0?0:1)-(b.index===0?0:1)||b.rank-a.rank||a.index-b.index);
    const selected=[],seen=new Set();for(const candidate of candidates){if(seen.has(candidate.kind))continue;seen.add(candidate.kind);selected.push(candidate);if(selected.length===5)break;}
    if(finite(report.sunset)&&date(report.sunset,offset)===today.date)fallback.push(`☀ ${report.sunset>now/1000?`Sunset ${clock(report.sunset,offset)}—plan daylight activities before then.`:'After sunset—use visibility gear for evening walks.'}`);
    if(today.partial||!today.sampleCount)fallback.push(`◌ ${today.sampleCount?'Partial-day forecast':'Forecast samples unavailable'}—check conditions before a longer outing.`);
    for(const tip of fallback){if(selected.length>=3)break;selected.push({index:0,text:tip});}
    // Never pad missing data with invented conditions or repeat an action merely
    // to reach a count. Normal complete reports provide three to five tips.
    return selected.sort((a,b)=>a.index-b.index);
  }
  function suggestions(report,days=forecastDays(report),now=Date.now()){
    return suggestionItems(report,days,now).map(tip=>`${days[tip.index].day} ${days[tip.index].dateLabel}: ${tip.text}`);
  }
  function suggestionGroups(report,days=forecastDays(report),now=Date.now()){
    const groups=[];
    for(const tip of suggestionItems(report,days,now)){
      const day=days[tip.index];let group=groups.find(x=>x.date===day.date);
      if(!group){group={date:day.date,heading:`${day.day} ${day.dateLabel}`,tips:[]};groups.push(group);}
      group.tips.push(tip.text);
    }
    return groups;
  }
  const fullDate=iso=>new Intl.DateTimeFormat('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z'));
  function todaySuggestions(report,days=forecastDays(report),now=Date.now()){
    return suggestionItems(report,days.slice(0,1),now).map(tip=>tip.text);
  }
  function render(document,outlet,report){
    const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
    const reader=make('article','');reader.className='google-viewer weather-reader';reader.tabIndex=0;reader.dataset.appFocus='true';reader.setAttribute('aria-label','Weather details');
    const current=make('section','');current.className='weather-current';current.setAttribute('aria-label',"Today's Weather");
    const days=forecastDays(report),today=days[0];
    const header=make('header','');header.className='weather-current-header';
    const glyph=make('span',icon(report.id));glyph.className='weather-current-icon';glyph.setAttribute('aria-hidden','true');
    const dayLabel=make('p',fullDate(today.date));dayLabel.className='weather-date';
    const temperature=make('p',value(report.temperature,'°F'));temperature.className='weather-temperature';
    const conditions=make('p',report.description||'Conditions unavailable');conditions.className='weather-condition';
    header.append(make('h2',report.location||'Location unavailable'),dayLabel,glyph,temperature,conditions);current.append(header);
    const metrics=make('dl','');metrics.className='weather-metrics';
    const metric=(parent,label,text)=>{const pair=make('div','');pair.append(make('dt',label),make('dd',text));parent.append(pair);};
    metric(metrics,'◌ Feels like',value(report.feelsLike,'°F'));
    metric(metrics,'↕ Sampled hi / lo',`${value(today.high,'°')} / ${value(today.low,'°')}`);
    metric(metrics,'◌ Humidity',value(report.humidity,'%'));metric(metrics,'≋ Wind',value(report.windMph,' MPH'));
    metric(metrics,'☂ Precip · next 3h',probability(report.precipitationProbability));metric(metrics,'☂ Precip · today peak',probability(today.pop));
    current.append(metrics);
    const coverage=make('p',today.sampleCount?`PARTIAL · ${today.sampleCount} forecast samples · ${today.description}`:'Forecast samples unavailable');coverage.className='weather-coverage';current.append(coverage);
    if(finite(today.windMph)){const wind=make('p',`Forecast wind peak ${value(today.windMph,' MPH')}`);wind.className='weather-coverage';current.append(wind);}
    const sun=make('dl','');sun.className='weather-sun';metric(sun,'↗ Sunrise',clock(report.sunrise,report.timezoneOffset));metric(sun,'↘ Sunset',clock(report.sunset,report.timezoneOffset));current.append(sun);reader.append(current);
    const forecast=make('section','');forecast.className='weather-forecast';forecast.setAttribute('aria-label','Four-Day Forecast');forecast.append(make('h3','4-DAY FORECAST'));
    const accuracy=make('p','Sampled °F · peak 3h precip · PARTIAL = incomplete day');accuracy.className='weather-coverage';forecast.append(accuracy);
    const columns=make('div','');columns.className='weather-days';columns.setAttribute('role','group');columns.setAttribute('aria-label','Four-day forecast');
    for(const day of days.slice(1)){
      const card=make('section','');card.className='weather-day';card.tabIndex=0;card.dataset.weatherDay=day.date;card.setAttribute('aria-label',`${day.day} ${day.dateLabel} forecast`);
      card.append(make('h4',day.day),make('p',day.dateLabel));
      const badge=make('p',day.sampleCount?`${day.partial?'PARTIAL · ':''}${day.sampleCount} samples`:'NO SAMPLES');badge.className='weather-day-coverage';card.append(badge);
      const glyph=make('span',icon(day.id));glyph.className='weather-day-icon';glyph.setAttribute('role','img');glyph.setAttribute('aria-label',day.description);card.append(glyph,make('p',`Hi ${value(day.high,'°')}`),make('p',`Lo ${value(day.low,'°')}`),make('p',`Precip ${probability(day.pop)}`));columns.append(card);
    }
    forecast.append(columns);reader.append(forecast);
    const section=make('section','');section.className='weather-suggestions';
    section.append(make('h3',"TODAY'S JARVIS SUGGESTIONS"),make('p',fullDate(today.date)));
    const tips=todaySuggestions(report,days);if(tips.length){const list=make('ul','');list.className='weather-summary';for(const tip of tips)list.append(make('li',tip));section.append(list);}else section.append(make('p','Not enough weather detail for recommendations.'));
    reader.append(section);
    outlet.append(reader,attribution(document));return reader;
  }
  return {intent,query,reply,clock,icon,forecastDays,forecastSummary,suggestions,suggestionGroups,todaySuggestions,fullDate,createClient,errorText,render,attribution};
});
