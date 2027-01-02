if(typeof window!=='undefined'&&typeof location!=='undefined')Object.defineProperty(window,'m23CameraCheck',{value:location.hash==='#camera-check'});
(function exposeGlassesUnlock(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.jarvisPhoneUnlock = api;
}(globalThis, function createGlassesUnlock() {
  'use strict';
  const b64urlToBytes = (value) => {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid WebAuthn challenge.');
    const padded = `${value}${'='.repeat((4 - value.length % 4) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
  };
  const bytesToB64url = (value) => {
    let binary = ''; for (const byte of new Uint8Array(value)) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  function trustedWorker(config, location) {
    const hudOrigin = typeof config?.hudOrigin === 'string' ? config.hudOrigin : 'https://xiongh.github.io';
    if (config?.enabled !== true || typeof config.workerUrl !== 'string' || location?.origin !== hudOrigin) return '';
    try { const url = new URL(config.workerUrl); return url.protocol === 'https:' && url.origin === config.workerUrl.replace(/\/$/, '') && url.hostname.endsWith('.workers.dev') ? url.origin : ''; } catch { return ''; }
  }
  async function request(fetchImpl, worker, path, body, options = {}) {
    const controller = Number.isInteger(options.timeoutMs) && options.timeoutMs > 0 && typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), options.timeoutMs) : null;
    let response,data;
    try { response = await fetchImpl(`${worker}${path}`, { method: options.method || 'POST', mode: 'cors', credentials: options.credentials || 'omit', cache: path === '/v1/hud/session/status' && (!options.method || options.method === 'POST') && options.credentials === 'include' && options.headers?.['X-Jarvis-HUD'] === 'status' ? 'default' : 'no-store', headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }, ...(controller ? { signal: controller.signal } : {}), ...(body === undefined ? {} : { body: JSON.stringify(body || {}) }) }); data = await response.json().catch(() => ({})); }
    catch (cause) { const error = new Error(controller?.signal.aborted ? 'JARVIS authorization check timed out.' : 'JARVIS authorization request could not be completed.'); error.cause = cause; throw error; }
    finally { if (timer !== null) clearTimeout(timer); }
    if (!response.ok) { const error = new Error(data.error || 'JARVIS approval request failed.'); error.status = response.status; const retryAfter = Number(response.headers?.get?.('Retry-After')); if (Number.isFinite(retryAfter) && retryAfter > 0) error.retryAfterMs = retryAfter * 1000; throw error; }
    return data;
  }
  function toPublicKey(options) {
    return { ...options, challenge: b64urlToBytes(options.challenge), allowCredentials: (options.allowCredentials || []).map((item) => ({ ...item, id: b64urlToBytes(item.id) })) };
  }
  function serializeAssertion(credential) {
    return { id: credential.id, rawId: bytesToB64url(credential.rawId), type: credential.type,
      response: { clientDataJSON: bytesToB64url(credential.response.clientDataJSON), authenticatorData: bytesToB64url(credential.response.authenticatorData), signature: bytesToB64url(credential.response.signature), userHandle: credential.response.userHandle ? bytesToB64url(credential.response.userHandle) : undefined },
      clientExtensionResults: credential.getClientExtensionResults?.() || {} };
  }
  function mountPhone(documentObject, { windowObject = globalThis.window, fetchImpl = globalThis.fetch, navigatorObject = globalThis.navigator } = {}) {
    const form = documentObject?.querySelector?.('#phone-unlock-form'); if (!form) return null;
    const input = documentObject.querySelector('#unlock-code'); const status = documentObject.querySelector('#phone-unlock-status'); const button = documentObject.querySelector('#approve-unlock'); const verifyButton = documentObject.querySelector('#phone-unlock-verify');
    const worker = trustedWorker(windowObject.JARVIS_AUTH_CONFIG, windowObject.location);
    let pending = null;
    const say = (message) => { status.textContent = message; };
    const recoveryOptions = windowObject.location?.origin === 'https://jarvis-hud-staging.hlao-xiong.workers.dev' ? { credentials: 'include', headers: { 'X-Jarvis-HUD': 'glasses-recovery' } } : {};
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const code = String(input.value || '').trim();
      if (!worker) { say('Phone approval is not configured for this trusted JARVIS release.'); return; }
      if (!/^\d{8}$/.test(code)) { say('Enter the 8-digit code shown in the glasses.'); return; }
      if (!navigatorObject.credentials?.get || !windowObject.PublicKeyCredential) { say('This iPhone browser does not support passkeys. Use current Safari on your iPhone.'); return; }
      button.disabled = true;
      try {
        say('Checking the glasses request…');
        const start = await request(fetchImpl, worker, '/v1/glasses/unlock/options', { code }, recoveryOptions);
        if (start.options?.userVerification !== 'required') throw new Error('JARVIS did not require verified iPhone approval.');
        pending = { ...start, code };
        form.hidden = true; verifyButton.hidden = false;
        say('Tap Continue to approve with Face ID, Touch ID, or your device passcode.');
      } catch (error) { say(error?.message || 'Could not verify the glasses request.'); }
      finally { button.disabled = false; }
    });
    verifyButton.addEventListener('click', () => {
      if (!worker || !pending || !navigatorObject.credentials?.get) { say('Enter a current glasses code before approving.'); return; }
      // Invoke WebAuthn synchronously in this trusted tap handler. Do not put a
      // network await between iOS user activation and credentials.get().
      let ceremony;
      try { ceremony = navigatorObject.credentials.get({ publicKey: toPublicKey(pending.options) }); }
      catch (error) { say(error?.message || 'iPhone passkey approval could not start.'); return; }
      verifyButton.disabled = true; say('Complete the iPhone passkey prompt…');
      void (async () => {
        try {
          const credential = await ceremony;
          if (!credential) throw new Error('Passkey approval was canceled. Tap Continue to try again.');
          say('Verifying the signed approval…');
          const approval = await request(fetchImpl, worker, '/v1/glasses/unlock/approve', { transactionId: pending.transactionId, code: pending.code, challengeId: pending.challengeId, response: serializeAssertion(credential) }, recoveryOptions);
          form.hidden = true; verifyButton.hidden = true; pending = null;
          say(approval.pairingOnly?'Pairing approved. Use Log In under Glasses in the Phone Hub.':'Approved. JARVIS will unlock on the glasses automatically.');
          if (windowObject.location?.origin === 'https://jarvis-hud-staging.hlao-xiong.workers.dev') windowObject.location.assign('https://jarvis-hud-staging.hlao-xiong.workers.dev/staging-apps-connect');
        } catch (error) { say(error?.name === 'NotAllowedError' ? 'Passkey approval was canceled or unavailable. Tap Continue to try again before the glasses code expires.' : error?.message || 'Approval could not be verified.'); }
        finally { verifyButton.disabled = false; }
      })();
    });
    return { worker, status };
  }
  function mountGlasses(documentObject, { windowObject = globalThis.window, navigatorObject = globalThis.navigator, fetchImpl = globalThis.fetch, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
    const lock = documentObject?.getElementById?.('jarvis-session-lock'); const app = documentObject?.getElementById?.('jarvis-glasses-hud');
    if (!lock || !app) return null;
    const title = documentObject.getElementById('lock-title'); const status = documentObject.getElementById('lock-status'); const code = documentObject.getElementById('lock-code'); const retry = documentObject.getElementById('lock-retry'); const faceId = documentObject.getElementById('lock-face-id'); const phoneUnlock = documentObject.getElementById('lock-phone-unlock'); const manualLock = documentObject.getElementById('hud-lock'); const diagnostics = documentObject.getElementById('hud-auth-diagnostics');
    const worker = trustedWorker(windowObject.JARVIS_AUTH_CONFIG, windowObject.location);
    const POLL_INTERVAL_MS = 6_000; const POLL_BACKOFF_MIN_MS = 10_000; const POLL_BACKOFF_MAX_MS = 30_000; const SESSION_WATCH_INTERVAL_MS = windowObject.m23CameraCheck===true ? 5_500 : 3_000;
    let timer = null; let expiryTimer = null; let sessionTimer = null; let sessionGeneration = 0; let expiry = 0; let generation = 0; let busy = false; let unlocked = false; let pollInFlight = false; let pollDelay = POLL_INTERVAL_MS; let restoreInFlight = null;
    // A refresh may briefly dispatch visibilitychange while the browser is
    // restoring its page.  That must not classify a still-valid cookie as
    // locked before the server-side restore request has answered.
    const JarvisVisionCapture=(()=>{  'use strict';
  const release=stream=>stream?.getTracks().forEach(track=>track.stop());

  // The first 64 bytes are the existing probe. A small luminance plane
  // disambiguates local edits. Never infer text or persist this plane.
  const W=160,H=120,N=W*H;
  function similarDetail(a,b){
    // Repeated identical frames need no motion or contrast evaluation.
    let same=0;
    while(same<a.length&&a[same]===b[same])same++;
    if(same===a.length)return true;
    let delta=0;
    for(let i=64;i<N+64;i++)delta+=a[i]-b[i];
    const bias=Math.round(delta/N);
    if(Math.abs(bias)>25)return false;
    let strong=0,coarse=0,cluster=false,energy=0,tiles=0;
    for(let i=0;i<64;i++)if(Math.abs(a[i]-b[i]-bias)>20)coarse++;
    for(let y=0,i=64;y<H;y++){
      for(let x=0;x<W;x++,i++){
        const d=a[i]-b[i]-bias;
        energy+=d*d;
        if(Math.abs(d)>24){strong++;tiles|=1<<((y>>5)*4+(x>>6));}
        if(!cluster&&x&&y&&Math.abs(d)+Math.abs(a[i-1]-b[i-1]-bias)+
          Math.abs(a[i-W]-b[i-W]-bias)+Math.abs(a[i-W-1]-b[i-W-1]-bias)>=64)cluster=true;
      }
    }
    if(!cluster&&coarse<3)return true;
    // Require broad supporting evidence before treating a whole-frame
    // translation as jitter. Do not align a single moving object away.
    let support=0;
    for(;tiles;tiles&=tiles-1)support++;
    if(strong<180||support<6)return false;
    const limit=energy*0.23;
    for(const offset of [1,-1,W,-W,W+1,W-1,-W+1,-W-1]){
      let residual=0;
      for(let y=1;y<H-1&&residual<limit;y++){
        const end=64+(y+1)*W-1;
        for(let i=end-W+2;i<end;i++){
          const diff=a[i]-b[i+offset]-bias;
          residual+=diff*diff;
          if(Math.abs(diff)>90)residual=limit;
          if(residual>=limit)break;
        }
      }
      if(residual<limit)return true;
    }
    return false;
  }

  // Only for choosing a local snapshot. Scene comparisons keep their own
  // stricter test. Compare against a fixed anchor so slow drift accumulates.
  function steadyView(a,b){
    if(!a)return false;
    for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){
      const offset=y*W+x;
      let residual=0,outliers=0;
      for(let row=4;row<H-4;row+=4){
        for(let i=64+row*W+4,end=i+W-8;i<end;i+=4){
          const j=i+offset;
          const d=Math.abs(a[i]+a[i+1]+a[i+W]+a[i+W+1]-b[j]-b[j+1]-b[j+W]-b[j+W+1]);
          residual+=d;
          if(d>96)outliers++;
        }
        if(outliers>45||residual>24500)break;
      }
      if(outliers<=45&&residual<=24500)return true;
    }
    return false;
  }

  // The Connect assistance contract confirms stability on two matching
  // observations. Retain just that frame, then suppress further duplicates.
  function frameGate(own=false){
    let candidate=null,last=null,pending=null;
    const stable=own?new Uint8Array(64+N):null, next=own?new Uint8Array(64+N):null;
    const retain=(key,dest)=>{if(!dest)return key;dest.set(key);return dest;};
    const similar=(a,b)=>{
      if(!a||!b||a.length!==b.length)return false;
      if(a.length===64+N)return similarDetail(a,b);
      let changed=0;
      for(let i=0;i<a.length;i++)if(Math.abs(a[i]-b[i])>20)changed++;
      return changed<3;
    };
    return {
      observe(key,local=false){
        if(similar(last,key)){candidate=null;pending=null;return 'unchanged';}
        if(!(local?steadyView(candidate,key):similar(candidate,key))){candidate=retain(key,next);pending=null;return 'unstable';}
        return pending?'confirm':'send';
      },
      buffered:()=>pending,
      sent(frame,key){
        if(pending){last=retain(key,stable);candidate=null;pending=null;}
        else pending=frame;
      },
      discard(key){last=retain(key,stable);candidate=null;pending=null;},
      reset(){candidate=null;last=null;pending=null;stable?.fill(0);next?.fill(0);}
    };
  }

  // Intent only selects local observation cadence. It grants no capability.
  function reply(payload){
    if(typeof payload!=='string'||payload.length>320)throw Error('invalid result');
    const tag=/^(stop|more|auto)\|/.exec(payload);
    const text=tag?payload.slice(tag[0].length):payload;
    if(text.length>300||!text.trim())throw Error('invalid result');
    return {text,directive:tag?.[1]}
  }
  function strategy(goal='',prior=null){
    const q=String(goal).toLowerCase().slice(0,160);
    if(prior&&/^(?:again|continue|what next|and now|what about it)\b/.test(q))return prior;
    const track=/\b(?:track|follow|keep following)\b/.test(q)&&
      !/\b(?:instructions?|steps?|directions?|progress|changes?|procedure|text|recipe|time|how many)\b/.test(q)&&
      !/\b(?:don't|do not|stop|no need to)\b/.test(q);
    const compare=/\b(?:compare|difference|changed since|what changed|before and after|did anything move|which (?:item|object) (?:did i move|moved)|what moved|is it still there|where did i last see)\b/.test(q);
    const watch=/\b(?:watch|monitor|alert|notify|tell me when|progress|as i|guide me|keep checking|walk me through|step by step|follow (?:the |these )?(?:steps|instructions))\b/.test(q);
    const search=/\b(?:find|locate|search|look for|where (?:is|are)|explore|look around)\b/.test(q);
    const text=/\b(?:read|print|written|documents?|page|total|receipts?|menus?|prices?|cost|labels?|numbers?|quantity|code|lettering|text|sign|serial)\b/.test(q);
    const mode=track?'tracking':search&&!watch?'search':watch||compare?'monitoring':'focus';
    const guided=/\b(?:help me|guide me|show me how|next step|step by step|what next|how (?:to|does)|explain|did i|walk me through)\b/.test(q);
    const comparison=compare||/\b(?:cheaper|costs less|more expensive|versus|which costs|last see)\b/.test(q);
    const reading=text||/\b(?:how much|what does .+ cost|printed|words|letter|barcode|identifier)\b/.test(q);
    const intent=track?'tracking':search?'search':comparison?'comparison':guided?'guided':watch?'monitoring':reading?'reading':'focus';
    return Object.freeze({mode,intent,text:reading,compare,windowMs:300});
  }
  function quality(a,text,local=false){
    let sum=0,lo=255,hi=0,n=0,edge=0,hard=0,detail=0,border=0,bright=0,dark=0;
    for(let y=1;y<H-1;y++)for(let x=1,i=65+y*W;x<W-1;x++,i++){
      const v=a[i],d=Math.max(Math.abs(v-a[i-1]),Math.abs(v-a[i-W]));
      sum+=v;n++;lo=Math.min(lo,v);hi=Math.max(hi,v);
      if(v>=252)bright++;
      if(v<=5)dark++;
      if(d>12){
        edge++;hard+=d>48;
        if(x<3||x>=W-3||y<3||y>=H-3)border++;
        detail+=Math.abs(4*v-a[i-1]-a[i+1]-a[i-W]-a[i+W])
      }
    }
    const sharp=detail/Math.max(1,edge),contrast=hi-lo,clipped=bright/n;
    const light=Math.round(sum/n);
    const reason=local&&hi<10?'black':local&&contrast<5?'blank':
      sum/n<37||dark>n*.92?'light':
      clipped>.98&&(hard<42||contrast<90)||clipped>.38&&clipped<.86&&contrast<90?'glare':
      contrast<42||edge<40?'visibility':
      text&&border>edge*.14?'page':
      text&&hard<42?'detail':
      sharp<(text?41:local&&contrast>=60&&hard>=8?19:27)?'blur':null;
    return {reason,light,sharp,contrast,clipped,edge,hard,score:sharp+40*hard/Math.max(1,edge)+contrast/10}
  }
  // One compressed candidate, cleared on any discontinuity. Never store a history of pictures.
  function focusWindow(plan,notify=()=>{},windowMs=plan.windowMs){
    if(!Number.isInteger(windowMs)||windowMs<300||windowMs>700)throw Error('focus window');
    let threshold=windowMs,best=null,since=null,prev=null,bad=null,lastPrompt=-Infinity,state='',count=0;
    const messages={light:'I need a little more light.',glare:'Could you angle it slightly?',
      detail:'Could you move a little closer?',page:'Could you show me the entire page?',
      visibility:'Could you show me the subject clearly?',motion:'Hold still for a moment.',blur:'Hold still for a moment.'};
    const show=(s,hint='')=>{if(state!==s||hint)notify(s,hint);state=s};
    const drop=()=>{best=null;since=null;count=0};
    return {drop,reset(){drop();prev=bad=null;lastPrompt=-Infinity;state=''},
      consider(key,decision,now){
        const gap=prev!==null&&(now-prev>350||now<prev);prev=now;
        if(decision==='unchanged'){drop();bad=null;show('observing');return false}
        if(gap||decision==='unstable')drop();
        const q=plan.quality||quality(key,plan.text);
        if(q.reason||decision==='unstable'){
          bad??=now;
          const prompt=now-bad>=1600&&now-lastPrompt>=8000;
          if(prompt)lastPrompt=now;
          show(now-bad>=3500?'unable':now===bad?'observing':'waiting',prompt?messages[q.reason||'motion']:'');
          if(q.reason){drop();return false}
        }else show('waiting');
        if(since===null)threshold=windowMs;
        if(plan.adaptive&&plan.text&&q.sharp<85)threshold=Math.max(threshold,500);
        since??=now;count++;
        return !best||q.score>best.score?{score:q.score,at:now}:false
      },
      save(item,frame){if(item&&frame)best={...item,frame}},
      take(now){
        if(!best||since===null||count<3||prev-since<threshold||now-prev>350)return null;
        if(now-best.at>900){drop();return null}
        const item=best;drop();bad=null;show('captured');return item
      }};
  }

  // Callback-driven observation. Each callback can examine one luma plane. Neither
  // recognition nor a slow readback can populate a queue of camera frames.
  const workingBytes=640*640*4+N*4*4+(64+N)*5+8*8*8+2*65536+4096;
  function streamClock(video,track,read,{signal,current,onError,clock=()=>performance.now(),pressure=()=>false}){
    let native=typeof video.requestVideoFrameCallback==='function'&&typeof video.cancelVideoFrameCallback==='function';
    const settings=track.getSettings?.()||{};
    const rate=Number.isFinite(settings.frameRate)&&settings.frameRate>0?settings.frameRate:null;
    const arm=fn=>native?video.requestVideoFrameCallback(fn):requestAnimationFrame(fn);
    const disarm=id=>native?video.cancelVideoFrameCallback(id):cancelAnimationFrame(id);
    let ticket,started=clock(),busy=false,last=-Infinity,stamp,seq,stride=1,cheap=0,closed=false;
    const stats={native,rate,received:0,processed:0,duplicates:0,skipped:0,overrun:0,missed:0,regressed:0,peakPending:0,
      sumMs:0,maxMs:0,ageCount:0,ageSum:0,maxAge:0,stale:0};
    const summary=()=>{
      const ms=Math.max(1,clock()-started);
      return {...stats,ms,stride,deliveredHz:1000*stats.received/ms,processedHz:1000*stats.processed/ms,
        dropped:video.getVideoPlaybackQuality?.().droppedVideoFrames??null,total:video.getVideoPlaybackQuality?.().totalVideoFrames??null}
    };
    let fallback;
    const stop=()=>{if(closed)return;closed=true;clearTimeout(fallback);signal.removeEventListener('abort',stop);try{disarm(ticket)}catch{/* closed callback cannot re-arm */}};
    const fail=()=>{if(!closed){stop();onError()}};
    async function tick(_,m){
      if(closed)return;
      try{
        if(signal.aborted||!current())return fail();
        ticket=arm(tick);
        const t=clock(),presented=m?.presentedFrames;
        const playback=native?null:video.getVideoPlaybackQuality?.();
        const decoded=playback?.totalVideoFrames-playback?.droppedVideoFrames;
        const pts=Number.isFinite(presented)?presented:m?.mediaTime??(Number.isFinite(decoded)?decoded:video.currentTime);
        if(!Number.isFinite(pts))return fail();
        if(Number.isFinite(presented)){
          if(seq!==undefined&&presented>seq+1)stats.missed+=presented-seq-1;
          seq=presented
        }
        if(stamp===pts||(!native&&pts===0)){stats.duplicates++;return}
        if(pts<stamp){stats.regressed++;return fail()}
        stamp=pts;stats.received++;
        const born=m?.captureTime??m?.presentationTime;
        if(Number.isFinite(born)){
          const age=Math.max(0,t-born);stats.ageCount++;stats.ageSum+=age;stats.maxAge=Math.max(stats.maxAge,age);
          if(age>350){stats.stale++;return}
        }
        if(busy){stats.overrun++;return}
        const period=Math.max(1000/Math.min(native?60:rate||30,60),16);
        if(t-last<period*(pressure()?Math.max(stride,3):stride)*.72){stats.skipped++;return}
        busy=true;last=t;stats.peakPending=1;stats.processed++;
        try{await read(t)}finally{
          busy=false;const cost=clock()-t;stats.sumMs+=cost;stats.maxMs=Math.max(cost,stats.maxMs);
          if(cost>period*.55){stride=Math.min(4,stride+1);cheap=0}
          else if(++cheap>=24){stride=Math.max(1,stride-1);cheap=0}
        }
      }catch{fail()}
    }
    if(signal.aborted||!current())throw Error('VISION_CAPTURE_CANCELLED');
    signal.addEventListener('abort',stop,{once:true});ticket=arm(tick);
    // Some displays expose video callbacks but never schedule the first one.
    if(native&&typeof requestAnimationFrame==='function'&&typeof cancelAnimationFrame==='function')fallback=setTimeout(()=>{
      if(closed||seq!==undefined||stamp!==undefined||!current())return;
      disarm(ticket);native=false;stats.native=false;ticket=arm(tick)
    },900);
    return {stop,summary}
  }

  function difference(prev,key){
    if(!prev)return 'initial';
    if(similarDetail(prev,key))return 'stable';
    let tiles=0,bright=0,dark=0;
    for(let y=0;y<H;y+=15)for(let x=0;x<W;x+=20){
      let hits=0;
      for(let j=0;j<15;j+=2)for(let i=64+(y+j)*W+x,k=i+20;i<k;i+=2){
        const d=key[i]-prev[i];if(Math.abs(d)>26){hits++;if(d>0)bright++;else dark++}
      }
      if(hits>5)tiles++
    }
    if(tiles>=30)return tiles>=58&&Math.max(bright,dark)>9*Math.min(bright,dark)?'illumination':'global';
    return tiles>=5?'regional':'detail'
  }
  function visualContext(){
    // Two seconds of categorical changes, two planes and no unbounded history.
    const history=new Uint8Array(128),times=new Float64Array(128);
    const prev=new Uint8Array(N+64),ref=new Uint8Array(N+64);
    let cursor=0,last=-Infinity,selected=false,lost=false,epoch=0;
    const labels=['initial','stable','detail','regional','illumination','global'];
    const clear=()=>{history.fill(0);times.fill(0);prev.fill(0);ref.fill(0);cursor=0;last=-Infinity;selected=lost=false;epoch++};
    return {clear,observe(key,now){
      const gap=now-last>350||now<last;
      const type=difference(gap?null:prev,key);
      if(selected&&!lost&&(gap||!similarDetail(ref,key)))lost=true;
      if(gap){history.fill(0);times.fill(0)}
      for(let i=0;i<128;i++)if(times[i]<now-2000){history[i]=0;times[i]=0}
      times[cursor]=now;history[cursor]=1+labels.indexOf(type);cursor=(cursor+1)%128;
      prev.set(key);last=now;
      return type
    },mark(){ref.set(prev);selected=true;lost=false;return ++epoch},
    relevant(id,now){return id===epoch&&selected&&!lost&&now>=last&&now-last<=350},
    release(){ref.fill(0);selected=false;epoch++},
    recent(type){return history.filter(i=>i===1+labels.indexOf(type)).length}
    }
  }

  // Keep only coarse, quantized tile statistics between successful observations.
  // Never keep a frame, image URL, canvas or pixel buffer in the session reference.
  function sceneKey(key,rgba,blue){
    const out=new Uint8Array(256);
    for(let y=0,k=0;y<H;y+=15)for(let x=0;x<W;x+=20){
      let sum=0,square=0,red=0,cool=0;
      for(let j=y;j<y+15;j++)for(let i=j*W+x,end=i+20;i<end;i++){
        const v=key[i+64],g=rgba[4*i+1];
        sum+=v;square+=v*v;red+=rgba[4*i+2-blue]-g;cool+=rgba[4*i+blue]-g
      }
      const mean=sum/300;
      out[k++]=Math.round(mean/4);out[k++]=Math.round(Math.sqrt(Math.max(0,square/300-mean*mean))/4);
      out[k++]=64+Math.round(red/1200);out[k++]=64+Math.round(cool/1200)
    }
    return out
  }
  function sceneDelta(ref,next){
    if(!ref)return 'initial';
    const shifts=[];
    for(let i=0;i<256;i+=4)shifts.push(next[i]-ref[i]);
    shifts.sort((a,b)=>a-b);
    const bias=shifts[32];
    let changed=0,adjacent=false,mask=0;
    for(let i=0;i<256;i+=4){
      const light=Math.abs(next[i]-ref[i]-bias),texture=Math.abs(next[i+1]-ref[i+1]);
      const color=Math.max(Math.abs(next[i+2]-ref[i+2]),Math.abs(next[i+3]-ref[i+3]));
      const strong=light>=8||texture>=7||color>=9;
      if(strong||light+texture>=9||color>=6)changed++;
      if(strong&&((i%32&&mask&1)||mask&128))adjacent=true;
      mask=((mask<<1)|Number(strong))&255
    }
    if(adjacent||changed>=6)return 'changed';
    return Math.abs(bias)>=5?'illumination':'stable'
  }

  // One focused snapshot and optional short, feature-only change check. The callback receives status only.
  function observeLocal({capture,objective,signal,current,budget,refresh,notify,finish,pressure,manual=false,diagnose,reference}){
    const plan={...strategy(objective),adaptive:true,local:true,manual};
    const compare=plan.compare||plan.intent==='monitoring';
    let ended=false,count=0,loop,timer,selected,transition;
    const label=kind=>kind==='initial'?'Reference set.':kind==='illumination'?'Possible lighting change.':
      kind==='changed'?'Scene changed.':'No clear change.';
    function complete(key,kind){
      if(!valid()||!key)return fail();
      reference?.save(key);
      done((manual?'Snapshot captured':'Focus captured')+'\n'+label(kind)+' Camera off.',true)
    }
    const valid=()=>!ended&&!signal.aborted&&current()===true&&capture.active();
    const close=()=>{ended=true;clearTimeout(timer);clearTimeout(monitor?.id);loop?.stop();selected?.fill(0);transition?.key.fill(0);plan.observed?.fill(0);capture.resetFilter();signal.removeEventListener('abort',close)};
    const done=(note,ok=false)=>{if(ended)return;const report=!signal.aborted&&current()===true;close();if(report)finish(note,ok)};
    const reasons={light:'DIM Add light.',black:'BLACK Check lens.',blank:'FLAT Blank view.',
      visibility:'DETAIL Move closer.',glare:'Glare. Change angle.',motion:'MOV Hold steady.',
      blur:'SOFT Adjust distance.',encode:'Snapshot encoding failed.',slow:'Frames too far apart.',warm:'Camera still stabilizing.'};
    const report=()=>{
      const stats=loop?.summary(),now=performance.now(),d=plan.last;
      const dims=capture.decoded();
      const frozen=d&&now-d.at>1100;
      const reason=!d?(!dims.width||!dims.height?'VID-SIZE No dimensions.':stats?.stale?'VID-STALE Frames too old.':'VID-NONE No decoded frames.'):
        frozen?'VID-STALL Frames stopped.':reasons[plan.reason]||'No stable frame.';
      const size=dims.width+'x'+dims.height;
      const fps=plan.frames>1&&plan.latest>plan.first?Math.round((plan.frames-1)*1000/(plan.latest-plan.first)):'--';
      diagnose?.(size+' '+(plan.frames||0)+' frames '+fps+' fps'+
        (d?' · Light '+d.light+'/255 · Motion '+d.motion:''));
      return reason
    };
    const fail=()=>done('VID-READ Frame error. Camera off.');
    const began=performance.now();
    let monitor;
    const progress=()=>{
      if(!valid())return;
      const reason=report();
      if(!count&&performance.now()-began>1400)notify('waiting',reason)
    };
    if(!valid())return fail();
    signal.addEventListener('abort',close,{once:true});
    timer=setTimeout(()=>{if(!ended&&valid())done(report()+' Camera off.');else fail()},manual?4500:7800);
    monitor=setIntervalSafe();
    function setIntervalSafe(){
      const run=()=>{if(ended||!valid())return;progress();monitor.id=setTimeout(run,600)};
      return {id:setTimeout(run,600)}
    }
    loop=capture.stream(async()=>{
      if(!valid())return fail();
      if(budget.privateRemaining()<3)return fail();
      if(count){
        await capture.sample({filter:true,plan,watch:true,maySend:false});
        if(!valid())return fail();
        const now=performance.now(),next=plan.observed;
        if(!next)return;
        const kind=sceneDelta(selected,next);
        // Compare to the fixed focused view. A transient movement, stale
        // sample or exposure adjustment alone cannot announce a new scene.
        if(kind==='stable'||plan.unusable){transition=null;return}
        if(!transition||now-transition.last>350||kind!==transition.kind||
           sceneDelta(transition.key,next)!=='stable'){
          transition={key:next,kind,first:now,last:now};return
        }
        transition.last=now;
        if(now-transition.first<220)return;
        if(await refresh()!==true||!valid())return fail();
        return complete(next,kind)
      }
      if(!budget.canSampleVision())return;
      const item=await capture.sample({filter:true,plan,notify:(state,hint)=>{if(valid()&&state!=='captured')notify(state,hint)}});
      if(!valid())return;
      if(!item){if(plan.frames===1)report();return}
      selected=item.scene;item.discard();report();
      const result=sceneDelta(reference?.get(),selected);
      if(manual){
        if(!budget.chargePrivateSample()||await refresh()!==true||!valid())return fail();
        return complete(selected,result)
      }
      if(compare){
        if(!budget.chargePrivateSample())return fail();
        count++;clearTimeout(timer);
        timer=setTimeout(()=>complete(selected,result),1800);
        notify('captured','Clear view. Checking for change.');return
      }
      if(!budget.chargePrivateSample())return fail();
      const start=performance.now();
      if(await refresh()!==true||!valid()||performance.now()-start>=3000)return fail();
      done(plan.text?'Clear snapshot. OCR unavailable. What words can you read?':
        plan.intent==='search'?'Clear view. I cannot locate the item here. What do you see?':
        'Clear snapshot. Object analysis unavailable. What do you see?',true)
    },{current:valid,signal,onError:fail,pressure});
    return close
  }
  function createVisionCapture({mediaDevices,permissions,makeVideo,makeCanvas,isAuthorized,onLost=()=>{}}){
    let ticket=null,pending=false;
    const permitted=async()=>{
      if(typeof permissions?.query!=='function')return null;
      try{return await permissions.query({name:'camera'})}
      catch(e){if(e?.name==='NotSupportedError'||e?.name==='TypeError')return null;throw e}
    };
    const stop=()=>{
      const active=ticket;
      ticket=null;
      if(!active)return;
      if(active.permission?.removeEventListener)active.permission.removeEventListener('change',active.permissionChanged);
      else if(active.permission&&active.permission.onchange===active.permissionChanged)active.permission.onchange=null;
      active.stream?.removeEventListener?.('inactive',active.recheck);
      active.video?.removeEventListener?.('error',active.recheck);
      active.video?.removeEventListener?.('ended',active.recheck);
      active.track?.removeEventListener('ended',active.recheck);
      active.track?.removeEventListener('mute',active.recheck);
      release(active.stream);
      active.clear?.();
      if(active.video){active.video.pause();active.video.srcObject=null;active.video.remove?.();}
    };

    return {stop,async start(firstUse=null){
      if(ticket||pending)throw Error('VISION_CAPTURE_BUSY');
      if(!isAuthorized()||!mediaDevices?.getUserMedia)
        throw Error('VISION_CAPTURE_UNAVAILABLE');
      const active={};
      ticket=active;
      pending=true;
      const current=()=>ticket===active&&isAuthorized()&&
        (active.permission?active.permission.state==='granted'||
          (active.streamGranted===true&&active.permission.state==='prompt'):active.streamGranted===true)&&
        (!active.track||active.track.readyState==='live'&&!active.track.muted);
      active.recheck=e=>{
        if(ticket!==active)return;
        const message=e?.type==='mute'?'TRK-MUTE Input muted.':
          e?.type==='inactive'?'STR-END Stream inactive.':
          e?.type==='error'?'VID-ERR Playback error.':
          e?.target===active.video&&active.video?'VID-END Playback ended.':
          e?.type==='ended'?'TRK-END Camera ended.':'PERM-LOST Permission changed.';
        stop();onLost(message)
      };
      active.permissionChanged=()=>{
        if(active.permission.state==='granted'){active.streamGranted=false;return}
        // Any new non-granted permission event invalidates the stream.
        active.recheck();
      };
      try{
        // Keep the browser request on the trusted activation stack. A permissions
        // query may stall or consume the transient gesture on the display.
        if(!firstUse)active.permission=await permitted();
        const prompt=!active.permission||active.permission.state==='prompt';
        const live=()=>ticket===active&&isAuthorized()===true;
        if(!live()||(!current()&&!(prompt&&firstUse?.requested===true&&typeof firstUse.recheck==='function')))
          throw Error('VISION_CAMERA_PERMISSION_REQUIRED');
        // The default start still requires an existing grant. Only a fresh explicit
        // start from the reviewed foreground flow can reach a browser prompt.
        if(firstUse&&!(firstUse.requested===true&&typeof firstUse.recheck==='function'&&firstUse.topLevel===true&&firstUse.fresh?.()===true))
          throw Error('VISION_CAMERA_PERMISSION_REQUIRED');
        if(!prompt)active.permission.addEventListener('change',active.permissionChanged);
        firstUse?.stage?.('GUM');
        const stream=await mediaDevices.getUserMedia({video:firstUse?true:{width:{ideal:640},height:{ideal:480}},audio:false});
        if(!live()){release(stream);throw Error('VISION_CAPTURE_CANCELLED');}
        active.stream=stream;
        firstUse?.stage?.('TRACK');
        const tracks=stream.getTracks(),videoTracks=stream.getVideoTracks();
        if(tracks.length!==1||stream.getAudioTracks?.().length||videoTracks.length!==1||tracks[0]!==videoTracks[0])
          throw Error('VISION_CAPTURE_CANCELLED');
        active.track=videoTracks[0];
        if(!active.track||active.track.readyState!=='live'||stream.active===false)throw Error('VISION_TRACK_ENDED');
        stream.addEventListener?.('inactive',active.recheck);
        active.track.addEventListener('ended',active.recheck);
        active.track.addEventListener('mute',active.recheck);
        if(firstUse){
          firstUse.stage?.('PERM');
          let timeout;
          try{
            active.permission=await Promise.race([permitted(),new Promise((_,reject)=>{
              timeout=setTimeout(()=>reject(Error('VISION_PERMISSION_TIMEOUT')),1500);
            })]);
          }finally{clearTimeout(timeout)}
          if(!live())throw Error('VISION_CAPTURE_CANCELLED');
          const status=active.permission;
          if(status?.state==='denied')throw Error('VISION_PERMISSION_DENIED');
          if(status&&status.state!=='granted'&&status.state!=='prompt')throw Error('VISION_CAMERA_PERMISSION_REQUIRED');
          // A prompt state can persist for a one-use stream. Trust only this
          // explicit request's live video track, never a future request.
          active.streamGranted=!status||status.state==='prompt';
          if(typeof status?.addEventListener==='function')status.addEventListener('change',active.permissionChanged);
          else if(status&&'onchange' in status)status.onchange=active.permissionChanged;
        }
        if(!live()||(firstUse?!await firstUse.recheck()||!live():!current()))throw Error('VISION_CAPTURE_CANCELLED');
        firstUse?.stage?.('PLAY');
        const video=active.video=makeVideo();
        video.addEventListener?.('error',active.recheck);
        video.addEventListener?.('ended',active.recheck);
        video.autoplay=true;
        video.muted=true;
        video.playsInline=true;
        video.srcObject=stream;
        let startup;
        try{
          await Promise.race([video.play(),new Promise((_,reject)=>{
            startup=setTimeout(()=>reject(Error('VISION_NO_VIDEO')),4500)
          })])
        }finally{clearTimeout(startup)}
        // A newly created track can start muted until its first sample.
        // Never read it while muted. A subsequent mute still stops immediately.
        if(firstUse&&active.track.muted&&live()){
          firstUse.stage?.('TRACK');
          await new Promise(resolve=>{
            const ready=()=>{clearTimeout(timer);active.track.removeEventListener('unmute',ready);resolve()};
            const timer=setTimeout(ready,1200);
            active.track.addEventListener('unmute',ready);
          });
          if(active.track.muted)throw Error('VISION_TRACK_MUTED');
        }
        if(!current())throw Error('VISION_CAPTURE_CANCELLED');
        firstUse?.stage?.('FOCUS');
        if(workingBytes>3*1024*1024)throw Error('VISION_CAPTURE_BUDGET');
        const canvas=makeCanvas(), probe=makeCanvas(),detail=makeCanvas();
        detail.width=W;detail.height=H;
        probe.width=8;probe.height=8;
        const gate=frameGate(true),scratch=new Uint8Array(64+N),rgbaBuffer=new Uint8Array(N*4);
        let direct=typeof globalThis.VideoFrame==='function',busy=false,serial=0;
        let focus,expiry,frameStamp,loop,contextHistory,lastType,checkedAt=-Infinity,eviction,seenAt;
        // Expire observation memory even if the stream freezes or pacing stops comparison.
        const expire=()=>{
          const left=2000-(performance.now()-seenAt);
          if(left>0){eviction=setTimeout(expire,Math.ceil(left));return}
          eviction=null;contextHistory?.clear();lastType=null;focus?.drop();
          scratch.fill(0);rgbaBuffer.fill(0);
          for(const c of [probe,detail])c.getContext('2d')?.clearRect?.(0,0,c.width,c.height)
        };
        const observeFrames=(read,options)=>{
          loop?.stop();contextHistory?.clear();contextHistory=visualContext();
          loop=streamClock(video,active.track,read,{...options,current:()=>current()&&options.current()});
          return loop
        };
        const reset=()=>{clearTimeout(eviction);eviction=null;checkedAt=-Infinity;lastType=null;clearTimeout(expiry);frameStamp=undefined;contextHistory?.clear();focus?.reset();focus=null;serial++;gate.reset();scratch.fill(0);rgbaBuffer.fill(0);};
        active.clear=()=>{loop?.stop();reset();for(const c of [canvas,probe,detail])c.width=c.height=0;};
        const settings=active.track.getSettings?.()||{};
        const dimensions=Object.freeze({width:settings.width||video.videoWidth,height:settings.height||video.videoHeight,
          frameRate:Number.isFinite(settings.frameRate)?settings.frameRate:null});
        return {active:current,dimensions,decoded:()=>({width:video.videoWidth||0,height:video.videoHeight||0}),resetFilter:reset,stream:observeFrames,
          classification:()=>lastType,mark:()=>contextHistory.mark(),relevant:id=>current()&&contextHistory.relevant(id,performance.now()),
          release:()=>contextHistory.release(),
          async sample({format,filter=false,maySend=true,plan,notify,watch=false}={}){
          if(!current()){if(ticket===active)stop();return null;}
          if(video.readyState<2||!video.videoWidth||!video.videoHeight)return null;
          if(busy)return null;
          busy=true;
          const order=++serial,live=()=>current()&&order===serial;
          try{
          const scale=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));
          const width=Math.max(1,Math.round(video.videoWidth*scale));
          const height=Math.max(1,Math.round(video.videoHeight*scale));
          if(!contextHistory&&!watch&&(canvas.width!==width||canvas.height!==height)){canvas.width=width;canvas.height=height;}
          const context=canvas.getContext('2d');
          if(!context)throw Error('VISION_CAPTURE_UNAVAILABLE');
          const source=plan&&!watch&&!contextHistory?canvas:video;
          if(plan){
            focus??=focusWindow(plan,notify);
            if(!maySend&&!watch){focus.drop();return null}
            // Don't turn repeated reads of a paused media source into temporal evidence.
            const stamp=video.currentTime;
            if(!contextHistory&&Number.isFinite(stamp)){
              if(stamp===frameStamp)return null;
              if(stamp<frameStamp)focus.drop();
              frameStamp=stamp
            }
            if(!watch&&!contextHistory)context.drawImage(video,0,0,width,height)
          }
          const accepted=(frame,reused=false,at=performance.now(),scene)=>{
            let consumed=false;
            const finish=discard=>{
              if(consumed||!live())return;
              consumed=true;
              if(discard)gate.discard(scratch);else gate.sent(reused?null:frame,scratch);
            };
            return {frame,at,scene,commit:()=>finish(false),discard:()=>finish(true)};
          };
          let key,decision,keep;
          if(filter){
            const pixels=probe.getContext('2d',{willReadFrequently:true});
            if(!pixels)throw Error('VISION_CAPTURE_UNAVAILABLE');
            pixels.drawImage(source,0,0,8,8);
            const rgba=pixels.getImageData(0,0,8,8).data;
            const ctx=detail.getContext('2d',{willReadFrequently:true});
            if(!ctx)throw Error('VISION_CAPTURE_UNAVAILABLE');
            ctx.imageSmoothingQuality='medium';
            ctx.drawImage(source,0,0,W,H);
            let fine,blue=2;
            if(direct&&!contextHistory){
              let view;
              try{
                view=new VideoFrame(detail,{timestamp:0});
                if(!['BGRA','BGRX','RGBA','RGBX'].includes(view.format))throw Error('Use canvas readback');
                blue=view.format[0]==='B'?0:2;
                await view.copyTo(rgbaBuffer,{layout:[{offset:0,stride:W*4}]});
                fine=rgbaBuffer;
              }catch{direct=false;blue=2;}
              finally{view?.close();}
              if(!live()){rgbaBuffer.fill(0);return null;}
            }
            if(!fine)fine=ctx.getImageData(0,0,W,H).data;
            key=scratch;
            for(let i=0;i<64;i++)key[i]=(rgba[i*4]*3+rgba[i*4+1]*6+rgba[i*4+2])/10;
            for(let i=0,j=64;i<fine.length;i+=4,j++)key[j]=(fine[i+2-blue]*3+fine[i+1]*6+fine[i+blue])/10;
            if(contextHistory){
              if(plan?.local){
                plan.frames=(plan.frames||0)+1;
                plan.latest=performance.now();plan.first??=plan.latest;
              }
              seenAt=performance.now();
              if(!eviction)eviction=setTimeout(expire,2000);
              lastType=contextHistory.observe(key,seenAt);
            }
            if(watch){
              if(plan?.local){
                plan.unusable=!!quality(key,false,true).reason;
                plan.observed=sceneKey(key,fine,blue)
              }
              focus?.drop();return null
            }
            if(contextHistory&&plan?.local){
              const now=performance.now();
              if(now-checkedAt<85)return null;
              const gap=now-checkedAt>350&&Number.isFinite(checkedAt);
              checkedAt=now;
              decision=gate.observe(key,true);
              const q=plan.quality=quality(key,false,true);
              const prev=plan.last;
              plan.last={light:q.light,at:now,motion:!prev?'--':decision==='unstable'?'high':'low'};
              plan.reason=q.reason||(gap?'slow':decision==='unstable'&&prev?'motion':'warm');
              if(plan.manual){
                if(q.reason==='black'||q.reason==='blank')return null;
                keep={at:now,score:q.score}
              }
            }else decision=gate.observe(key);
            if(plan&&!plan.manual){
              const now=performance.now();
              keep=focus.consider(key,decision,now);
              if(!keep){
                const item=focus.take(now);
                return item?accepted(item.frame,false,item.at,item.scene):null
              }
            }else if(!plan?.manual&&(!maySend||decision==='unstable'||decision==='unchanged'))return null;
            if(plan?.local&&keep)keep.scene=sceneKey(key,fine,blue);
            if(decision==='confirm')return accepted(gate.buffered(),true);
          }

          if(contextHistory){canvas.width=width;canvas.height=height;context.drawImage(video,0,0,width,height)}
          else if(!plan)context.drawImage(video,0,0,width,height);
          const gray=format==='gray3';
          if(format!=null&&!gray)throw Error('unsupported format');
          if(gray){
            if(!plan||!live()||grayBudget>3*1024*1024)throw Error('frame unavailable');
            canvas.width=480;canvas.height=360;
            const fit=Math.min(1,480/video.videoWidth,360/video.videoHeight);
            const w=Math.max(1,Math.round(fit*video.videoWidth)),h=Math.max(1,Math.round(fit*video.videoHeight));
            context.fillStyle='#fff';context.fillRect(0,0,480,360);
            context.drawImage(video,(480-w)>>1,(360-h)>>1,w,h);
          }
          let frame=gray?packGray(canvas,live):await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.7));
          if(live()&&plan?.local&&!gray&&frame?.size>64*1024){
            // Retry the same pixels. The live stream may already show a different scene.
            frame=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.42));
          }
          if(!live())return null;
          if(frame?.type!==(gray?grayType:'image/jpeg')||!frame.size||frame.size>64*1024){
            if(plan?.local)plan.reason='encode';
            return null
          }
          if(plan?.manual)return accepted(frame,false,keep.at,keep.scene);
          if(plan){
            focus.save(keep,frame);
            clearTimeout(expiry);expiry=setTimeout(()=>focus?.drop(),900);
            const item=focus.take(performance.now());
            return item?accepted(item.frame,false,item.at,item.scene):null
          }
          return filter?accepted(frame):frame;
          }finally{if(plan&&!watch&&canvas.width)canvas.width=0;busy=false;}
        }};
      }catch(error){
        if(ticket===active)stop();
        throw error;
      }finally{pending=false;}
    }};
  };
  // Called only by the authenticated delivery callback after decryption.

return Object.assign(createVisionCapture,{observeLocal});})();
function mountLocalCheck(doc){
 const build=doc.getElementById('hud-build-version')?.getAttribute('data-build-id');
 const panel=doc.querySelector('#jarvis-glasses-hud'),lock=doc.querySelector('#hud-lock');
 const note=doc.createElement('p');note.setAttribute('role','status');note.style.whiteSpace='pre-line';
 const access=doc.createElement('p');
 const title=doc.createElement('h1');title.textContent='Camera check';
 const info=doc.createElement('p');info.textContent='Check focus and movement here. No audio, upload or saved images.';
 const start=doc.createElement('button'),stop=doc.createElement('button');
 start.textContent='Start camera';stop.textContent='Emergency Stop';
 const manual=doc.createElement('button');
 manual.textContent='Manual snapshot';
 const controls=[start,stop,manual,lock];
 panel.replaceChildren(title,info,access,note,...controls);
 for(const item of [title,info,note,access])item.style.margin='0';
 access.style.minHeight=note.style.minHeight='2.4em';
 note.textContent='Camera off.';
 panel.className='local-check';
 panel.style.cssText='display:flex;flex-direction:column;gap:5px;align-items:center;text-align:center;padding:10px;justify-content:center;height:100dvh;font-size:18px';
 for(const b of controls)b.style.cssText='position:static;display:block;min-height:44px;min-width:210px;font-size:18px';
 let attempts=0,active,lease,alarm,warning=false,disabled=false,epoch=0,serial=0,pinned;
 let previous;
 const reference={
   get:()=>previous,
   save:key=>{previous?.fill(0);previous=key.slice()},
   clear:()=>{previous?.fill(0);previous=undefined}
 };
 // Renew early only while capturing. Respect the existing 30/minute
 // continuation lane even across successive captures and short leases.
 let lastCheck=-Infinity,renewals=[],onCapture,onAccess,intent,requested=false;
 function nextCheck(){
   const now=performance.now();
   renewals=renewals.filter(t=>now-t<60000);
   if(!active||!lease)return 2100;
   const left=Math.min(lease.until-now,lease.wall-Date.now());
   const delay=Math.min(1200-(now-lastCheck),left-1600);
   return Math.max(1,delay,renewals.length>=30?renewals[0]+60000-now:0)
 }
 // Optional measurements never authorize a capture. One volatile sample at a time.
 const stopKey='vision-profile-end:'+build;
 let sample,disabledProfile=false,windowEnd=0,checkNumber=0;
 function endProfile(){
   disabledProfile=true;sample=null;windowEnd=0;
   try{localStorage.setItem(stopKey,'1')}catch{}
 }
 function observeWindow(p){
   if(disabledProfile)return;
   try{if(localStorage.getItem(stopKey))return endProfile()}catch{return}
   if(!Number.isSafeInteger(p.sampleEnd)||p.sampleEnd<=p.issued||p.sampleEnd-p.issued>604800000||
      !Number.isSafeInteger(p.sampleCheck)||p.sampleCheck<1||p.sampleCheck>3749||
      (windowEnd&&windowEnd!==p.sampleEnd)||p.sampleCheck<=checkNumber){
     if(windowEnd)endProfile();
     return
   }
   windowEnd=p.sampleEnd;checkNumber=p.sampleCheck;
   if(sample)sample.last=checkNumber
 }
 function beginSample(single){
   sample=null;
   try{
     const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,'0')).join('');
     sample={id,single,at:performance.now(),first:allowed()?checkNumber:0,last:0,checks:0};
   }catch{}
 }
 function finishSample(ok){
   const s=sample;sample=null;
   if(!s||!ok||disabledProfile||Date.now()>=windowEnd||!allowed()||!checkNumber)return;
   const tag=(s.single?'M':'F')+s.id.slice(0,6)+' #'+(s.first||s.last||checkNumber);
   const duration=Math.max(0,Math.round(performance.now()-s.at));
   info.textContent+=' · '+tag+' '+duration+'ms '+s.checks+' checks';
 }

 let observed=0; const observation=()=>{const bits=running()?observed:0;observed=0;return bits?{v:bits}:{}};let renewal,phase='',frozen=false,restrictedUntil=0;
 const running=()=>!frozen&&!disabled&&visible();
 function render(){access.textContent=phase}
 function idle(ticket){
   if(ticket!==epoch||!running()||active||intent||Date.now()<restrictedUntil)return;
   manual.disabled=start.disabled=false;
   if(!allowed()){
     phase=(warning||'')+'Select a camera action.';render()
   }
   // Leave focus neutral until deliberate navigation or selection.
 }
 function busy(value){
   for(const button of [manual,start])button.setAttribute('aria-busy',String(value))
 }
 function begin(){
   // Phone status checks never request camera access merely for navigation.
   if(!requested&&!active?.streamReady)return null;
   if(active&&!allowed()){invalidate('AUTH-TIME '+active.phase+'. Camera off.');return null}
   requested=false;
   const now=performance.now();
   if(allowed()){
     renewals=renewals.filter(t=>now-t<60000);
     if(renewals.length>=30){invalidate('AUTH-RATE Wait for access.');return null}
     renewals.push(now)
   }
   if(sample)sample.checks++;
   lastCheck=now;
   if(!allowed()){phase='Checking camera access...';render()}
   return {epoch,intent,kind:active?.streamReady?'a':intent?(intent.single?'m':'f'):'x',id:++serial,nonce:Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''),renewal:allowed()?renewal:undefined}
 }
 const visible=()=>location.hash==='#camera-check'&&doc.hasFocus()&&!doc.hidden&&navigator.onLine&&window===top&&isSecureContext&&doc.body.dataset.jarvisSession==='authenticated';
 const allowed=()=>!!lease&&visible()&&!disabled&&performance.now()<lease.until&&Date.now()<lease.wall;
 function end(message){
   const a=active;active=null;
   a?.abort();camera.stop();title.hidden=false;
   finishSample(!!a);
   if(a&&info.textContent==='Waiting for video. Local only.')info.textContent='0 frames sampled.';
   busy(false);manual.disabled=start.disabled=!running()||!lease;note.textContent=message;
   if(a&&allowed())onCapture?.(false,performance.now()-lastCheck);

 }
 function invalidate(reason){
   stopLocal?.();
   reference.clear();
   if(intent)note.textContent='Camera off.';
   observed=0;epoch++;clearTimeout(alarm);lease=null;renewal=undefined;
   intent=null;requested=false;busy(false);
   phase=disabled?'Access stopped.':!navigator.onLine?'Offline. Camera off.':
     typeof reason==='string'?reason:'Checking camera access…';
   render();
   if(active){
     const moved=({blur:'UI-BLUR',visibilitychange:'UI-VIS',pagehide:'UI-HIDE',freeze:'UI-FREEZE'})[reason?.type];
     const detail=reason?.type==='offline'?'Offline.':typeof reason==='string'?reason:'Access lost.';
     end(moved?moved+' Paused. Camera off. Start again.':'Access interrupted. '+detail);
   }
   else manual.disabled=start.disabled=true;
 }
 const camera=JarvisVisionCapture({mediaDevices:navigator.mediaDevices,permissions:navigator.permissions,
    makeVideo:()=>{
      const preview=doc.createElement('video');
      preview.style.cssText='display:block;width:84px;height:54px;object-fit:contain';
      preview.setAttribute('aria-hidden','true');
      title.hidden=true;panel.insertBefore?.(preview,info);
      return preview
    },makeCanvas:()=>doc.createElement('canvas'),
    isAuthorized:()=>!!active&&allowed(),onLost:message=>{reference.clear();end(message+' Camera off.')}});
 function accept(result,t,w,request){
   if(request.epoch!==epoch||request.id!==serial)return 'superseded';
   const p=result.localCamera;
   if(!p)return invalidate('AUTH-MISSING Check Phone Hub.');
   if(p.stopped===true)return invalidate('Access stopped. Camera off.');
   if(Number.isInteger(p.bp)&&p.bp>=9000){
     if(windowEnd)endProfile();
     restrictedUntil=Date.now()+60000;
     return invalidate('Budget stop. Camera off.');
   }
   if(!visible()||disabled||!p||!/^[a-f0-9]{40}$/.test(build)||p.build!==build||p.nonce!==request.nonce||Math.abs(Date.now()-p.issued)>3000||Date.now()>=p.until||p.allowed!==true||p.stopped!==false||!Number.isInteger(p.bp)||p.bp<0||p.bp>=9000||
      !/^[a-f0-9]{64}$/.test(p.binding)||!Number.isSafeInteger(p.until)||!Number.isSafeInteger(p.issued)||
      p.until>result.expiresAt*1000||p.until<=p.issued||p.until-p.issued>3000||
      !/^[0-9a-f]{64}$/.test(p.renewal)||(pinned&&pinned!==p.binding))return invalidate('AUTH-INVALID Camera off.');
   if(active&&!allowed())return invalidate('AUTH-TIME '+active.phase+'. Camera off.');
   observeWindow(p);
   if(sample&&!sample.first)sample.first=checkNumber;
   pinned=p.binding;renewal={at:p.issued,proof:p.renewal};
   const span=Math.min(p.until-w,p.until-p.issued,result.expiresAt*1000-w);
   lease={binding:p.binding,until:t+span,wall:w+span};
   if(!allowed())return invalidate('AUTH-LATE Reply expired.');
   clearTimeout(alarm);
   const issuedLease=lease;
   const expire=()=>{
     if(lease!==issuedLease)return;
     const left=Math.min(lease.until-performance.now(),lease.wall-Date.now());
     if(left>0){alarm=setTimeout(expire,Math.ceil(left));return}
     if(active&&!active.streamReady)return invalidate('No live video. Finish device permission, then select again. Camera off.');if(active||!visible()||disabled||span<1000)return invalidate('AUTH-TIME '+(active?.phase||'access')+'. Camera off.');
     lease=null;renewal=undefined;
     idle(epoch)
   };
   expire();
   warning=p.bp>=8000?'Strong budget warning. ':p.bp>=7000?'Budget warning. ':'';
   phase=warning+'Camera permitted.';render();
   if(request.intent&&intent===request.intent){
     const action=intent;intent=null;
     if(!running()||!allowed()||performance.now()-action.at>=4000||Date.now()-action.wall>=4000)
       return invalidate('AUTH-LATE Select again.');
     void capture(action.single)
   }
 }
 function emergency(){if(windowEnd)endProfile();disabled=true;invalidate();lock.click()}
 const activate=async (e,single=false)=>{
   if(!e.isTrusted||active||intent||!running()||start.disabled||Date.now()<restrictedUntil)return;
   stopLocal?.();
   beginSample(single);
   if(allowed()&&Math.min(lease.until-performance.now(),lease.wall-Date.now())>1800)
     return capture(single);
   // Keep the chosen action in this foreground session only. Never queue a retry.
   intent={single,at:performance.now(),wall:Date.now()};
   requested=true;busy(true);note.textContent=single?'Manual snapshot selected.':'Intelligent Focus selected.';
   phase='Checking camera access...';render();
   onAccess()
 };
 const capture=async single=>{
   const attempt=++attempts;
   if(!allowed()){invalidate('Access expired. Wait for permission.');return}
   if(typeof navigator.mediaDevices?.getUserMedia!=='function'){
     busy(false);note.textContent='CAM-API Camera API unavailable.';return
   }
   const a=active=new AbortController(),current=()=>a===active&&allowed();
   let stage='START';a.phase='startup';
   try{
     // Only a trusted selection can reach this point with current authorization.
     const opening=camera.start({requested:true,topLevel:true,fresh:current,recheck:current,stage:s=>{stage=s;if(s==='PERM'&&current()&&!a.streamReady){a.streamReady=true;observed|=1;onCapture?.()}}});
     busy(true);note.textContent="Requesting camera...";
     info.textContent='Waiting for video. Local only.';
     // A pending permission prompt is not a live track.
     const capture=await opening;
     if(!current()){if(active===a)invalidate();return}
     if(doc.activeElement===doc.body)stop.focus();
     a.phase=single?'snapshot':'focus';
     const guidance=single?'Camera on. Taking snapshot.':'Camera on. Intelligent Focus. Hold still.';
     note.textContent=guidance;
     let used=false;
     JarvisVisionCapture.observeLocal({capture,objective:'compare',signal:a.signal,current,manual:single,reference,
       diagnose:text=>{if(current())info.textContent=text},
       budget:{privateRemaining:()=>used?3:4,canSampleVision:()=>!used,chargePrivateSample:()=>!used&&(used=true)},
       refresh:current,notify:(state,hint)=>{
         if(!current())return;
         if(state==='captured'){observed|=2;a.phase='comparison'}
         note.textContent=state==='captured'?'Focus captured\nChecking for change.':hint||guidance;
         // The comparison ends in 1.8 s. Skip a redundant renewal only when
         // both clocks leave a safe margin. The expiry alarm is never moved.
         if(state==='captured'&&Math.min(lease.until-performance.now(),lease.wall-Date.now())>2050)onCapture(true)
       },
       finish:msg=>{if(current()){if(single&&msg.startsWith('Snapshot captured'))observed|=2;end(msg.endsWith('Camera off.')?msg:msg+' Camera off.')}}});
   }catch(err){
     if(active===a)reference.clear();
     if(active===a&&!allowed())return invalidate('AUTH-TIME '+a.phase+'. Camera off.');
     // Only display fixed local codes. Never echo browser messages or device details.
     const reason=new Map([
       ['NotFoundError','404 Camera unavailable. Check Developer Mode.'],
       ['NotAllowedError','403 Permission denied. Check app permissions.'],
       ['NotReadableError','BUSY Camera busy. End other capture.'],
       ['OverconstrainedError','MODE Camera mode unavailable.'],
       ['SecurityError','POLICY Camera blocked by device policy.'],
       ['AbortError','ABORT Camera request interrupted.'],
       ['InvalidStateError','STATE Reopen Vision in the foreground.'],
       ['TypeError','TYPE Camera request unsupported.'],
       ['NotSupportedError','UNSUPPORTED Camera not supported.']
     ]).get(err?.name);
     const message=stage+'-'+(reason||(
       err?.message==='VISION_TRACK_MUTED'?'MUTE No camera signal.':
       err?.message==='VISION_TRACK_ENDED'?'END Camera ended at startup.':
       err?.message==='VISION_NO_VIDEO'?'TIME No video playback.':
       err?.message==='VISION_CAPTURE_BUSY'?'WAIT Finish the pending request.':
       err?.message==='VISION_PERMISSION_DENIED'?'DENIED Camera access denied.':
       err?.message==='VISION_PERMISSION_TIMEOUT'?'TIME Camera check timed out. Try again.':
       err?.message==='VISION_CAMERA_PERMISSION_REQUIRED'?'CHECK Camera permission unconfirmed.':
       'OFF Camera could not start.'));
     if(a===active)end(message);
     else if(reason&&!active&&!disabled&&attempt===attempts&&visible())note.textContent=message;
   }
 };
 // Staging-only capability check. Two in-page endpoints. Never accept a peer,
 // address, media or session data. This cannot enroll or authorize a desktop.
 let stopLocal;
 const localTest=doc.createElement('button');
 localTest.textContent='Check LAN + STUN';
 localTest.style.cssText=manual.style.cssText;
 panel.appendChild(localTest);controls.push(localTest);
;(()=>{
'use strict';
// STUN never relays data. Only exchange public IPv4 reflexive ICE records on
// the internet leg. Do not serialize host IPs, related addresses or credentials
// outside the approved authenticated signaling session.
function directSdp(sdp,route,remote){
 const check=x=>{if(!x)throw Error('VISION_DESCRIPTOR_HELD')};
 check((route==='lan'||route==='internet')&&typeof sdp==='string'&&sdp.length<8192&&
   !/[^\x20-\x7e]/.test(sdp.replaceAll('\r\n','')));
 const mdns=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.local$/i;
 function publicV4(ip){
   const oct=ip.split('.');
   if(oct.length!==4||oct.some(v=>!/^([1-9]\d{0,2}|0)$/.test(v)||+v>255))return false;
   const [a,b,c]=oct.map(Number);
   return a>0&&a<224&&a!==10&&a!==127&&!(a===100&&b>=64&&b<=127)&&
    !(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&!(a===192&&(b===168||b===0||b===88&&c===99))&&
    !(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113)
 }
 const lines=[];let count=0;
 for(let line of sdp.split('\r\n')){
   if(/^a=candidate:/i.test(line)){
     const hit=/^a=candidate:(\d+) 1 udp (\d+) ([a-z0-9.-]+) (\d{4,5}) typ (host|srflx)(?: raddr ([0-9.]+) rport (\d+))?((?: (?:generation|network-id|network-cost) \d+| ufrag [a-z0-9+/]+)*)$/i.exec(line);
     const ok=hit&&+hit[4]>1023&&+hit[4]<=65535&&(route==='lan'?
       hit[5]==='host'&&mdns.test(hit[3])&&!hit[6]:
       hit[5]==='srflx'&&publicV4(hit[3]));
     if(!ok){check(!remote);continue}
     if(route==='internet'){
       if(remote)check(hit[6]==='0.0.0.0'&&hit[7]==='0');
       line='a=candidate:'+hit[1]+' 1 udp '+hit[2]+' '+hit[3]+' '+hit[4]+' typ srflx raddr 0.0.0.0 rport 0'+hit[8]
     }
     count++
   }else if(!remote&&/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(line))line='m=application 9 UDP/DTLS/SCTP webrtc-datachannel';
   else if(!remote&&/^c=IN IP4 [0-9.]+$/.test(line))line='c=IN IP4 0.0.0.0';
   else check(/^(?:v=0|o=- \d+ \d+ IN IP4 127\.0\.0\.1|s=-|t=0 0|a=extmap-allow-mixed|a=group:BUNDLE 0|a=msid-semantic: WMS(?: \*)?|m=application 9 UDP\/DTLS\/SCTP webrtc-datachannel|c=IN IP4 0\.0\.0\.0|a=ice-(?:ufrag|pwd):[A-Za-z0-9+/]{4,256}|a=ice-options:trickle|a=fingerprint:sha-256 (?:[A-F0-9]{2}:){31}[A-F0-9]{2}|a=setup:(?:actpass|passive|active)|a=mid:0|a=sctp-port:5000|a=max-message-size:\d+|a=end-of-candidates|)$/.test(line));
   lines.push(line)
 }
 for(const pre of ['m=','o=','c=','a=fingerprint:','a=setup:','a=ice-ufrag:','a=ice-pwd:','a=sctp-port:'])check(lines.filter(l=>l.startsWith(pre)).length===1);
 check(count<=6);
 if(!count&&!remote)throw Error('VISION_NO_ROUTE');
 check(count>0);
 return lines.join('\r\n')
}
if(typeof module!=='undefined')module.exports={directSdp};

function localVisionPeer({role,channel,until,signal,current,verify,commit,route,timeout,beforeClaim}) {
 const requireOk=x=>{if(!x)throw Error('LOCAL_PAIR_UNAVAILABLE')};
 const desktop=false,start=Date.now(),elapsed=performance.now();
 requireOk((role==='hud')&&isSecureContext&&typeof RTCPeerConnection==='function'&&
  typeof RTCDataChannel==='function'&&/^[a-f0-9]{64}$/.test(channel)&&
  Number.isSafeInteger(until)&&until>start&&until<=start+30000&&
  typeof verify==='function'&&typeof commit==='function'&&current()===true&&!signal.aborted&&!document.hidden);
 requireOk(['lan','internet'].includes(route)&&typeof beforeClaim==='function'&&Number.isInteger(timeout)&&timeout>0&&timeout<=6000&&current()===true);
 const iceServers=route==='internet'?[{urls:'stun:stun.cloudflare.com:3478'}]:[];
 const pc=new RTCPeerConnection({iceServers,iceCandidatePoolSize:0});
 const dc=pc.createDataChannel('vision-v2',{negotiated:true,id:2,ordered:true});
 let closed=false,live=false,local=null,other=null,offered=false,answered=false,consumed=false;
 let open,drop;
 const ready=new Promise(r=>open=r),gone=new Promise(r=>drop=r);
 const port=new EventTarget();
 const lifetime=setTimeout(close,until-start),dial=setTimeout(()=>{unavailable=true;close()},timeout);
 let unavailable=false,idle;
 function activity(){clearTimeout(idle);idle=setTimeout(close,6000)}
 const valid=()=>{try{return !closed&&!signal.aborted&&!document.hidden&&Date.now()>=start&&Date.now()<until&&performance.now()-elapsed<until-start&&current()===true}catch{return false}};
 function close(){
  if(closed)return;
  closed=true;live=false;drop(false);open(false);clearTimeout(idle);clearTimeout(lifetime);clearTimeout(dial);
  signal.removeEventListener('abort',close);
  for(const e of ['pagehide','offline','blur','jarvis-emergency-stop'])window.removeEventListener(e,close);
  document.removeEventListener('visibilitychange',close);document.removeEventListener('jarvis-session-locked',close);
  dc.onclose=dc.onopen=dc.onerror=dc.onmessage=pc.onconnectionstatechange=pc.oniceconnectionstatechange=pc.onicegatheringstatechange=null;
  dc.close();pc.close();port.dispatchEvent(new Event('close'))
 }
 signal.addEventListener('abort',close,{once:true});
 for(const e of ['pagehide','offline','blur','jarvis-emergency-stop'])window.addEventListener(e,close,{once:true});
 document.addEventListener('visibilitychange',close,{once:true});
 document.addEventListener('jarvis-session-locked',close,{once:true});
 const failure=()=>{if(!consumed&&valid()&&pc.iceConnectionState==='failed')unavailable=true;if(!valid()||[pc.connectionState,pc.iceConnectionState].some(x=>['disconnected','failed','closed'].includes(x)))close()};
 pc.onconnectionstatechange=pc.oniceconnectionstatechange=failure;
 dc.onerror=dc.onclose=close;dc.onopen=()=>open(true);
 const safe=s=>typeof s==='string'&&s.length>0&&s.length<=90000&&/^[\x20-\x7e]+$/.test(s);
 let sent=0,received=0;
 const usable=()=>live&&valid()&&pc.connectionState==='connected'&&dc.readyState==='open';
 dc.onmessage=e=>{
  if(!usable()||!safe(e.data)||++received>200)return close();
  activity();port.dispatchEvent(new MessageEvent('message',{data:e.data}))
 };
 Object.defineProperties(port,{
  close:{value:close},readyState:{get:()=>usable()?1:3},bufferedAmount:{get:()=>dc.bufferedAmount},
  send:{value:s=>{try{requireOk(usable()&&safe(s)&&dc.bufferedAmount<=90000&&++sent<=200);activity();dc.send(s)}catch(e){close();throw e}}}
 });
 const clean=(sdp,remote)=>directSdp(sdp,route,remote);
 const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('');
 async function guard(work){
  try{requireOk(valid());const value=await Promise.race([work(),gone]);requireOk(valid()&&value);return value}
  catch(e){close();throw Error(unavailable||e?.message==='VISION_NO_ROUTE'?'VISION_NO_ROUTE':'VISION_PAIR_HELD')}
 }
 async function receive(v,type){
  const sdp=clean(v.sdp,true);
  requireOk(v.type===type&&valid());
  other=await digest(sdp);
  requireOk(await verify(Object.freeze({channel,until,role,type,digest:other}))===true&&valid());
  await pc.setRemoteDescription({type,sdp});
 }
 const describe=remote=>guard(async()=>{
  requireOk(!offered);offered=true;
  requireOk(!remote);
  await pc.setLocalDescription(await pc.createOffer());
  if(pc.iceGatheringState!=='complete')await Promise.race([gone,new Promise(r=>pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')r()})]);
  requireOk(valid());
  const {type,sdp}=pc.localDescription;
  const text=clean(sdp,false);local=await digest(text);
  return Object.freeze({type,sdp:text})
 });
 const accept=remote=>guard(async()=>{
  requireOk(local&&!answered);answered=true;
  await receive(remote,'answer');
  requireOk(other!==local&&await ready&&valid());
  const stats=await measure();
  requireOk(stats&&pc.sctp?.maxMessageSize>=90000&&!consumed);consumed=true;beforeClaim();
  requireOk(await commit(Object.freeze({role,channel,until,offer:local,answer:other}))===true&&valid());
  await measure();requireOk(valid());clearTimeout(dial);live=true;activity();requireOk(usable());return port
 });
 async function measure(){
  // SCTP can open before the corresponding ICE statistics settle.
  // No extra ICE attempts or signaling. Preserve the original dial deadline.
  let report,t,pair;
  for(let i=0;;i++){
   requireOk(valid());
   report=await pc.getStats();
   t=[...report.values()].find(x=>x.type==='transport'&&x.selectedCandidatePairId);
   pair=report.get(t?.selectedCandidatePairId);
   if(pair?.state==='succeeded'&&t?.dtlsState==='connected')break;
   requireOk(valid()&&!live&&i<12&&performance.now()-elapsed<timeout&&
    (!t||['new','connecting','connected'].includes(t.dtlsState))&&
    (!pair||['waiting','in-progress','succeeded'].includes(pair.state)));
   await Promise.race([gone,new Promise(r=>setTimeout(r,Math.min(150,30*(i+1))))])
  }
  requireOk(valid()&&t?.dtlsState==='connected'&&pair?.state==='succeeded'&&[pair.localCandidateId,pair.remoteCandidateId].every(id=>{
   const v=report.get(id);return v?.protocol==='udp'&&(route==='lan'?v.candidateType==='host':['host','srflx','prflx'].includes(v.candidateType))
  }));
  if(route==='internet')requireOk(['srflx','prflx'].includes(report.get(pair.remoteCandidateId)?.candidateType));
  return {route,tx:pair.bytesSent,rx:pair.bytesReceived,sent,received}
 }
 return Object.freeze({describe,accept,close,measure})
}
'use strict';
// The authority authenticates each port before supplying a role. An offer or
// answer alone never permits a read. Commit and encrypted reader handshake
// precede wearer capture. No image can be resubmitted on an alternate route.
function visionDirectDial({signaling}){
 return async opts=>{
  const {route,binding,signal,current,timeout,beforeClaim}=opts;
  if(!current())throw Error('SESSION_ENDED');
  const {channel,until}=binding;
  let peer,session,claimed=false;
  const close=()=>{peer?.close();session?.close()};
  signal.addEventListener('abort',close,{once:true});
  try{
   session=await signaling(opts);
   if(!current()||session.authenticated!==true||session.channel!==channel||session.route!==route||
      session.until!==until||session.role!=='hud')throw Error('SIGNAL_HELD');
   peer=localVisionPeer({role:'hud',channel,until,route,timeout,signal,current,
    verify:m=>session.verify(m),commit:m=>session.commit(m),
    beforeClaim(){claimed=true;beforeClaim()}});
   const offer=await peer.describe();
   if(!current())throw Error('SESSION_ENDED');
   const answer=await session.exchange(offer);
   if(!current())throw Error('SESSION_ENDED');
   const port=await peer.accept(answer);
   if(!claimed||!current()||port.readyState!==1)throw Error('SESSION_ENDED');
   return Object.freeze({status:'connected',route,channel,verified:true,port,close,measure:()=>peer.measure()})
  }catch(e){
   close();
   if(e?.message==='VISION_NO_ROUTE'&&!claimed&&current())return Object.freeze({status:'unreachable',close});
   throw Error('DIRECT_HELD')
  }
 }
}
'use strict';
// The trusted transport supplies an authenticated dedicated control port.
// No URL lookup, retries, persistent signaling state or choice by the wearer.
function directSession({role,binding,signal,current,port}){
 const {route,channel,until}=binding;
 const desktop=false;
 const requireOk=x=>{if(!x)throw Error('SIGNAL_UNAVAILABLE')};
 const live=()=>!closed&&!signal.aborted&&current()===true&&Date.now()<until;
 let closed=false,delivered=false,consumed=false,resolve;
 const descriptor=new Promise(r=>resolve=r);
 const close=()=>{
   if(closed)return;
   closed=true;resolve(null);clearTimeout(timeout);
   signal.removeEventListener('abort',close);port.disconnected?.removeEventListener('abort',close);port.close()
 };
 requireOk(live()&&(role==='hud')&&['lan','internet'].includes(route)&&
   /^[a-f0-9]{64}$/.test(channel)&&Number.isSafeInteger(until)&&until<=Date.now()+30000&&
   port.authenticated===true&&port.role===role&&port.channel===channel&&port.route===route&&port.until===until);
 const timeout=setTimeout(close,until-Date.now());
 signal.addEventListener('abort',close,{once:true});
 port.disconnected?.addEventListener('abort',close,{once:true});
 port.receive(raw=>{
  try{
   requireOk(live()&&!delivered&&typeof raw==='string'&&raw.length<9300);
   const m=JSON.parse(raw);
   requireOk(Array.isArray(m)&&m.length===3&&m[1]===channel&&m[0]===('answer')&&typeof m[2]==='string');
   delivered=true;resolve({type:m[0],sdp:m[2]})
  }catch{close()}
 });
 async function send(op,...args){
  try{
   requireOk(live());
   const ack=await port.request(JSON.stringify([op,channel,...args]));
   requireOk(live()&&ack===JSON.stringify(['ok',channel,op]));
   return true
  }catch{close();throw Error('SIGNAL_UNAVAILABLE')}
 }
 async function take(){
   requireOk(!consumed&&live());consumed=true;
   const msg=await descriptor;
   requireOk(msg&&live());return msg
 }
 return Object.freeze({role,channel,route,until,authenticated:true,close,
  verify:v=>send('verify',v.digest),commit:v=>send('commit',v.offer,v.answer),
  take,async exchange(offer){requireOk(!desktop);await send('offer',offer.sdp);return take()}})
}
if(typeof module!=='undefined')module.exports={directSession};

'use strict';
// A single synthetic challenge on a dedicated, authenticated, committed
// direct DataChannel before any camera or OCR messages. No media APIs.
// The role, current reader lease and channel come from the trusted carrier.
const checkedDirectPorts=new WeakSet();
function checkSeparatePeer({role,channel,route,until,port,signal,current}){
 const desktop=false,start=performance.now(),now=Date.now();
 const allowed=()=>!signal.aborted&&current()===true&&port.readyState===1&&Date.now()>=now&&
   Date.now()<until&&performance.now()-start<Math.min(4000,until-now);
 const err=()=>Error('DIRECT_CHECK_HELD');
 const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
 const digest=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 return new Promise((resolve,reject)=>{
  if(checkedDirectPorts.has(port)||!allowed()||role!=='hud'||!['lan','internet'].includes(route)||
    !Number.isSafeInteger(until)||until>now+30000||!/^[0-9a-f]{64}$/.test(channel))return reject(err());
  checkedDirectPorts.add(port);
  const prefix='M23/remote-check/2/'+channel+'/'+route+'/';
  const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
  let waiting=null,controlTx=0,controlRx=0;
  let done=false,busy=false,expected,nonce,tx=0,rx=0;
  function stop(){
   if(done)return;
   done=true;nonce=expected=waiting=null;clearTimeout(timer);
   signal.removeEventListener('abort',fail);port.removeEventListener('close',fail);port.removeEventListener('message',receive)
  }
  function fail(){if(done)return;stop();try{port.close()}finally{reject(err())}}
  function send(s){if(done||!allowed())throw err();tx+=s.length;port.send(s)}
  async function receive(event){
   try{
    const v=event.data;
    if(done||busy||!allowed()||typeof v!=='string'||!v.startsWith(prefix))throw err();
    busy=true;
    if(waiting!==null){
     if(v!==waiting)throw err();
     controlRx=v.length;
     if(done||!allowed())throw err();
     stop();resolve({route,role,tx,rx,controlTx,controlRx,receiptVerified:true,ms:Math.ceil(performance.now()-start)});return
    }
    rx+=v.length;
     if(!expected||!v.startsWith(prefix+'a/'))throw err();
     const data=v.slice(prefix.length+2);
     if(!/^[0-9a-f]{64}\/[0-9a-f]{64}$/.test(data)||data.slice(65)!==await digest(prefix+'desktop/'+data.slice(0,64)+'/'+expected))throw err()
     const ack=prefix+'ack/'+await digest(prefix+'verified/'+v);
     waiting=prefix+'ok/'+await digest(prefix+'complete/'+ack);
     if(done||!allowed())throw err();
     busy=false;controlTx=ack.length;port.send(ack)
   }catch{fail()}
  }
  const timer=setTimeout(fail,Math.min(4000,until-now));
  signal.addEventListener('abort',fail,{once:true});
  port.addEventListener('close',fail);port.addEventListener('message',receive);
  if(!desktop){
   nonce=token();
   const q=(prefix+'q/'+nonce).padEnd(88000,'0');
   digest(q).then(hash=>{if(!done){expected=hash;send(q)}}).catch(fail)
  }
 })
}
if(typeof module!=='undefined')module.exports={checkSeparatePeer};

'use strict';
// A separate subprotocol on the fixed staging paths. Never reinterpret a
// legacy bound/ acknowledgement or relax the existing supervisor's limits.
const signalProtocol='m23-vision-ice-v1';
function signalPort({socket,role,channel,until,route,signal,current,authenticated,tlsVerified,redirected}){
 const expected='wss://jarvis-auth-staging.hlao-xiong.workers.dev/v1/private/vision/'+role;
 const start=Date.now(),base=performance.now(),limit=until-start;
 const disconnected=new AbortController();
 let closed=false,pending,receive,seen=false,index=0;
 const fail=()=>Error('DIRECT_CONTROL_HELD');
 const ops=role==='hud'?['offer','verify','commit']:['verify','answer','commit'];
 const live=()=>!closed&&socket.readyState===1&&socket.protocol===signalProtocol&&socket.url===expected&&
  !socket.extensions&&!signal.aborted&&Date.now()>=start&&Date.now()<until&&performance.now()-base<limit&&current()===true;
 function close(){
  if(closed)return;
  closed=true;clearTimeout(timer);signal.removeEventListener('abort',close);
  socket.removeEventListener('close',close);socket.removeEventListener('error',close);
  socket.removeEventListener('message',message);
  pending?.reject(fail());pending=receive=null;disconnected.abort();
  try{socket.close()}catch{}
 }
 function message(event){
  try{
   const raw=event.data;
   if(!live()||typeof raw!=='string'||raw.length>9300)throw fail();
   const m=JSON.parse(raw);
   if(!Array.isArray(m)||m[1]!==channel||m.length!==3||JSON.stringify(m)!==raw)throw fail();
   if(m[0]==='ok'){
    if(!pending||m[2]!==pending.op)throw fail();
    const ack=pending;pending=null;ack.resolve(raw);return
   }
   if(!receive||seen||m[0]!== (role==='hud'?'answer':'offer'))throw fail();
   seen=true;receive(raw)
  }catch{close()}
 }
 let timer;
 if(role!=='hud'||!['internet','lan'].includes(route)||
   !Number.isSafeInteger(until)||limit<=0||limit>30000||!/^[0-9a-f]{64}$/.test(channel)||
   authenticated!==true||tlsVerified!==true||redirected!==false||!live()){close();throw fail()}
 timer=setTimeout(close,limit);
 signal.addEventListener('abort',close,{once:true});socket.addEventListener('close',close);
 socket.addEventListener('error',close);socket.addEventListener('message',message);
 return Object.freeze({role,route,channel,until,authenticated:true,close,disconnected:disconnected.signal,
  receive(fn){if(!live()||receive||typeof fn!=='function'){close();throw fail()}receive=fn},
  request(raw){return new Promise((resolve,reject)=>{
   try{
    if(!live()||pending||index>=3||typeof raw!=='string'||raw.length>9300||socket.bufferedAmount>9300)throw fail();
    const m=JSON.parse(raw),op=ops[index++];
    if(!Array.isArray(m)||m[0]!==op||m[1]!==channel||JSON.stringify(m)!==raw)throw fail();
    pending={resolve,reject,op};socket.send(raw)
   }catch{close();reject(fail())}
  })}
 })
}
if(typeof module!=='undefined')module.exports={signalPort,signalProtocol};

'use strict';
// C01 is capability-limited. Never return a reusable media or signaling port.
// The protected shell supplies the current approval and the retained control.
async function runC01({binding,role,port,signal,current}){
 const a=Object.freeze(structuredClone(binding));
 const ctl=new AbortController(),life=ctl.signal;
 const end=()=>ctl.abort(),start=performance.now(),now=Date.now();
 let peer,link,session,timer;
 const live=()=>!life.aborted&&!signal.aborted&&!port.disconnected.aborted&&
   !document.hidden&&document.hasFocus()&&isSecureContext&&current()===true&&
   Date.now()>=now&&Date.now()<a.until&&performance.now()-start<a.until-now;
 const need=x=>{if(!x)throw Error('C01_ENDED')};
 const stopEvents=['blur','offline','pagehide','jarvis-emergency-stop'];
 const docEvents=['visibilitychange','jarvis-session-locked','freeze'];
 try{
  need(live()&&a.test==='C01'&&a.syntheticOnly===true&&a.purpose==='vision'&&a.ownerOnly===true&&a.authenticated===true&&
   a.desktopVersion>0&&a.authorized===true&&a.foreground===true&&a.approved===true&&a.admitted===true&&
   a.localOnly===true&&a.enrolled===true&&a.remoteApproved===true&&a.transferConsent===true&&a.route==='internet'&&
   a.revoked===false&&a.stopped===false&&a.locked===false&&a.until<=now+30000&&port.role===role);
  signal.addEventListener('abort',end,{once:true});port.disconnected.addEventListener('abort',end,{once:true});
  for(const e of stopEvents)window.addEventListener(e,end,{once:true});
  for(const e of docEvents)document.addEventListener(e,end,{once:true});
  timer=setTimeout(end,Math.min(13000,a.until-Date.now()));
  session=directSession({role,binding:a,signal:life,current:live,port});
  let claimed=false;
  const opts={route:a.route,signal:life,binding:a,current:live,timeout:4800,
   beforeClaim(){need(live()&&!claimed);claimed=true}};
   need(role==='hud');
   peer=await visionDirectDial({signaling:async()=>session})(opts);
   need(peer.status==='connected'&&peer.verified===true&&peer.route==='internet'&&peer.channel===a.channel);
   link=peer.port
  need(claimed&&live()&&link.readyState===1);
  const setup=Math.ceil(performance.now()-start);
  const r=await checkSeparatePeer({role,channel:a.channel,route:a.route,until:a.until,port:link,signal:life,current:live});
  need(live()&&r.receiptVerified===true&&r.controlRx>0&&r.controlTx>0&&r.role===role&&r.route==='internet'&&(r.tx)===88000);
  return Object.freeze({result:'response verified',route:a.route,setup,ms:r.ms,receiptVerified:true,controlRx:r.controlRx,controlTx:r.controlTx,tx:r.tx,rx:r.rx})
 }finally{
  clearTimeout(timer);end();signal.removeEventListener('abort',end);
  port.disconnected.removeEventListener('abort',end);
  for(const e of stopEvents)window.removeEventListener(e,end);
  for(const e of docEvents)document.removeEventListener(e,end);
  peer?.close?.();session?.close();port.close()
 }
}
// First control frame on the *existing* authenticated C01 socket. No reconnect or background activity.
// Foreground Check PC only. The existing authenticated service verifies the
// session, pairing and allowance independently. No images or audio on this path.
const pcRequests=Object.freeze(['visible','allow','displayed','offer','verify','commit']);
let currentPC;
const pcUsage={attempts:0,blocked:0,sent:0,bytes:0};
function pcRecord(event){
 if(event.outcome==='requested')pcUsage.attempts++;
 if(event.outcome==='sent'){pcUsage.sent++;pcUsage.bytes+=event.bytes}
 if(event.outcome==='blocked'){pcUsage.blocked++;showPcNotice()}
}
function showPcNotice(){if(checkButton.isConnected)checkButton.title='PC traffic blocked. Close Vision and verify access.'}
function openPcControl(path,protocol,signal,current,record){
 const ok=b=>{if(!b)throw Error('C01_CONTROL')};
 const pathOK=path==='wss://jarvis-auth-staging.hlao-xiong.workers.dev/v1/private/vision/hud';
 ok(!currentPC&&pathOK&&protocol===signalProtocol&&!signal.aborted&&current()===true);
 const start=performance.now(),wall=Date.now();
 const raw=new WebSocket(path,protocol);
 let index=0,nonce,channel,closed=false,last=0;
 const log=(id,bytes,outcome)=>{
  try{record?.({app:'vision',operation:'pc-'+id,purpose:'owner-pc-check',trigger:id==='open'?'manual':'foreground',
    at:Date.now(),elapsed:Math.round(performance.now()-start),bytes,outcome})}catch{}
 };
 function close(){
  if(closed)return;
  closed=true;nonce=channel=null;signal.removeEventListener('abort',close);
  raw.removeEventListener('close',close);raw.removeEventListener('error',close);
  if(currentPC===raw)currentPC=null;
  try{raw.close()}catch{}
  log('close',0,'closed')
 }
 currentPC=raw;
 signal.addEventListener('abort',close,{once:true});
 raw.addEventListener('close',close,{once:true});raw.addEventListener('error',close,{once:true});
 log('open',0,'requested');
 return Object.freeze({close,
  get readyState(){return closed?3:raw.readyState},get protocol(){return raw.protocol},get extensions(){return raw.extensions},
  get url(){return raw.url},get bufferedAmount(){return raw.bufferedAmount},
  addEventListener:(...a)=>raw.addEventListener(...a),removeEventListener:(...a)=>raw.removeEventListener(...a),
  send(text){
   const op=pcRequests[index];
   try{
    const elapsed=performance.now()-start;
    ok(op&&!closed&&currentPC===raw&&!signal.aborted&&current()===true&&raw.readyState===1&&
     raw.protocol===protocol&&raw.url===path&&!raw.extensions&&Date.now()>=wall&&elapsed>=last&&
     typeof text==='string'&&text.length<=(index<3?160:9300)&&raw.bufferedAmount<=(index<3?0:9300));
    const bytes=new TextEncoder().encode(text).length;
    ok(bytes<=(index<3?160:9300));
    const a=JSON.parse(text);
    ok(Array.isArray(a)&&typeof a[1]==='string'&&/^[a-f0-9]{64}$/.test(a[1])&&JSON.stringify(a)===text);
    if(index<3){
     ok(a.length===3&&a[0]==='glasses'&&a[2]===op&&(!nonce||a[1]===nonce));nonce=a[1]
    }else{
     ok(a[0]===op&&a[1]!==nonce&&(!channel||a[1]===channel));channel=a[1]
    }
    last=elapsed;index++;raw.send(text);log(op,bytes,'sent')
   }catch{log(op||'unexpected',0,'blocked');close();throw Error('C01_CONTROL')}
  }
 })
}
function checkOpening(raw,now){
 if(typeof raw!=='string'||raw.length>150)throw Error('C01_HEADER');
 const x=JSON.parse(raw);
 if(!Array.isArray(x)||x.length!==4||x[0]!=='C01-internet-synthetic-v1'||JSON.stringify(x)!==raw||
    typeof x[1]!=='string'||!/^[a-f0-9]{64}$/.test(x[1])||!Number.isSafeInteger(x[2])||
    x[2]<=now||x[2]-now>30000||!Number.isSafeInteger(x[3])||x[3]<1)throw Error('C01_HEADER');
 return Object.freeze({channel:x[1],until:x[2],desktopVersion:x[3]})
}
// Waiting is not authorization. Only checkOpening may accept a machine grant.
function waitForPc(socket,signal,valid,show,path){
 return new Promise((resolve,reject)=>{
  let timer,tick,done=false,phase=0,previous=0,ready=false,answer,restore,opened=0,acknowledge;
  const clearPrompt=()=>{restore?.();restore=undefined;answer=undefined};
  function readyPrompt(x,raw){
   if(phase||ready||restore||x.length!==4||JSON.stringify(x)!==raw||x[1]!=='glasses'||typeof x[2]!=='string'||!/^[a-f0-9]{64}$/.test(x[2])||x[3]!==120000)throw Error();
   const button=checkButton,label=button.textContent;
   const eligible=()=>!done&&valid()&&button.isConnected&&!button.disabled&&socket.readyState===1&&socket.url===path&&socket.protocol===signalProtocol&&!socket.extensions;
   const send=decision=>{
    if(!eligible()||socket.bufferedAmount!==0||previous()<=0)throw Error();
    socket.send(JSON.stringify(['glasses',x[2],decision]))
   };
   const confirm=e=>{
    e.stopImmediatePropagation();e.preventDefault();
    if(!opened||!e.isTrusted||e.timeStamp<opened)return;
    try{
     if(!answer||!eligible())throw Error();
     send('allow');acknowledge=()=>send('displayed');ready=true;clearPrompt();arm(7500);show('PC check confirmed. Waiting for Phone Hub…')
    }catch{fail()}
   };
   restore=()=>{button.removeEventListener('click',confirm,true);button.textContent=label};
   button.addEventListener('click',confirm,true);
   button.textContent='Confirm PC check';
   button.focus({preventScroll:true});button.scrollIntoView({block:'center'});
   show('Confirm the PC connection test. No camera.');
   requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(done||!restore)return;
    try{
     const box=button.getBoundingClientRect();
     if(!eligible()||box.height<=0||box.top<0||box.bottom>innerHeight||previous()<=0)throw Error();
     opened=performance.now();answer=true;arm(120000);send('visible')
    }catch{fail()}
   }))
  }
  const finish=(data,reason)=>{
   if(done)return;
   done=true;clearPrompt();clearTimeout(timer);clearTimeout(tick);
   signal.removeEventListener('abort',fail);
   socket.removeEventListener('close',fail);socket.removeEventListener('error',fail);socket.removeEventListener('message',receive);
   if(data)resolve(data);else reject(Error(reason||'C01_HANDSHAKE'))
  };
  const fail=()=>finish(null),timeout=()=>finish(null,'C01_TIMEOUT');
  function arm(ms,absolute){
   clearTimeout(timer);clearTimeout(tick);
   const wall=Date.now(),mono=performance.now();
   if(absolute!==undefined)ms=Math.min(ms,absolute-wall);
   let prior=ms,first=true;
   const left=()=>{
    const t=Date.now()-wall,m=performance.now()-mono;
    if(!valid()||t<0||m<0||!Number.isFinite(m))return 0;
    return prior=Math.min(prior,ms-t,ms-m)
   };
   const redraw=()=>{
    if(done)return;
    try{
     const remain=left();
     // Require usable time on first display only. Never reset a running clock.
     if(first&&phase===2&&remain<60000)return finish(null,'C01_FRESH_APPROVAL');
     first=false;
     if(!(remain>0))return timeout();
     if(answer&&(!checkButton.isConnected||checkButton.disabled))return fail();
     if(answer)checkButton.textContent='Confirm PC · '+Math.ceil(remain/1000)+' s';
     else if(phase===2)show('Phone approval · '+Math.ceil(remain/1000)+' s');
     else if(phase===1)show('Waiting for Phone Hub to show Allow.');
     tick=setTimeout(redraw,Math.min(1000,remain))
    }catch{fail()}
   };
   previous=left;timer=setTimeout(timeout,ms);
   if(phase||answer)redraw()
  }
  function receive(e){
   try{
    if(!valid()||previous()<=0||socket.readyState!==1||socket.url!==path||socket.protocol!==signalProtocol||socket.extensions)return fail();
    const raw=e.data;
    if(typeof raw!=='string'||raw.length>150)throw Error();
    const x=JSON.parse(raw);
    if(Array.isArray(x)&&x[0]==='C01-ready-1')return readyPrompt(x,raw);
    if(!ready)throw Error();
    if(Array.isArray(x)&&x[0]==='C01-wait-v1'){
     if(x.length!==4||JSON.stringify(x)!==raw||x[1]!==phase+1||phase>=2||
        !Number.isSafeInteger(x[2])||!Number.isSafeInteger(x[3])||x[3]-x[2]!==[30000,120000][phase]||
        x[2]>Date.now()||x[3]<=Date.now())throw Error();
     const remaining=x[3]-Date.now();
     if(phase===1&&remaining<60000)return finish(null,'C01_FRESH_APPROVAL');
     phase++;arm(remaining,x[3]);
     // Same socket, once only. Display acknowledgement is never consent.
     if(!done&&phase===2){acknowledge();acknowledge=undefined}
     return
    }
    if(phase!==2)throw Error();
    finish(checkOpening(raw,Date.now()))
   }catch{finish(null,'C01_HEADER')}
  }
  if(signal.aborted||!valid())return fail();
  arm(7500);
  signal.addEventListener('abort',fail,{once:true});
  socket.addEventListener('message',receive);socket.addEventListener('close',fail);socket.addEventListener('error',fail)
 })
}
async function checkPc(signal,current,wearerConsent,show){
 const path='wss://jarvis-auth-staging.hlao-xiong.workers.dev/v1/private/vision/hud';
 const valid=()=>isSecureContext&&window===top&&!signal.aborted&&!document.hidden&&document.hasFocus()&&navigator.onLine&&current()===true;
 if(wearerConsent!==true||!valid())throw Error('C01_OFF');
 let socket;
 try{socket=openPcControl(path,signalProtocol,signal,valid,pcRecord)}catch{throw Error('C01_SOCKET')}
 let stage='C01_HANDSHAKE';
 const stop=()=>{try{socket.close()}catch{}};
 try{
  const info=await waitForPc(socket,signal,valid,show,path);
  if(!valid())throw Error('C01_OFF');
  stage='C01_TRANSPORT';show('PC authorized. Connecting via WebRTC…');
  const port=signalPort({...info,socket,role:'hud',route:'internet',signal,current:valid,authenticated:true,tlsVerified:true,redirected:false});
  // Only this exact server message after the gated upgrade denotes an admitted synthetic turn.
  // Both peers must still verify and commit the offer and answer before any synthetic byte.
  const binding={...info,test:'C01',syntheticOnly:true,purpose:'vision',ownerOnly:true,authenticated:true,
    authorized:true,foreground:true,approved:true,admitted:true,localOnly:true,enrolled:true,remoteApproved:true,
    transferConsent:wearerConsent,route:'internet',revoked:false,stopped:false,locked:false};
  return await runC01({role:'hud',binding,port,signal,current:valid})
 }catch(error){
   const code=error?.message;
   if(['C01_FRESH_APPROVAL','C01_HEADER','C01_TIMEOUT','C01_HANDSHAKE'].includes(code))throw error;
   throw Error(stage)
  }finally{stop()}
}

 const checkButton=doc.createElement('button');
 checkButton.type='button';checkButton.textContent='Check PC · no camera';
 checkButton.style.cssText=manual.style.cssText;
 panel.appendChild(checkButton);controls.push(checkButton);
 start.id='voice-target-focus';manual.id='voice-target-snapshot';checkButton.id='voice-target-pc';
 note.dataset.sceneStatus='';
 const voice=doc.createElement('button');voice.id='vision-voice';voice.type='button';voice.textContent='Voice';
 voice.style.cssText=manual.style.cssText;
 const group=doc.createElement('div');group.style.cssText='display:flex;gap:6px;align-items:center;justify-content:center';
 localTest.replaceWith(group);voice.style.minWidth='110px';group.append(localTest,voice);controls.splice(controls.indexOf(localTest)+1,0,voice);
 doc.addEventListener('jarvis-cancel-camera',()=>{if(active||requested||intent||stopLocal){invalidate('Camera off.');idle(epoch)}});
 checkButton.onclick=async event=>{
   if(!event.isTrusted||stopLocal||!running()||active||requested||intent||Date.now()<restrictedUntil)return;
   if(typeof RTCPeerConnection!=='function'||typeof RTCDataChannel!=='function'){
     note.textContent='PC check unavailable. Local Vision works.';return
   }
   const ticket=epoch,c=new AbortController(),cancel=()=>c.abort();
   const eligible=()=>!c.signal.aborted&&stopLocal===cancel&&ticket===epoch&&running()&&!active&&!requested&&!intent;
   const watch=[[window,'blur'],[window,'offline'],[window,'pagehide'],[window,'jarvis-emergency-stop'],[doc,'visibilitychange'],[doc,'jarvis-session-locked'],[doc,'freeze']];
   stopLocal=cancel;
   for(const [target,type] of watch)target.addEventListener(type,cancel,{once:true});
   checkButton.setAttribute('aria-busy','true');
   note.textContent='Checking PC approval… No camera.';
   try{
     const r=await checkPc(c.signal,eligible,event.isTrusted,text=>{if(eligible())note.textContent=text});
     if(eligible()&&r.result==='response verified'&&r.receiptVerified===true&&r.tx===88000&&r.rx===224)
       note.textContent='C01 Direct WebRTC · STUN. Setup '+r.setup+' ms. Reply '+r.ms+' ms. Closed.';
   }catch(err){
     if(eligible()){
       const messages={C01_FRESH_APPROVAL:'PC approval arrived late. Start a fresh check. Do not reuse approval.',C01_HEADER:'C01 Invalid or expired approval.',C01_SOCKET:'C01 Connection blocked.',C01_HANDSHAKE:'C01 Check PC and Phone Hub approval.',C01_TIMEOUT:'C01 PC did not answer in time.',C01_TRANSPORT:'C01 No verified direct link.'};
       note.textContent=(Object.hasOwn(messages,err?.message)?messages[err.message]:'C01 Stopped.')+' Local Vision available.'
     }
   }finally{
     cancel();
     for(const [target,type] of watch)target.removeEventListener(type,cancel);
     if(stopLocal===cancel)stopLocal=undefined;
     checkButton.removeAttribute('aria-busy')
   }
 };

})();
 localTest.onclick=async e=>{
   if(!e.isTrusted||stopLocal||!running()||active||requested||intent||Date.now()<restrictedUntil)return;
   if(typeof RTCPeerConnection!=='function'||typeof RTCDataChannel!=='function'){
     note.textContent='L1 Data channel unavailable.';return
   }
   // Explicit, sensor-free device check. STUN receives only normal network
   // metadata. Never retain the mapped address or exchange it with a peer.
   const peers=[],ticket=epoch,started=performance.now();
   let done=false,timer,stage='L2 Cannot open local link.',checking=false,localCode;
   function finish(text){
     if(done||checking)return;
     if(!text||!running()||ticket!==epoch||active||requested||intent)return closeCheck();
     checking=true;localCode=text.slice(0,2);
     clearTimeout(timer);
     for(const p of peers.splice(0)){p.ondatachannel=p.onicecandidate=null;try{p.close()}catch{}}
     const result=code=>closeCheck(localCode+' / '+code+' · PC untested.');
     note.textContent=localCode+' · Checking STUN...';
     timer=setTimeout(()=>result('S3'),4500);
     try{
       const p=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}],iceCandidatePoolSize:0});
       peers.push(p);
       p.onicecandidate=({candidate:c})=>{
         if(done)return;
         if(!c)return result('S2');
         if(c.type==='srflx'&&c.protocol==='udp'&&/^[0-9.]+$/.test(c.address)&&c.port>1023)return result('S0')
       };
       p.createDataChannel('check');
       p.setLocalDescription().catch(()=>result('S1'))
     }catch{result('S1')}
   }
   function closeCheck(text){
     if(done)return;
     done=true;clearTimeout(timer);stopLocal=undefined;
     for(const p of peers){p.ondatachannel=p.onicecandidate=null;try{p.close()}catch{}}
     localTest.removeAttribute('aria-busy');
     if(text&&ticket===epoch&&running()&&!active&&!requested&&!intent)note.textContent=text
   }
   stopLocal=()=>closeCheck('Camera off.');
   localTest.setAttribute('aria-busy','true');
   note.textContent='Local check. No camera.';
   timer=setTimeout(()=>finish(stage),6000);
   const make=()=>{const p=new RTCPeerConnection({iceServers:[],iceCandidatePoolSize:0});peers.push(p);return p};
   const valid=()=>!done&&!checking&&ticket===epoch&&running()&&!active&&!requested&&!intent&&performance.now()-started<6000;
   try{
     const a=make(),b=make(),q=a.createDataChannel('test');
     const payload='x'.repeat(88000);
     b.ondatachannel=ev=>{
       const c=ev.channel;
       c.onmessage=m=>{
         if(!valid()||m.data!==payload)return finish(stage);
         try{c.send('ok')}catch{finish(stage)}
       }
     };
     q.onerror=()=>finish(stage);
     q.onopen=()=>{
       stage='L5 Data test failed.';
       try{if(!valid()||a.sctp?.maxMessageSize<90000)return finish(stage);q.send(payload)}catch{finish(stage)}
     };
     q.onmessage=m=>finish(valid()&&m.data==='ok'?'L0 Device echo OK. PC untested.':stage);
     const exchange=async(p,d,description)=>{
       if(!valid())throw Error();
       await p.setLocalDescription(description);
       if(!valid())throw Error();
       const {type,sdp}=p.localDescription;
       await d.setRemoteDescription({type,sdp:sdp.split('\r\n').filter(l=>!/^a=(?:candidate:|end-of-candidates)/i.test(l)).join('\r\n')});
       if(!valid())throw Error()
     };
     const candidates=[[],[]];
     for(const [i,p] of peers.entries()){
       p.onicecandidate=({candidate:c})=>{
         if(!valid()||!c||c.type!=='host'||c.protocol!=='udp'||!(/^[0-9a-f-]{36}\.local$/i.test(c.address)))return;
         if(candidates[i].length<6)candidates[i].push(c);
         send()
       }
     }
     let ready=false;
     function send(){
       if(!ready||!valid())return;
       for(const i of [0,1])for(const c of candidates[i].splice(0)){
         stage='L4 Local peer unreachable.';
         peers[1-i].addIceCandidate(c).catch(()=>finish(stage))
       }
     }
     await exchange(a,b,await a.createOffer());
     await exchange(b,a,await b.createAnswer());
     stage='L3 No private host candidate.';ready=true;send()
   }catch{finish(stage)}
 };

 start.onclick=e=>activate(e);
 manual.onclick=e=>activate(e,true);
 doc.addEventListener('jarvis-session-locked',()=>{if(windowEnd)endProfile()});
 lock.addEventListener('click',()=>{if(windowEnd)endProfile();disabled=true;invalidate()},{capture:true});
 stop.onclick=emergency;
 for(const ev of ['offline','pagehide','hashchange','popstate','blur'])window.addEventListener(ev,invalidate);
 for(const ev of ['visibilitychange','jarvis-session-locked','freeze'])doc.addEventListener(ev,invalidate);
 window.addEventListener('jarvis-emergency-stop',emergency);
 doc.addEventListener('keydown',e=>{
   if(!visible())return;
   const key=e.key||e.code||({37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'})[e.keyCode];
   if(['Enter','NumpadEnter','Select',' ','Space'].includes(key)||e.keyCode===13||e.keyCode===23){
     if(e.repeat){e.preventDefault();return}
     if(doc.activeElement===start||doc.activeElement===manual||doc.activeElement===doc.body){
       e.preventDefault();e.stopImmediatePropagation();
       if((doc.activeElement===start||doc.activeElement===manual)&&!doc.activeElement.disabled)void activate(e,doc.activeElement===manual);
       else if(!active)note.textContent=start.disabled?'Waiting for secure session.':'Choose a control first.';
     }
     return
   }
   if(['Escape','Backspace','BrowserBack','GoBack','Back'].includes(key)){e.preventDefault();disabled=true;invalidate();location.replace(location.pathname+location.search);location.reload();return}
   if(!/^Arrow(Up|Down|Left|Right)$/.test(key))return;
   e.preventDefault();const list=controls.filter(b=>!b.disabled),i=list.indexOf(doc.activeElement);
   const backwards=/Up|Left/.test(key);list[i<0?(backwards?list.length-1:0):(i+list.length+(backwards?-1:1))%list.length]?.focus()
 },true);
 window.addEventListener('hashchange',()=>{if(location.hash!=='#camera-check'){disabled=true;invalidate();location.reload()}});
 doc.addEventListener('freeze',()=>{frozen=true;invalidate('Paused. Camera off.')});
 doc.addEventListener('resume',()=>{frozen=false});
 window.addEventListener('pagehide',()=>{frozen=true;invalidate('Paused. Camera off.')});
 window.addEventListener('pageshow',()=>{frozen=false});
 invalidate();return {accept,invalidate,begin,running,build,nextCheck,idle,observation,ticket:()=>epoch,needsLease:()=>!!active?.streamReady||requested,requested:()=>requested,whenStarting:(fn,ask)=>{onCapture=fn;onAccess=ask},delay:()=>Math.max(0,restrictedUntil-Date.now()),renew:allowed}
}

    const local=windowObject.m23CameraCheck===true?mountLocalCheck(documentObject):null;
    let startupSessionPending = windowObject.JARVIS_AUTH_CONFIG?.sessionRestore === true;
    const say = (message) => { status.textContent = message; };
    // Staging-only, intentionally non-secret observability.  It records
    // outcomes, never headers, cookies, assertions, tokens, or credentials.
    const diagnosticState = { build: diagnostics?.dataset?.buildId || 'unknown', unlock: 'none', cookie: 'not-attempted', restore: 'not-attempted', lock: 'idle', logout: 'not-attempted' };
    const report = () => {
      // This element is shipped hidden in the canonical HUD.  Only the
      // isolated staging configuration opts into showing operational labels.
      if (!diagnostics || windowObject.JARVIS_AUTH_CONFIG?.sessionRestore !== true) return;
      diagnostics.hidden = false;
      diagnostics.textContent = `STAGING AUTH DIAGNOSTICS · BUILD ${diagnosticState.build} · UNLOCK ${diagnosticState.unlock} · COOKIE ${diagnosticState.cookie} · RESTORE ${diagnosticState.restore} · LOCK ${diagnosticState.lock} · LOGOUT ${diagnosticState.logout}`;
    };
    const diagnose = (changes) => { Object.assign(diagnosticState, changes); report(); };
    // Only the pending local stop bit survives an interrupted server logout.
    const holdKey='jarvis-lock-pending';
    let pending=false,locking=false;
    try{pending=windowObject.localStorage?.getItem(holdKey)==='1'}catch{}
    const markPending=value=>{
      pending=value;
      try{if(value)windowObject.localStorage?.setItem(holdKey,'1');else windowObject.localStorage?.removeItem(holdKey)}catch{}
    };
    let suspended=false,resumeSession=false,forceLogin=pending;
    const resetMenu=()=>{
      if(!windowObject.location?.reload||!windowObject.history?.replaceState)return false;
      windowObject.history.replaceState(null,'',windowObject.location.pathname+'#menu');
      windowObject.location.reload();
      return true
    };
    const currentSession=()=>unlocked&&!suspended&&!documentObject.hidden&&now()<expiry;
    if(windowObject===globalThis)Object.defineProperty(windowObject,'m23SessionActive',{value:currentSession});
    const silence=()=>{
      try{windowObject.speechSynthesis?.cancel()}catch{}
      for(const media of documentObject.querySelectorAll?.('video,audio')||[]){
        try{media.pause()}catch{}
        for(const track of media.srcObject?.getTracks?.()||[])try{track.stop()}catch{}
        try{media.srcObject=null}catch{}
      }
      for(const dialog of documentObject.querySelectorAll?.('dialog[open]')||[])dialog.close?.();
      const diagnosticsPanel=documentObject.getElementById('hud-input-diagnostics');
      if(diagnosticsPanel)diagnosticsPanel.hidden=true
    };
    const setChecking = (message = 'Checking your secure JARVIS session…') => { unlocked = false; lock.hidden = false; app.inert = true; app.hidden=true; documentObject.body.dataset.jarvisSession = 'checking_session'; code.hidden = true; if (title) title.textContent = 'CHECKING SESSION'; say(message); };
    function trafficBanner(doc,host,clock=Date.now){
 let notice,hide,until=0,prior=''
 function clear(){clearTimeout(hide);notice?.remove();notice=undefined}
 function reset(){clear();until=0;prior=''}
 const messages={
  rate:'Orange · Access checks high. Review Phone Hub.',
  unknown:'Gray · Unattributed camera check. Review Phone Hub.',
  receipt:'Orange · Camera grant unclear. Check Phone Hub.',
  unexpected:'Orange · Unexpected camera request. Review Phone Hub.'
 }
 function show(key){
  if(doc.hidden||host.hidden||host.inert||typeof key!=='string'||!Object.hasOwn(messages,key))return
  const at=clock()
  if(until>at&&(prior===key||key==='unknown'))return
  clear();prior=key;until=at+300000
  notice=doc.createElement('div')
  notice.setAttribute('role','status')
  notice.style.cssText='position:fixed;bottom:3%;left:8%;right:8%;background:#000;color:white;font:18px/1.2 sans-serif;text-align:center;pointer-events:none;z-index:5'
  notice.textContent=messages[key];host.append(notice)
  hide=setTimeout(clear,5000)
 }
 return {reset,show,clear}
}
    const trafficHint=trafficBanner(documentObject,app);
    const stopSessionWatch = () => { trafficHint.reset(); checking=false; local?.invalidate(); sessionGeneration += 1; if (sessionTimer !== null) clearTimer(sessionTimer); sessionTimer = null; };
    const setLocked = (message) => { const wasUnlocked = unlocked; stopSessionWatch(); unlocked = false; expiry = 0; if (expiryTimer !== null) clearTimer(expiryTimer); expiryTimer = null; lock.hidden = false; app.inert = true; app.hidden=true; documentObject.body.dataset.jarvisSession = 'locked'; code.hidden = true; code.textContent='';silence();if (title) title.textContent = 'LOCKED'; if (message) say(message); retry?.focus?.(); if (wasUnlocked) documentObject.dispatchEvent(new windowObject.Event('jarvis-session-locked')); };
    const scheduleSessionWatch = (run, delay = SESSION_WATCH_INTERVAL_MS) => { if (run !== sessionGeneration || !unlocked || suspended || documentObject.hidden) return; if (sessionTimer !== null) clearTimer(sessionTimer); sessionTimer = setTimer(() => { sessionTimer = null; void verifySession(run); }, delay); };
    const armExpiry=seconds=>{
      const deadline=seconds*1000;
      if(!Number.isSafeInteger(seconds)||!Number.isSafeInteger(deadline)||deadline<=now())throw Error('Session expired.');
      if(expiryTimer!==null)clearTimer(expiryTimer);
      expiry=deadline;
      expiryTimer=setTimer(()=>{if(unlocked&&expiry===deadline){stop();setLocked('Your JARVIS session expired. Approve again with your iPhone.')}},deadline-now())
    };
    let checking=false,watchRun;
    const verifySession = async (run = sessionGeneration) => {
      if (run !== sessionGeneration || !unlocked || !worker) return;
      if(suspended||documentObject.hidden||watchRun===run)return;
      if(!currentSession()){stop();setLocked('Your JARVIS session expired.');return}
      watchRun=run;checking=true;
      const t=performance.now(),w=now(),ticket=local?.ticket(),requestId=local?.running()&&!local.delay()?local.begin():null; try { const result = await request(fetchImpl, worker, '/v1/hud/session/status', {...local?.observation(),...requestId?{cameraNonce:requestId.nonce,b:local.build,k:requestId.kind,renew:requestId.renewal}:{}}, { credentials: 'include', timeoutMs: 2_000, headers: { 'X-Jarvis-HUD': 'status' } }); if (run !== sessionGeneration) return; if(result.authorized!==true||!currentSession())throw Error('Session validation was invalid.');
        armExpiry(result.expiresAt); if(unlocked&&!suspended&&!local?.running()&&!documentObject.hidden){try{trafficHint.show(result.resourceHint)}catch{}} if(!requestId)local?.idle(ticket); const superseded=requestId&&local.accept(result,t,w,requestId)==='superseded';
        scheduleSessionWatch(run,local?.requested()?1:local&&ticket!==local.ticket()?120:local?.needsLease()||superseded?local.nextCheck():5500); } catch (error) { if (run !== sessionGeneration) return; local?.invalidate(error?.status===429?'AUTH-RATE Wait for access.':'AUTH-NET Camera off.'); if(error?.status===401||error?.status===403)revoked();else {stop();setLocked('Session unverified. Unlock again with your iPhone.');} }
      finally { if(watchRun===run){watchRun=undefined;checking=false} }
    };
    if(local){
      local.whenStarting((covered,idleAge)=>{
        if(!checking&&unlocked&&local.renew())scheduleSessionWatch(sessionGeneration,idleAge!==undefined?Math.max(1,SESSION_WATCH_INTERVAL_MS-idleAge):covered?1900:local.nextCheck())
      },()=>{if(!checking&&unlocked)scheduleSessionWatch(sessionGeneration,1)});
    }
    const revoked=()=>{
      if(!unlocked)return;
      forceLogin=true;resumeSession=false;stop();setLocked('Your phone session ended. Unlock again with your iPhone.');
      const run=generation;
      timer=setTimer(()=>{if(run===generation&&!suspended&&!unlocked&&!pending)void start()},500);
    };
    documentObject.addEventListener('jarvis-session-revoked',revoked);
    const startSessionWatch = () => { stopSessionWatch(); scheduleSessionWatch(sessionGeneration, local ? 0 : SESSION_WATCH_INTERVAL_MS); };
    const unlock = expiresAt => {
      if(pending||locking||suspended||documentObject.hidden)throw Error('Return to JARVIS to unlock.');
      armExpiry(expiresAt);
      forceLogin=false;unlocked=true;lock.hidden=true;app.inert=false;app.hidden=false;
      documentObject.body.dataset.jarvisSession='authenticated';
      documentObject.dispatchEvent(new windowObject.Event('jarvis-session-unlocked'));startSessionWatch()
    };
    const stop = () => { generation++; if (timer !== null) clearTimer(timer); timer = null; busy = false; pollDelay = POLL_INTERVAL_MS; };
    const schedulePoll = (id, secret, run, delay = POLL_INTERVAL_MS) => {
      if (run !== generation || unlocked) return;
      if (timer !== null) clearTimer(timer);
      timer = setTimer(() => { timer = null; void poll(id, secret, run); }, delay);
    };
    const poll = async (id, secret, run) => {
      if (run !== generation || !worker || unlocked || locking || pending || suspended) return;
      if (pollInFlight) { schedulePoll(id, secret, run, POLL_INTERVAL_MS); return; }
      pollInFlight = true;
      try {
        diagnose({ unlock: 'companion-poll', cookie: 'issuance-requested' });
        const result = await request(fetchImpl, worker, '/v1/glasses/unlock/poll', { transactionId: id, pollSecret: secret }, { credentials: 'include', timeoutMs: 5000 });
        if (run !== generation||pending||locking||suspended) return;
        if (result.paired === true && result.unlocked === false) {
          stop();
          say('Glasses paired. Select Log In in the JARVIS Phone Hub.');
          timer=setTimer(()=>{if(!unlocked&&!suspended)void start()},800);
          retry.disabled=false;
          return;
        }
        if (result.unlocked === true && Number.isSafeInteger(result.expiresAt) && result.expiresAt*1000>now()) {
          diagnose({ cookie: result.session === 'issued' ? 'issued' : 'response-missing-marker', restore: 'not-needed' });
          stop();
          if((forceLogin||local)&&resetMenu())return;
          unlock(result.expiresAt);
          if (typeof result.assertion === 'string' && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(result.assertion) && Number.isSafeInteger(result.assertionExpiresAt)) {
            windowObject.dispatchEvent?.(new CustomEvent('jarvis-glasses-assertion', { detail: { assertion: result.assertion, expiresAt: result.assertionExpiresAt * 1000 } }));
          }
          return;
        }
        if (result.pending !== true) throw new Error('Unlock request expired. Start a new request.');
        pollDelay = POLL_INTERVAL_MS;
        schedulePoll(id, secret, run, pollDelay);
      } catch (error) {
        if (run !== generation) return;
        if (error?.status === 429) {
          pollDelay = Math.min(POLL_BACKOFF_MAX_MS, Math.max(POLL_BACKOFF_MIN_MS, Number(error.retryAfterMs) || pollDelay * 2));
          say(`Approval check rate-limited. Retrying in ${Math.ceil(pollDelay / 1000)} seconds…`);
          schedulePoll(id, secret, run, pollDelay);
        } else { busy = false; say(error?.message || 'Could not check phone approval. Retry.'); retry.disabled = false; }
      } finally { pollInFlight = false; }
    };
    const start = async (reconcile=false) => {
      if(locking)return false;
      if(pending&&!reconcile)return lockNow();
      if(suspended||documentObject.hidden)return false;
      stop(); setLocked('');
      if (!worker) { say('Phone unlock is not configured. This page stays locked until the approved JARVIS Auth Worker URL is set in this release.'); return false; }
      // The display Web App can report navigator.onLine as false while its
      // network stack is available.  Treat it only as a hint: the protected
      // request below is the authority and gives the user the real outcome.
      busy = true; retry.disabled = true; say('Creating a short-lived glasses unlock request…');
      const run = generation;
      try {
        // The host-only, HttpOnly registered-glasses cookie lives on the Auth
        // Worker origin.  The initial request must include it; otherwise a
        // valid association is indistinguishable from an unregistered device.
        const value = await request(fetchImpl, worker, '/v1/glasses/unlock/start', {}, { credentials: 'include', timeoutMs: 2_000 });
        if (run !== generation) return false;
        if (!/^[A-Za-z0-9_-]{24}$/.test(value.transactionId || '') || !/^[A-Za-z0-9_-]{43}$/.test(value.pollSecret || '') || !Number.isSafeInteger(value.expiresAt) || (value.automatic !== true && !/^\d{8}$/.test(value.code || ''))) throw new Error('Unlock request was invalid.');
        if(reconcile){
          if(!pending||value.automatic!==true||value.loginRequired!==true||value.approved!==false)
            throw Error('Stop unconfirmed. Confirm glasses logout in Phone Hub and retry.');
          markPending(false);
          diagnose({logout:'device-locked'})
        }
        if (value.automatic === true) {
          code.hidden = true;
          say(value.loginRequired ? 'Glasses are paired. Select Log In in JARVIS Phone Hub.' : value.approved
            ? 'Your current JARVIS Connections authorization is active. Unlocking this registered glasses device…'
            : 'Unlock JARVIS Connections on your iPhone with Face ID or passkey. This registered glasses device will unlock automatically.');
        } else {
          code.textContent = `IPHONE CODE · ${value.code}`; code.hidden = false;
          say('Open the JARVIS Unlock page on your iPhone and enter this code.');
        }
        busy = false; retry.disabled = false; pollDelay = POLL_INTERVAL_MS; void poll(value.transactionId, value.pollSecret, run); return true;
      } catch (error) { if (run === generation) { busy = false; retry.disabled = false; say(error?.message || 'Could not start a phone approval request.'); } return false; }
    };
    const restore = async () => {
      if(restoreInFlight)return restoreInFlight;
      if(forceLogin||suspended||documentObject.hidden||pending||locking)return false;
      const run=generation;
      setChecking();
      restoreInFlight = (async () => {
      if (!worker) { diagnose({ restore: 'not-configured' }); setLocked('Session check could not run. Unlock again with your iPhone.'); return false; }
      try {
        diagnose({ restore: 'requested' });
        const result = await request(fetchImpl, worker, '/v1/hud/session/restore', {}, { credentials: 'include', timeoutMs: 2_000, headers: { 'X-Jarvis-HUD': 'restore' } });
        if(run!==generation||suspended||documentObject.hidden)return true;
        if (result.authorized !== true || !Number.isSafeInteger(result.expiresAt) || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(result.assertion || '') || !Number.isSafeInteger(result.assertionExpiresAt)) throw new Error('Session restoration was invalid.');
        diagnose({ restore: result.session === 'restored' ? 'restored' : 'response-missing-marker' });
        unlock(result.expiresAt);
        windowObject.dispatchEvent?.(new CustomEvent('jarvis-glasses-assertion', { detail: { assertion: result.assertion, expiresAt: result.assertionExpiresAt * 1000 } }));
        return true;
      } catch (error) { if(run!==generation)return true;diagnose({ restore: error?.status === 401 ? 'rejected' : 'unavailable' }); setLocked(error?.status === 401 ? 'Your JARVIS session is locked. Unlock again with your iPhone.' : 'Session check could not reach JARVIS. Unlock again with your iPhone.'); return false; }
      })().finally(() => { startupSessionPending = false; restoreInFlight = null; });
      return restoreInFlight;
    };
    const lockNow = async () => { local?.invalidate();
      if (locking) return false;
      if (!worker) { diagnose({ lock: 'executed', logout: 'not-configured' }); stop(); setLocked('JARVIS locked locally. Server logout is not configured; do not continue authorized work.'); return false; }
      let reconcile=false;
      locking=true;markPending(true);forceLogin=true;resumeSession=false;stop();setLocked('Locked locally. Server confirmation pending.'); manualLock && (manualLock.disabled = true); diagnose({ lock: 'executed', logout: 'requested' });
      try {
        const result = await request(fetchImpl, worker, '/v1/logout', {}, { credentials: 'include', timeoutMs: 5000, headers: { 'X-Jarvis-HUD': 'lock' } });
        if (result.loggedOut !== true) throw new Error('JARVIS could not confirm server logout.');
        markPending(false);diagnose({ logout: 'confirmed' }); stop(); setLocked('JARVIS was locked. Unlock again with your iPhone.'); return true;
      } catch (error) {
        reconcile=error?.status===401;
        diagnose({ logout: 'failed' }); stop(); setLocked('JARVIS locked locally, but server logout was not confirmed. Do not continue authorized work; reconnect and unlock again.'); return false;
      } finally {
        locking=false;
        if (manualLock) manualLock.disabled = false;
        if((!pending||reconcile)&&!suspended&&!documentObject.hidden){
          const run=generation;
          timer=setTimer(()=>{if(run===generation&&!unlocked&&!suspended)void start(reconcile)},300)
        }
      }
    };
    retry.addEventListener('click', () => { void start(); });
    manualLock?.addEventListener('click', () => { void lockNow(); });
    if (faceId) faceId.addEventListener('click', async () => {
      if (faceId.disabled||pending||locking||suspended) return;
      if (!worker) { say('Direct iPhone unlock is not configured for this trusted JARVIS release.'); return; }
      if (!navigatorObject.credentials?.get || !windowObject.PublicKeyCredential) { say('This browser does not support passkeys. Use current Safari on your iPhone.'); return; }
      // See start(): navigator.onLine is not reliable in every glasses Web
      // App runtime, so let the authenticated Worker request decide.
      stop();const run=generation;faceId.disabled = true;
      try {
        // This endpoint creates a fresh, single-use transaction. It never
        // accepts an owner bearer session as a substitute for this assertion.
        say('Preparing a fresh Face ID challenge…');
        const pending = await request(fetchImpl, worker, '/v1/hud/unlock/options', {});
        if (!/^[A-Za-z0-9_-]{24}$/.test(pending.transactionId || '') || !/^[a-f0-9]{64}$/.test(pending.challengeId || '') || pending.options?.userVerification !== 'required') throw new Error('JARVIS returned an invalid Face ID challenge.');
        say('Complete the Face ID or passkey prompt…');
        const credential = await navigatorObject.credentials.get({ publicKey: toPublicKey(pending.options) });
        if(run!==generation)return;
        if (!credential) throw new Error('Face ID or passkey authentication was canceled.');
        say('Verifying the signed assertion…');
        diagnose({ unlock: 'direct-face-id', cookie: 'issuance-requested' });
        const result = await request(fetchImpl, worker, '/v1/hud/unlock/verify', { transactionId: pending.transactionId, challengeId: pending.challengeId, response: serializeAssertion(credential) }, { credentials: 'include' });
        if(run!==generation)return;
        if (result.authorized !== true || result.transactionId !== pending.transactionId) throw new Error('JARVIS did not authorize this HUD unlock transaction.');
        diagnose({ cookie: result.session === 'issued' ? 'issued' : 'response-missing-marker', restore: 'not-needed' });
        stop();
        if((forceLogin||local)&&resetMenu())return;
        unlock(result.expiresAt);
        if (typeof result.assertion === 'string' && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(result.assertion) && Number.isSafeInteger(result.assertionExpiresAt)) {
          windowObject.dispatchEvent?.(new windowObject.CustomEvent('jarvis-glasses-assertion', { detail: { assertion: result.assertion, expiresAt: result.assertionExpiresAt * 1000 } }));
        }
        say('Unlocked with Face ID.');
      } catch (error) {
        if(run!==generation)return;
        const canceled = error?.name === 'NotAllowedError';
        setLocked(canceled ? 'Face ID or passkey authentication was canceled. Try again when ready.' : error?.message || 'Could not unlock with Face ID. Try again.');
      } finally { faceId.disabled = false; }
    });
    // The lock screen mounts before app.js and therefore needs its own D-pad
    // focus routing. Previously this capture listener suppressed all keys,
    // including the Arrow/Enter events the Neural Band sends, without moving
    // focus to the companion-unlock controls.
    const navigationKey = (event) => {
      const key = String(event?.key || event?.code || '');
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Space', 'Escape', 'Backspace'].includes(key)) return key === 'Space' ? ' ' : key;
      return ({ 8: 'Backspace', 13: 'Enter', 27: 'Escape', 32: ' ', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' })[Number(event?.keyCode || event?.which)] || '';
    };
    const lockControls = () => [faceId, phoneUnlock, retry].filter((control) => control && !control.hidden && !control.disabled);
    documentObject.addEventListener('keydown', (event) => {
      if (unlocked || event.target?.closest?.('[data-update-controls]')) return;
      const key = navigationKey(event); const controls = lockControls();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key) && controls.length) {
        event.preventDefault(); event.stopImmediatePropagation();
        const current = controls.indexOf(documentObject.activeElement);
        const delta = ['ArrowUp', 'ArrowLeft'].includes(key) ? -1 : 1;
        controls[(current + delta + controls.length) % controls.length].focus?.();
        return;
      }
      if ((key === 'Enter' || key === ' ') && controls.length) {
        event.preventDefault(); event.stopImmediatePropagation();
        (controls.includes(documentObject.activeElement) ? documentObject.activeElement : controls[0]).click?.();
        return;
      }
      event.preventDefault(); event.stopImmediatePropagation();
    }, true);
    const suspend=()=>{
      if(suspended)return;
      resumeSession=unlocked||startupSessionPending||!!restoreInFlight;
      suspended=true;stop();setLocked('JARVIS is locked.');
      if(documentObject.hidden&&resumeSession&&!forceLogin)lock.hidden=true;
    };
    const resume=()=>{
      if(!suspended||documentObject.hidden||disconnected)return;
      suspended=false;
      if(resumeSession&&!forceLogin){
        resumeSession=false;
        void Promise.resolve(restoreInFlight).then(()=>{if(!suspended&&!forceLogin&&!unlocked)void restore()})
      }else if(!unlocked&&!busy&&!locking)void start()
    };
    windowObject.addEventListener?.('pagehide',suspend);
    windowObject.addEventListener?.('pageshow',e=>{if(e.persisted&&!suspended)suspend();resume()});
    documentObject.addEventListener('freeze',suspend);
    documentObject.addEventListener('resume',resume);
    documentObject.addEventListener('visibilitychange', () => {
      if(documentObject.hidden){suspend();return}
      if(suspended){resume();return}
      if(startupSessionPending||forceLogin)return;
      if(local?.running()&&unlocked&&!checking&&!local.renew())void verifySession()
    });
    if(!local)windowObject.addEventListener?.('jarvis-emergency-stop',()=>{void lockNow()});
    let disconnected=false;
    windowObject.addEventListener?.('online',()=>{
      if(disconnected){disconnected=false;resume()}
      else if(pending&&!locking&&!suspended)void lockNow()
    });
    windowObject.addEventListener?.('offline',()=>{
      disconnected=true;suspend();say('Connection lost. Reconnect to verify your session.')
    });
    windowObject.addEventListener?.('storage',e=>{
      if(e.key===holdKey&&e.newValue==='1'){pending=true;forceLogin=true;resumeSession=false;stop();setLocked('Locked on this device.')}
      if(e.key===holdKey&&e.newValue===null)pending=false
    });
    report(); setChecking();
    if(documentObject.hidden)suspend();
    else if(pending)void lockNow();
    else if (windowObject.JARVIS_AUTH_CONFIG?.sessionRestore === true) void restore().then((restored) => { if (!restored&&!suspended&&!forceLogin) void start(); });
    else void start();
    return { start, restore, lock: lockNow, isUnlocked: () => unlocked };
  }
  return { mountPhone, mountGlasses, serializeAssertion, toPublicKey, trustedWorker };
}));

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('phone-unlock-form')) window.jarvisPhoneUnlock.mountPhone(document);
    else if (document.getElementById('jarvis-session-lock') && (window.JARVIS_AUTH_CONFIG?.enabled === true||location.hostname==='jarvis-hud-staging.hlao-xiong.workers.dev')) window.jarvisPhoneUnlock.mountGlasses(document);
  }, { once: true });
}
