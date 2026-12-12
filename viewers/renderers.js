(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./content'):root.JarvisVisualContent,typeof module==='object'&&module.exports?require('./shell'):root.JarvisViewerShell,typeof module==='object'&&module.exports?require('./delivery'):root.JarvisVisualDelivery);if(typeof module==='object'&&module.exports)module.exports=api;else root.JarvisVisualRenderers=api;}(globalThis,function(content,shell,delivery){
  'use strict';
  function createRegistry(options={}){
    const registry=new content.Registry(),node=shell.node;
    function create(draw){return {async mount(host,initial,context){
      let disposed=false,model=initial,pages=null;const doc=host.ownerDocument,resources=new Set();host.dataset.universalReader='true';host.classList.add('universal-content');host.tabIndex=0;
      const clear=()=>{for(const dispose of resources){try{dispose();}catch{}}resources.clear();host.replaceChildren();};
      const authorized=()=>!disposed&&context.isAuthorized()&&context.scope?.valid()!==false;
      const select=ref=>{if(authorized())context.select?.(ref);};
      const render=async()=>{if(!authorized())throw Error('SESSION_UNAVAILABLE');clear();const rendered=await draw({host,model,context:{...context,isAuthorized:authorized},doc,select,resources,node});instance.scrollElement=rendered?.scrollElement||host;if(rendered?.dispose)resources.add(()=>rendered.dispose());if(!authorized()){clear();throw Error('SESSION_UNAVAILABLE');}
        for (const pdf of model.pdfs||[]) {
          if (!pdf.available || !context.openPdf) { host.append(node(doc,'p','universal-attachment',`${pdf.title} · PDF unavailable`)); continue; }
          const button=node(doc,'button','action',`OPEN PDF · ${pdf.title}`);button.type='button';button.dataset.appFocus='true';
          let close;resources.add(()=>close?.());
          button.addEventListener('click',()=>{if(authorized())close=context.openPdf(pdf,button)||close;});host.append(button);
        }
        if(!model.coverage.complete)host.append(node(doc,'p','universal-partial',model.coverage.limitation||'More content available.'));
        if(pages){const controls=node(doc,'nav','universal-controls');controls.setAttribute('aria-label','Content pages');for(const [label,run,disabled] of [['PREVIOUS CONTENT',()=>pages.previous(),pages.index===0],['MORE CONTENT',()=>pages.next(),!model.continuation?.next]]){const button=node(doc,'button','action',label);button.type='button';button.dataset.appFocus='true';button.disabled=disabled;button.addEventListener('click',()=>{if(!authorized())return;context.scope.remember((context.key||model.type)+':'+pages.index,host);button.disabled=true;void run().then(async next=>{if(!next||!authorized())return;await instance.update(next);host.scrollTop=0;context.scope.restore((context.key||model.type)+':'+pages.index,host);host.focus({preventScroll:true});}).catch(()=>{if(authorized()){button.disabled=false;host.append(node(doc,'p','universal-viewer-status','Content page unavailable. Retry or Refresh.'));}});});controls.append(button);}host.append(controls);}
      };
      const instance={empty:!(initial.items?.length||initial.blocks?.length||initial.html||initial.resource||initial.sheet),scrollElement:host,update(value){const next=content.validate(value);if(next.type!==model.type)throw Error('CONTENT_TYPE_UNSUPPORTED');model=next;return render();},async refresh(){if(!authorized())throw Error('SESSION_UNAVAILABLE');const next=await context.refresh?.();if(next)await instance.update(next);},navigate(event){return shell.navigation(event,{reader:instance.scrollElement,controls:[...(context.controls?.()||host.parentElement?.querySelectorAll('[data-app-focus]')||[])].filter(n=>n!==host&&n!==instance.scrollElement&&(![host,instance.scrollElement].includes(doc.activeElement)||!host.contains(n))),onBack:context.onBack,onBoundary:context.onBoundary});},dispose(){if(disposed)return;context.scope?.remember(context.key||model.type,host);disposed=true;pages?.dispose();clear();unregister?.();delete host.jarvisViewer;}};
      let unregister=context.scope?.register(()=>instance.dispose());host.jarvisViewer=instance;try{if(context.loadPage&&initial.continuation?.next){const api=options.pagination||globalThis.JarvisVisualPagination;if(!api)throw Error('PAGINATION_UNAVAILABLE');pages=new api.Pages(context.scope,({cursor,signal})=>cursor?context.loadPage(cursor,{signal}):initial);await pages.at(0);}await render();}catch(error){instance.dispose();throw error;}context.scope?.restore(context.key||model.type,host);return instance;
    }};}
    function blocks({host,model,doc,node}){
      for(const block of model.blocks||[]){let item;
        if(block.kind==='table'){
          item=node(doc,'table','google-viewer-table');const rows=block.rows||String(block.text||'').split(/\n|\\n/).map(line=>line.split('|').map(cell=>cell.trim()));
          for(const row of rows){const tr=doc.createElement('tr');for(const cell of row)tr.append(node(doc,'td','google-viewer-table-row',cell));item.append(tr);}
        }else if(block.kind==='image'){item=node(doc,'p','google-email-image',block.alt||'[Image]');}
        else{item=node(doc,block.kind==='heading'?'h'+Math.max(2,block.level||2):block.kind==='quote'?'blockquote':'p','google-viewer-'+block.kind,block.kind==='list'?'• '+(block.text||''):block.text||'');if(block.bold)item.style.fontWeight='700';if(block.italic)item.style.fontStyle='italic';if(block.align)item.style.textAlign=block.align;}
        host.append(item);
      }
    }
    registry.register('document',create(async args=>{
      if(args.model.resource){
        const value=await args.context.scope.request('document:'+args.model.resource,signal=>shell.authorizedBlob(args.context,args.model.resource,{signal,mimes:['application/vnd.openxmlformats-officedocument.wordprocessingml.document']}));
        const archive=await args.context.scope.request('archive:'+args.model.resource,async signal=>delivery.verifyArchive(await value.blob.arrayBuffer(),{signal,embeddedPdfs:Boolean(args.context.openEmbeddedPdf)}));
        if(!args.context.isAuthorized())throw Error('SESSION_UNAVAILABLE');
        const office=options.office||globalThis.JarvisOfficePreview;if(!office?.renderDocx)throw Error('DOCUMENT_PARSER_UNAVAILABLE');
        await office.renderDocx(value.blob,args.host);
        for (const pdf of archive.pdfs||[]) {
          if(!args.context.isAuthorized())throw Error('SESSION_UNAVAILABLE');
          const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',await pdf.blob.arrayBuffer()));
          const ref=btoa(String.fromCharCode(...digest)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
          const button=node(args.doc,'button','action',`OPEN PDF · ${pdf.title}`);button.type='button';button.dataset.appFocus='true';
          let close;args.resources.add(()=>close?.());
          button.addEventListener('click',()=>{if(args.context.isAuthorized())close=args.context.openEmbeddedPdf({title:pdf.title,ref},pdf.blob,button)||close;});
          args.host.append(button);
        }
        return;
      }
      args.host.append(node(args.doc,'h2','google-viewer-title',args.model.title));blocks(args);
      for(const item of args.model.items||[])args.host.append(node(args.doc,'h3','google-viewer-heading',item.title||''),node(args.doc,'p','google-viewer-paragraph',item.text||''));
    }));
    registry.register('html',create(async args=>{
      const {host,model,doc,resources,context}=args,person=model.items?.[0]||{};
      host.append(node(doc,'h2','google-email-subject',model.title));const header=node(doc,'section','google-email-header'),sender=node(doc,'div','google-email-sender');
      const avatar=node(doc,'span','google-email-avatar',(person.sender||'?').charAt(0).toUpperCase());avatar.setAttribute('aria-hidden','true');sender.append(node(doc,'strong','google-email-from',person.sender||''));
      if(person.recipients?.length)sender.append(node(doc,'span','google-email-to','to '+person.recipients.join(', ')));header.append(avatar,sender,node(doc,'time','google-email-date',person.timestamp||''));host.append(header);
      const markers=new Set((model.gmailImages||[]).filter(image=>!image.attachment).map(image=>image.key));
      if(model.html){const body=node(doc,'section','google-email-html');body.append(shell.sanitizeHtml(doc,model.html,markers));host.append(body);}
      else for(const block of model.blocks||[]){
        if(block.kind==='table'){const table=node(doc,'section','google-email-table');for(const row of block.rows||String(block.text||'').split(/\n|\\n/).map(line=>line.split('|')))table.append(node(doc,'p','google-email-table-row',row.map(cell=>cell.trim()).join(' | ')));host.append(table);}
        else host.append(node(doc,block.kind==='heading'?'h3':'p','google-email-'+block.kind,block.kind==='image'?'[Image]':block.kind==='list'?'• '+block.text:block.text||''));
      }
      for(const input of model.gmailImages||[]){
        if(!context.isAuthorized())break;
        const place=input.attachment?node(doc,'p','google-email-image','[Image attachment]'):
          [...host.querySelectorAll('[data-gmail-image]')].find(el=>el.dataset.gmailImage===input.key);
        if(!place)continue;
        if(input.attachment)host.append(place);
        let release;
        try{
          const bytes=Uint8Array.from(atob(input.data.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
          if(bytes.length>49152)continue;
          delivery.imageDimensions(bytes,input.mime);
          const image=doc.createElement('img'),url=URL.createObjectURL(new Blob([bytes],{type:input.mime}));
          release=()=>{image.removeAttribute('src');image.remove();URL.revokeObjectURL(url);};
          resources.add(release);
          image.alt=input.attachment?'Email image attachment':'Inline email image';
          Object.assign(image.style,{display:'block',maxWidth:'100%',maxHeight:'36vh',width:'auto',height:'auto',objectFit:'contain'});
          image.src=url;
          await image.decode();
          if(context.isAuthorized()&&image.naturalWidth*image.naturalHeight<=4000000)place.replaceChildren(image);
          else release();
        }catch{release?.();}
      }
      if(model.blockedAttachment)host.append(node(doc,'p','google-email-image','[Image attachment unavailable]'));
    }));
    registry.register('contacts',create(({host,model,doc,select})=>{
      host.append(node(doc,'h2','google-viewer-title',model.title));
      for(const item of [...(model.items||[])].sort((a,b)=>(a.title||'').localeCompare(b.title||''))){const card=node(doc,'section','universal-contact');
        if(item.ref){const button=node(doc,'button','action',item.title||'Unnamed contact');button.dataset.appFocus='true';button.addEventListener('click',()=>select(item.ref));card.append(button);}else card.append(node(doc,'h3','google-viewer-heading',item.title||'Unnamed contact'));
        for(const text of [item.organization,...(item.phones||[]),...(item.emails||[]),...(item.addresses||[]),item.text].filter(Boolean))card.append(node(doc,'p','google-viewer-line',text));host.append(card);}
    }));
    registry.register('tasks',create(({host,model,doc,select})=>{
      host.append(node(doc,'h2','google-viewer-title',model.title));
      for(const item of model.items||[]){const task=node(doc,'section','universal-task');if(item.group)task.append(node(doc,'p','copy',item.group));
        const title=node(doc,item.ref?'button':'h3',item.ref?'action':'google-viewer-heading',(item.completed?'☑ ':'☐ ')+(item.title||'Task'));
        if(item.ref){title.dataset.appFocus='true';title.addEventListener('click',()=>select(item.ref));}task.append(title);
        if(item.due)task.append(node(doc,'p','google-viewer-line','DUE: '+item.due));if(item.completed!==undefined)task.append(node(doc,'p','google-viewer-line',item.completed?'Completed':'Not completed'));
        if(item.text)task.append(node(doc,'p','google-viewer-line',item.text));host.append(task);}
    }));
    registry.register('messages',create(({host,model,doc})=>{
      for(const item of model.items||[]){const message=node(doc,'section','universal-message');
        if(item.sender)message.append(node(doc,'strong','universal-message-sender',item.sender));if(item.timestamp)message.append(node(doc,'time','universal-message-date',item.timestamp));
        message.append(node(doc,'p','universal-message-body',item.text||''));if(item.thread)message.append(node(doc,'p','copy','THREAD · '+item.thread));
        for(const attachment of item.attachments||[])message.append(node(doc,'p','universal-attachment',attachment.title+' · '+attachment.mime));host.append(message);}
    }));
    registry.register('calendar',create(({host,model,context,doc,select})=>{
      if(!model.date){host.append(node(doc,'h2','google-viewer-title',model.title));for(const event of model.items||[]){host.append(node(doc,'h3','google-viewer-heading',event.title||''));for(const text of [event.start&&'START: '+event.start,event.end&&'END: '+event.end,event.location&&'LOCATION: '+event.location,event.text].filter(Boolean))host.append(node(doc,'p','google-viewer-line',text));}return;}
      const calendar=options.calendar;if(!calendar?.layout||!calendar?.displayRange||!calendar?.hourLabel)throw Error('CALENDAR_LAYOUT_UNAVAILABLE');
      const source={date:model.date,timeZone:model.timeZone,events:(model.items||[]).filter(item=>item.kind!=='task').map(item=>({...item,summary:item.title})),tasks:[]};
      const layout=calendar.layout(source),day=node(doc,'section','calendar-day'),rail=node(doc,'section','calendar-all-day');rail.append(node(doc,'strong','calendar-section-title','ALL DAY & TASKS'));
      const top=[...layout.allDay,...(model.items||[]).filter(item=>item.kind==='task')];
      for(const item of top){const button=node(doc,'button','calendar-top-item'+(item.kind==='task'?' calendar-task':''),(item.kind==='task'?'TASK · ':'')+item.title);button.dataset.appFocus='true';button.addEventListener('click',()=>select(item.ref));rail.append(button);}
      if(!top.length)rail.append(node(doc,'p','calendar-empty-top','NO ALL-DAY EVENTS OR OPEN TASKS'));day.append(rail);
      const timeline=node(doc,'section','calendar-timeline');timeline.setAttribute('aria-label','Hourly calendar timeline');
      for(let hour=0;hour<24;hour++){const label=node(doc,'span','calendar-hour',calendar.hourLabel(hour));label.style.top=(hour/24*100)+'%';timeline.append(label);}
      for(const event of layout.timed){const range=calendar.displayRange(event.start,event.end,model.timeZone),button=node(doc,'button','calendar-event',event.title+(range?'\n'+range:''));button.dataset.appFocus='true';button.dataset.calendarEvent=event.key||'';button.style.top=Math.max(0,event.startMinute/14.4)+'%';button.style.height=Math.max(4,Math.min(100,(event.endMinute-event.startMinute)/14.4))+'%';button.style.left=(9+event.column*(88/event.columns))+'%';button.style.width=Math.max(18,86/event.columns)+'%';button.setAttribute('aria-label','Event '+event.key+': '+event.title+(range?', '+range:''));button.addEventListener('click',()=>select(event.ref));timeline.append(button);}
      let nowMinutes=-1;try{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:model.timeZone,hourCycle:'h23',hour:'2-digit',minute:'2-digit',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));if(parts.year+'-'+parts.month+'-'+parts.day===model.date)nowMinutes=Number(parts.hour)*60+Number(parts.minute);}catch{}
      if(nowMinutes>=0&&calendar.displayTime){const now=node(doc,'span','calendar-now','NOW · '+calendar.displayTime(new Date().toISOString(),model.timeZone));now.style.top=nowMinutes/14.4+'%';timeline.append(now);}
      day.append(timeline);host.append(day);queueMicrotask(()=>{if(context.isAuthorized()&&host.isConnected)(timeline.querySelector(nowMinutes>=0?'.calendar-now':'.calendar-event'))?.scrollIntoView?.({block:'center',behavior:'auto'});});
    }));
    registry.register('files',create(({host,model,doc,select,context})=>{
      host.append(node(doc,'h2','google-viewer-title',model.title));
      if(context.history){const trail=node(doc,'nav','universal-breadcrumbs');trail.setAttribute('aria-label','Folder breadcrumbs');for(const entry of context.history.trail){const link=node(doc,'button','action',entry.title);link.dataset.appFocus='true';link.addEventListener('click',()=>select(entry.ref));trail.append(link);}host.append(trail);}
      for(const item of model.items||[]){const row=node(doc,'button','action',(item.kind==='folder'?'▸ ':'')+item.title);row.type='button';row.dataset.appFocus='true';row.disabled=!item.ref;row.addEventListener('click',()=>select(item.ref));host.append(row);if(item.text)host.append(node(doc,'p','copy',item.text));if(item.mime||item.size!==undefined)host.append(node(doc,'p','copy',[item.mime,item.size!==undefined?item.size+' bytes':''].filter(Boolean).join(' · ')));}
    }));
    registry.register('image',create(async({host,model,context,doc,resources})=>{
      const value=await context.scope.request('image:'+model.resource,signal=>shell.authorizedBlob(context,model.resource,{signal,maxBytes:8388608,mimes:['image/jpeg','image/png','image/gif','image/webp']}));
      const bytes=new Uint8Array(await value.blob.slice(0,262144).arrayBuffer());delivery.imageDimensions(bytes,value.mime);
      if(!context.isAuthorized())throw Error('SESSION_UNAVAILABLE');const url=URL.createObjectURL(value.blob),image=doc.createElement('img');resources.add(()=>URL.revokeObjectURL(url));image.alt=model.title;image.className='document-test-image';image.src=url;
      await image.decode();if(!context.isAuthorized()){image.removeAttribute('src');throw Error('SESSION_UNAVAILABLE');}
      image.style.maxHeight='none';image.style.transformOrigin='top left';let zoom=1;
      const controls=node(doc,'div','universal-controls');for(const [label,delta] of [['ZOOM OUT',-.25],['ZOOM IN',.25]]){const button=node(doc,'button','action',label);button.dataset.appFocus='true';button.addEventListener('click',()=>{if(context.isAuthorized()){zoom=Math.max(.5,Math.min(3,zoom+delta));image.style.width=Math.round(zoom*100)+'%';image.style.maxWidth='none';}});controls.append(button);}
      host.append(image,controls);resources.add(()=>{image.removeAttribute('src');image.remove();});
    }));
    registry.register('media',create(async({host,model,context,doc,resources})=>{
      if(typeof context.openMedia!=='function')throw Error('MEDIA_PROVIDER_UNAVAILABLE');const controller=delivery.mediaAdapter(await context.openMedia(model.resource,host));resources.add(()=>controller.close());
      if(!context.isAuthorized()){controller.close();throw Error('SESSION_UNAVAILABLE');}
      if(!context.nativeControls)for(const [label,method,args] of [['PLAY','play',()=>[]],['PAUSE','pause',()=>[]],['SEEK BACK','seek',()=>[Math.max(0,(controller.position?.()||0)-30)]],['SEEK FORWARD','seek',()=>[(controller.position?.()||0)+30]],['VOLUME DOWN','setVolume',()=>[Math.max(0,(controller.volume?.()??100)-10)]],['VOLUME UP','setVolume',()=>[Math.min(100,(controller.volume?.()??100)+10)]],['CLOSE','close',()=>[]]]){const button=node(doc,'button','action',label);button.dataset.appFocus='true';button.disabled=method!=='close'&&!controller.capabilities.includes(method);button.addEventListener('click',()=>{if(context.isAuthorized())controller[method]?.(...args());});host.append(button);}
    }));
    registry.register('pdf',create(async({host,model,context,resources})=>{
      const pdf=options.pdf||globalThis.JarvisPdfPreview;if(!pdf)throw Error('PDF_RENDERER_UNAVAILABLE');let viewer;
      const settings={onRendered:context.onRendered,initial:context.initialPdfState,onState:context.onPdfState,signal:context.pdfSignal};
      if(context.rangeSource){const source=await context.rangeSource(model.resource);if(!context.isAuthorized())throw Error('SESSION_UNAVAILABLE');viewer=await pdf.renderRange(source,host,settings);}
      else{const value=await context.scope.request('pdf:'+model.resource,signal=>shell.authorizedBlob(context,model.resource,{signal,mimes:['application/pdf']}));viewer=await pdf.render(value.blob,host,settings);}
      resources.add(()=>viewer.dispose());if(!context.isAuthorized()){await viewer.dispose();throw Error('SESSION_UNAVAILABLE');}
      return {scrollElement:viewer.scrollElement};
    }));
    registry.register('spreadsheet',create(async({host,model,context,resources})=>{
      const api=options.pagination||globalThis.JarvisVisualPagination;if(!api)throw Error('GRID_RENDERER_UNAVAILABLE');
      if(model.resource){const office=options.office||globalThis.JarvisOfficePreview;if(!office?.openWorkbook)throw Error('WORKBOOK_PARSER_UNAVAILABLE');const value=await context.scope.request('workbook:'+model.resource,signal=>shell.authorizedBlob(context,model.resource,{signal,mimes:['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel','application/vnd.oasis.opendocument.spreadsheet']}));
        const book=await context.scope.request('parse:'+model.resource,signal=>office.openWorkbook(value.blob,{signal}));resources.add(()=>book.dispose());
        const window=request=>({version:1,type:'spreadsheet',title:model.title,sheet:book.window(request),coverage:{complete:false,limitation:'Read-only workbook; bounded cell window.'}});
        return api.grid(host,window({}),{...context,loadWindow:async request=>window(request)});
      }
      return api.grid(host,model,context);
    }));
    return registry;
  }
  return Object.freeze({createRegistry});
}));
