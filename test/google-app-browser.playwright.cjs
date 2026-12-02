'use strict';

// Browser-level regression: Google Apps must render their own read-only
// browsers, not the AI chat/request UI. The fake relay exercises the same
// opaque-handoff and restricted device-read routes used by staging.
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { join, normalize, extname } = require('node:path');
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd()] }));
const root = join(__dirname, '..');
const types = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const stagingConfig = `<script>window.JARVIS_AUTH_CONFIG=Object.freeze({enabled:false,workerUrl:location.origin+'/auth'});window.JARVIS_CONNECTORS_CONFIG=Object.freeze({enabled:true,workerOrigin:location.origin+'/apps'});</script>`;
function resultFor(command) { const value = String(command); if (/SHOW CALENDAR EVENT/.test(value)) return 'Planning\\nToday at 10:00 AM\\nTeam review'; if (/CALENDAR/.test(value)) return '1. Planning — Today at 10:00 AM'; if (/READ EMAIL/.test(value)) return 'Quarterly update\\nFrom: Team\\nRead-only message preview'; if (/EMAILS/.test(value)) return '1. Quarterly update — Team'; if (/SHOW CONTACT/.test(value)) return 'Taylor Example\\ntaylor@example.test'; if (/CONTACT/.test(value)) return '1. Taylor Example — taylor@example.test'; if (/OPEN FILE/.test(value)) return 'Project plan\\nSupported file details'; if (/DRIVE/.test(value)) return '1. Project plan — Drive file\\n2. Missing model — Drive file'; if (/READ DOCUMENT/.test(value)) return 'Project brief\\nReadable document content'; if (/DOC/.test(value)) return '1. Project brief — Google Doc'; if (/READ SHEET/.test(value)) return 'Budget\\nReadable spreadsheet content'; if (/SHEET/.test(value)) return '1. Budget — Google Sheet'; if (/SHOW TASK/.test(value)) return 'Review proposal\\nDue today'; return '1. Review proposal — Due today'; }
function viewerFor(command) { const value = String(command); if (/SHOW CALENDAR EVENT/.test(value)) return { kind: 'calendar-event', title: 'Planning', text: 'START: Today 10:00 AM\\nEND: Today 11:00 AM\\nDETAILS: Team review' }; if (/SHOW CONTACT/.test(value)) return { kind: 'text', title: 'Taylor Example', text: 'taylor@example.test' }; if (/OPEN FILE 1/.test(value)) return { kind: 'document', title: 'Project plan', text: 'Project plan\\nReadable document content\\nDecision log', blocks: [{ kind: 'heading', text: 'Project plan' }, { kind: 'paragraph', text: 'Readable document content' }, { kind: 'list', text: 'Decision log' }, { kind: 'table', text: 'Owner | Status\\nTaylor | Ready' }] }; if (/READ DOCUMENT/.test(value)) return { kind: 'document', title: 'Project brief', text: 'Project brief\\nReadable document content\\nDecision log', blocks: [{ kind: 'heading', text: 'Project brief' }, { kind: 'paragraph', text: 'Readable document content' }, { kind: 'list', text: 'Decision log' }, { kind: 'table', text: 'Owner | Status\\nTaylor | Ready' }] }; if (/READ SHEET/.test(value)) return { kind: 'sheet', title: 'Budget', text: 'Item | Amount\\nTravel | 120', sheet: { tabs: ['Budget', 'Forecast'], activeTab: 'Budget', startRow: 1, rows: [['Item', 'Amount'], ['Travel', '120']] } }; if (/SHOW TASK/.test(value)) return { kind: 'task', title: 'Review proposal', text: 'DUE: Today\\nSTATUS: needsAction\\nNOTES: Review all changes' }; return undefined; }
function emailFor(command) { return /READ EMAIL/.test(String(command)) ? { subject: 'Quarterly update', from: 'Team', to: 'Owner', date: 'Today', body: 'Read-only message preview' } : undefined; }

async function main() {
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (url.pathname === '/auth/v1/connected-apps/handoff') return response.end(JSON.stringify({ handoff: 'a'.repeat(43) }));
    if (url.pathname === '/apps/v1/owner/session/handoff') return response.end(JSON.stringify({ authenticated: true }));
    if (url.pathname === '/apps/v1/device/google/commands') { let raw = ''; request.on('data', (chunk) => { raw += chunk; }); return request.on('end', () => { const message = JSON.parse(raw).message; const calendar = /CALENDAR/.test(message) && !/SHOW CALENDAR EVENT/.test(message) ? { date: new Date().toISOString().slice(0, 10), timeZone: 'UTC', events: [{ number: 1, summary: 'Planning', start: `${new Date().toISOString().slice(0, 10)}T10:00:00Z`, end: `${new Date().toISOString().slice(0, 10)}T11:00:00Z`, allDay: false }, { number: 2, summary: 'All day review', start: new Date().toISOString().slice(0, 10), end: new Date().toISOString().slice(0, 10), allDay: true }], tasks: [{ number: 1, title: 'Review proposal', due: '' }] } : undefined; const viewer = viewerFor(message), email = emailFor(message); const viewerStatus = viewer ? { present: true, kind: viewer.kind, textChars: viewer.text.length, blocks: viewer.blocks?.length || 0, rows: viewer.sheet?.rows?.length || 0, tabs: viewer.sheet?.tabs?.length || 0 } : email ? { present: true, kind: 'email', textChars: email.body.length, blocks: 0, rows: 0, tabs: 0 } : { present: false, kind: 'none', textChars: 0, blocks: 0, rows: 0, tabs: 0 }; response.end(JSON.stringify({ content: resultFor(message), status: 'completed', ...(calendar ? { calendar } : {}), ...(viewer ? { viewer } : {}), ...(email ? { email } : {}), viewerStatus })); }); }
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
    const page = await browser.newPage({ viewport: { width: 600, height: 600 } });
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'OPEN JARVIS MENU' }).click();
    await page.getByRole('button', { name: /^MEDIA/ }).click();
    const apps = [
      ['calendar', 'CALENDAR', 'EVENT', 'Planning'], ['gmail', 'GMAIL', 'EMAIL', 'Quarterly update'], ['contacts', 'CONTACTS', 'CONTACT', 'Taylor Example'],
      ['drive', 'DRIVE', 'FILE', 'Project plan'], ['documents', 'DOCS', 'DOCUMENT', 'Project brief'], ['sheets', 'SHEETS', 'SHEET', 'Budget'], ['tasks', 'TASKS', 'TASK', 'Review proposal'],
    ];
    for (const [appId, name, item, detail] of apps) {
      await page.locator(`button[data-media-app="${appId}"]`).click();
      const itemButton = name === 'CALENDAR' ? page.getByRole('button', { name: /Event 1: Planning/ }) : page.getByRole('button', { name: new RegExp(`^${item} 1:`) });
      await itemButton.waitFor();
      assert.equal(await page.locator(`input[aria-label="${name} request"]`).count(), 0, `${name} must not render the old request field`);
      assert.equal(await page.getByText('ASK JARVIS').count(), 0, `${name} must not render AI chat`);
      if (name === 'CALENDAR') {
        await page.locator('.calendar-timeline').waitFor();
        assert.equal(await page.getByText('ALL DAY & TASKS').count(), 1, 'Calendar renders the native-style all-day/task rail');
        assert.equal(await page.getByRole('button', { name: /Event 1: Planning/ }).count(), 1, 'Calendar renders a selectable positioned event');
        assert.equal(await page.getByText('12 AM').count(), 1, 'Calendar begins its visible day labels at midnight in 12-hour time');
        assert.equal(await page.getByText('10:00 AM – 11:00 AM').count(), 1, 'Calendar displays event ranges in 12-hour time');
        await page.getByRole('button', { name: /TASK · Review proposal/ }).click();
        await page.locator('.google-viewer-task').waitFor();
        assert.equal(await page.getByText('Review all changes').count(), 1, 'Calendar task selection renders its typed task detail in the active Calendar view');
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
        assert.equal(await page.locator(detailSelector).count(), 1, `${name} uses a readable detail container`);
        if (name === 'DOCS') assert.equal(await page.getByText('Decision log').count(), 1, 'Docs renders typed document blocks');
        if (name === 'SHEETS') { assert.equal(await page.locator('.google-sheet-grid').count(), 1, 'Sheets renders a read-only cell grid'); assert.equal(await page.getByText('Forecast').count(), 1, 'Sheets renders worksheet tabs'); }
        const backCollection = { GMAIL: 'INBOX', CONTACTS: 'CONTACTS', DRIVE: 'FILES', DOCS: 'DOCUMENTS', SHEETS: 'SPREADSHEETS', TASKS: 'TASKS' }[name];
        await page.getByRole('button', { name: `BACK TO ${backCollection}` }).click();
        await itemButton.waitFor();
      }
      if (name === 'DOCS') assert.equal(await page.locator('.google-document-page').count(), 0, 'Docs returns to its own native list after Back');
      await page.getByRole('button', { name: 'BACK TO MEDIA' }).click();
    }
    // Use a fresh HUD runtime so this verifies the actual initial Drive
    // collection → selection → detail pipeline rather than a prior request.
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'OPEN JARVIS MENU' }).click();
    await page.getByRole('button', { name: /^MEDIA/ }).click();
    await page.locator('button[data-media-app="drive"]').click();
    await page.getByRole('button', { name: /^FILE 2:/ }).click();
    await page.getByText('CONTENT DID NOT RENDER').waitFor();
    assert.equal(await page.getByText('READ-ONLY · COMPLETE').count(), 0, 'missing viewer data must never be labelled complete');
    assert.equal(await page.getByText(/STAGING VIEWER DIAGNOSTIC · RECEIVED NO VIEWER/).count(), 1, 'the HUD exposes only a content-free diagnostic receipt');
    assert.equal(await page.getByText(/PAIRING ID/).count(), 0, 'the glasses must never render a pairing code');
    assert.deepEqual(errors, [], `uncaught browser errors: ${errors.join('; ')}`);
    process.stdout.write(JSON.stringify({ result: 'passed', apps: apps.length }) + '\n');
  } finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
}
main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
