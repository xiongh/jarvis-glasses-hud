(function () {
  'use strict';
  const HUD = 'https://jarvis-hud-staging.hlao-xiong.workers.dev';
  const AUTH = 'https://jarvis-auth-staging.hlao-xiong.workers.dev';
  const APPS = 'https://jarvis-connected-apps-staging.hlao-xiong.workers.dev';
  const HANDOFF = /^[A-Za-z0-9_-]{43}$/;
  const CHUNK = 262144, MAX_PREVIEW_BYTES = 8 * 1024 * 1024;
  if (location.origin !== HUD) return;
  const pdfReady = new Promise((resolve, reject) => {
    const module = document.createElement('script'); module.type = 'module'; module.src = './staging-pdf-viewer.js';
    module.addEventListener('load', resolve, { once: true }); module.addEventListener('error', reject, { once: true }); document.head.append(module);
  });
  const status = document.getElementById('document-test-status');
  const session = document.getElementById('document-test-session');
  const list = document.getElementById('document-test-list');
  const logout = document.getElementById('document-test-logout');
  const files = document.getElementById('document-test-files');
  const preview = document.getElementById('document-test-preview');
  let previewUrl = '';
  const say = (value) => { status.textContent = value; };
  const safeMime = (value) => /^[a-z0-9.+-]{1,80}\/[a-z0-9.+-]{1,120}$/i.test(value || '') ? value : 'unknown';
  async function request(origin, path, body, header = false) {
    const response = await fetch(`${origin}${path}`, { method: body === undefined ? 'GET' : 'POST', mode: 'cors', credentials: 'include', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(header ? { 'X-Jarvis-HUD': 'connected-apps' } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error('Request rejected.'); error.status = response.status; throw error; }
    return payload;
  }
  async function establish() {
    const handoff = await request(AUTH, '/v1/connected-apps/handoff', {}, true);
    if (!HANDOFF.test(handoff.handoff || '')) throw new Error('Invalid handoff.');
    await request(APPS, '/v1/owner/session/handoff', { handoff: handoff.handoff }, true);
    const state = await request(APPS, '/v1/owner/session');
    if (!state.authenticated || !state.permissions?.includes('connected-apps:manage-google-grants')) throw new Error('Owner access was not established.');
  }
  function clearPreview() { if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = ''; preview.replaceChildren(); }
  function clear() { clearPreview(); files.replaceChildren(); list.disabled = true; logout.disabled = true; }
  async function fetchRange(number, offset) {
    const response = await fetch(`${APPS}/v1/owner/documents/content`, { method: 'POST', mode: 'cors', credentials: 'include', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json', 'X-Jarvis-HUD': 'connected-apps' }, body: JSON.stringify({ number, offset, length: CHUNK }) });
    if (/application\/json/i.test(response.headers.get('content-type') || '')) return { diagnostic: await response.json().catch(() => ({})) };
    if (!response.ok && response.status !== 206) return { status: response.status };
    const range = (response.headers.get('content-range') || '').match(/^bytes\s+(\d+)-(\d+)\/(\d+)$/i);
    return { blob: await response.blob(), mime: safeMime(response.headers.get('content-type')), range: range ? { end: Number(range[2]), total: Number(range[3]) } : null };
  }
  async function boundedBlob(number) {
    const chunks = []; let offset = 0, total = 0, mime = 'unknown';
    while (chunks.length < MAX_PREVIEW_BYTES / CHUNK) {
      const part = await fetchRange(number, offset);
      if (part.diagnostic || part.status) return part;
      chunks.push(part.blob); mime = part.mime;
      if (!part.range) return { blob: new Blob(chunks, { type: mime }), mime, total: 0 };
      total = part.range.total;
      if (total > MAX_PREVIEW_BYTES) return { tooLarge: true, total, mime };
      if (part.range.end + 1 >= total) return { blob: new Blob(chunks, { type: mime }), mime, total };
      offset = part.range.end + 1;
    }
    return { tooLarge: true, total, mime };
  }
  async function display(blob, mime) {
    clearPreview(); previewUrl = URL.createObjectURL(blob);
    if (mime === 'application/pdf') {
      const shell = document.createElement('section'); shell.className = 'document-test-pdfjs'; shell.textContent = 'Rendering secure PDF…'; preview.append(shell);
      try { await pdfReady; await window.JarvisPdfPreview.render(blob, shell); return 'visual PDF preview opened'; }
      catch { shell.textContent = 'PDF rendering could not be completed safely.'; return 'PDF rendering failed safely'; }
    }
    if (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      try { return await window.JarvisOfficePreview.renderDocx(blob, preview); }
      catch { preview.textContent = 'DOCX rendering could not be completed safely.'; return 'DOCX rendering failed safely'; }
    }
    if (['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'application/vnd.oasis.opendocument.spreadsheet'].includes(mime)) {
      try { return await window.JarvisOfficePreview.renderWorkbook(blob, preview); }
      catch { preview.textContent = 'Workbook rendering could not be completed safely.'; return 'workbook rendering failed safely'; }
    }
    if (/^image\/(?:jpeg|png|gif|webp)$/i.test(mime)) { const image = document.createElement('img'); image.className = 'document-test-image'; image.alt = 'Authorized image preview'; image.src = previewUrl; preview.append(image); return 'visual image preview opened'; }
    return 'bounded delivery verified; no approved visual renderer for this format yet';
  }
  function displayStructured(viewer) { clearPreview(); const content = document.createElement('pre'); content.className = 'google-viewer'; content.textContent = String(viewer?.text || '').slice(0, 6000); preview.append(content); return 'native Google read-only viewer opened'; }
  function showFolder(result) {
    clearPreview(); files.replaceChildren();
    for (const entry of result.entries || []) { const button = document.createElement('button'); button.type = 'button'; button.className = 'action'; button.textContent = `${entry.kind === 'folder' ? 'OPEN FOLDER' : 'TEST FILE'} ${entry.number}`; files.append(button); }
    if (result.canGoBack) { const back = document.createElement('button'); back.type = 'button'; back.className = 'action'; back.textContent = 'BACK FOLDER'; back.addEventListener('click', async () => { const value = await request(APPS, '/v1/owner/documents/preview', { target: 'folder-back', number: 1 }, true); showFolder(value); say('Returned to the previous secure folder listing.'); }); files.append(back); }
  }
  async function testFile(number) {
    clearPreview(); const selected = await request(APPS, '/v1/owner/documents/preview', { target: 'drive', number }, true);
    if (selected.rendered && ['document', 'sheet'].includes(selected.viewer?.kind)) { say(`Selection ${number}: ${displayStructured(selected.viewer)} (${selected.viewer.kind}).`); return; }
    if (!selected.rendered && !['unsupported', 'range_unsupported'].includes(selected.state)) { say(`Selection ${number}: ${String(selected.state || 'unavailable').toUpperCase()}.`); return; }
    const loaded = await boundedBlob(number);
    if (loaded.diagnostic) { const detail = loaded.diagnostic; const category = new Set(['authorization', 'permission', 'resource', 'range', 'rate-limit', 'network', 'provider']).has(detail?.diagnostic?.category) ? ` · ${detail.diagnostic.category.toUpperCase()}` : ''; say(`Selection ${number}: ${String(detail?.state || 'unavailable').toUpperCase()} at ${detail?.diagnostic?.stage === 'google-content' ? 'GOOGLE CONTENT' : 'DELIVERY'}${category} (${safeMime(detail?.format?.mime)}).`); return; }
    if (loaded.status) { say(`Selection ${number}: content delivery unavailable (${loaded.status}).`); return; }
    if (loaded.tooLarge) { say(`Selection ${number}: file exceeds the ${MAX_PREVIEW_BYTES / 1048576} MiB secure preview limit (${loaded.total} bytes; ${loaded.mime}).`); return; }
    const outcome = await display(loaded.blob, loaded.mime); say(`Selection ${number}: ${outcome} (${loaded.blob.size}${loaded.total ? ` of ${loaded.total}` : ''} bytes; ${loaded.mime}).`);
  }
  async function choose(number) { const folder = await request(APPS, '/v1/owner/documents/preview', { target: 'folder', number }, true); if (folder.state === 'folder') { showFolder(folder); say(`${folder.entries?.length || 0} secure folder entries are available.`); return; } await testFile(number); }
  files.addEventListener('click', (event) => { const button = event.target.closest('button'); const match = button?.textContent?.match(/(?:TEST FILE|OPEN FOLDER)\s+(\d{1,2})/); if (!match) return; event.stopImmediatePropagation(); void choose(Number(match[1])); }, true);
  session.addEventListener('click', async () => { session.disabled = true; say('Establishing the existing owner session…'); try { await establish(); list.disabled = false; logout.disabled = false; say('Owner session established. List Drive files to test server-selected access.'); } catch (error) { clear(); say(error.status === 401 ? 'Sign in through the staging Connections page first, then return here.' : 'Owner session could not be established.'); } finally { session.disabled = false; } });
  list.addEventListener('click', async () => { list.disabled = true; files.replaceChildren(); try { const result = await request(APPS, '/v1/owner/google/commands', { message: 'SHOW MY DRIVE FILES' }, true); const rows = String(result.content || '').split(/\n/).map((line) => line.match(/^\s*(\d{1,2})\.\s+(.{1,180})$/)).filter(Boolean).slice(0, 10); if (!rows.length) { say('No selectable Drive files were returned.'); return; } for (const row of rows) { const button = document.createElement('button'); button.type = 'button'; button.className = 'action'; button.textContent = `TEST FILE ${Number(row[1])}`; files.append(button); } say(`${rows.length} server-selected file choices are available for read-only testing.`); } catch (error) { say(error.status === 401 ? 'Owner session expired or was revoked.' : 'Drive listing could not be completed.'); } finally { list.disabled = false; } });
  logout.addEventListener('click', async () => { try { await request(AUTH, '/v1/logout', {}, false); } catch {} clear(); say('Logged out. The isolated Worker session will fail closed on its next validation.'); });
}());
