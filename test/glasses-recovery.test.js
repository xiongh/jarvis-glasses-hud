const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');const {mount,ownerDestination}=require('../staging-apps-connect');
class Element{constructor(){this.listeners={};this.hidden=true;this.disabled=false;this.value='';this.children=[];}addEventListener(t,f){this.listeners[t]=f;}replaceChildren(){this.children=[];}append(n){this.children.push(n);}async click(){return this.listeners.click?.();}}
const origin='https://jarvis-hud-staging.hlao-xiong.workers.dev',auth='https://jarvis-auth-staging.hlao-xiong.workers.dev',flush=()=>new Promise(setImmediate),response=(body,status=200)=>({ok:status<400,status,json:async()=>body});
function fixture(fetch){const names=['staging-approve-authenticate','staging-approve-logout','staging-approve-status','staging-device-connect','staging-device-session','staging-device-status','staging-device-choice','staging-device-choice-label','staging-unified-settings'],el=Object.fromEntries(names.map(n=>[n,new Element()]));const doc={getElementById:id=>el[id],querySelectorAll:()=>[],createElement:()=>new Element()},win={isSecureContext:true,PublicKeyCredential:class{},JARVIS_AUTH_CONFIG:{enabled:true,applicationManagement:true,hudOrigin:origin,workerUrl:auth},JARVIS_CONNECTORS_CONFIG:{enabled:true,workerOrigin:'https://jarvis-connected-apps-staging.hlao-xiong.workers.dev'},location:{origin,assign(url){this.assigned=url;}},confirm:()=>true};const nav={credentials:{get:async()=>{throw Error('No passkey should be requested');}}};const api=mount(doc,win,nav,fetch);return {el,doc,win,nav,api};}
test('Hub separates pairing, glasses session actions and phone sign-out',()=>{const html=fs.readFileSync(path.join(__dirname,'../staging-apps-connect.html'),'utf8');assert.match(html,/id="staging-device-connect"[\s\S]*PAIR GLASSES[\s\S]*id="staging-device-session"[\s\S]*LOG IN[\s\S]*id="staging-approve-logout"[\s\S]*SIGN OUT OF THIS PHONE/);});
test('authoritative unpaired state opens existing code page without starting OAuth or passkey',async()=>{const f=fixture(async url=>response(url.endsWith('/v1/session')?{authenticated:true}:{paired:false,devices:[]}));await flush();assert.equal(f.api.state(),'authenticated');assert.equal(f.el['staging-device-status'].textContent,'Not Paired.');assert.equal(f.el['staging-device-session'].hidden,true);await f.el['staging-device-connect'].click();assert.equal(f.win.location.assigned,origin+'/unlock?recovery=1');});
test('paired state uses backend identity, supports distinct devices and confirms before unpair',async()=>{let calls=0;const f=fixture(async url=>{calls++;return response(url.endsWith('/v1/session')?{authenticated:true}:{paired:true,devices:[{id:'a'.repeat(64),name:'Glasses A'},{id:'b'.repeat(64),name:'Glasses B'}]});});await flush();assert.equal(f.el['staging-device-connect'].textContent,'UNPAIR GLASSES');assert.equal(f.el['staging-device-choice-label'].hidden,false);assert.equal(f.el['staging-device-status'].textContent,'Paired · Glasses A');f.win.confirm=()=>false;await f.el['staging-device-connect'].click();assert.equal(calls,2);});
test('failed or malformed status cannot be represented as Not Paired or enable unpair',async()=>{for(const value of [response({error:'unavailable'},503),response({paired:false,devices:[{id:'a'.repeat(64),name:'x'}]})]){const f=fixture(async url=>url.endsWith('/v1/session')?response({authenticated:true}):value);await flush();assert.equal(f.el['staging-device-connect'].disabled,true);assert.match(f.el['staging-device-status'].textContent,/unavailable/);assert.notEqual(f.el['staging-device-status'].textContent,'Not Paired.');}});
test('late pairing response after logout cannot restore protected button or state',async()=>{let release;const pending=new Promise(resolve=>release=resolve),f=fixture(async url=>url.endsWith('/v1/glasses/devices')?pending:response({authenticated:true}));await flush();await f.el['staging-approve-logout'].click();release(response({paired:true,devices:[{id:'a'.repeat(64),name:'Glasses'}]}));await flush();assert.equal(f.api.state(),'unauthenticated');assert.equal(f.el['staging-unified-settings'].hidden,false);assert.equal(f.el['staging-device-connect'].hidden,true);assert.equal(f.el['staging-approve-logout'].hidden,true);});

test('session buttons follow server state and use only the selected-device endpoints',async()=>{
 let signedIn=false;const requests=[];
 const f=fixture(async url=>{
  requests.push(new URL(url).pathname);
  if(url.endsWith('/login'))signedIn=true;
  if(url.endsWith('/logout'))signedIn=false;
  if(url.endsWith('/devices'))return response({paired:true,devices:[{id:'a'.repeat(64),name:'JARVIS Glasses',authenticated:signedIn}]});
  return response({authenticated:true});
 });
 await flush();
 assert.equal(f.el['staging-device-session'].textContent,'LOG IN');
 await f.el['staging-device-session'].click();
 assert.equal(f.el['staging-device-session'].textContent,'LOG OUT');
 await f.el['staging-device-session'].click();
 assert.equal(f.el['staging-device-session'].textContent,'LOG IN');
 assert.equal(f.el['staging-device-connect'].textContent,'UNPAIR GLASSES');
 assert.equal(f.api.state(),'authenticated');
 assert.ok(requests.includes('/v1/glasses/devices/login'));
 assert.ok(requests.includes('/v1/glasses/devices/logout'));
 assert.ok(!requests.includes('/v1/logout'));
});


test('Phone Hub settings remain public while routine device controls and emergency access are distinct',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../staging-apps-connect.html'),'utf8');
 const settings=html.match(/<nav class="phone-security-links"[\s\S]+?<\/nav>/)?.[0];
 assert.match(settings,/>APP SETTINGS<\/a>/);
 assert.doesNotMatch(settings,/>SECURITY<\/a>|\/phone\/weather/);
 assert.match(html,/<details class="hub-emergency">[\s\S]*REVOKE ALL JARVIS ACCESS/);
 assert.match(html,/<details id="staging-phone-privacy" hidden>/);
 assert.match(html,/VERIFY TO MANAGE GLASSES/);
});
test('contextual phone verification returns only to approved staging settings routes',()=>{
 assert.equal(ownerDestination('?settings=app&app=gmail'),'https://jarvis-connect-staging.hlao-xiong.workers.dev/phone/settings/apps/gmail');
 assert.equal(ownerDestination('?settings=emergency'),'https://jarvis-connect-staging.hlao-xiong.workers.dev/phone/security');
 assert.equal(ownerDestination('?settings=resources'),'https://jarvis-connect-staging.hlao-xiong.workers.dev/phone/resources');
 for(const input of ['?settings=app&app=//evil.test','?settings=app&app=%2f..%2fsecurity','?settings=constructor','?settings=https://evil.test','?returnTo=https://evil.test'])assert.equal(ownerDestination(input),'');
});
