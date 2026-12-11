'use strict';

// Browser-level regression: Google Apps must render their own read-only
// browsers, not the AI chat/request UI. The fake relay exercises the same
// persistent device-capability route used by the physical staging HUD.
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { join, normalize, extname } = require('node:path');
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd()] }));
const root = join(__dirname, '..');
const types = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const relayOrigin = process.env.FRAMEWORK_CSP_TEST === '1' ? 'https://jarvis-connected-apps-staging.hlao-xiong.workers.dev' : 'https://relay.test.workers.dev';
const stagingConfig = `<script>window.JARVIS_AUTH_CONFIG=Object.freeze({enabled:false,workerUrl:location.origin+'/auth'});window.JARVIS_CONNECTORS_CONFIG=Object.freeze({enabled:true,workerOrigin:'${relayOrigin}'});</script>`;
function resultFor(command) { const value = String(command); if (/SHOW CALENDAR EVENT/.test(value)) return 'Planning\\nToday at 10:00 AM\\nTeam review'; if (/CALENDAR/.test(value)) return '1. Planning — Today at 10:00 AM'; if (/READ EMAIL/.test(value)) return 'Quarterly update\\nFrom: Team\\nRead-only message preview'; if (/EMAILS/.test(value)) return '1. Quarterly update — Team'; if (/SHOW CONTACT/.test(value)) return 'Taylor Example\\ntaylor@example.test'; if (/CONTACT/.test(value)) return '1. Taylor Example — taylor@example.test'; if (/OPEN FILE/.test(value)) return 'Project plan\\nSupported file details'; if (/DRIVE/.test(value)) return '1. Project plan — Drive file\n2. Missing model — Drive file\n3. Visual PDF — Drive file'; if (/READ DOCUMENT/.test(value)) return 'Project brief\\nReadable document content'; if (/DOC/.test(value)) return '1. Project brief — Google Doc'; if (/READ SHEET/.test(value)) return 'Budget\\nReadable spreadsheet content'; if (/SHEET/.test(value)) return '1. Budget — Google Sheet'; if (/SHOW TASK/.test(value)) return 'Review proposal — Due today'; return '1. Review proposal — Due today'; }
function tinyPdf() { const items = ['%PDF-1.4\n', '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n', '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n', '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n', '5 0 obj\n<< /Length 43 >>\nstream\nBT /F1 18 Tf 20 100 Td (PDF Preview) Tj ET\nendstream\nendobj\n']; const offsets=[]; let cursor=0; for(const item of items){offsets.push(cursor);cursor+=Buffer.byteLength(item);} const xref=cursor; return Buffer.from(`${items.join('')}xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((offset)=>String(offset).padStart(10,'0')+' 00000 n ').join('\n')}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`); }
function viewerFor(command) { const value = String(command); const long = (label) => Array.from({ length: 28 }, (_, index) => `${label} ${index + 1}.`).join('\\n\\n'); if (/SHOW CALENDAR EVENT/.test(value)) return { kind: 'calendar-event', title: 'Planning', text: `START: Today 10:00 AM\\nEND: Today 11:00 AM\\nDETAILS: ${long('Team review')}` }; if (/SHOW CONTACT/.test(value)) return { kind: 'text', title: 'Taylor Example', text: long('Taylor contact detail') }; if (/OPEN FILE 1/.test(value)) return { kind: 'document', title: 'Project plan', text: `Project plan\\n${long('Readable document content')}`, blocks: [{ kind: 'heading', text: 'Project plan' }, ...Array.from({ length: 28 }, (_, index) => ({ kind: 'paragraph', text: `Readable document content ${index + 1}.` })), { kind: 'list', text: 'Decision log' }, { kind: 'table', text: 'Owner | Status\\nTaylor | Ready' }] }; if (/READ DOCUMENT/.test(value)) return { kind: 'document', title: 'Project brief', text: `Project brief\\n${long('Readable document content')}`, blocks: [{ kind: 'heading', text: 'Project brief' }, ...Array.from({ length: 28 }, (_, index) => ({ kind: 'paragraph', text: `Readable document content ${index + 1}.` })), { kind: 'list', text: 'Decision log' }, { kind: 'table', text: 'Owner | Status\\nTaylor | Ready' }] }; if (/READ SHEET/.test(value)) return { kind: 'sheet', title: 'Budget', text: 'Item | Amount\\nTravel | 120', sheet: { tabs: ['Budget', 'Forecast'], activeTab: 'Budget', startRow: 1, rows: Array.from({ length: 25 }, (_, index) => [`Item ${index + 1}`, `Travel ${index + 1}`, `Value ${index + 1}`, `Notes ${index + 1}`, `Extra ${index + 1}`, `North ${index + 1}`, `South ${index + 1}`, `East ${index + 1}`, `West ${index + 1}`, `Total ${index + 1}`]) } }; if (/SHOW TASK/.test(value)) return { kind: 'task', title: 'Review proposal', text: `DUE: Today\\nSTATUS: needsAction\\nNOTES: ${long('Review all changes')}` }; return undefined; }
function emailFor(command) { if(/CONTENT PAGE 2/.test(command))return {subject:'Quarterly update',from:'Team',to:'Owner',date:'Today',body:'Visible final email page',blocks:[{kind:'paragraph',text:'Visible final email page'}],pagination:{startBlock:50,totalBlocks:51,nextBlock:null,complete:true}}; return /READ EMAIL/.test(String(command)) ? { subject: 'Quarterly update', from: 'Team', to: 'Owner', date: 'Today', pagination:{startBlock:0,totalBlocks:51,nextBlock:50,complete:false}, body: Array.from({ length: 28 }, (_, index) => `Read-only message paragraph ${index + 1}.`).join('\n\n'), blocks: [{ kind: 'heading', text: 'Quarterly update' }, { kind: 'paragraph', text: 'Read-only message paragraph 1.' }, { kind: 'list', text: 'Action item' }, { kind: 'table', text: 'Owner | Status\nTeam | Ready' }, { kind: 'image', text: '[Image]' }, ...Array.from({ length: 27 }, (_, index) => ({ kind: 'paragraph', text: `Read-only message paragraph ${index + 2}.` }))] } : undefined; }

async function main() {
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if(process.env.FRAMEWORK_CSP_TEST === '1'){const policy=readFileSync(join(root,'_headers'),'utf8').match(/Content-Security-Policy: (.+)/)[1],fixture=stagingConfig.replace(/^<script>|<\/script>$/g,''),hash=require('node:crypto').createHash('sha256').update(fixture).digest('base64');response.setHeader('Content-Security-Policy',policy.replace("script-src 'self'","script-src 'self' 'sha256-"+hash+"'"));}
    const relative = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const safe = normalize(relative).replace(/^([.][.][\\/])+/, '');
    try {
      response.setHeader('content-type', types[extname(safe)] || 'application/octet-stream');
      let content = readFileSync(join(root, safe));
      if (safe === 'index.html') content = String(content).replace('<script src="./connectors.js"></script>', `${stagingConfig}<script src="./connectors.js"></script>`);
      response.end(content);
    } catch { response.statusCode = 404; response.end('not found'); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || chromium.executablePath() });
  try {
    const page = await browser.newPage({ viewport: { width: Number(process.env.GOOGLE_TEST_WIDTH||600), height: Number(process.env.GOOGLE_TEST_HEIGHT||600) } });
    const relayRequests = []; let delayNextRenewal = false; let emailReadAttempts = 0,mailboxPage=0;
    await page.route(`${relayOrigin}/**`, async (route) => {
      const request = route.request(), path = new URL(request.url()).pathname; relayRequests.push(path);
      const headers = { 'access-control-allow-origin': 'http://127.0.0.1:' + server.address().port, 'access-control-expose-headers': 'Content-Range, Accept-Ranges, X-Jarvis-Document-Family', 'content-type': 'application/json' };
      if (path === '/v1/hud/renew') { if (delayNextRenewal) { delayNextRenewal = false; await new Promise((resolve) => setTimeout(resolve, 450)); } return route.fulfill({ headers, body: JSON.stringify({ deviceId: `hud_${'a'.repeat(32)}`, accessToken: 'b'.repeat(64), renewalToken: 'c'.repeat(64), expiresAt: Date.now() + 600000, deviceExpiresAt: Date.now() + 86400000, apps: ['gmail','google-calendar','google-contacts','google-drive','google-docs','google-sheets','google-tasks'] }) }); }
      if (path === '/v1/device/documents/preview') { const input = JSON.parse(request.postData() || '{}'); if (input.target === 'drive' && input.number === 3) return route.fulfill({ headers, body: JSON.stringify({ state: 'binary', rendered: false, format: { family: 'pdf' }, receipt: { viewer: 'binary', textChars: 0, blocks: 0, rows: 0, tabs: 0 } }) }); const command = input.target === 'document' ? `READ DOCUMENT ${input.number}` : input.target === 'spreadsheet' ? `READ SHEET ${input.number}` : `OPEN FILE ${input.number}`; const viewer = viewerFor(command); if(input.target==='document'){const start=input.blockStart||0;viewer.blocks=start?[{kind:'paragraph',text:'Native continuation paragraph 51'},{kind:'paragraph',text:'Final native document paragraph'}]:[{kind:'heading',text:'Project brief'},...Array.from({length:47},(_,index)=>({kind:'paragraph',text:'Readable document content '+(index+1)+'.'})),{kind:'list',text:'Decision log'},{kind:'table',text:'Owner | Status\nTaylor | Ready'}];viewer.document={startBlock:start,totalBlocks:52,nextBlock:start?null:50,complete:Boolean(start)};} if (viewer?.sheet && input.rowStart) { viewer.sheet.startRow = input.rowStart; viewer.sheet.columnStart = input.columnStart || 1; viewer.sheet.rows = Array.from({ length: 50 }, (_, index) => [`Row ${input.rowStart + index}`, `Value ${input.rowStart + index}`]); } if (!viewer) return route.fulfill({ headers, body: JSON.stringify({ state: 'unavailable', rendered: false, receipt: { viewer: 'none', textChars: 0, blocks: 0, rows: 0, tabs: 0 } }) }); return route.fulfill({ headers, body: JSON.stringify({ state: 'rendered', rendered: true, viewer, receipt: { viewer: viewer.kind, textChars: viewer.text.length, blocks: viewer.blocks?.length || 0, rows: viewer.sheet?.rows?.length || 0, tabs: viewer.sheet?.tabs?.length || 0 } }) }); }
      if (path === '/v1/device/documents/content') { const input = JSON.parse(request.postData() || '{}'), pdf = tinyPdf(), start = input.offset || 0, end = Math.min(pdf.length, start + (input.length || 262144)); return route.fulfill({ status: 206, headers: { ...headers, 'content-type': 'application/pdf', 'content-length': String(end - start), 'content-range': `bytes ${start}-${end - 1}/${pdf.length}`, 'accept-ranges': 'bytes' }, body: pdf.subarray(start, end) }); }
      if (path === '/v1/hud/commands') { const message = JSON.parse(request.postData() || '{}').message || ''; if(message==='SHOW NEXT EMAILS')mailboxPage++;else if(message==='SHOW PREVIOUS EMAILS')mailboxPage--;else if(message==='SHOW MY LATEST 10 EMAILS')mailboxPage=0; if (/READ EMAIL/.test(message) && emailReadAttempts++ === 0) return route.fulfill({ status: 503, headers, body: JSON.stringify({ error: 'synthetic transient read failure' }) }); const calendar = /CALENDAR/.test(message) && !/SHOW CALENDAR EVENT/.test(message) ? { date: new Date().toISOString().slice(0, 10), timeZone: 'UTC', events: [{ number: 1, summary: 'Planning', start: `${new Date().toISOString().slice(0, 10)}T10:00:00Z`, end: `${new Date().toISOString().slice(0, 10)}T11:00:00Z`, allDay: false }, { number: 2, summary: 'All day review', start: new Date().toISOString().slice(0, 10), end: new Date().toISOString().slice(0, 10), allDay: true }], tasks: [{ number: 1, title: 'Review proposal', due: '' }] } : undefined; const viewer = viewerFor(message), email = emailFor(message); const viewerStatus = viewer ? { present: true, kind: viewer.kind, textChars: viewer.text.length, blocks: viewer.blocks?.length || 0, rows: viewer.sheet?.rows?.length || 0, tabs: viewer.sheet?.tabs?.length || 0 } : email ? { present: true, kind: 'email', textChars: email.body.length, blocks: 0, rows: 0, tabs: 0 } : { present: false, kind: 'none', textChars: 0, blocks: 0, rows: 0, tabs: 0 }; return route.fulfill({ headers, body: JSON.stringify({ status: 'complete', result: { content: /EMAILS/.test(message)&&mailboxPage ? '1. Second page message — Synthetic sender' : resultFor(message), status: 'completed', ...(/EMAILS/.test(message)?{mailbox:{hasNext:mailboxPage===0,hasPrevious:mailboxPage>0}}:{}), ...(calendar ? { calendar } : {}), ...(viewer ? { viewer } : {}), ...(email ? { email } : {}), viewerStatus } }) }); }
      return route.fulfill({ status: 404, headers, body: JSON.stringify({ error: 'unexpected test relay route' }) });
    });
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'networkidle' });
    await page.evaluate(async ({ workerOrigin }) => new Promise((resolve, reject) => { const open = indexedDB.open('jarvis-google-device-session', 1); open.onupgradeneeded = () => open.result.createObjectStore('sessions', { keyPath: 'workerOrigin' }); open.onerror = () => reject(open.error); open.onsuccess = () => { const tx = open.result.transaction('sessions', 'readwrite'); tx.objectStore('sessions').put({ workerOrigin, deviceId: `hud_${'a'.repeat(32)}`, renewalToken: 'a'.repeat(64), deviceExpiresAt: Date.now() + 86400000 }); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }; }), { workerOrigin: relayOrigin });
    // A physical Display can open Media while IndexedDB restoration is still
    // renewing. The app must await that existing capability, not request a
    // new phone approval.
    delayNextRenewal = true;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'OPEN JARVIS MENU' }).click();
    await page.getByRole('button', { name: /^MEDIA/ }).click();
    for (const appId of ['drive', 'sheets']) {
      const tile = page.locator(`button[data-media-app="${appId}"]`);
      assert.match(await tile.innerText(), /TEMPORARILY UNAVAILABLE/, `${appId} preserves its launcher tile while browsing work is paused`);
    }
    const apps = [
      ['calendar', 'CALENDAR', 'EVENT', 'Planning'], ['gmail', 'GMAIL', 'EMAIL', 'Quarterly update'], ['contacts', 'CONTACTS', 'CONTACT', 'Taylor Example'],
      ['documents', 'DOCS', 'DOCUMENT', 'Project brief'], ['tasks', 'TASKS', 'TASK', 'Review proposal'],
    ];
    for (const [appId, name, item, detail] of apps) {
      await page.locator(`button[data-media-app="${appId}"]`).click();
      const itemButton = name === 'CALENDAR' ? page.getByRole('button', { name: /Event 1: Planning/ }) : page.getByRole('button', { name: new RegExp(`^${item} 1:`) });
      await itemButton.waitFor();
      if(appId==='gmail'){await page.getByRole('button',{name:'NEXT EMAILS',exact:true}).click();await page.getByRole('button',{name:/^EMAIL 1: Second page message/}).waitFor();assert.equal(await page.getByRole('button',{name:'NEXT EMAILS',exact:true}).count(),0);await page.getByRole('button',{name:'PREVIOUS EMAILS',exact:true}).click();await itemButton.waitFor();}
      assert.equal(await page.getByText('NEEDS PHONE APPROVAL').count(), 0, `${name} restores a valid saved phone approval before rendering the app`);
      assert.equal(await page.locator(`input[aria-label="${name} request"]`).count(), 0, `${name} must not render the old request field`);
      assert.equal(await page.getByText('ASK JARVIS').count(), 0, `${name} must not render AI chat`);
      if (name === 'CALENDAR') {
        await page.locator('.calendar-timeline').waitFor();
        assert.equal(await page.getByText('ALL DAY & TASKS').count(), 1, 'Calendar renders the native-style all-day/task rail');
        assert.equal(await page.getByRole('button', { name: /Event 1: Planning/ }).count(), 1, 'Calendar renders a selectable positioned event');
        assert.equal(await page.locator('.calendar-hour').filter({ hasText: '12 AM' }).count(), 1, 'Calendar begins its visible day labels at midnight in 12-hour time');
        assert.equal(await page.getByText('10:00 AM – 11:00 AM').count(), 1, 'Calendar displays event ranges in 12-hour time');
        await page.getByRole('button', { name: /TASK · Review proposal/ }).click();
        const taskReader = page.locator('.google-viewer-task'); await taskReader.waitFor();
        assert.equal(await page.getByText('Review all changes').count(), 1, 'Calendar task selection renders its typed task detail in the active Calendar view');
        assert.equal(await page.evaluate(() => document.activeElement.matches('.google-viewer-task')), true, 'Calendar task details enter the focused content viewer');
        await taskReader.evaluate((node) => { node.scrollTop = 0; }); await taskReader.focus(); await page.keyboard.press('ArrowUp');
        assert.match(await page.evaluate(() => document.activeElement.textContent), /BACK TO MEDIA/, 'Calendar detail leaves its viewer at the upper edge');
        await page.getByRole('button', { name: 'BACK TO TODAY' }).click();
        await page.getByRole('button', { name: /Event 1: Planning/ }).waitFor();
        await page.getByRole('button', { name: 'PREVIOUS DAY' }).focus();
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.evaluate(() => document.activeElement.textContent), 'TODAY', 'Band/D-pad key moves browser focus');
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.evaluate(() => document.activeElement.textContent), 'NEXT DAY');
      } else {
        assert.equal(await page.locator(`.google-native-${appId}`).count(), 1, `${name} renders its own native-style browse container`);
        await itemButton.focus();
        await page.keyboard.press('Enter');
        await page.getByText(detail).first().waitFor();
        const detailSelector = name === 'GMAIL' ? '.google-email-reader' : ['CONTACTS', 'DRIVE', 'DOCS', 'SHEETS', 'TASKS'].includes(name) ? '.google-viewer' : '.google-native-detail';
        const reader = page.locator(detailSelector); assert.equal(await reader.count(), 1, `${name} uses a readable detail container`);
        assert.equal(await page.evaluate(() => document.activeElement.matches('.google-viewer, .google-email-reader')), true, `${name} enters its focused content viewer`);
        if (!['CONTACTS', 'TASKS'].includes(name)) await page.keyboard.press('ArrowDown');
        if (name === 'SHEETS') {
          const grid = page.locator('.google-sheet-grid');
          const bounds = await grid.evaluate((node) => { const rect = node.getBoundingClientRect(); return { top: rect.top, bottom: rect.bottom, height: rect.height }; });
          assert.ok(bounds.height >= 180 && bounds.bottom <= 600, `the selected Sheets grid viewport is fully visible rather than clipped by its parent viewer: ${JSON.stringify(bounds)}`);
          assert.ok(await grid.evaluate((node) => node.scrollTop > 0), 'Band down scrolls actual spreadsheet rows');
          await page.keyboard.press('ArrowRight');
          assert.ok(await grid.evaluate((node) => node.scrollLeft > 0), 'Band right scrolls actual spreadsheet columns');
          await reader.evaluate((node) => { const grid = node.querySelector('.google-sheet-grid'); grid.scrollTop = 0; grid.scrollLeft = 0; });
        } else if (!['CONTACTS', 'TASKS'].includes(name)) assert.ok(await reader.evaluate((node) => node.scrollTop > 0), `Band down scrolls ${name} content directly`);
        if (name !== 'SHEETS') { await reader.evaluate((node) => { node.scrollTop = 0; }); await reader.focus(); await page.keyboard.press('ArrowUp'); assert.match(await page.evaluate(() => document.activeElement.textContent), /BACK TO/, `${name} leaves the viewer at its upper edge so Back remains reachable`); }
        if (name === 'DOCS') assert.equal(await page.getByText('Decision log').count(), 1, 'Docs renders typed document blocks');
        if(name==='DOCS'){await page.getByRole('button',{name:'MORE CONTENT',exact:true}).click();await page.getByText('Native continuation paragraph 51',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'MORE CONTENT',exact:true}).isDisabled(),true);await page.getByRole('button',{name:'PREVIOUS CONTENT',exact:true}).click();await page.getByText('Decision log').waitFor();}
        if (name === 'SHEETS') { assert.equal(await page.locator('.google-sheet-grid').count(), 1, 'Sheets renders a read-only cell grid'); assert.equal(await page.getByText('Forecast').count(), 1, 'Sheets renders worksheet tabs'); assert.ok(await page.getByText('Travel 1').count() >= 1, 'Sheets renders an actual visible cell value'); assert.match(await page.locator('.google-viewer-diagnostic').last().textContent(), /SHEETS · DETAIL · DATA RECEIVED SHEET · VISIBLE YES/, 'Sheets diagnostic identifies only the current rendered app'); }
        if (name === 'SHEETS') { const bottom = page.locator('.google-sheet-grid'); await bottom.evaluate((node) => { node.scrollTop = node.scrollHeight; }); await bottom.focus(); await page.keyboard.press('ArrowDown'); await page.getByText('Row 51').waitFor(); assert.ok(await page.getByText('Value 51').count(), 'Sheets fetches the next bounded row window through the viewer scroll boundary'); assert.equal(await page.getByRole('button', { name: 'NEXT ROWS' }).count(), 0, 'Sheets has no pagination buttons in normal navigation'); }
        if (name === 'TASKS') { assert.equal(await page.getByText('Review all changes').count(), 1, 'Tasks renders the selected task detail text'); assert.match(await page.locator('.google-viewer-diagnostic').last().textContent(), /TASKS · DETAIL · DATA RECEIVED TASK · VISIBLE YES/, 'Tasks diagnostic cannot inherit a Sheet receipt'); }
        if (name === 'GMAIL') { assert.equal(await page.locator('.google-email-header').count(), 1, 'Gmail renders a mobile-style sender header'); assert.equal(await page.locator('.google-email-avatar').count(), 1, 'Gmail renders a sender avatar without a remote request'); assert.equal(await page.locator('.google-email-heading').count(), 1, 'Gmail renders a sanitized semantic heading'); assert.equal(await page.getByText('[Image]').count(), 1, 'Gmail renders a safe image placeholder instead of remote content'); assert.equal(await page.getByText('Owner | Status').count(), 1, 'Gmail renders a bounded table block'); assert.equal(emailReadAttempts,2,'first Gmail transient failure retried exactly once');await page.getByRole('button',{name:'MORE CONTENT',exact:true}).click();await page.getByText('Visible final email page',{exact:true}).waitFor();await page.getByRole('button',{name:'PREVIOUS CONTENT',exact:true}).click();await page.getByText('• Action item',{exact:true}).waitFor(); }
        const backCollection = { GMAIL: 'INBOX', CONTACTS: 'CONTACTS', DRIVE: 'FILES', DOCS: 'DOCUMENTS', SHEETS: 'SPREADSHEETS', TASKS: 'TASKS' }[name];
        await page.getByRole('button', { name: `BACK TO ${backCollection}` }).click();
        await itemButton.waitFor();
      }
      if (name === 'DOCS') assert.equal(await page.locator('.google-document-page').count(), 0, 'Docs returns to its own native list after Back');
      await page.getByRole('button', { name: 'BACK TO MEDIA' }).click();
    }
    // Exercise the actual HUD lock listener, rather than only a lifecycle mock.
    await page.locator('button[data-media-app="documents"]').click();
    await page.getByRole('button', {name:/^DOCUMENT 1:/}).click();
    await page.getByText('Decision log').waitFor();
    const readsBeforeLock=relayRequests.filter(path=>path==='/v1/device/documents/preview').length;
    await page.evaluate(()=>document.dispatchEvent(new Event('jarvis-session-locked')));
    assert.equal(await page.locator('.google-viewer').count(),0,'LOCK removes protected document DOM immediately');
    await page.evaluate(()=>document.dispatchEvent(new Event('jarvis-session-unlocked')));
    await page.getByRole('button', {name:/^DOCUMENT 1:/}).waitFor();
    assert.equal(await page.getByText('Decision log').count(),0,'fresh unlock cannot restore cached previous-session detail');
    await page.getByRole('button', {name:/^DOCUMENT 1:/}).click();
    await page.getByText('Decision log').waitFor();
    assert.ok(relayRequests.filter(path=>path==='/v1/device/documents/preview').length>readsBeforeLock,'a fresh authorized selection is required after LOCK');
    // Drive is intentionally paused at the launcher for this release. Its
    // secure viewer pipeline remains covered by its focused tests, but this
    // end-to-end launch test must not reopen a deferred feature accidentally.
    assert.equal(await page.getByText(/PAIRING ID/).count(), 0, 'the glasses must never render a pairing code');
    assert.equal(emailReadAttempts, 3, 'initial transient retry and one continuation request; Previous uses the bounded page cache');
    assert.ok(relayRequests.includes('/v1/hud/commands'), 'native app viewers must use the device-scoped relay command path');
    assert.ok(relayRequests.includes('/v1/device/documents/preview'), 'Drive, Docs, and Sheets selections use the isolated approved-device document endpoint');
    assert.deepEqual(errors, [], `uncaught browser errors: ${errors.join('; ')}`);
    process.stdout.write(JSON.stringify({ result: 'passed', apps: apps.length }) + '\n');
  } finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
}
main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
