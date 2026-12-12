(function exposeGoogleConnectors(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.jarvisGoogleConnectors=api;})(globalThis,function(){
  'use strict';
  const APPS=['gmail','google-calendar','google-contacts','google-drive','google-docs','google-sheets','google-tasks'];
  const CONNECTIVITY_TEST_COMMAND='__JARVIS_GOOGLE_CONNECTIVITY_TEST_V1__';
  const DEVICE_TTL_MS=30*24*60*60*1000;
  function commandHelp(value){
    const command=String(value||'').trim().replace(/^jarvis\b[\s,.:;-]*/i,'');
    if(command===CONNECTIVITY_TEST_COMMAND)return '';
    const lower=command.toLowerCase();
    if(/^(?:hi|hello|hey)(?:\s+jarvis)?[!?.\s]*$/i.test(command))return 'Hello. I can read your connected Gmail, Calendar, Contacts, Drive, Docs, Sheets, and Tasks. Try “show my latest five emails” or “what is on my calendar?”';
    if(!/\b(?:calendar|meetings?|appointments?|events?|e-?mail(?:s|ed)?|gmail|inbox|mail|messages?|contact|contacts|phone number|email address|spreadsheets?|sheets?|documents?|docs?|drive|file|files|folder|task|tasks|to-do|todo|reminder)\b/i.test(lower))return 'I can help with read-only Gmail, Calendar, Contacts, Drive, Docs, Sheets, and Tasks requests. Try “show my latest five emails” or “what is on my calendar?”';
    return '';
  }
  function indexedDbSessionStore(indexedDBImpl=globalThis.indexedDB){
    let opening;
    const open=()=>{if(!indexedDBImpl)return Promise.reject(new Error('storage unavailable'));if(!opening)opening=new Promise((resolve,reject)=>{const req=indexedDBImpl.open('jarvis-google-device-session',1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('sessions'))req.result.createObjectStore('sessions',{keyPath:'workerOrigin'});};req.onsuccess=()=>resolve(req.result);req.onerror=req.onblocked=()=>reject(new Error('storage unavailable'));});return opening;};
    const op=async(mode,action)=>{const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('sessions',mode),request=action(tx.objectStore('sessions'));tx.oncomplete=()=>resolve(request?.result);tx.onerror=tx.onabort=()=>reject(new Error('storage unavailable'));});};
    return {read:key=>op('readonly',s=>s.get(key)),write:value=>op('readwrite',s=>s.put(value)),remove:key=>op('readwrite',s=>s.delete(key))};
  }
  function normalizeOrigin(value){try{const u=new URL(String(value||''));if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||!u.hostname.endsWith('.workers.dev'))return'';return u.origin;}catch{return'';}}
  function normalizeCompanionUrl(value){try{const u=new URL(String(value||''));if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/connect-apps.html'||u.search||u.hash||!u.hostname.endsWith('.ts.net'))return'';return u.href;}catch{return'';}}
  function createGoogleConnectorClient({workerOrigin,enabled=false,fetchImpl=globalThis.fetch,now=Date.now,pollMs=1000,maxWaitMs=45000,requestTimeoutMs=10000,storage=indexedDbSessionStore()}={}){
    const base=normalizeOrigin(workerOrigin);let pairing=null,deviceToken='',deviceId='',renewalToken='',deviceExpiresAt=0,expiresAt=0,apps=[],persistent=false,renewInFlight=null,restoreInFlight=null,lastResult=null;
    const request=async(path,{method='GET',body,token='',headers:extraHeaders={},signal}={})=>{
      if(!enabled||!base)throw new Error('Google Apps relay is not configured.');
      const diagnosticPath=path.replace(/^\/v1\/hud\/commands\/[a-f0-9]{40}$/, '/v1/hud/commands/:jobId');
      const label=`Google Apps ${method} ${diagnosticPath}`;
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),requestTimeoutMs);
      const abort=()=>controller.abort();if(signal?.aborted)abort();signal?.addEventListener('abort',abort,{once:true});
      let r,data;
      try {
        r=await fetchImpl(`${base}${path}`,{method,signal:controller.signal,mode:'cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',headers:{Accept:'application/json',...(body!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{}),...extraHeaders},...(body!==undefined?{body:JSON.stringify(body)}:{})});
        try{data=await r.json();}catch{if(controller.signal.aborted)throw new Error('timeout');data=null;}
      } catch {
        const reason=controller.signal.aborted?'timed out':globalThis.navigator?.onLine===false?'failed because this device is offline':'could not reach the relay; check network, DNS, or browser CORS restrictions';
        const error=new Error(`${label} ${reason}. Relay: ${new URL(base).hostname}. Retry the request when connectivity returns.`);error.category=controller.signal.aborted?'network-timeout':'network-unreachable';throw error;
      } finally {clearTimeout(timer);signal?.removeEventListener('abort',abort);}
      if(!r.ok){const hint=r.status===401?'Authorization expired or revoked. Restore the saved approval or pair again on your phone.':r.status===403?'HUD origin or authorization denied.':r.status===410?'Pairing or request expired or already used. Start fresh phone approval.':r.status===429?'Too many requests. Wait before retrying.':r.status>=500?'Relay unavailable or not configured. Try again later.':'Relay request rejected.';const e=new Error(`${label}: HTTP ${r.status}. ${hint}`);e.status=r.status;throw e;}
      if(!data||typeof data!=='object'||Array.isArray(data))throw new Error(`${label}: relay returned invalid JSON.`);
      return data;
    };
    const persist=async()=>{try{await storage.write({workerOrigin:base,deviceId,renewalToken,deviceExpiresAt});persistent=true;return true;}catch{persistent=false;return false;}};
    // Do not let a stale tab erase a replacement capability saved by a newer
    // renewal. This matters because renewal capabilities are single-use.
    const clear=()=>{const savedRenewalToken=renewalToken;pairing=null;deviceToken='';deviceId='';renewalToken='';deviceExpiresAt=0;expiresAt=0;apps=[];persistent=false;lastResult=null;void (async()=>{try{const saved=await storage.read(base);if(!savedRenewalToken||saved?.renewalToken===savedRenewalToken)await storage.remove(base);}catch{}})();};
    const acceptRenewal=async value=>{if(typeof value.deviceId!=='string'||!/^hud_[a-f0-9]{32}$/.test(value.deviceId)||typeof value.accessToken!=='string'||!/^[a-f0-9]{64}$/.test(value.accessToken)||typeof value.renewalToken!=='string'||!/^[a-f0-9]{64}$/.test(value.renewalToken)||!Number.isFinite(value.expiresAt)||value.expiresAt<=now()||value.expiresAt>now()+910000||!Number.isFinite(value.deviceExpiresAt)||value.deviceExpiresAt<value.expiresAt||value.deviceExpiresAt>now()+DEVICE_TTL_MS||!Array.isArray(value.apps)||!value.apps.length||value.apps.some(app=>!APPS.includes(app)))throw new Error('Relay returned an invalid device renewal.');deviceId=value.deviceId;deviceToken=value.accessToken;renewalToken=value.renewalToken;expiresAt=value.expiresAt;deviceExpiresAt=value.deviceExpiresAt;apps=[...value.apps];await persist();return true;};
    const renew=async()=>{
      if(renewInFlight)return renewInFlight;
      renewInFlight=(async()=>{
        if(!deviceId||!renewalToken||deviceExpiresAt<=now()){clear();return false;}
        try{return await acceptRenewal(await request('/v1/hud/renew',{method:'POST',body:{deviceId,renewalToken}}));}
        catch(error){if(error.status===401){clear();return false;}throw error;}
      })().finally(()=>{renewInFlight=null;});
      return renewInFlight;
    };
    const binaryRead=async(number,offset,length,{signal,pdfRef}={})=>{
      if(!Number.isInteger(number)||number<1||number>10||!Number.isInteger(offset)||offset<0||!Number.isInteger(length)||length<1||length>262144)throw new Error('Document range is invalid.');
      if(signal?.aborted)throw new Error('Viewer request cancelled.');
      if(pdfRef!==undefined&&(typeof pdfRef!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(pdfRef)))throw new Error('Document reference is invalid.');
      if(!deviceToken||expiresAt<=now()){if(!await renew())throw new Error('Glasses authorization expired.');}
      const read=async()=>{const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,requestTimeoutMs);if(signal?.aborted)abort();signal?.addEventListener('abort',abort,{once:true});
        try{const r=await fetchImpl(`${base}/v1/device/documents/content`,{method:'POST',signal:controller.signal,mode:'cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',headers:{Accept:'application/octet-stream, application/json','Content-Type':'application/json','X-Jarvis-HUD':'connected-apps',Authorization:`Bearer ${deviceToken}`},body:JSON.stringify({number,offset,length,...(pdfRef?{pdfRef}:{})})});
          if(!r.ok){const error=new Error('Document content request was denied.');error.status=r.status;throw error;}
          const mime=String(r.headers.get('Content-Type')||'').split(';')[0].toLowerCase();
          if(mime==='application/json'){const value=await r.json();return {state:typeof value?.state==='string'?value.state:'unavailable',...(value?.diagnostic?{diagnostic:{stage:String(value.diagnostic.stage||'document-content').slice(0,40),category:String(value.diagnostic.category||'unavailable').slice(0,40)}}:{})};}
          const allowed=/^(application\/(?:pdf|vnd\.openxmlformats-officedocument\.(?:wordprocessingml\.document|spreadsheetml\.sheet)|vnd\.ms-excel|vnd\.oasis\.opendocument\.spreadsheet)|image\/(?:jpeg|png|gif|webp)|text\/(?:plain|markdown|csv|tab-separated-values))$/;
          if(!allowed.test(mime)){await r.body?.cancel?.();return {state:'unsupported'};}
          const reader=r.body?.getReader();if(!reader)throw new Error('Document body is unavailable.');const chunks=[];let size=0;try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>length){await reader.cancel();throw new Error('Document range exceeded its limit.');}chunks.push(next.value);}}finally{reader.releaseLock();}
          if(!size)throw new Error('Document body is empty.');const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
          const range=String(r.headers.get('Content-Range')||'').match(/^bytes\s+(\d+)-(\d+)\/(\d+)$/i);
          if(!range){if(offset===0&&r.status===200)return {state:'content',bytes,mime,start:0,end:size-1,total:size,partial:false};return {state:'range_unsupported',diagnostic:{stage:'document-range',category:'missing-content-range'}};}
          const start=Number(range[1]),end=Number(range[2]),total=Number(range[3]);if(r.status!==206||start!==offset||end!==offset+size-1||!Number.isSafeInteger(total)||end>=total)throw new Error('Document range response is invalid.');
          return {state:'content',bytes,mime,start,end,total,partial:total>size};
        }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
      };
      try{return await read();}catch(error){if(signal?.aborted||error.status!==401||!await renew())throw error;return read();}
    };
    return Object.freeze({
      available:()=>Boolean(enabled&&base),paired:()=>Boolean(deviceToken&&expiresAt>now()),get apps(){return [...apps];},get expiresAt(){return expiresAt;},get persistent(){return persistent;},get lastResult(){return lastResult?{...lastResult,...(lastResult.diagnostic?{diagnostic:{...lastResult.diagnostic}}:{})}:null;},commandHelp,clear,
      // Document reads reuse the existing in-memory approved-device bearer.
      // Only server-selected ordinal operations may cross this boundary.
      documentPreview:async({target,number,timeZone,rowStart,columnStart,tabIndex,blockStart,resourceRef,signal}={})=>{if(!['drive','folder','document','spreadsheet','folder-back'].includes(target)||!Number.isInteger(number)||number<1||number>10)throw new Error('Document selection is invalid.');if(!deviceToken||expiresAt<=now()){if(!await renew())throw new Error('Glasses authorization expired. Restore the saved approval or pair again on the phone.');}const validWindow=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;const body={target,number,...(validWindow(blockStart,0,9999)?{blockStart}:{}),...(typeof resourceRef==='string'&&/^[A-Za-z0-9_-]{43}$/.test(resourceRef)?{resourceRef}:{}),...(typeof timeZone==='string'&&timeZone.length<=64?{timeZone}:{}),...(validWindow(rowStart,1,1000000)?{rowStart}:{}),...(validWindow(columnStart,1,16384)?{columnStart}:{}),...(validWindow(tabIndex,0,19)?{tabIndex}:{})};const send=()=>request('/v1/device/documents/preview',{method:'POST',body,token:deviceToken,signal,headers:{'X-Jarvis-HUD':'connected-apps'}});try{return await send();}catch(error){if(error.status!==401||!await renew())throw error;return send();}},
      documentRange:async(number,offset=0,length=262144,options={})=>{const value=await binaryRead(number,offset,length,options);return value.state==='content'&&value.mime!=='application/pdf'?{state:'unsupported'}:value;},
      documentContent:async(number,options={})=>{const first=await binaryRead(number,0,262144,options);if(first.state!=='content')return first;if(first.total>8*1024*1024)return {state:'too_large'};const chunks=[first.bytes];let offset=first.end+1;while(offset<first.total){const next=await binaryRead(number,offset,262144,options);if(next.state!=='content'||next.mime!==first.mime||next.total!==first.total)return {state:'unavailable'};chunks.push(next.bytes);offset=next.end+1;}return {state:'content',blob:new Blob(chunks,{type:first.mime}),mime:first.mime,total:first.total};},
      // The caller obtains this response only through the existing HttpOnly
      // owner-session route. Validation and persistence are identical to a
      // normal phone-approved pairing response; no owner credential is kept.
      adopt: async(value)=>acceptRenewal(value),
      restore:async()=>{
        if(restoreInFlight)return restoreInFlight;
        restoreInFlight=(async()=>{
          const validSaved=value=>value&&value.workerOrigin===base&&typeof value.deviceId==='string'&&/^hud_[a-f0-9]{32}$/.test(value.deviceId)&&typeof value.renewalToken==='string'&&/^[a-f0-9]{64}$/.test(value.renewalToken)&&Number.isFinite(value.deviceExpiresAt)&&value.deviceExpiresAt>now()&&value.deviceExpiresAt<=now()+DEVICE_TTL_MS;
          const load=async()=>{let saved;try{saved=await storage.read(base);}catch{return null;}if(!validSaved(saved))return null;deviceId=saved.deviceId;renewalToken=saved.renewalToken;deviceExpiresAt=saved.deviceExpiresAt;return saved;};
          let saved=await load();
          if(!saved){try{const present=await storage.read(base);if(present)clear();return{paired:false,storageAvailable:true};}catch{return{paired:false,storageAvailable:false};}}
          const attemptedToken=saved.renewalToken;
          try{
            if(await renew())return{paired:true,storageAvailable:true,apps:[...apps]};
            // Another tab may have won the single-use renewal race. Re-read once
            // before showing a re-pair prompt; clear() never deletes a newer token.
            saved=await load();
            if(saved&&saved.renewalToken!==attemptedToken)return{paired:false,storageAvailable:true,transient:true};
            return{paired:false,storageAvailable:true};
          }catch{return{paired:false,storageAvailable:true,transient:true};}
        })().finally(()=>{restoreInFlight=null;});
        return restoreInFlight;
      },
      startPairing:async(requested=APPS)=>{if(!enabled||!base)throw new Error('Google Apps relay is not configured.');const selected=[...new Set(requested)];if(!selected.length||selected.some(app=>!APPS.includes(app)))throw new Error('Choose valid Google apps.');clear();const value=await request('/v1/hud/pairings',{method:'POST',body:{apps:selected}});if(typeof value.pairingId!=='string'||!/^[a-f0-9]{48}$/.test(value.pairingId)||typeof value.pairingAlias!=='string'||!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(value.pairingAlias)||typeof value.pollSecret!=='string'||!/^[a-f0-9]{64}$/.test(value.pollSecret)||!/^[0-9]{8}$/.test(value.userCode)||!Number.isFinite(value.expiresAt)||value.expiresAt<=now()||value.expiresAt>now()+210000)throw new Error('Relay returned an invalid or overlong pairing challenge.');pairing={id:value.pairingId,alias:value.pairingAlias,poll:value.pollSecret,code:value.userCode,expiresAt:value.expiresAt};return {pairingAlias:pairing.alias,userCode:pairing.code,expiresAt:pairing.expiresAt};},
      pollPairing:async()=>{if(!pairing||pairing.expiresAt<=now()){clear();throw new Error('Pairing expired. Start a new request.');}const value=await request('/v1/hud/pairings/poll',{method:'POST',body:{pairingId:pairing.id,pollSecret:pairing.poll}});if(value.status==='pending')return {paired:false};if(value.status!=='paired'){clear();throw new Error('Relay returned an invalid device authorization.');}pairing=null;await acceptRenewal(value);return {paired:true,apps:[...apps],expiresAt,deviceExpiresAt,persistent};},
      runCommand:async(message,{structured=false,signal}={})=>{const command=String(message||'').trim(),help=commandHelp(command);if(help)return help;lastResult=null;if(!deviceToken||expiresAt<=now()){if(!await renew())throw new Error('Glasses authorization expired. Restore the saved approval or pair again on the phone.');}if(!command||command.length>1200)throw new Error('Enter a command of 1 to 1,200 characters.');const commandId=[...crypto.getRandomValues(new Uint8Array(20))].map(value=>value.toString(16).padStart(2,'0')).join('');const timeZone=(()=>{try{const value=Intl.DateTimeFormat().resolvedOptions().timeZone;return typeof value==='string'&&/^[A-Za-z_+\-/]{1,64}$/.test(value)?value:'UTC';}catch{return'UTC';}})();const acceptResult=value=>{if(typeof value?.content!=='string'||value.content.length>5000)throw new Error('Relay returned an invalid command result.');const status=/^[a-z_]{1,40}$/.test(value.status||'')?value.status:'completed';const diagnostic=value.diagnostic&&typeof value.diagnostic==='object'&&['provider-read','provider-response','grant-read','grant-refresh'].includes(value.diagnostic.stage)&&/^[a-z0-9_-]{1,48}$/.test(value.diagnostic.category||'')&&(value.diagnostic.providerStatus===undefined||Number.isInteger(value.diagnostic.providerStatus)&&value.diagnostic.providerStatus>=400&&value.diagnostic.providerStatus<=599)?{stage:value.diagnostic.stage,category:value.diagnostic.category,...(value.diagnostic.providerStatus===undefined?{}:{providerStatus:value.diagnostic.providerStatus})}:undefined;lastResult={status,...(diagnostic?{diagnostic}:{})};if(!structured)return value.content.slice(0,5000);const presentation={content:value.content.slice(0,5000),status,...(diagnostic?{diagnostic}:{})};for(const key of ['calendar','email','viewer','viewerStatus','mailbox'])if(value[key]&&typeof value[key]==='object')presentation[key]=value[key];return presentation;};let queued;try{queued=await request('/v1/hud/commands',{method:'POST',body:{message:command,commandId,timeZone},token:deviceToken,signal});}catch(error){if(error.status!==401||!await renew())throw error;queued=await request('/v1/hud/commands',{method:'POST',body:{message:command,commandId,timeZone},token:deviceToken,signal});}if(queued.status==='complete')return acceptResult(queued.result);if(typeof queued.jobId!=='string'||!/^[a-f0-9]{40}$/.test(queued.jobId))throw new Error('Relay returned an invalid command receipt.');const end=now()+maxWaitMs;while(now()<end){if(signal?.aborted)throw new Error('Viewer request cancelled.');let result;try{result=await request(`/v1/hud/commands/${queued.jobId}`,{token:deviceToken,signal});}catch(error){if(error.status!==401||!await renew())throw error;result=await request(`/v1/hud/commands/${queued.jobId}`,{token:deviceToken,signal});}if(result.status==='complete')return acceptResult(result.result);await new Promise(resolve=>setTimeout(resolve,pollMs));}throw new Error('Google lookup is taking too long. Try again.');},
    });
  }
  return {APPS,CONNECTIVITY_TEST_COMMAND,commandHelp,normalizeOrigin,normalizeCompanionUrl,indexedDbSessionStore,createGoogleConnectorClient};
});
