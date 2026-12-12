(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./content'):root.JarvisVisualContent);if(typeof module==='object'&&module.exports)module.exports=api;else root.JarvisVisualDelivery=api;}(globalThis,function(content){
  'use strict';
  const fail=code=>{throw Object.assign(new Error(code),{code});};
  const MIME=Object.freeze(['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel','application/vnd.oasis.opendocument.spreadsheet','image/jpeg','image/png','image/gif','image/webp','text/plain','text/markdown','text/csv','text/tab-separated-values']);
  function magic(bytes,mime){
    const head=new TextDecoder('latin1').decode(bytes.subarray(0,12));
    if(mime==='application/pdf')return head.startsWith('%PDF-');
    if(mime==='image/png')return bytes[0]===137&&head.slice(1,4)==='PNG';
    if(mime==='image/jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    if(mime==='image/gif')return /^GIF8[79]a/.test(head);
    if(mime==='image/webp')return head.startsWith('RIFF')&&head.slice(8,12)==='WEBP';
    if(/openxml|opendocument/.test(mime))return head.startsWith('PK\u0003\u0004');
    return MIME.includes(mime);
  }
  class Delivery {
    constructor(scope,{maxBytes=8388608,maxRangeSize=33554432,maxTransferred=67108864,maxRequests=512,maxCache=4194304}={}){this.scope=scope;this.limits={maxBytes,maxRangeSize,maxTransferred,maxRequests,maxCache};this.sources=new Map();this.cache=new Map();this.cachedBytes=0;this.transferred=0;this.requests=0;this.disposed=false;this.unregister=scope.register(()=>this.dispose());}
    register(ref,source){content.reference(ref);if(!this.scope.valid()||this.disposed||typeof source?.read!=='function'||!MIME.includes(source.mime)||this.sources.size>=8||this.sources.has(ref))fail('RESOURCE_UNAUTHORIZED');this.sources.set(ref,source);return ref;}
    async range(ref,offset,length){
      content.reference(ref);const source=this.sources.get(ref);if(!source||!this.scope.valid()||this.disposed)fail('RESOURCE_UNAUTHORIZED');
      if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<1||length>262144||offset+length>this.limits.maxRangeSize)fail('RESOURCE_RANGE_INVALID');
      const key=ref+':'+offset+':'+length;if(this.cache.has(key)){const hit=this.cache.get(key);this.cache.delete(key);this.cache.set(key,hit);return {...hit,bytes:hit.bytes.slice()};}
      return this.scope.request('binary:'+key,async signal=>{
        if(++this.requests>this.limits.maxRequests||this.transferred+length>this.limits.maxTransferred)fail('RESOURCE_BUDGET_EXCEEDED');
        const value=await source.read(offset,length,{signal});if(signal.aborted||this.disposed||!this.scope.valid())fail('SESSION_UNAVAILABLE');
        if(value?.state==='range_unsupported')fail('RESOURCE_RANGE_UNSUPPORTED');
        if(!(value?.bytes instanceof Uint8Array)||!value.bytes.byteLength||value.bytes.byteLength>length||value.mime!==source.mime||value.start!==offset||value.end!==offset+value.bytes.byteLength-1||!Number.isSafeInteger(value.total)||value.total<value.end+1||value.total>this.limits.maxRangeSize)fail('RESOURCE_RESPONSE_INVALID');
        if(offset===0&&!magic(value.bytes,value.mime))fail('RESOURCE_SIGNATURE_INVALID');
        this.transferred+=value.bytes.byteLength;const stored={bytes:value.bytes.slice(),mime:value.mime,start:value.start,end:value.end,total:value.total};
        while(this.cachedBytes+stored.bytes.byteLength>this.limits.maxCache&&this.cache.size){const first=this.cache.keys().next().value;this.cachedBytes-=this.cache.get(first).bytes.byteLength;this.cache.delete(first);}
        if(stored.bytes.byteLength<=this.limits.maxCache){this.cache.set(key,stored);this.cachedBytes+=stored.bytes.byteLength;}return {...stored,bytes:stored.bytes.slice()};
      });
    }
    async blob(ref){const chunks=[];let offset=0,total;
      do{const value=await this.range(ref,offset,262144);total=value.total;if(total>this.limits.maxBytes)fail('RESOURCE_BLOB_LIMIT');chunks.push(value.bytes);offset=value.end+1;}while(offset<total);
      const mime=this.sources.get(ref).mime;return {blob:new Blob(chunks,{type:mime}),mime,total};
    }
    dispose(){if(this.disposed)return;this.disposed=true;this.unregister?.();for(const key of this.scope.pending.keys())if(key.startsWith('binary:'))this.scope.cancel(key);this.sources.clear();this.cache.clear();this.cachedBytes=0;}
  }
  function archiveBudget(buffer,{maxEntries=2000,maxExpanded=33554432,maxEntry=16777216}={}){
    const bytes=new Uint8Array(buffer),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(bytes.byteLength>8388608||bytes.byteLength<22)fail('ARCHIVE_INPUT_LIMIT');
    let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break;}
    if(end<0)fail('ARCHIVE_INVALID');const entries=view.getUint16(end+10,true),size=view.getUint32(end+12,true),start=view.getUint32(end+16,true);
    if(entries>maxEntries||entries===65535||start+size>end||view.getUint16(end+4,true)!==0||view.getUint16(end+6,true)!==0)fail('ARCHIVE_LIMIT');
    let offset=start,total=0;
    for(let i=0;i<entries;i++){
      if(offset+46>end||view.getUint32(offset,true)!==0x02014b50)fail('ARCHIVE_INVALID');
      const flags=view.getUint16(offset+8,true),method=view.getUint16(offset+10,true),compressed=view.getUint32(offset+20,true),expanded=view.getUint32(offset+24,true),nameLength=view.getUint16(offset+28,true),extra=view.getUint16(offset+30,true),comment=view.getUint16(offset+32,true),local=view.getUint32(offset+42,true);
      if(offset+46+nameLength+extra+comment>end||local+30>start||view.getUint32(local,true)!==0x04034b50)fail('ARCHIVE_INVALID');
      const name=new TextDecoder().decode(bytes.subarray(offset+46,offset+46+nameLength));
      if(flags&1||![0,8].includes(method)||expanded>maxEntry||(total+=expanded)>maxExpanded||compressed===0&&expanded>0||expanded>Math.max(1024,compressed*200)||/(^|[\\/])\.\.([\\/]|$)|^[\\/]|:/.test(name))fail('ARCHIVE_RESOURCE_DENIED');
      const localName=view.getUint16(local+26,true),localExtra=view.getUint16(local+28,true);if(local+30+localName+localExtra+compressed>start)fail('ARCHIVE_INVALID');
      offset+=46+nameLength+extra+comment;
    }
    if(offset!==start+size)fail('ARCHIVE_INVALID');return {entries,expandedBytes:total};
  }
  async function verifyArchive(buffer,{signal,embeddedPdfs=false}={}){
    const report=archiveBudget(buffer),bytes=new Uint8Array(buffer),view=new DataView(buffer);let end=-1;
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break;}
    let offset=view.getUint32(end+16,true),actualTotal=0;const deadline=Date.now()+8000,pdfs=[];
    for(let entry=0;entry<report.entries;entry++){
      if(signal?.aborted||Date.now()>deadline)fail('ARCHIVE_CANCELLED');
      const method=view.getUint16(offset+10,true),compressed=view.getUint32(offset+20,true),expanded=view.getUint32(offset+24,true),local=view.getUint32(offset+42,true),start=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true);
      const nameSize=view.getUint16(offset+28,true);
      const name=embeddedPdfs&&pdfs.length<4&&expanded<=1048576?new TextDecoder().decode(bytes.subarray(offset+46,offset+46+nameSize)):'';
      const attachment=/^word\/embeddings\/([^/\\\u0000-\u001f]{1,90}\.pdf)$/i.exec(name)?.[1];
      const data=attachment?new Uint8Array(expanded):null;
      let actual=0;
      if(method===0){actual=compressed;if(data&&actual===expanded)data.set(bytes.subarray(start,start+compressed));}
      else{
        let stream;try{stream=new Blob([bytes.subarray(start,start+compressed)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}catch{fail('ARCHIVE_DECOMPRESSION_UNAVAILABLE');}
        const reader=stream.getReader();try{while(true){if(signal?.aborted||Date.now()>deadline)fail('ARCHIVE_CANCELLED');const next=await reader.read();if(next.done)break;actual+=next.value.byteLength;if(actual>expanded||actual>16777216||actualTotal+actual>33554432)fail('ARCHIVE_EXPANSION_LIMIT');if(data)data.set(next.value,actual-next.value.byteLength);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
      }
      if(actual!==expanded||(actualTotal+=actual)>33554432)fail('ARCHIVE_EXPANSION_LIMIT');
      if(data&&magic(data,'application/pdf'))pdfs.push({title:attachment,blob:new Blob([data],{type:'application/pdf'})});
      offset+=46+view.getUint16(offset+28,true)+view.getUint16(offset+30,true)+view.getUint16(offset+32,true);
    }
    return {...report,verifiedExpandedBytes:actualTotal,...(embeddedPdfs?{pdfs}:{})};
  }
  function imageDimensions(bytes,mime){
    if(!magic(bytes,mime))fail('IMAGE_SIGNATURE_INVALID');const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let width=0,height=0;
    if(mime==='image/png'&&bytes.length>=24){width=view.getUint32(16);height=view.getUint32(20);}
    if(mime==='image/gif'&&bytes.length>=10){width=view.getUint16(6,true);height=view.getUint16(8,true);}
    if(mime==='image/jpeg'){let i=2;while(i+8<bytes.length){if(bytes[i]!==255)break;const marker=bytes[i+1],length=view.getUint16(i+2);if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){height=view.getUint16(i+5);width=view.getUint16(i+7);break;}if(length<2)break;i+=length+2;}}
    if(mime==='image/webp'&&bytes.length>=30){const tag=new TextDecoder().decode(bytes.subarray(12,16));if(tag==='VP8X'){width=1+bytes[24]+bytes[25]*256+bytes[26]*65536;height=1+bytes[27]+bytes[28]*256+bytes[29]*65536;}else if(tag==='VP8 '&&bytes[23]===157&&bytes[24]===1&&bytes[25]===42){width=view.getUint16(26,true)&16383;height=view.getUint16(28,true)&16383;}else if(tag==='VP8L'&&bytes[20]===47){const packed=view.getUint32(21,true);width=(packed&16383)+1;height=((packed>>>14)&16383)+1;}}
    if(!width||!height||width>4096||height>4096||width*height>4194304)fail('IMAGE_PIXEL_LIMIT');return {width,height};
  }
  function mediaAdapter(controller){
    if(!controller||typeof controller.close!=='function')fail('MEDIA_ADAPTER_INVALID');
    const capabilities=['load','play','pause','seek','setVolume','position','duration','volume'].filter(key=>typeof controller[key]==='function');let closed=false;
    const result={capabilities:Object.freeze(capabilities),close(){if(closed)return;closed=true;controller.close();},get active(){return !closed&&controller.active!==false;},get videoId(){return controller.videoId;}};
    for(const name of capabilities)result[name]=(...args)=>{if(closed)return false;return controller[name](...args);};return Object.freeze(result);
  }
  return Object.freeze({Delivery,MIME,magic,archiveBudget,verifyArchive,imageDimensions,mediaAdapter});
}));
