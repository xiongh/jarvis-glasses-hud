(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JarvisVisualContent = api;
}(globalThis, function() {
  'use strict';
  const TYPES = Object.freeze(['html', 'pdf', 'document', 'spreadsheet', 'calendar', 'contacts', 'image', 'media', 'tasks', 'messages', 'files']);
  const LIMITS = Object.freeze({ bytes: 262144, text: 120000, items: 100, blocks: 100, cells: 2600, depth: 12 });
  const forbidden = new Set(['__proto__', 'prototype', 'constructor', 'accessToken', 'refreshToken', 'authorization', 'credentials', 'providerId', 'url', 'src', 'href']);
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  function string(value, max = 2000) {
    if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) fail('CONTENT_STRING_INVALID');
    return value;
  }
  function record(value, keys) {
    if (!value || Object.getPrototypeOf(value) !== Object.prototype || Object.keys(value).some(key => forbidden.has(key) || !keys.includes(key))) fail('CONTENT_SHAPE_INVALID');
  }
  function array(value, max, inspect) {
    if (!Array.isArray(value) || value.length > max) fail('CONTENT_COLLECTION_LIMIT');
    value.forEach(inspect);
  }
  const reference = value => { string(value, 128); if (!/^[A-Za-z0-9_-]{16,128}$/.test(value)) fail('CONTENT_REFERENCE_INVALID'); return value; };
  function integer(value, min, max) { if (!Number.isSafeInteger(value) || value < min || value > max) fail('CONTENT_NUMBER_INVALID'); }
  const BLOCKS = ['heading','paragraph','list','table','image','quote'];
  function block(value) {
    record(value, ['kind','text','level','ordered','rows','resource','alt','bold','italic','align']);
    if (!BLOCKS.includes(value.kind)) fail('CONTENT_BLOCK_INVALID');
    if (value.text !== undefined) string(value.text, 12000);
    if (value.level !== undefined) integer(value.level, 1, 6);
    if (value.resource !== undefined) reference(value.resource);
    if (value.alt !== undefined) string(value.alt, 500);
    if (value.rows !== undefined) array(value.rows, 50, row => array(row, 26, cell => string(cell, 1000)));
    for (const key of ['ordered','bold','italic']) if (value[key] !== undefined && typeof value[key] !== 'boolean') fail('CONTENT_FORMAT_INVALID');
    if (value.align !== undefined && !['left','center','right'].includes(value.align)) fail('CONTENT_FORMAT_INVALID');
    if (value.kind === 'image' && !value.resource && !value.alt) fail('CONTENT_IMAGE_INVALID');
  }
  function item(value) {
    record(value, ['key','ref','title','text','subtitle','sender','recipients','timestamp','start','end','location','allDay','due','completed','group','kind','mime','size','organization','phones','emails','addresses','thread','attachments']);
    for (const key of ['key','title','subtitle','sender','timestamp','start','end','location','due','group','kind','mime','organization','thread']) if (value[key] !== undefined) string(value[key], key === 'title' ? 1000 : 500);
    if (value.text !== undefined) string(value.text, 12000);
    if (value.ref !== undefined) reference(value.ref);
    for (const key of ['recipients','phones','emails','addresses']) if (value[key] !== undefined) array(value[key], 30, text => string(text, 1000));
    for (const key of ['allDay','completed']) if (value[key] !== undefined && typeof value[key] !== 'boolean') fail('CONTENT_BOOLEAN_INVALID');
    if (value.size !== undefined) integer(value.size, 0, 100000000);
    if (value.attachments !== undefined) array(value.attachments, 20, attachment => { record(attachment,['title','mime','resource']); string(attachment.title,500); string(attachment.mime,100); reference(attachment.resource); });
  }
  function validate(value) {
    // Serialize only plain JSON; getters and exotic objects never run here.
    let nodes = 0;
    function plain(node, depth = 0) {
      if (++nodes > 15000 || depth > LIMITS.depth) fail('CONTENT_COMPLEXITY_LIMIT');
      if (node === null || ['string','boolean'].includes(typeof node)) return;
      if (typeof node === 'number') { if (!Number.isFinite(node)) fail('CONTENT_NUMBER_INVALID'); return; }
      if (!node || typeof node !== 'object' || ![Array.prototype,Object.prototype].includes(Object.getPrototypeOf(node))) fail('CONTENT_NOT_JSON');
      for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(node))) {
        if (descriptor.get || descriptor.set || forbidden.has(key)) fail('CONTENT_NOT_JSON');
        if (key !== 'length') plain(descriptor.value, depth + 1);
      }
    }
    plain(value);
    if (new TextEncoder().encode(JSON.stringify(value)).byteLength > LIMITS.bytes) fail('CONTENT_BYTE_LIMIT');
    record(value, ['version','type','title','items','blocks','html','resource','mime','sheet','date','timeZone','continuation','coverage','capabilities','gmailImages','blockedAttachment','pdfs']);
    if (value.version !== 1 || !TYPES.includes(value.type)) fail('CONTENT_TYPE_UNSUPPORTED');
    string(value.title, 1000);
    if (value.items !== undefined) array(value.items, LIMITS.items, item);
    if (value.blocks !== undefined) array(value.blocks, LIMITS.blocks, block);
    if (value.html !== undefined) { if (value.type !== 'html') fail('CONTENT_HTML_INVALID'); string(value.html,LIMITS.text); }
    if (value.gmailImages !== undefined) {
      if (value.type !== 'html') fail('CONTENT_HTML_INVALID');
      const keys=new Set();
      array(value.gmailImages,2,image=>{
        record(image,['key','mime','data','attachment']);
        if(!/^mail-image-[12]$/.test(image.key)||keys.has(image.key)||!['image/png','image/jpeg'].includes(image.mime)||
           typeof image.data!=='string'||image.data.length>65536||! /^[A-Za-z0-9_-]+={0,2}$/.test(image.data)||
           typeof image.attachment!=='boolean')fail('CONTENT_IMAGE_INVALID');
        keys.add(image.key);
      });
    }
    if(value.blockedAttachment!==undefined&&(value.type!=='html'||value.blockedAttachment!==true))fail('CONTENT_IMAGE_INVALID');
    if (value.pdfs !== undefined) {
      if (!['html','document'].includes(value.type)) fail('CONTENT_PDF_INVALID');
      array(value.pdfs,4,item=>{
        record(item,['ref','title','available']);
        if (typeof item.title!=='string'||!item.title||item.title.length>100||typeof item.available!=='boolean' ||
            (item.available ? !/^[A-Za-z0-9_-]{43}$/.test(item.ref||'') : item.ref!==undefined)) fail('CONTENT_PDF_INVALID');
      });
    }
    if (value.resource !== undefined) reference(value.resource);
    if (value.mime !== undefined) string(value.mime,100);
    if (value.date !== undefined) { string(value.date,10); if (!/^\d{4}-\d{2}-\d{2}$/.test(value.date)) fail('CONTENT_DATE_INVALID'); }
    if (value.timeZone !== undefined) { string(value.timeZone,64); try { new Intl.DateTimeFormat('en-US',{timeZone:value.timeZone}); } catch { fail('CONTENT_TIMEZONE_INVALID'); } }
    if (value.sheet !== undefined) {
      record(value.sheet,['tabs','active','rowStart','columnStart','rows','totalRows','totalColumns']);
      array(value.sheet.tabs,20, tab=>string(tab,120)); integer(value.sheet.active,0,19);
      integer(value.sheet.rowStart,1,1000000); integer(value.sheet.columnStart,1,16384);
      array(value.sheet.rows,100,row=>array(row,26,cell=>string(cell,1000)));
      if (value.sheet.totalRows !== undefined) integer(value.sheet.totalRows,0,1000000);
      if (value.sheet.totalColumns !== undefined) integer(value.sheet.totalColumns,0,16384);
    }
    if (value.capabilities !== undefined) array(value.capabilities,10, capability=>{ if(!['select','refresh','next','previous','zoom','pan','play','pause','seek','volume'].includes(capability))fail('CONTENT_CAPABILITY_INVALID'); });
    record(value.coverage,['complete','limitation']);
    if(typeof value.coverage.complete !== 'boolean')fail('CONTENT_COVERAGE_REQUIRED');
    if(value.coverage.limitation !== undefined)string(value.coverage.limitation,500);
    if(value.continuation !== undefined){record(value.continuation,['next','end']);if(typeof value.continuation.end !== 'boolean')fail('CONTENT_CONTINUATION_INVALID');if(value.continuation.next !== undefined)reference(value.continuation.next);if(!value.continuation.end&&!value.continuation.next)fail('CONTENT_CONTINUATION_INVALID');}
    if(!value.coverage.complete&&!value.continuation?.next&&!value.coverage.limitation)fail('CONTENT_PARTIAL_UNLABELLED');
    return JSON.parse(JSON.stringify(value));
  }
  class Registry {
    constructor(){this.renderers=new Map();}
    register(type, renderer){if(!TYPES.includes(type)||this.renderers.has(type)||typeof renderer?.mount!=='function')fail('RENDERER_REGISTRATION_INVALID');this.renderers.set(type,renderer);return this;}
    supports(type){return this.renderers.has(type);}
    async mount(host, input, context){
      const model=validate(input),renderer=this.renderers.get(model.type);
      if(!renderer)fail('RENDERER_UNAVAILABLE');
      if(!context?.isAuthorized?.())fail('VIEWER_AUTHORIZATION_REQUIRED');
      const instance=await renderer.mount(host,model,context);
      if(!instance||['update','refresh','dispose'].some(key=>typeof instance[key]!=='function')){await instance?.dispose?.();fail('RENDERER_INTERFACE_INVALID');}
      if(!context.isAuthorized()){await instance.dispose();fail('VIEWER_AUTHORIZATION_REQUIRED');}
      return instance;
    }
  }
  function fromConnect(result,{type='document'}={}) {
    if(result?.schema!=='jarvis-connect/v1'||!Array.isArray(result.items)||result.items.length>15)fail('CONNECT_PRESENTATION_INVALID');
    const items=result.items.map((entry,index)=>({key:String(index),title:string(entry.title,1000),text:string(entry.text,1000),...(entry.selection?{ref:reference(entry.selection)}:{}),...(entry.due?{due:string(entry.due,500)}:{})}));
    return validate({version:1,type,title:string(result.app,64),items,coverage:{complete:false,limitation:'Bounded tool preview; full provider content requires its authorized content adapter.'},...(result.next?{continuation:{next:reference(result.next),end:false}}:{})});
  }
  return Object.freeze({TYPES,LIMITS,validate,reference,Registry,fromConnect});
}));
