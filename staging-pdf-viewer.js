import * as pdfjs from './vendor/pdfjs-6.5.438/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs-6.5.438/pdf.worker.min.mjs', import.meta.url).href;

function viewerShell(mount) {
  let pdf, page, renderTask, loadingTask, disposed = false, pageNumber = 1, scale = 1;
  const shell = document.createElement('section'); shell.className = 'document-test-pdfjs';
  const status = document.createElement('p'); const canvas = document.createElement('canvas');
  const controls = document.createElement('div'); controls.className = 'hud-youtube-nav';
  const button = (label, action) => { const value = document.createElement('button'); value.type = 'button'; value.className = 'action'; value.textContent = label; value.dataset.appFocus = 'true'; value.addEventListener('click', action); controls.append(value); return value; };
  const previous = button('PREVIOUS PAGE', () => draw(pageNumber - 1));
  const next = button('NEXT PAGE', () => draw(pageNumber + 1));
  button('ZOOM OUT', () => { scale = Math.max(.65, scale - .2); return draw(pageNumber); });
  button('ZOOM IN', () => { scale = Math.min(2, scale + .2); return draw(pageNumber); });
  shell.append(status, canvas, controls); mount.replaceChildren(shell);
  const draw = async (wanted) => {
    if (!pdf || disposed) return;
    pageNumber = Math.max(1, Math.min(pdf.numPages, wanted));
    renderTask?.cancel?.(); page?.cleanup?.();
    page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    canvas.width = Math.min(1600, Math.max(1, Math.ceil(viewport.width))); canvas.height = Math.min(2200, Math.max(1, Math.ceil(viewport.height)));
    renderTask = page.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport: page.getViewport({ scale: canvas.width / viewport.width }) });
    try { await renderTask.promise; } catch (error) { if (error?.name !== 'RenderingCancelledException') throw error; }
    if (disposed) return;
    status.textContent = `PAGE ${pageNumber} OF ${pdf.numPages} · ${Math.round(scale * 100)}%`;
    previous.disabled = pageNumber <= 1; next.disabled = pageNumber >= pdf.numPages;
  };
  return { setTask(task) { loadingTask = task; }, async setPdf(value) { pdf = value; await draw(1); }, async dispose() { if (disposed) return; disposed = true; renderTask?.cancel?.(); page?.cleanup?.(); try { await loadingTask?.destroy?.(); } catch {} canvas.width = 1; canvas.height = 1; mount.__jarvisPdfDispose = null; } };
}

async function render(blob, mount) {
  const viewer = viewerShell(mount); mount.__jarvisPdfDispose = () => viewer.dispose();
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), disableAutoFetch: true, disableStream: true, isEvalSupported: false, useWorkerFetch: false });
  viewer.setTask(task); await viewer.setPdf(await task.promise); return viewer;
}

async function renderRange(source, mount) {
  if (!Number.isSafeInteger(source?.total) || source.total < 1 || source.total > 100_000_000 || !(source.first instanceof Uint8Array)) throw new Error('Invalid bounded PDF source');
  const transport = new pdfjs.PDFDataRangeTransport(source.total, source.first, false);
  transport.requestDataRange = async (begin, end) => {
    const response = await source.requestRange(begin, Math.max(1, Math.min(262144, end - begin)));
    if (!response || response.start !== begin || !(response.bytes instanceof Uint8Array) || !response.bytes.byteLength || response.bytes.byteLength > 262144) throw new Error('Invalid PDF range response');
    transport.onDataRange(begin, response.bytes);
  };
  transport.transportReady();
  const viewer = viewerShell(mount); mount.__jarvisPdfDispose = () => viewer.dispose();
  const task = pdfjs.getDocument({ range: transport, rangeChunkSize: 262144, disableAutoFetch: false, disableStream: true, isEvalSupported: false, useWorkerFetch: false });
  viewer.setTask(task); await viewer.setPdf(await task.promise); return viewer;
}

window.JarvisPdfPreview = Object.freeze({ render, renderRange });
