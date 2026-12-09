(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./content'):root.JarvisVisualContent);if(typeof module==='object'&&module.exports)module.exports=api;else root.JarvisVisualPagination=api;}(globalThis,function(content){
  'use strict';
  let instanceId=0;
  class Pages {
    constructor(scope,load,{maxPages=128,maxCached=3}={}){this.scope=scope;this.id=++instanceId;this.load=load;this.maxPages=maxPages;this.maxCached=maxCached;this.index=-1;this.type=null;this.tokens=[null];this.cache=new Map();this.generation=0;this.unregister=scope.register(()=>this.dispose());}
    async at(index){
      if(!this.scope.valid())throw Error('SESSION_UNAVAILABLE');if(!Number.isInteger(index)||index<0||index>=this.tokens.length||index>=this.maxPages)throw Error('CONTENT_PAGE_LIMIT');
      const epoch=++this.generation,cursor=this.tokens[index];let model=this.cache.get(index);
      if(!model)model=content.validate(await this.scope.request('page:'+this.id+':'+String(cursor),signal=>this.load({cursor,signal})));
      if(!this.scope.valid()||epoch!==this.generation)throw Error('VIEWER_CANCELLED');if(this.type&&model.type!==this.type)throw Error('CONTENT_TYPE_UNSUPPORTED');this.type=model.type;
      if(model.continuation?.next){if(this.tokens.slice(0,index+1).includes(model.continuation.next))throw Error('CONTENT_CURSOR_LOOP');if(this.tokens[index+1]&&this.tokens[index+1]!==model.continuation.next)throw Error('CONTENT_CURSOR_CHANGED');this.tokens[index+1]=model.continuation.next;}
      this.cache.delete(index);this.cache.set(index,model);while(this.cache.size>this.maxCached)this.cache.delete(this.cache.keys().next().value);this.index=index;return content.validate(model);
    }
    async next(){if(!this.scope.valid())throw Error('SESSION_UNAVAILABLE');if(this.index<0)return this.at(0);const current=this.cache.get(this.index);if(current?.continuation?.end||!current?.continuation?.next)return null;return this.at(this.index+1);}
    previous(){return this.index>0?this.at(this.index-1):Promise.resolve(null);}
    dispose(){this.generation++;for(const key of this.scope.pending.keys())if(key.startsWith('page:'+this.id+':'))this.scope.cancel(key);this.cache.clear();this.tokens=[];this.unregister?.();}
  }
  const columnName=index=>{let result='';for(let value=index;value>0;value=Math.floor((value-1)/26))result=String.fromCharCode(65+(value-1)%26)+result;return result;};
  async function grid(host,initial,context){
    let model=content.validate(initial),disposed=false,frame=0,epoch=0,requests=0,loading=false;const doc=host.ownerDocument,rowHeight=34,columnWidth=112,gutter=40,id=++instanceId,cache=new Map(),pending=new Set(),extents=new Map();
    if(!model.sheet)throw Error('SHEET_MODEL_REQUIRED');
    const shell=doc.createElement('section'),tabs=doc.createElement('nav'),status=doc.createElement('p'),viewport=doc.createElement('section'),space=doc.createElement('div'),header=doc.createElement('div');
    shell.className='universal-workbook';tabs.className='google-sheet-tabs universal-sheet-tabs';status.className='universal-viewer-status';status.setAttribute('role','status');viewport.className='google-sheet-grid universal-sheet-grid';viewport.tabIndex=0;viewport.dataset.appFocus='true';viewport.setAttribute('aria-label','Read-only spreadsheet grid');space.className='universal-grid-space';header.className='universal-grid-header';viewport.append(header,space);shell.append(tabs,status,viewport);host.replaceChildren(shell);
    const valid=()=>!disposed&&context.isAuthorized()&&context.scope.valid();
    const key=(row,column,tab)=>[tab,row,column].join(':');
    let totalRows=0,totalColumns=0;
    function dimensions(){const old=extents.get(model.sheet.active)||{rows:0,columns:0};totalRows=model.sheet.totalRows??Math.max(old.rows,model.sheet.rowStart+model.sheet.rows.length+(model.sheet.rows.length===50?50:0)-1,50);totalColumns=model.sheet.totalColumns??Math.max(old.columns,model.sheet.columnStart+Math.max(1,...model.sheet.rows.map(r=>r.length))-1,26);extents.set(model.sheet.active,{rows:totalRows,columns:totalColumns});space.style.height=Math.max(1,totalRows)*rowHeight+'px';space.style.width=gutter+totalColumns*columnWidth+'px';header.style.width=space.style.width;}
    function remember(value){const sheet=value.sheet;const k=key(sheet.rowStart,sheet.columnStart,sheet.active);cache.delete(k);cache.set(k,value);while(cache.size>4)cache.delete(cache.keys().next().value);}
    function paint(){if(!valid())return;space.replaceChildren();header.replaceChildren();const first=Math.max(1,Math.floor(viewport.scrollTop/rowHeight)+1),last=Math.min(totalRows,first+Math.ceil(viewport.clientHeight/rowHeight)+2),left=Math.max(1,Math.floor(viewport.scrollLeft/columnWidth)+1),right=Math.min(totalColumns,left+Math.ceil(viewport.clientWidth/columnWidth)+1);
      for(let column=left;column<=right;column++){const cell=doc.createElement('span');cell.textContent=columnName(column);cell.className='universal-grid-cell';cell.style.left=gutter+(column-1)*columnWidth+'px';header.append(cell);}
      for(let row=first;row<=last;row++){const line=doc.createElement('div');line.className='universal-grid-row';line.style.top=(row-1)*rowHeight+'px';line.style.width=space.style.width;const number=doc.createElement('span');number.className='universal-grid-number';number.textContent=String(row);line.append(number);
        for(let column=left;column<=right;column++){const cell=doc.createElement('span');cell.className='universal-grid-cell';cell.dataset.row=String(row);cell.dataset.column=String(column);cell.style.left=gutter+(column-1)*columnWidth+'px';const page=cache.get(key(Math.floor((row-1)/50)*50+1,Math.floor((column-1)/26)*26+1,model.sheet.active));const text=page?.sheet.rows[row-page.sheet.rowStart]?.[column-page.sheet.columnStart]||'';cell.textContent=text;cell.title=text;line.append(cell);}space.append(line);}
    }
    async function load(rowStart,columnStart,tab){
      if(!valid())return;const k=key(rowStart,columnStart,tab);if(pending.has(k))return;const generation=++epoch;
      if(cache.has(k)){model=cache.get(k);dimensions();paint();return;}
      if(typeof context.loadWindow!=='function'){status.textContent='Additional cells require the authorized spreadsheet adapter.';return;}
      if(++requests>256){status.textContent='Spreadsheet read budget reached. Refresh to continue.';return;}
      pending.add(k);loading=true;status.textContent='Loading cells…';
      try{const next=content.validate(await context.scope.request('grid:'+id+':'+k,signal=>context.loadWindow({rowStart,columnStart,tabIndex:tab,signal})));
        if(!valid())return;if(next.type!=='spreadsheet'||next.sheet?.rowStart!==rowStart||next.sheet?.columnStart!==columnStart||next.sheet?.active!==tab)throw Error('SHEET_WINDOW_MISMATCH');remember(next);if(generation!==epoch)return;model=next;dimensions();paint();status.textContent=next.coverage.complete?'Read-only':next.coverage.limitation||'Bounded spreadsheet window.';
      }catch{if(valid()&&generation===epoch)status.textContent='Cells could not load. Scroll back and retry or Refresh.';}finally{pending.delete(k);if(generation===epoch)loading=false;}
    }
    function scroll(){if(!valid())return;cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{paint();const row=Math.min(Math.max(1,totalRows),Math.max(1,Math.floor(viewport.scrollTop/rowHeight)+1)),column=Math.min(Math.max(1,totalColumns),Math.max(1,Math.floor(viewport.scrollLeft/columnWidth)+1));void load(Math.floor((row-1)/50)*50+1,Math.floor((column-1)/26)*26+1,model.sheet.active);const bottom=Math.min(totalRows,row+Math.ceil(viewport.clientHeight/rowHeight)+2),right=Math.min(totalColumns,column+Math.ceil(viewport.clientWidth/columnWidth)+1);if(Math.floor((bottom-1)/50)!==Math.floor((row-1)/50))void load(Math.floor((bottom-1)/50)*50+1,Math.floor((column-1)/26)*26+1,model.sheet.active);else if(Math.floor((right-1)/26)!==Math.floor((column-1)/26))void load(Math.floor((row-1)/50)*50+1,Math.floor((right-1)/26)*26+1,model.sheet.active);});}
    for(let index=0;index<model.sheet.tabs.length;index++){const button=doc.createElement('button');button.type='button';button.className='action';button.dataset.appFocus='true';button.textContent=model.sheet.tabs[index];button.addEventListener('click',()=>{if(valid()){viewport.scrollTop=0;viewport.scrollLeft=0;void load(1,1,index);}});tabs.append(button);}
    remember(model);dimensions();paint();status.textContent=model.coverage.complete?'Read-only':model.coverage.limitation||'Bounded spreadsheet window.';viewport.addEventListener('scroll',scroll);
    return {scrollElement:viewport,dispose(){if(disposed)return;disposed=true;epoch++;for(const key of context.scope.pending.keys())if(key.startsWith('grid:'+id+':'))context.scope.cancel(key);cancelAnimationFrame(frame);viewport.removeEventListener('scroll',scroll);cache.clear();shell.remove();},get loadedWindows(){return cache.size;},get loading(){return loading;}};
  }
  return Object.freeze({Pages,columnName,grid});
}));
