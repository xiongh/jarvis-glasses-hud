(function () {
  'use strict';
  const LIMIT = 8 * 1024 * 1024;
  const clean = (value, limit = 2000) => String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit);
  function safeNode(source) {
    const map = { h1: 'h2', h2: 'h3', h3: 'h3', h4: 'h3', p: 'p', ul: 'ul', ol: 'ol', li: 'li', table: 'table', thead: 'thead', tbody: 'tbody', tr: 'tr', th: 'th', td: 'td', strong: 'strong', b: 'strong', em: 'em', i: 'em', br: 'br' };
    const targetName = map[source.tagName?.toLowerCase()]; if (!targetName) return null;
    const target = document.createElement(targetName);
    for (const child of source.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) target.append(document.createTextNode(clean(child.textContent, 1000)));
      else if (child.nodeType === Node.ELEMENT_NODE) { const safe = safeNode(child); if (safe) target.append(safe); }
    }
    return target;
  }
  async function renderDocx(blob, mount) {
    if (!(blob instanceof Blob) || blob.size > LIMIT) throw new Error('Document is outside the bounded preview limit.');
    if (!globalThis.mammoth?.convertToHtml) throw new Error('DOCX reader is unavailable.');
    const converted = await globalThis.mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() }, { convertImage: globalThis.mammoth.images.inline(() => Promise.resolve({ src: '' })) });
    const parsed = new DOMParser().parseFromString(converted.value || '', 'text/html');
    const shell = document.createElement('article'); shell.className = 'google-viewer google-viewer-document'; shell.tabIndex = 0; shell.setAttribute('aria-label', 'Read-only DOCX preview');
    for (const node of parsed.body.childNodes) { const safe = node.nodeType === Node.TEXT_NODE ? document.createElement('p') : safeNode(node); if (node.nodeType === Node.TEXT_NODE) safe.textContent = clean(node.textContent, 1000); if (safe?.textContent?.trim()) shell.append(safe); }
    if (!shell.childElementCount) throw new Error('No safe readable DOCX content was found.');
    mount.replaceChildren(shell); shell.focus({ preventScroll: true }); return 'DOCX preview opened';
  }
  async function renderWorkbook(blob, mount) {
    if (!(blob instanceof Blob) || blob.size > LIMIT) throw new Error('Workbook is outside the bounded preview limit.');
    if (!globalThis.XLSX?.read || !globalThis.XLSX?.utils?.sheet_to_json) throw new Error('Workbook reader is unavailable.');
    // No formulas, macros, styles, HTML, or links are interpreted. The parser
    // receives a fixed-size in-memory buffer and renders bounded display text.
    const workbook = globalThis.XLSX.read(await blob.arrayBuffer(), { type: 'array', cellFormula: false, cellHTML: false, cellStyles: false, sheetRows: 200, raw: false, WTF: false });
    const names = Array.isArray(workbook.SheetNames) ? workbook.SheetNames.slice(0, 20) : [];
    if (!names.length) throw new Error('No readable worksheet was found.');
    const shell = document.createElement('article'); shell.className = 'google-viewer google-viewer-sheet'; shell.tabIndex = 0; shell.setAttribute('aria-label', 'Read-only workbook preview');
    const tabs = document.createElement('p'); tabs.className = 'google-sheet-tabs'; tabs.textContent = names.join('  •  '); shell.append(tabs);
    const grid = document.createElement('section'); grid.className = 'google-sheet-grid';
    const rows = globalThis.XLSX.utils.sheet_to_json(workbook.Sheets[names[0]], { header: 1, blankrows: false, defval: '', raw: false }).slice(0, 200).map((row) => Array.isArray(row) ? row.slice(0, 26) : []);
    const width = Math.max(1, ...rows.map((row) => row.length)); const header = document.createElement('div'); header.className = 'google-sheet-row google-sheet-header';
    const blank = document.createElement('span'); blank.className = 'google-sheet-number'; header.append(blank);
    for (let column = 0; column < width; column += 1) { const cell = document.createElement('span'); cell.className = 'google-sheet-cell'; cell.textContent = String.fromCharCode(65 + column); header.append(cell); }
    grid.append(header);
    rows.forEach((row, index) => { const line = document.createElement('div'); line.className = 'google-sheet-row'; const number = document.createElement('span'); number.className = 'google-sheet-number'; number.textContent = String(index + 1); line.append(number); for (let column = 0; column < width; column += 1) { const cell = document.createElement('span'); cell.className = 'google-sheet-cell'; cell.textContent = clean(row[column], 240); line.append(cell); } grid.append(line); });
    if (!rows.length) { const empty = document.createElement('p'); empty.textContent = 'This worksheet is empty.'; shell.append(empty); }
    shell.append(grid); mount.replaceChildren(shell); shell.focus({ preventScroll: true }); return 'workbook preview opened';
  }
  globalThis.JarvisOfficePreview = Object.freeze({ renderDocx, renderWorkbook, limit: LIMIT });
}());
