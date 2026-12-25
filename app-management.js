(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.JarvisAppManagement=api;}(globalThis,function(){
 'use strict';
 const AUTH='https://jarvis-auth-staging.hlao-xiong.workers.dev',held=new Set(['drive','sheets','notion','todoist']);
 function catalog(value,{youtubeManaged=false}={}){
  if(value?.ok!==true||value.schema!=='jarvis-app-catalog/v1'||!Number.isSafeInteger(value.revision)||value.revision<0||!Array.isArray(value.apps)||value.apps.length>110)throw Error('APP_CATALOG_INVALID');
  const seen=new Set(),apps=value.apps.map(app=>{
   if(!app||typeof app.id!=='string'||!/^[a-z][a-z0-9-]{1,63}$/.test(app.id)||seen.has(app.id)||held.has(app.id)||app.id==='youtube'&&!youtubeManaged||typeof app.name!=='string'||app.name.length>120||typeof app.icon!=='string'||app.icon.length>8||!Number.isSafeInteger(app.revision)||app.revision<0||!Array.isArray(app.viewers)||app.viewers.some(v=>!['html','pdf','document','spreadsheet','calendar','contacts','image','media','tasks','messages','files'].includes(v))||!Array.isArray(app.tools)||app.tools.length>32)throw Error('APP_CATALOG_INVALID');seen.add(app.id);
   const tools=app.tools.map(tool=>{if(typeof tool.id!=='string'||!/^[a-z][a-z0-9_]{1,63}$/.test(tool.id)||typeof tool.title!=='string'||tool.title.length>120||typeof tool.needsSelection!=='boolean')throw Error('APP_CATALOG_INVALID');return {id:tool.id,title:tool.title,needsSelection:tool.needsSelection};});return {id:app.id,name:app.name,icon:app.icon,revision:app.revision,viewers:[...app.viewers],tools};
  });return {revision:value.revision,apps,deferredApps:youtubeManaged?[]:[{id:'youtube',reason:'UNIFIED_MANAGEMENT_DEFERRED'}]};
 }
 function createClient({fetchImpl=globalThis.fetch,youtubeManaged=false}={}){
  const request=async(path,header,body,signal)=>{const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,7000);if(signal?.aborted)abort();signal?.addEventListener('abort',abort,{once:true});try{const response=await fetchImpl(AUTH+path,{method:'POST',credentials:'include',cache:'no-store',referrerPolicy:'no-referrer',headers:{'X-Jarvis-HUD':header,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:controller.signal}),data=await response.json();if(!response.ok){const error=Error(/^[A-Z_]{1,64}$/.test(data?.code||'')?data.code:'APP_SERVICE_UNAVAILABLE');error.status=response.status;throw error;}return data;}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}};
  return {catalog:async signal=>catalog(await request('/v1/apps/catalog','application-catalog',null,signal),{youtubeManaged}),read:async(app,tool,input,signal)=>{const data=await request('/v1/apps/read','application-read',{app,tool,input},signal);if(!data?.ok||data.result?.schema!=='jarvis-connect/v1')throw Error('APP_CONTENT_INVALID');return data.result;}};
 }
 function createSynchronizer({load,isUnlocked,isActive=()=>true,onCatalog,onError=()=>{},setIntervalImpl=setInterval,clearIntervalImpl=clearInterval,interval=5000}){
  let generation=0,pending=null,signature='',timer=null;
  const cancelPending=()=>{generation++;pending?.abort();pending=null;};
  const clear=(locked=false)=>{cancelPending();signature='';onCatalog({apps:[],revision:0,deferredApps:[{id:'youtube',reason:'UNIFIED_MANAGEMENT_DEFERRED'}]},{locked});};
  const check=async()=>{if(pending||!isUnlocked()||!isActive())return;const controller=new AbortController(),ticket=generation;pending=controller;try{const data=await load(controller.signal);if(ticket!==generation||!isUnlocked())return;const next=JSON.stringify(data);if(next!==signature){signature=next;onCatalog(data,{locked:false});}}catch(error){if(ticket===generation&&isUnlocked()){signature='';onCatalog({apps:[],revision:0,deferredApps:[{id:'youtube',reason:'UNIFIED_MANAGEMENT_DEFERRED'}]},{locked:false});onError(error);}}finally{if(pending===controller)pending=null;}};
  return {check,clear,cancelPending,start(){if(!timer)timer=setIntervalImpl(check,interval);void check();},dispose(){if(timer)clearIntervalImpl(timer);timer=null;clear(true);}};
 }
 return Object.freeze({catalog,createClient,createSynchronizer});
}));
