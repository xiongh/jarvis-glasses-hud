(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./content'):root.JarvisVisualContent);if(typeof module==='object'&&module.exports)module.exports=api;else root.JarvisViewerShell=api;}(globalThis,function(content){
  'use strict';
  const error=code=>Object.assign(new Error(code),{code});
  const STATES=Object.freeze(['loading','ready','empty','incremental','error','unauthorized','expired','unsupported','cancelled','disposed']);
  class Scope {
    constructor({identity,isAuthorized,maxConcurrent=2,timeoutMs=12000}={}){if(!identity||typeof isAuthorized!=='function')throw error('SCOPE_REQUIRED');this.identity=identity;this.check=isAuthorized;this.maxConcurrent=maxConcurrent;this.timeoutMs=timeoutMs;this.active=true;this.epoch=0;this.pending=new Map();this.disposers=new Set();this.positions=new Map();}
    valid(){return this.active&&this.check()===true;}
    register(dispose){if(!this.valid())throw error('SESSION_UNAVAILABLE');this.disposers.add(dispose);return()=>this.disposers.delete(dispose);}
    request(key,load){
      if(!this.valid())return Promise.reject(error('SESSION_UNAVAILABLE'));
      if(this.pending.has(key))return this.pending.get(key).promise;
      if(this.pending.size>=this.maxConcurrent)return Promise.reject(error('VIEWER_CONCURRENCY_LIMIT'));
      const controller=new AbortController(),epoch=this.epoch;
      let rejectAbort;const cancelled=new Promise((_,reject)=>{rejectAbort=reject;});
      controller.signal.addEventListener('abort',()=>rejectAbort(error('VIEWER_CANCELLED')),{once:true});
      const timer=setTimeout(()=>controller.abort(),this.timeoutMs);
      const promise=Promise.race([cancelled,Promise.resolve().then(()=>load(controller.signal))]).then(value=>{
        if(!this.valid()||this.epoch!==epoch||controller.signal.aborted)throw error('SESSION_UNAVAILABLE');return value;
      }).finally(()=>{clearTimeout(timer);if(this.pending.get(key)?.promise===promise)this.pending.delete(key);});
      this.pending.set(key,{promise,controller});return promise;
    }
    cancel(key){this.pending.get(key)?.controller.abort();}
    remember(key,node){if(!this.valid())return;if(this.positions.size>=8&&!this.positions.has(key))this.positions.delete(this.positions.keys().next().value);this.positions.set(key,{top:Math.max(0,node.scrollTop||0),left:Math.max(0,node.scrollLeft||0)});}
    restore(key,node){const position=this.positions.get(key);if(this.valid()&&position){node.scrollTop=position.top;node.scrollLeft=position.left;}}
    invalidate(){if(!this.active)return;this.active=false;this.epoch++;for(const job of this.pending.values())job.controller.abort();this.pending.clear();this.positions.clear();for(const dispose of [...this.disposers]){try{dispose();}catch{}}this.disposers.clear();}
  }
  function node(document,tag,className='',text=''){const value=document.createElement(tag);value.className=className;value.textContent=text;return value;}
  function navigation(event,{reader,controls,onBack,onBoundary}={}){
    const key=event.key;
    if(['Escape','Backspace'].includes(key)){event.preventDefault();onBack?.();return true;}
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(key))return false;
    const vertical=['ArrowUp','ArrowDown'].includes(key),direction=['ArrowUp','ArrowLeft'].includes(key)?-1:1;
    const position=vertical?'scrollTop':'scrollLeft',size=vertical?'clientHeight':'clientWidth',extent=vertical?'scrollHeight':'scrollWidth';
    if(reader&&reader.contains(reader.ownerDocument.activeElement)&&!reader.ownerDocument.activeElement.matches?.('button,input,select,textarea,a')){
      event.preventDefault();const boundary=direction<0?reader[position]<=1:reader[position]+reader[size]>=reader[extent]-1;
      if(!boundary){reader[position]+=direction*Math.max(64,reader[size]*.72);return true;}
      if(onBoundary?.({axis:vertical?'row':'column',direction})===true)return true;
    }
    const focusable=[reader,...(controls||[])].filter(value=>value&&!value.disabled),index=focusable.indexOf(reader?.ownerDocument.activeElement);
    const next=focusable[(index+direction+focusable.length)%focusable.length];if(!next)return false;
    event.preventDefault();next.focus({preventScroll:true});next.scrollIntoView?.({block:'nearest',inline:'nearest'});return true;
  }
  class Shell {
    constructor(host,context){
      if(!context.scope?.valid())throw error('SESSION_UNAVAILABLE');this.host=host;this.context=context;this.document=host.ownerDocument;this.state='loading';this.disposed=false;this.generation=0;this.instance=null;this.resources=new Set();
      this.root=node(this.document,'section','universal-viewer');this.status=node(this.document,'p','universal-viewer-status','Loading…');this.status.setAttribute('role','status');this.status.setAttribute('aria-live','polite');
      this.reader=node(this.document,'article','universal-reader');this.reader.tabIndex=0;this.reader.dataset.appFocus='true';this.reader.dataset.universalReader='true';
      this.controls=node(this.document,'nav','universal-controls');this.buttons=[];
      for(const [label,callback] of [['REFRESH',()=>this.refresh()],['BACK',()=>context.onBack?.()],['MAIN MENU',()=>context.onMainMenu?.()]])this.addControl(label,callback);
      this.root.append(this.status,this.reader,this.controls);host.replaceChildren(this.root);
      this.unregister=context.scope.register(()=>this.dispose());
      this.key=event=>{if(event.defaultPrevented)return;if(this.instance?.navigate?.(event)===true)return;navigation(event,{reader:this.instance?.scrollElement||this.reader,controls:this.buttons,onBack:context.onBack,onBoundary:context.onBoundary});};
      this.root.addEventListener('keydown',this.key);
    }
    addControl(label,run){const button=node(this.document,'button','action',label);button.type='button';button.dataset.appFocus='true';button.addEventListener('click',()=>{if(this.context.scope.valid()&&!this.disposed)run();});this.controls.append(button);this.buttons.push(button);return button;}
    setState(state,message){if(!STATES.includes(state))throw error('VIEWER_STATE_INVALID');if(this.disposed)return;this.state=state;this.root.dataset.viewerState=state;this.status.textContent=message||({loading:'Loading…',ready:'Read-only',empty:'No content available.',incremental:'Loading more…',error:'Content unavailable. Refresh to retry.',unauthorized:'Access is unavailable. Review this connection on the phone.',expired:'Session expired. Unlock JARVIS on your phone.',unsupported:'This content type is not supported.',cancelled:'Loading cancelled.'}[state]||'');this.buttons[0].disabled=['loading','incremental'].includes(state);}
    async show(registry,input){
      if(this.disposed||!this.context.scope.valid())throw error('SESSION_UNAVAILABLE');const generation=++this.generation;this.setState('loading');
      try{const model=content.validate(input);await this.instance?.dispose();if(this.disposed||generation!==this.generation)return;
        const instance=await registry.mount(this.reader,model,{...this.context,document:this.document,isAuthorized:()=>!this.disposed&&this.context.scope.valid(),onRendered:()=>{}});
        if(this.disposed||!this.context.scope.valid()||generation!==this.generation){await instance.dispose();return;}
        this.instance=instance;this.model=model;this.setState(instance.empty?'empty':'ready',!model.coverage.complete?model.coverage.limitation||'More content available.':undefined);this.context.scope.restore(this.context.key||model.type,this.reader);
      }catch(cause){if(!this.disposed&&generation===this.generation)this.setState(cause.code==='SESSION_UNAVAILABLE'?'expired':cause.code==='RENDERER_UNAVAILABLE'?'unsupported':'error');throw cause;}
    }
    async refresh(){if(this.disposed)return;try{this.setState('loading');if(this.context.refresh){const input=await this.context.scope.request('refresh:'+(this.context.key||'viewer'),signal=>this.context.refresh({signal}));if(!this.disposed)await this.show(this.context.registry,input);}else{await this.instance?.refresh();if(!this.disposed)this.setState('ready');}}catch{if(!this.disposed)this.setState(this.context.scope.valid()?'error':'expired');}}
    dispose(){if(this.disposed)return;this.context.scope.remember(this.context.key||this.model?.type||'viewer',this.reader);this.disposed=true;this.generation++;this.state='disposed';this.unregister?.();this.root.removeEventListener('keydown',this.key);this.context.scope.cancel('refresh:'+(this.context.key||'viewer'));Promise.resolve(this.instance?.dispose()).catch(()=>{});for(const release of this.resources){try{release();}catch{}}this.resources.clear();this.reader.replaceChildren();this.root.remove();}
  }
  class History {
    constructor(scope,{maxEntries=8,maxBytes=1048576}={}){this.scope=scope;this.maxEntries=maxEntries;this.maxBytes=maxBytes;this.stack=[];this.current=null;this.epoch=0;this.unregister=scope.register(()=>this.dispose());}
    async open(ref,load){
      content.reference(ref);const epoch=++this.epoch;
      const next=content.validate(await this.scope.request('open:'+ref,signal=>load(ref,{signal})));
      if(epoch!==this.epoch||!this.scope.valid())throw error('SESSION_UNAVAILABLE');
      const proposed=[...this.stack,...(this.current?[this.current]:[])];
      while(proposed.length>this.maxEntries)proposed.shift();
      while(proposed.length&&JSON.stringify(proposed).length+JSON.stringify(next).length>this.maxBytes)proposed.shift();
      this.stack=proposed;this.current={ref,model:next};return next;
    }
    back(){if(!this.scope.valid())throw error('SESSION_UNAVAILABLE');this.epoch++;if(!this.stack.length)return null;this.current=this.stack.pop();return content.validate(this.current.model);}
    get trail(){return [...this.stack,...(this.current?[this.current]:[])].map(entry=>({ref:entry.ref,title:entry.model.title}));}
    dispose(){this.epoch++;this.stack=[];this.current=null;this.unregister?.();}
  }
  const safeTags=new Set(['DIV','SPAN','P','BR','H1','H2','H3','H4','H5','H6','STRONG','B','EM','I','U','UL','OL','LI','TABLE','THEAD','TBODY','TR','TD','TH','A','BLOCKQUOTE']);
  const dropTags=new Set(['SCRIPT','STYLE','FORM','INPUT','BUTTON','IFRAME','OBJECT','EMBED','SVG','MATH','LINK','META','BASE','TEMPLATE','NOSCRIPT','VIDEO','AUDIO']);
  function sanitizeHtml(document,html,gmailMarkers){
    const source=document.createElement('template');source.innerHTML=String(html);const output=document.createDocumentFragment();let count=0;
    function copy(parent,target,depth){if(depth>20)return;for(const child of parent.childNodes){if(++count>12000)throw error('HTML_COMPLEXITY_LIMIT');if(child.nodeType===3){target.append(document.createTextNode(child.textContent));continue;}if(child.nodeType!==1)continue;
      const tag=child.tagName;if(dropTags.has(tag)||child.namespaceURI!=='http://www.w3.org/1999/xhtml')continue;
      if(tag==='IMG'){target.append(node(document,'span','jarvis-email-image','[Image]'));continue;}
      if(!safeTags.has(tag)){copy(child,target,depth+1);continue;}
      const clean=document.createElement(tag.toLowerCase());
      const marker=tag==='SPAN'&&child.getAttribute('data-gmail-image');
      if(gmailMarkers?.has(marker))clean.dataset.gmailImage=marker;
      if(tag==='A')clean.setAttribute('role','text');
      // Parse CSS through CSSOM, then copy only non-resource values. Escaped
      // url(), variables, imports and arbitrary CSS syntax cannot survive.
      for(const property of ['color','background-color','font-weight','font-style','font-size','text-align','line-height','margin-top','margin-bottom','padding','border-color','border-width','border-style']){
        const value=child.style.getPropertyValue(property).trim();if(!value||value.length>60||/[\\;{}@]/.test(value))continue;
        const safe=/^(?:#[a-f0-9]{3,8}|rgba?\([\d\s.,%]+\)|transparent|black|white|red|blue|green|gray|grey|yellow|orange|purple|bold|normal|italic|left|right|center|solid|dashed|none|\d{1,3}(?:\.\d+)?(?:px|em|rem|%)?)$/i.test(value);
        if(safe)clean.style.setProperty(property,value);
      }
      copy(child,clean,depth+1);target.append(clean);
    }}
    copy(source.content,output,0);return output;
  }
  async function authorizedBlob(context,ref,{signal,maxBytes=8388608,mimes=[]}={}){
    content.reference(ref);if(!context.scope.valid()||typeof context.resource!=='function')throw error('RESOURCE_UNAUTHORIZED');
    const value=await context.resource(ref,{signal});if(!context.scope.valid()||signal?.aborted)throw error('SESSION_UNAVAILABLE');
    if(!(value?.blob instanceof Blob)||value.blob.size>maxBytes||!mimes.includes(value.mime)||value.blob.type!==value.mime)throw error('RESOURCE_FORMAT_INVALID');return value;
  }
  return Object.freeze({Scope,Shell,History,STATES,navigation,node,sanitizeHtml,authorizedBlob});
}));
