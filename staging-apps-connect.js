(function exposeStagingConnections(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.jarvisStagingConnections = api;
}(globalThis, function createStagingConnections() {
  'use strict';
  const HANDOFF = /^[A-Za-z0-9_-]{43}$/;
  const APPS = Object.freeze(['gmail', 'google-calendar', 'google-contacts', 'google-drive', 'google-docs', 'google-sheets', 'google-tasks']);
  const HUD_ORIGIN = 'https://jarvis-hud-staging.hlao-xiong.workers.dev';
  const AUTH_ORIGIN = 'https://jarvis-auth-staging.hlao-xiong.workers.dev';
  const APPS_ORIGIN = 'https://jarvis-connected-apps-staging.hlao-xiong.workers.dev';
  const bytes = (value) => { if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid staging authentication response.'); const padded = `${value}${'='.repeat((4 - value.length % 4) % 4)}`.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(padded), (item) => item.charCodeAt(0)); };
  const base64url = (value) => { let binary = ''; for (const item of new Uint8Array(value)) binary += String.fromCharCode(item); return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const selected = (documentObject, name) => [...documentObject.querySelectorAll?.(`input[name="${name}"]:checked`) || []].map((item) => item.value).filter((item) => APPS.includes(item));
  const youtubeUrl = (value) => { try { const url = new URL(String(value || '')); return url.protocol === 'https:' && !url.username && !url.password && /^jarvis-glasses-youtube-staging\.[a-z0-9-]+\.workers\.dev$/i.test(url.hostname) && url.pathname === '/connect' && !url.search && !url.hash ? url.href : ''; } catch { return ''; } };
  function trustedConfig(windowObject) {
    const auth = windowObject.JARVIS_AUTH_CONFIG || {}, connectors = windowObject.JARVIS_CONNECTORS_CONFIG || {};
    if (windowObject.location?.origin !== HUD_ORIGIN || auth.enabled !== true || auth.hudOrigin !== HUD_ORIGIN || auth.workerUrl !== AUTH_ORIGIN || connectors.enabled !== true || connectors.workerOrigin !== APPS_ORIGIN) return null;
    return Object.freeze({ authWorker: AUTH_ORIGIN, appsWorker: APPS_ORIGIN, youtubeUrl: youtubeUrl(connectors.youtubeConnectorUrl) });
  }
  function messageFor(error, phase) {
    const status = Number(error?.status);
    if (error?.name === 'NotAllowedError') return 'Passkey authentication was cancelled or unavailable.';
    if (phase === 'approve' && status === 410) return 'This pairing is expired, already used, invalid, or has reached its code-attempt limit. Start a new pairing on the HUD.';
    if (phase === 'approve' && status === 403) return 'Approval was denied because the requested app scope is not permitted for this pairing.';
    if (status === 401) return 'Your owner session expired or was revoked. Authenticate again.';
    if (status === 409) return 'The selected connection state has changed. Refresh and try again.';
    if (status === 503) return 'The isolated staging connector is not configured yet. Try again after its staging prerequisites are complete.';
    return phase === 'authenticate' ? 'Passkey authentication could not be completed.' : 'The connection request could not be completed. Try again.';
  }
  const connectOrigin = 'https://jarvis-connect-staging.hlao-xiong.workers.dev';
  const ownerSettings = Object.freeze({resources:'/phone/resources',approvals:'/phone/approvals',activity:'/phone/security/activity',emergency:'/phone/security'});
  function ownerDestination(search) {
    const query=new URLSearchParams(search||''),setting=query.get('settings');
    if(setting==='app'){
      const app=query.get('app')||'';
      if(/^[a-z][a-z0-9-]{1,63}$/.test(app))return connectOrigin+'/phone/settings/apps/'+app;
    }
    return Object.hasOwn(ownerSettings,setting)?connectOrigin+ownerSettings[setting]:'';
  }
  function mount(documentObject, windowObject = globalThis, navigatorObject = globalThis.navigator, fetchImpl = globalThis.fetch) {
    const byId = (id) => documentObject?.getElementById?.(id);
    const authenticate = byId('staging-approve-authenticate'), logout = byId('staging-approve-logout'), status = byId('staging-approve-status');
    const googleSection = byId('staging-google-section'), googleSummary = byId('staging-google-summary'), glassesApproval = byId('staging-glasses-approval'), showGlassesApproval = byId('staging-glasses-show-pairing'), glassesSummary = byId('staging-glasses-summary'), pairingId = byId('staging-glasses-pairing-id'), pairingCode = byId('staging-glasses-pairing-code'), approveGlasses = byId('staging-glasses-approve'), youtubeSection = byId('staging-youtube-section'), youtubeSummary = byId('staging-youtube-summary'), youtubeManage = byId('staging-youtube-manage');
    const deviceButton=byId('staging-device-connect'),sessionButton=byId('staging-device-session'),deviceStatus=byId('staging-device-status'),deviceChoice=byId('staging-device-choice'),deviceChoiceLabel=byId('staging-device-choice-label');
    let deviceState=null,deviceGeneration=0,deviceBusy=false,unpairPending=null;
    // Same foreground manager as the HUD. Phone Hub is a separate page.
'use strict';
// UNIVERSAL APPLICATION BACKGROUND ACTIVITY POLICY
// The runtime creates one instance per trusted authorization scope.
// App metadata cannot create a scope or acquire a background capability.
const modes = Object.freeze(['foreground','on-demand','scheduled','event-driven','notifications-only','background']);
function register(id) {
  if(typeof id!=='string'||!id.trim()||id.length>120) throw Error('APPLICATION_ID');
  return Object.freeze({id,mode:modes[0],background:false});
}
function createBackgroundActivityManager({authorized,visible,online,schedule=setTimeout,cancel=clearTimeout,attribute=()=>{}}) {
  let scope;
  const eligible=()=>authorized()===true&&visible()===true&&online()===true;
  function leave(){
    const old=scope;scope=undefined;
    if(!old)return;
    old.abort.abort();
    for(const drop of old.resources.values())try{drop()}catch{}
    old.resources.clear();
    old.requests.clear()
  }
  function enter(view){
    if(!view||!eligible()){leave();return}
    if(scope?.view===view)return scope;
    leave();
    const current=scope={view,policy:register(view),abort:new AbortController(),resources:new Map(),requests:new Map()};
    current.valid=()=>current===scope&&eligible();
    current.own=(name,drop)=>{
      if(!current.valid()||current.resources.has(name)){drop();return false}
      current.resources.set(name,drop);return true
    };
    current.later=(name,wait,fn)=>{
      if(!current.valid()||current.resources.has(name))return;
      const id=schedule(()=>{current.resources.delete(name);if(current.valid())fn()},wait);
      current.own(name,()=>cancel(id))
    };
    current.run=(name,operation)=>{
      if(!current.valid())return Promise.reject(Error('INACTIVE'));
      if(current.requests.has(name))return current.requests.get(name);
      const p=Promise.resolve().then(()=>{
        if(!current.valid())throw Error('INACTIVE');
        attribute(view,name);
        return operation(current.abort.signal)
      }).then(value=>{if(!current.valid())throw Error('STALE');return value})
        .finally(()=>current.requests.delete(name));
      current.requests.set(name,p);return p
    };
    return current
  }
  return {enter,leave,current:()=>scope?.valid()?scope:undefined,foreground:()=>!!scope?.valid(),allowBackground:()=>false}
}
    let away=false;
    const deviceManager=createBackgroundActivityManager({
      authorized:()=>authenticated===true,
      visible:()=>!away&&documentObject.visibilityState!=='hidden',
      online:()=>windowObject.navigator?.onLine!==false
    });
    function suspendInventory(){
      deviceManager.leave();
      if(deviceBusy){deviceGeneration++;deviceBusy=false;setBusy(busy)}
    }

    const connect = byId('staging-google-connect'), legacyReconnect = byId('staging-google-reconnect'), disconnect = byId('staging-google-disconnect');
    if (![authenticate, logout, status].every(Boolean)) return null;
    const ownerContext=byId('staging-owner-context'), privacy=byId('staging-phone-privacy');
    const destination=ownerDestination(windowObject.location?.search);
    if(destination&&ownerContext&&byId('staging-owner-context-action')){
      ownerContext.hidden=false;
      byId('staging-owner-context-action').append(authenticate);
      authenticate.textContent='VERIFY WITH PASSKEY';
    }
    const config = trustedConfig(windowObject); let authenticated = false; let busy = false; let grant = null; let reconnectApps = [];
    const label = (button,selector,value) => { const span=button?.querySelector?.(selector); if(span)span.textContent=value;else if(button)button.textContent=value; };
    const deviceLabel = value => label(deviceButton,'[data-device-action]',value);
    const say = (value) => { status.textContent = value; };
    const setBusy = (value) => { busy = value; for(const button of [deviceButton,sessionButton])if(button)button.disabled=value||!authenticated||deviceBusy||!deviceState; if(deviceChoice)deviceChoice.disabled=value||!authenticated||deviceBusy; authenticate.disabled = value || authenticated; logout.disabled = value || !authenticated; [connect, legacyReconnect, disconnect, approveGlasses, showGlassesApproval, youtubeManage].filter(Boolean).forEach((button) => { button.disabled = value || !authenticated; }); [pairingId, pairingCode].filter(Boolean).forEach((input) => { input.disabled = value || !authenticated; }); for (const input of documentObject.querySelectorAll?.('input[name="staging-google-app"]') || []) input.disabled = value || !authenticated; };
    const unified=windowObject.JARVIS_AUTH_CONFIG?.applicationManagement===true,legacy=new URLSearchParams(String(windowObject.location?.search||'')).get('legacy')==='google',settings=byId('staging-unified-settings');
    const showHub = (visible) => {
      [googleSection,youtubeSection].filter(Boolean).forEach(section=>{section.hidden=!visible||unified&&!legacy;});
      if(settings)settings.hidden=!unified;
      logout.hidden=!visible;authenticate.hidden=visible;
      if(privacy){privacy.hidden=!visible;if(!visible)privacy.open=false;}
      if(!visible){
        deviceGeneration++;deviceState=null;deviceBusy=false;unpairPending=null;
        grant=null;reconnectApps=[];
        if(googleSummary)googleSummary.textContent='Sign in on this phone to check Google Apps status.';
        for(const input of documentObject.querySelectorAll?.('input[name="staging-google-app"]')||[])input.checked=false;
        deviceManager.leave();
        if(deviceChoiceLabel)deviceChoiceLabel.hidden=true;
        deviceChoice?.replaceChildren();
        if(deviceStatus){deviceStatus.textContent='Verify your identity to view glasses status.';deviceStatus.removeAttribute?.('data-connected');}
        if(deviceButton)deviceButton.hidden=true;
        if(sessionButton)sessionButton.hidden=true;
      }
    };
    let lastSessionActivity = -Infinity;
    const reportSessionActivity = (event) => {
      if (!event.isTrusted || !authenticated || !config || documentObject.visibilityState === 'hidden') return;
      if (event.target?.closest?.('#staging-approve-logout')) return;
      const now = Date.now();
      if (now - lastSessionActivity < 15_000) return;
      lastSessionActivity = now;
      void fetchImpl(config.authWorker + '/v1/hud/session/activity', {
        method: 'POST', mode: 'cors', credentials: 'include', cache: 'no-store',
        referrerPolicy: 'no-referrer', keepalive: true, headers: { 'X-Jarvis-HUD': 'activity' },
      }).catch(() => {});
    };
    documentObject.addEventListener?.('click', reportSessionActivity, true);
    documentObject.addEventListener?.('input', reportSessionActivity, true);
    const request = async (origin, path, body, options = {}) => {
      const response = await fetchImpl(`${origin}${path}`, { method: options.method || 'POST', ...(options.signal?{signal:options.signal}:{}), mode: 'cors', credentials: 'include', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(options.connectedApps ? { 'X-Jarvis-HUD': 'connected-apps' } : {}), ...(options.headers || {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const payload = await response.json().catch(() => ({})); if (!response.ok) { const error = new Error(payload.error || 'Request rejected.'); error.status = response.status; throw error; } return payload;
    };
    const selectedDevice = () => deviceState?.devices.find(d=>d.id===deviceChoice?.value)||deviceState?.devices[0];
    const renderDevices = () => {
      const device=selectedDevice();
      const paired=Boolean(device);
      if(deviceButton){
        deviceButton.hidden=!deviceState;
        deviceButton.setAttribute?.('data-paired',String(paired));
        deviceLabel(paired?'UNPAIR GLASSES':'PAIR GLASSES');
      }
      if(sessionButton){
        sessionButton.hidden=!paired||typeof device.authenticated!=='boolean';
        sessionButton.setAttribute?.('data-authenticated',String(device?.authenticated===true));
        label(sessionButton,'[data-device-session-action]',device?.authenticated?'LOG OUT':'LOG IN');
      }
      if(deviceStatus&&deviceState){
        deviceStatus.setAttribute?.('data-connected',String(paired));
        const session=typeof device?.authenticated==='boolean'?(device.authenticated?' · Logged in':' · Logged out'):'';
        deviceStatus.textContent=paired?'Paired · '+device.name+session:'Not Paired.';
      }
    };
    const deviceOptions={headers:{'X-Jarvis-HUD':'glasses-recovery'}};
    const refreshDevices=async()=>{
      if(!deviceButton||!authenticated||deviceBusy||unpairPending)return;
      const scope=deviceManager.enter('phone-devices');if(!scope)return;
      const run=++deviceGeneration;deviceBusy=true;setBusy(busy);
      try{
        const data=await request(config.authWorker,'/v1/glasses/devices',undefined,{...deviceOptions,method:'GET',signal:scope.abort.signal});
        if(run!==deviceGeneration||!scope.valid())return;
        if(typeof data.paired!=='boolean'||!Array.isArray(data.devices)||data.paired!==(data.devices.length>0)||data.devices.some(d=>!/^[a-f0-9]{64}$/.test(d.id)||typeof d.name!=='string'||d.authenticated!==undefined&&typeof d.authenticated!=='boolean'))throw new Error('Pairing status unavailable.');
        const previous=deviceChoice?.value;deviceState=data;
        if(deviceChoice){deviceChoice.replaceChildren();for(const item of data.devices){const option=documentObject.createElement('option');option.value=item.id;option.textContent=item.name;deviceChoice.append(option);}deviceChoice.value=data.devices.some(d=>d.id===previous)?previous:data.devices[0]?.id||'';}
        if(deviceChoiceLabel)deviceChoiceLabel.hidden=data.devices.length<2;
        renderDevices();
        return scope.valid()&&run===deviceGeneration;
      }catch(error){
        if(run!==deviceGeneration||!scope.valid())return;
        if(error.status===401){authenticated=false;grant=null;showHub(false);setBusy(false);say(messageFor(error,'devices'));return;}
        deviceState=null;deviceChoice?.replaceChildren();if(deviceChoiceLabel)deviceChoiceLabel.hidden=true;renderDevices();
        if(deviceStatus){deviceStatus.removeAttribute?.('data-connected');deviceStatus.textContent='Pairing status unavailable. '+messageFor(error,'devices');}
      }finally{
        if(run===deviceGeneration){
          deviceBusy=false;setBusy(busy);
        }
      }
    };
    deviceChoice?.addEventListener('change',()=>{unpairPending=null;renderDevices();void refreshDevices();});
    const signInDevice = async () => {
      const device=selectedDevice();
      if(!authenticated||busy||deviceBusy||unpairPending||typeof device?.authenticated!=='boolean')return;
      setBusy(true);
      try{
        if(!device.authenticated){
          if(!await refreshDevices())return;
          const fresh=selectedDevice();
          if(!deviceManager.foreground()||!fresh||fresh.id!==device.id||fresh.authenticated!==false){
            say('Device status changed. Check the selected glasses.');return
          }
        }
        await request(config.authWorker,device.authenticated?'/v1/glasses/devices/logout':'/v1/glasses/devices/login',{deviceId:device.id},deviceOptions);
        say(device.authenticated?'Glasses logged out. The phone and pairing are still connected.':'Login approved. Start Companion Unlock on the glasses if they are waiting.');
      }catch(error){say(messageFor(error,'devices'));}
      finally{await refreshDevices();setBusy(false);}
    };
    sessionButton?.addEventListener('click',signInDevice);
    deviceButton?.addEventListener('click',async()=>{
      if(!authenticated||busy||deviceBusy||!deviceState)return;
      if(!deviceState.paired){windowObject.location.assign(HUD_ORIGIN+'/unlock?recovery=1');return;}
      const selected=selectedDevice();
      if(!unpairPending&&!windowObject.confirm?.('Unpair '+selected.name+'? Its glasses sessions will be revoked. Your phone, other devices and application connections will remain connected.'))return;
      setBusy(true);deviceGeneration++;
      try{
        const options={headers:{'X-Jarvis-HUD':'glasses-recovery'}};
        if(!unpairPending){
          const start=await request(config.authWorker,'/v1/glasses/devices/unpair/options',{deviceId:selected.id,confirm:true},options);
          if(start.options?.userVerification!=='required')throw new Error('Fresh passkey verification required.');
          unpairPending={...start,deviceId:selected.id};deviceLabel('CONFIRM UNPAIR WITH FACE ID');say('Tap Confirm Unpair to approve with Face ID or your passkey.');return;
        }
        const start=unpairPending;
        if(start.deviceId!==selected.id)throw new Error('Device selection changed. Try again.');
        // Synchronous invocation from the second tap preserves iOS user activation.
        const ceremony=navigatorObject.credentials.get({publicKey:{...start.options,challenge:bytes(start.options.challenge),allowCredentials:(start.options.allowCredentials||[]).map(item=>({...item,id:bytes(item.id)}))}});
        const credential=await ceremony;
        if(!credential)throw new Error('Passkey approval was canceled.');
        const r=credential.response;
        await request(config.authWorker,'/v1/glasses/devices/unpair/verify',{deviceId:selected.id,challengeId:start.challengeId,response:{id:credential.id,rawId:base64url(credential.rawId),type:credential.type,response:{clientDataJSON:base64url(r.clientDataJSON),authenticatorData:base64url(r.authenticatorData),signature:base64url(r.signature),userHandle:r.userHandle?base64url(r.userHandle):undefined},clientExtensionResults:credential.getClientExtensionResults?.()||{}}},options);
        unpairPending=null;say('Glasses unpaired. Use a fresh verification code to connect again.');await refreshDevices();
      }catch(error){unpairPending=null;say(messageFor(error,'unpair'));await refreshDevices();}finally{setBusy(false);}
    });
    documentObject.addEventListener?.('visibilitychange',()=>{if(documentObject.visibilityState==='hidden')suspendInventory();else if(!busy&&!deviceBusy)void refreshDevices()});
    windowObject.addEventListener?.('pagehide',()=>{away=true;suspendInventory()});
    windowObject.addEventListener?.('offline',suspendInventory);
    windowObject.addEventListener?.('online',()=>{if(!busy&&!deviceBusy)void refreshDevices()});
    windowObject.addEventListener?.('pageshow',()=>{away=false;if(!busy&&!deviceBusy)void refreshDevices();});
    const syncGoogleCheckboxes = () => { const active = new Set(grant?.apps || []), disabledApps = new Set(grant?.disabledApps || []), reconnect = new Set(reconnectApps); for (const input of documentObject.querySelectorAll?.('input[name="staging-google-app"]') || []) { input.checked = grant?.connected ? active.has(input.value) && !disabledApps.has(input.value) : reconnect.has(input.value); input.disabled = busy || !authenticated; } };
    const refreshGoogle = async () => { grant = await request(config.appsWorker, '/v1/owner/google/grant', undefined, { method: 'GET' }); if (grant.connected) reconnectApps = [...new Set(grant.apps || [])]; else if (grant.authorizationState === 'revoked' && Array.isArray(grant.previousApps)) reconnectApps = [...new Set(grant.previousApps.filter((app) => APPS.includes(app)))]; syncGoogleCheckboxes(); if (connect) connect.textContent = grant.authorizationState === 'revoked' ? 'RECONNECT GOOGLE' : 'CONNECT GOOGLE'; if (googleSummary) googleSummary.textContent = !grant.connected ? (grant.authorizationState === 'revoked' ? (reconnectApps.length ? 'Google account access was disconnected. Reconnect the previously selected apps, or change the selection before reconnecting.' : 'Google account access was disconnected. Select apps, then reconnect Google.') : 'Select the Google Apps to authorize, then connect Google.') : `Google account: ${(grant.apps || []).length} App${grant.apps.length === 1 ? '' : 's'} authorized; ${(grant.disabledApps || []).length} disabled for JARVIS.`; if (glassesSummary) glassesSummary.textContent = grant.connected ? 'Existing approved glasses restore access automatically. Approve a new device only when that device explicitly displays a pairing request.' : 'Glasses access is unavailable until Google account authorization is connected.'; return grant; };
    const establishConnectedAppsSession = async () => { const handoff = await request(config.authWorker, '/v1/connected-apps/handoff', {}, { connectedApps: true }); if (!HANDOFF.test(handoff.handoff || '')) throw new Error('Invalid owner authorization handoff.'); await request(config.appsWorker, '/v1/owner/session/handoff', { handoff: handoff.handoff }, { connectedApps: true }); };
    const approveRegisteredGlasses = async () => {
      const pending = await request(config.authWorker, '/v1/glasses/unlock/pending', undefined, { method: 'GET', headers: { 'X-Jarvis-HUD': 'glasses-auto-unlock' } });
      const requests = Array.isArray(pending.pending) ? pending.pending : [];
      let approved = 0;
      for (const item of requests) {
        if (!/^[A-Za-z0-9_-]{24}$/.test(String(item?.transaction_id || ''))) continue;
        await request(config.authWorker, '/v1/glasses/unlock/auto-approve', { transactionId: item.transaction_id }, { headers: { 'X-Jarvis-HUD': 'glasses-auto-unlock' } });
        approved += 1;
      }
      return approved;
    };
    const authenticateOwner = async () => { const start = await request(config.authWorker, '/v1/auth/options', {}); const options = start.options; const credential = await navigatorObject.credentials.get({ publicKey: { ...options, challenge: bytes(options.challenge), allowCredentials: (options.allowCredentials || []).map((item) => ({ ...item, id: bytes(item.id) })) } }); if (!credential) throw new Error('Passkey authentication was cancelled.'); const response = credential.response; await request(config.authWorker, '/v1/auth/verify', { challengeId: start.challengeId, response: { id: credential.id, rawId: base64url(credential.rawId), type: credential.type, response: { clientDataJSON: base64url(response.clientDataJSON), authenticatorData: base64url(response.authenticatorData), signature: base64url(response.signature), userHandle: response.userHandle ? base64url(response.userHandle) : undefined }, clientExtensionResults: credential.getClientExtensionResults?.() || {} } }); const approvedGlasses = await approveRegisteredGlasses();if(!unified||legacy) await establishConnectedAppsSession(); return approvedGlasses; };
    const connectionsReturnTo = () => { const path = windowObject.location?.pathname; return `${HUD_ORIGIN}${['/staging-apps-connect', '/staging-apps-connect.html'].includes(path) ? path : '/staging-apps-connect.html'}`; };
    const connectGoogle = async () => { const apps = selected(documentObject, 'staging-google-app'); if (!apps.length) { const message = 'Select one or more Google Apps first, then reconnect Google.'; say(message); if (googleSummary) googleSummary.textContent = message; return; } const alreadyGranted = new Set(grant?.apps || []); const needed = apps.filter((app) => !alreadyGranted.has(app)); if (grant?.connected && !needed.length) { say('The selected Google Apps are already authorized. Use their toggles to enable or disable them for JARVIS.'); return; } setBusy(true); try { const data = await request(config.appsWorker, '/v1/owner/google/oauth/start', { apps: needed.length ? needed : apps, returnTo: connectionsReturnTo() }, { connectedApps: true }); if (typeof data.authorizationUrl !== 'string' || !data.authorizationUrl.startsWith('https://accounts.google.com/')) throw new Error('Google authorization is unavailable.'); windowObject.location.assign(data.authorizationUrl); } catch (error) { say(messageFor(error, 'connect')); setBusy(false); } };
    const toggleGoogleApp = async (input) => { if (!grant?.connected) { reconnectApps = selected(documentObject, 'staging-google-app'); const message = reconnectApps.length ? 'Selection updated. Choose Reconnect Google to continue.' : 'Select one or more Google Apps before reconnecting.'; say(message); if (googleSummary) googleSummary.textContent = message; return; } if (!(grant.apps || []).includes(input.value)) { say('That app needs Google authorization. Select it and choose Connect Google.'); await refreshGoogle().catch(() => {}); return; } setBusy(true); try { const action = input.checked ? 'enable' : 'disable'; await request(config.appsWorker, '/v1/owner/google/apps/access', { apps: [input.value], action }, { connectedApps: true }); await refreshGoogle(); say(`${input.checked ? 'Enabled' : 'Disabled'} ${input.value.replace('google-', '')} for JARVIS.`); } catch (error) { say(messageFor(error, 'manage')); await refreshGoogle().catch(() => {}); } finally { setBusy(false); } };
    documentObject.querySelector?.('a[href="#neural-band"]')?.addEventListener('click',()=>{const panel=byId('neural-band');if(panel)panel.open=true;});
    showHub(false);
    if (!config || !windowObject.isSecureContext || !windowObject.PublicKeyCredential || !navigatorObject?.credentials?.get) { say('Open the isolated staging HUD in a current secure browser with passkey support.'); authenticate.disabled = true; return { state: () => 'unavailable' }; }
    if (youtubeSection && youtubeSummary) youtubeSummary.textContent = config.youtubeUrl ? 'Use the isolated staging YouTube connection page. Its provider session remains separate from Google Apps.' : 'An isolated staging YouTube connector has not been configured. Production YouTube accounts are never used here.';
    // Connections is intentionally network-fresh, but register/update the HUD
    // worker here as well so a user who only visits this phone page still sees
    // a pending verified release. It is not activated automatically.
    try { navigatorObject?.serviceWorker?.register?.('./service-worker.js', { updateViaCache: 'none' }).then((registration) => registration.update?.()).catch(() => {}); } catch {}
    youtubeManage?.addEventListener('click', () => { if (config.youtubeUrl) windowObject.location.assign(config.youtubeUrl); else say('YouTube staging is not configured yet. No production account was opened.'); });
    for(const link of documentObject.querySelectorAll?.('[data-owner-setting]')||[]){
      link.addEventListener('click',event=>{
        const setting=link.dataset.ownerSetting;
        if(authenticated||!Object.hasOwn(ownerSettings,setting))return;
        event.preventDefault();
        windowObject.location.assign(HUD_ORIGIN+'/staging-apps-connect?settings='+encodeURIComponent(setting));
      });
    }
    authenticate.addEventListener('click', async () => { setBusy(true); say('Requesting a passkey authentication challenge…'); try { const approvedGlasses = await authenticateOwner(); if(destination){windowObject.location.assign(destination);return;} authenticated = true; showHub(true);void refreshDevices();if(!unified||legacy) await refreshGoogle(); setBusy(false); say(approvedGlasses ? `Authenticated. Unlocked ${approvedGlasses} registered glasses request${approvedGlasses === 1 ? '' : 's'}.` : 'Authenticated. Manage phone-owned service connections below.'); } catch (error) { authenticated = false; showHub(false); setBusy(false); say(messageFor(error, 'authenticate')); } });
    connect?.addEventListener('click', () => { void connectGoogle(); });
    showGlassesApproval?.addEventListener('click', () => { if (glassesApproval) glassesApproval.hidden = false; showGlassesApproval.hidden = true; });
    // Transitional compatibility for a predecessor document cached by an old
    // service worker. It uses the same checked inputs and authorization path;
    // it is not emitted by the current HTML.
    legacyReconnect?.addEventListener('click', () => { void connectGoogle(); });
    for (const input of documentObject.querySelectorAll?.('input[name="staging-google-app"]') || []) input.addEventListener?.('change', () => { void toggleGoogleApp(input); });
    pairingId?.addEventListener('input', () => { pairingId.value = String(pairingId.value || '').toUpperCase().replace(/[^23456789ABCDEFGHJKLMNPQRSTUVWXYZ]/g, '').slice(0, 6); });
    pairingCode?.addEventListener('input', () => { pairingCode.value = String(pairingCode.value || '').replace(/\D/g, '').slice(0, 8); });
    approveGlasses?.addEventListener('click', async () => { const apps = selected(documentObject, 'staging-google-app'); const alias = String(pairingId?.value || '').trim().toUpperCase(); const code = String(pairingCode?.value || '').trim(); if (!grant?.connected) { say('Connect the Google account before approving a glasses device.'); return; } if (!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(alias) || !/^\d{8}$/.test(code)) { say('Enter the six-character pairing ID and eight-digit code shown in Connect Apps on the glasses.'); return; } if (!apps.length) { say('Select at least one already-authorized Google App for this glasses device.'); return; } setBusy(true); try { await request(config.appsWorker, '/v1/owner/hud/pairings/approve', { pairingAlias: alias, code, apps }, { connectedApps: true }); pairingId.value = ''; pairingCode.value = ''; if (glassesSummary) glassesSummary.textContent = `Glasses access approved for ${apps.length} selected app${apps.length === 1 ? '' : 's'}. Return to the glasses and choose Check Phone Approval.`; say('Glasses access approved. No Google sign-in was requested.'); } catch (error) { say(messageFor(error, 'approve')); } finally { setBusy(false); } });
    disconnect?.addEventListener('click', async () => { if (!windowObject.confirm?.(unified?'Disconnect Google access for '+(grant?.apps||[]).join(', ')+'? All listed applications will lose authorization.':'Disconnect Google from JARVIS? This revokes JARVIS access and may require Google confirmation.')) return; reconnectApps = [...new Set(grant?.apps || selected(documentObject, 'staging-google-app'))]; setBusy(true); try { await request(config.appsWorker, '/v1/owner/google/grant', unified?{confirmProvider:'google',affectedApps:grant?.apps||[]}:undefined, { method: 'DELETE', connectedApps: true }); await refreshGoogle(); say('Google was disconnected. Choose Reconnect Google to authorize the previous app selection again.'); } catch (error) { say(messageFor(error, 'disconnect')); } finally { setBusy(false); } });
    logout.addEventListener('click', async () => { setBusy(true); try { await request(config.authWorker, '/v1/logout', {}, { headers: { 'X-Jarvis-HUD': 'lock' } }); authenticated=false;grant=null;showHub(false);say('Phone Hub signed out.'); } catch(error) { if(error.status===401){authenticated=false;grant=null;showHub(false);}say(messageFor(error,'logout')); } finally { setBusy(false); } });
    showHub(false); setBusy(false);
    // A valid HttpOnly phone session is enough to rebuild the short-lived
    // Connected Apps cookie. Do this on every normal page load so a refresh
    // never asks for a passkey merely because the browser was reopened.
    const restorePhoneSession = async () => {
      setBusy(true);
      try {
        if(unified&&!legacy)await request(config.authWorker,'/v1/session',undefined,{method:'GET'});
        else{await establishConnectedAppsSession();await refreshGoogle();}
        if(destination){windowObject.location.assign(destination);return true;}
        authenticated = true; showHub(true);void refreshDevices();
        say('Phone session restored. Connection status refreshed.');
        return true;
      } catch (error) {
        authenticated = false; grant = null; showHub(false);
        // A missing or revoked Auth cookie is expected after logout/expiry;
        // leave the normal Face ID/passkey action visible without a false
        // error. Other failures remain visible and actionable.
        if (Number(error?.status) !== 401) say(messageFor(error, 'authenticate'));
        return false;
      } finally { setBusy(false); }
    };
    // The callback is allowed to return only to this exact HTTPS page. Its
    // Connected Apps session is HttpOnly, so a successful status read is the
    // authentication check; no OAuth material is placed in the URL or page.
    if (new URLSearchParams(String(windowObject.location?.search || '')).get('google') === 'complete') {
      setBusy(true); void (unified&&!legacy?request(config.authWorker,'/v1/session',undefined,{method:'GET'}).then(refreshGoogle):refreshGoogle()).then(() => { authenticated = true; showHub(true);void refreshDevices(); say('Google authorization complete. Connection status refreshed.'); try { windowObject.history?.replaceState?.({}, '', connectionsReturnTo()); } catch {} }).catch((error) => { say(messageFor(error, 'authenticate')); }).finally(() => { setBusy(false); });
    } else void restorePhoneSession();
    return { state: () => authenticated ? 'authenticated' : 'unauthenticated', refreshGoogle };
  }
  function autoMount(windowObject = globalThis) { const documentObject = windowObject.document; const start = () => { try { mount(documentObject, windowObject, windowObject.navigator || globalThis.navigator, windowObject.fetch || globalThis.fetch); } catch {} }; if (!documentObject) return false; if (documentObject.readyState === 'loading') { documentObject.addEventListener('DOMContentLoaded', start, { once: true }); return true; } start(); return true; }
  return { mount, autoMount, trustedConfig, messageFor, youtubeUrl, ownerDestination, APPS };
}));
if (typeof document !== 'undefined') globalThis.jarvisStagingConnections?.autoMount(globalThis);
