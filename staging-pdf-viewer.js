import * as pdfjs from './vendor/pdfjs-6.5.438/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs-6.5.438/pdf.worker.min.mjs', import.meta.url).href;
const failureCode = error => /^[A-Z_]{1,48}$/.test(error?.code || '') ? error.code : 'PDF_RENDER_FAILED';
function viewerShell(mount, {onRendered,onState,initial,signal} = {}) {
  let pdf, page, renderTask, loadingTask, disposed=false, pageNumber=1, scale=1, generation=0, drawing=Promise.resolve();
  scale=Number.isFinite(initial?.scale)?Math.max(.65,Math.min(2,initial.scale)):1;
  const shell=document.createElement('section');shell.className='document-test-pdfjs';
  const status=document.createElement('p'),canvas=document.createElement('canvas'),controls=document.createElement('div'),scroll=document.createElement('div');controls.className='hud-youtube-nav';
  scroll.className='universal-pdf-scroll';scroll.tabIndex=0;scroll.dataset.appFocus='true';scroll.setAttribute('aria-label','PDF page');
  status.textContent='LOADING PDF…';status.setAttribute('role','status');
  const remember=()=>{if(!disposed&&canvas.dataset.rendered==='true')onState?.({page:pageNumber,scale,top:scroll.scrollTop,left:scroll.scrollLeft});};
  scroll.addEventListener('scroll',remember);
  const fail=error=>{if(!disposed){canvas.dataset.rendered='false';status.textContent='PDF · '+failureCode(error)+' · Refresh to retry.';shell.dataset.renderStatus='error';}};
  function button(label,action){const element=document.createElement('button');element.type='button';element.className='action';element.textContent=label;element.dataset.appFocus='true';element.addEventListener('click',()=>{Promise.resolve().then(action).catch(fail);});controls.append(element);return element;}
  const previous=button('PREVIOUS PAGE',()=>draw(pageNumber-1)),next=button('NEXT PAGE',()=>draw(pageNumber+1));
  button('ZOOM OUT',()=>{scale=Math.max(.65,scale-.2);return draw(pageNumber);});button('ZOOM IN',()=>{scale=Math.min(2,scale+.2);return draw(pageNumber);});
  scroll.append(canvas);shell.append(status,scroll,controls);mount.replaceChildren(shell);
  function draw(wanted, position){
    if(!pdf||disposed)return Promise.resolve();const current=++generation;renderTask?.cancel?.();
    drawing=drawing.catch(()=>{}).then(async()=>{
      if(disposed||current!==generation)return;const previousPage=pageNumber;pageNumber=Math.max(1,Math.min(pdf.numPages,wanted));canvas.dataset.rendered='false';
      await renderTask?.promise?.catch(()=>{});page?.cleanup?.();const selected=await pdf.getPage(pageNumber);if(disposed||current!==generation){selected.cleanup();return;}page=selected;
      const base=page.getViewport({scale:1}),boundedScale=Math.min(scale,1600/base.width,2200/base.height),viewport=page.getViewport({scale:boundedScale});
      if(!Number.isFinite(viewport.width)||!Number.isFinite(viewport.height)||viewport.width<1||viewport.height<1)throw Error('Invalid PDF page');
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.style.maxWidth=scale<=1?'100%':'none';
      renderTask=page.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport,annotationMode:pdfjs.AnnotationMode.ENABLE});
      try{await renderTask.promise;}catch(error){if(error?.name==='RenderingCancelledException')return;throw error;}
      if(disposed||current!==generation)return;canvas.dataset.rendered='true';shell.dataset.renderStatus='ready';
      if(position){scroll.scrollTop=position.top||0;scroll.scrollLeft=position.left||0;}else if(previousPage!==pageNumber){scroll.scrollTop=0;scroll.scrollLeft=0;}
      remember();
      status.textContent=`PAGE ${pageNumber} OF ${pdf.numPages} · ${Math.round(scale*100)}%`;previous.disabled=pageNumber<=1;next.disabled=pageNumber>=pdf.numPages;
      onRendered?.({kind:'pdf',rendered:true,page:pageNumber,pages:pdf.numPages,width:canvas.width,height:canvas.height});
    });return drawing.catch(error=>{fail(error);throw error;});
  }
  const viewer={scrollElement:scroll,fail,setTask(task){loadingTask=task;},async setPdf(value){pdf=value;if(pdf.numPages>2000)throw Object.assign(Error('Page limit'),{code:'PDF_PAGE_LIMIT'});await draw(Number.isInteger(initial?.page)?initial.page:1,initial);},async dispose(){if(disposed)return;disposed=true;generation++;signal?.removeEventListener('abort',abort);canvas.width=1;canvas.height=1;canvas.dataset.rendered='false';renderTask?.cancel?.();await renderTask?.promise?.catch(()=>{});page?.cleanup?.();try{await loadingTask?.destroy?.();}catch{}mount.__jarvisPdfDispose=null;}};
  const abort=()=>void viewer.dispose();signal?.addEventListener('abort',abort,{once:true});
  return viewer;
}
const pdfOptions={disableAutoFetch:true,disableStream:true,isEvalSupported:false,useWorkerFetch:false,stopAtErrors:true,enableXfa:false,maxImageSize:16000000};
async function render(blob,mount,options={}){
  if(!(blob instanceof Blob)||blob.size>8388608)throw Object.assign(Error('PDF input limit'),{code:'PDF_BLOB_LIMIT'});
  if(options.signal?.aborted)throw Error('SESSION_UNAVAILABLE');
  const bytes=new Uint8Array(await blob.arrayBuffer());
  if(options.signal?.aborted)throw Error('SESSION_UNAVAILABLE');
  const viewer=viewerShell(mount,options);mount.__jarvisPdfDispose=()=>viewer.dispose();
  const task=pdfjs.getDocument({data:bytes,...pdfOptions});viewer.setTask(task);
  try{await viewer.setPdf(await task.promise);return viewer;}catch(error){viewer.fail(error);await viewer.dispose();throw error;}
}
async function renderRange(source,mount,options={}){
  if(options.signal?.aborted)throw Error('SESSION_UNAVAILABLE');
  if(!Number.isSafeInteger(source?.total)||source.total<1||source.total>33554432||!(source.first instanceof Uint8Array)||source.first.length>262144||source.first.length>source.total)throw Object.assign(Error('Invalid PDF source'),{code:'PDF_SOURCE_INVALID'});
  const transport=new pdfjs.PDFDataRangeTransport(source.total,source.first,false),viewer=viewerShell(mount,options);let task,failed=false,rejectFailure;
  const failure=new Promise((_,reject)=>{rejectFailure=reject;});
  transport.requestDataRange=(begin,end)=>{void(async()=>{
    let offset=begin;if(!Number.isSafeInteger(begin)||!Number.isSafeInteger(end)||begin<0||end>source.total||end<=begin)throw Object.assign(Error('Invalid range'),{code:'PDF_RANGE_INVALID'});
    while(offset<end&&!failed){const result=await source.requestRange(offset,Math.min(262144,end-offset));if(!result||result.start!==offset||result.total!==source.total||!(result.bytes instanceof Uint8Array)||!result.bytes.length||result.bytes.length>Math.min(262144,end-offset))throw Object.assign(Error('Invalid range response'),{code:'PDF_RANGE_RESPONSE_INVALID'});transport.onDataRange(offset,result.bytes);offset+=result.bytes.length;}
  })().catch(error=>{if(failed)return;failed=true;viewer.fail(error);rejectFailure(error);void task?.destroy?.().catch(()=>{});});};
  transport.transportReady();mount.__jarvisPdfDispose=()=>viewer.dispose();
  task=pdfjs.getDocument({range:transport,rangeChunkSize:262144,...pdfOptions});viewer.setTask(task);
  try{await viewer.setPdf(await Promise.race([task.promise,failure]));return viewer;}catch(error){viewer.fail(error);await viewer.dispose();throw error;}
}
window.JarvisPdfPreview=Object.freeze({render,renderRange});
