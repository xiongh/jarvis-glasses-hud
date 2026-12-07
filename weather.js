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
    let generation=0;const pending=new Map();
    const request=async(url,options,timeout)=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);try{const response=await fetchImpl(url,{...options,signal:controller.signal});return {response,data:await response.json()};}finally{clearTimeout(timer);}};
    return {clear(){generation++;pending.clear();},read(query){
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
  function render(document,outlet,report){
    const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
    const reader=make('article','');reader.className='google-viewer weather-reader';reader.tabIndex=0;reader.dataset.appFocus='true';reader.setAttribute('aria-label','Weather details');
    reader.append(make('h2',`${icon(report.id)} ${report.location}`),make('h3',`${value(report.temperature,'°F')} · ${report.description}`));
    for(const line of [`Feels like ${value(report.feelsLike,'°F')}`,`Humidity ${value(report.humidity,'%')} · Wind ${value(report.windMph,' MPH')}`,`Next 3-hour precipitation probability: ${probability(report.precipitationProbability)}`,`Sunrise ${clock(report.sunrise,report.timezoneOffset)} · Sunset ${clock(report.sunset,report.timezoneOffset)}`,`Last updated ${date(report.updatedAt/1000,report.timezoneOffset)} ${clock(report.updatedAt/1000,report.timezoneOffset)} local${report.cached?' · cached':''}`])reader.append(make('p',line));
    reader.append(make('h3','FIVE-DAY SAMPLED SUMMARY'));
    for(const d of report.days)reader.append(make('p',`${d.date} · ${value(d.low,'°F')}–${value(d.high,'°F')} · precipitation up to ${probability(d.pop)} · ${d.samples} samples · ${d.description}`));
    reader.append(make('h3','THREE-HOUR FORECAST'));
    for(const x of report.intervals)reader.append(make('p',`${date(x.time,report.timezoneOffset)} ${clock(x.time,report.timezoneOffset)} · ${value(x.temperature,'°F')} · ${x.description} · precipitation ${probability(x.pop)}`));
    if(!report.intervals.length)reader.append(make('p','Forecast unavailable. Current conditions remain available.'));
    reader.append(make('p',report.limitations));outlet.append(reader,attribution(document));return reader;
  }
  return {intent,query,reply,clock,icon,createClient,errorText,render,attribution};
});
