(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./content'):root.JarvisVisualContent);if(typeof module==='object'&&module.exports)module.exports=api;else root.JarvisVisualAdapters=api;}(globalThis,function(content){
  'use strict';
  const text=value=>typeof value==='string'?value:'';
  const coverage=value=>value||{complete:false,limitation:'Provider supplied a bounded preview. Additional content availability has not been established.'};
  const reference=value=>value?{ref:content.reference(value)}:{};
  const base=(type,title,options={})=>({version:1,type,title:text(title),coverage:coverage(options.coverage),...(options.next?{continuation:{next:content.reference(options.next),end:false}}:{})});
  const finish=value=>content.validate(value);
  function email(provider,data,options={}){
    const outlook=provider==='outlook',from=outlook?data.from?.emailAddress?.name||data.from?.emailAddress?.address:data.from;
    const html=outlook?(data.body?.contentType?.toLowerCase()==='html'?data.body.content:''):data.html;
    const body=outlook?data.body?.content:data.body;
    return finish({...base('html',data.subject,options),items:[{title:text(data.subject),sender:text(from),recipients:outlook?(data.toRecipients||[]).map(p=>text(p.emailAddress?.name||p.emailAddress?.address)):[text(data.to)].filter(Boolean),timestamp:text(outlook?data.receivedDateTime:data.date)}],...(html?{html:text(html)}:{blocks:[{kind:'paragraph',text:text(body)}]})});
  }
  function document(provider,data,options={}){
    const blocks=(data.blocks||[]).map(value=>{
      if(provider==='notion'&&value.type){const node=value[value.type]||{},rich=(node.rich_text||[]).map(t=>text(t.plain_text||t.text?.content)).join('');return {kind:/^heading_/.test(value.type)?'heading':/list_item/.test(value.type)?'list':'paragraph',text:rich,...(/^heading_/.test(value.type)?{level:Number(value.type.at(-1))}:{})};}
      return {...value};
    });
    return finish({...base('document',data.title,options),blocks,...(provider==='google'&&data.pdfs?.length?{pdfs:data.pdfs}:{})});
  }
  function calendar(provider,data,options={}){
    const entries=data.events||data.value||[];
    return finish({...base('calendar',data.title||'Calendar',options),...(data.date!==undefined?{date:data.date}:{}),timeZone:data.timeZone||'UTC',items:entries.map((event,index)=>({key:String(index),...reference(event.selection),title:text(event.summary||event.subject||event.title),text:text(event.description||event.bodyPreview),location:text(event.location?.displayName||event.location),start:text(event.start?.dateTime||event.start?.date||event.start),end:text(event.end?.dateTime||event.end?.date||event.end),allDay:Boolean(event.isAllDay||event.allDay||event.start?.date)}))});
  }
  function contacts(provider,data,options={}){
    return finish({...base('contacts',data.title||'Contacts',options),items:(data.items||data.connections||data.value||[]).map((entry,index)=>({key:String(index),...reference(entry.selection),title:text(entry.displayName||entry.names?.[0]?.displayName||entry.title),organization:text(entry.companyName||entry.organizations?.[0]?.name||entry.organization),phones:(entry.phoneNumbers||entry.businessPhones||entry.phones||[]).map(p=>text(p.value||p)),emails:(entry.emailAddresses||entry.emails||[]).map(p=>text(p.address||p.value||p)),addresses:(entry.addresses||[entry.businessAddress,entry.homeAddress].filter(Boolean)).map(p=>typeof p==='string'?p:text(p.formattedValue)||[p.street,p.city,p.state,p.postalCode,p.countryOrRegion].filter(Boolean).join(', '))}))});
  }
  function tasks(provider,data,options={}){
    return finish({...base('tasks',data.title||'Tasks',options),items:(data.items||data.value||data.results||[]).map((entry,index)=>({key:String(index),...reference(entry.selection),title:text(entry.title||entry.content),text:text(entry.notes||entry.description||entry.body?.content),due:text(entry.due?.date||entry.dueDateTime?.dateTime||entry.due),completed:Boolean(entry.is_completed||entry.status==='completed'),group:text(entry.group)}))});
  }
  function messages(provider,data,options={}){
    return finish({...base('messages',data.title||'Messages',options),items:(data.messages||data.items||data.value||[]).map((entry,index)=>({key:String(index),...reference(entry.selection),sender:text(entry.sender||entry.from?.user?.displayName),timestamp:text(entry.timestamp||entry.createdDateTime||entry.ts),text:text(entry.text||entry.body?.content),thread:text(entry.thread)}))});
  }
  function files(provider,data,options={}){
    return finish({...base('files',data.title||'Files',options),items:(data.files||data.entries||data.value||[]).map((entry,index)=>({key:String(index),...reference(entry.selection),title:text(entry.name),kind:entry.folder||entry['.tag']==='folder'||entry.mimeType==='application/vnd.google-apps.folder'?'folder':'file',mime:text(entry.mimeType||entry.file?.mimeType),...(Number.isSafeInteger(Number(entry.size))?{size:Number(entry.size)}:{})}))});
  }
  function legacyGoogle(data,type='document'){
    if(data.email){const result=email('gmail',data.email);if(!data.email.html&&data.email.blocks)result.blocks=data.email.blocks.map(b=>b.kind==='image'?{kind:'image',alt:b.text||'[Image]'}:{...b});if(data.email.pagination){const d=data.email.pagination;result.coverage={complete:d.startBlock===0&&d.nextBlock===null,limitation:'Long email page; formatting may vary. Blocks '+(d.startBlock+1)+'–'+Math.min(d.totalBlocks,d.startBlock+(data.email.blocks?.length||0))+' of '+d.totalBlocks};result.continuation=d.nextBlock===null?{end:true}:{next:'email-block-'+String(d.nextBlock).padStart(10,'0'),end:false};}
      if(data.email.images?.length)result.gmailImages=data.email.images;
      if(data.email.blockedAttachment===true)result.blockedAttachment=true;
      if(data.email.pdfs?.length)result.pdfs=data.email.pdfs;
      return content.validate(result);}
    const viewer=data.viewer||data;
    if(viewer.sheet)return finish({...base('spreadsheet',viewer.title),sheet:{tabs:viewer.sheet.tabs||[],active:viewer.sheet.tabIndex||0,rowStart:viewer.sheet.startRow||1,columnStart:viewer.sheet.columnStart||1,rows:viewer.sheet.rows||[],...(Number.isInteger(viewer.sheet.totalRows)?{totalRows:viewer.sheet.totalRows}:{}),...(Number.isInteger(viewer.sheet.totalColumns)?{totalColumns:viewer.sheet.totalColumns}:{})}});
    if(viewer.blocks){const output=document('google',viewer);if(viewer.document){const d=viewer.document;output.coverage={complete:d.startBlock===0&&d.nextBlock===null,limitation:'Blocks '+(d.startBlock+1)+'–'+Math.min(d.totalBlocks,d.startBlock+viewer.blocks.length)+' of '+d.totalBlocks};output.continuation=d.nextBlock===null?{end:true}:{next:'document-block-'+String(d.nextBlock).padStart(10,'0'),end:false};}return finish(output);}
    if(['tasks','contacts','calendar','messages'].includes(type))return finish({...base(type,viewer.title||''),items:[{title:text(viewer.title),text:text(viewer.text)}]});
    return finish({...base(type,viewer.title||''),blocks:[{kind:'paragraph',text:text(viewer.text)}]});
  }
  return Object.freeze({email,document,calendar,contacts,tasks,messages,files,legacyGoogle,fromConnect:content.fromConnect});
}));
