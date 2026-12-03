'use strict';
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { join, normalize, extname } = require('node:path');
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd()] }));
const root = join(__dirname, '..');
const types = { '.js': 'text/javascript', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.html': 'text/html' };

async function main() {
  const server = createServer((request, response) => {
    const safe = normalize((new URL(request.url, 'http://127.0.0.1')).pathname.slice(1)).replace(/^([.][.][\\/])+/, '');
    try { response.setHeader('content-type', types[extname(safe)] || 'application/octet-stream'); response.end(readFileSync(join(root, safe))); }
    catch { response.statusCode = 404; response.end('not found'); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || chromium.executablePath() });
  try {
    const page = await browser.newPage({ viewport: { width: 600, height: 600 } });
    await page.goto(`${base}/test/office-viewer.html`);
    await page.addScriptTag({ url: `${base}/vendor/mammoth-1.13.0/mammoth.browser.min.js` });
    await page.addScriptTag({ url: `${base}/vendor/sheetjs-0.20.3/xlsx.full.min.js` });
    await page.addScriptTag({ url: `${base}/staging-office-viewer.js` });
    const result = await page.evaluate(async (origin) => {
      const blob = await fetch(`${origin}/test/fixtures/single-paragraph.docx`).then((response) => response.blob());
      const mount = document.getElementById('mount');
      const result = await window.JarvisOfficePreview.renderDocx(blob, mount);
      return { result, text: mount.textContent, tags: [...mount.querySelectorAll('*')].map((node) => node.tagName), scripts: mount.querySelectorAll('script').length, images: mount.querySelectorAll('img').length };
    }, base);
    assert.equal(result.result, 'DOCX preview opened');
    assert.match(result.text, /Walking on imported air/);
    assert.equal(result.scripts, 0); assert.equal(result.images, 0);
    assert.ok(result.tags.includes('P'));
    const workbook = await page.evaluate(async () => {
      const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Budget', 'Amount'], ['Travel', 120], ['Supplies', 30]]), 'Budget');
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Forecast'], ['April']]), 'Forecast');
      const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx', compression: true });
      const mount = document.getElementById('mount'); return { result: await window.JarvisOfficePreview.renderWorkbook(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), mount), text: mount.textContent, tabs: mount.querySelector('.google-sheet-tabs')?.textContent || '', cells: mount.querySelectorAll('.google-sheet-cell').length };
    });
    assert.equal(workbook.result, 'workbook preview opened'); assert.match(workbook.text, /Travel/); assert.match(workbook.tabs, /Forecast/); assert.ok(workbook.cells >= 4);
    process.stdout.write(JSON.stringify({ result: 'passed', visibleText: result.text.length }) + '\n');
  } finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
}
main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
