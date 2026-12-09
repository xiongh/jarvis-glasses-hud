(function () {
  'use strict';
  const LIMIT = 8 * 1024 * 1024;
  const clean = (value, limit = 2000) => String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit);
  function safeNode(source) {
    const map = { span: 'span', h1: 'h2', h2: 'h3', h3: 'h3', h4: 'h3', p: 'p', ul: 'ul', ol: 'ol', li: 'li', table: 'table', thead: 'thead', tbody: 'tbody', tr: 'tr', th: 'th', td: 'td', strong: 'strong', b: 'strong', em: 'em', i: 'em', br: 'br' };
    const targetName = map[source.tagName?.toLowerCase()]; if (!targetName) return null;
    const target = document.createElement(targetName);
    for (const child of source.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) target.append(document.createTextNode(clean(child.textContent, 1000000)));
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
    for (const node of parsed.body.childNodes) { const safe = node.nodeType === Node.TEXT_NODE ? document.createElement('p') : safeNode(node); if (node.nodeType === Node.TEXT_NODE) safe.textContent = clean(node.textContent, 1000000); if (safe?.textContent?.trim()) shell.append(safe); }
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
  async function openWorkbook(blob, {signal} = {}) {
    if(!(blob instanceof Blob)||blob.size>LIMIT||!globalThis.XLSX?.read)throw new Error('Workbook reader unavailable or input exceeds its limit.');
    const buffer=await blob.arrayBuffer(),bytes=new Uint8Array(buffer);
    if(bytes[0]===80&&bytes[1]===75){if(!globalThis.JarvisVisualDelivery)throw new Error('Archive policy unavailable.');await globalThis.JarvisVisualDelivery.verifyArchive(buffer,{signal});}
    if(signal?.aborted)throw new Error('Workbook cancelled.');
    let book=globalThis.XLSX.read(buffer,{type:'array',cellFormula:false,cellHTML:false,cellStyles:false,sheetRows:10000,raw:false,WTF:false});
    const names=book.SheetNames.slice(0,20);let cells=0;for(const name of names){cells+=Object.keys(book.Sheets[name]).filter(key=>!key.startsWith('!')).length;if(cells>100000)throw new Error('Workbook cell budget exceeded.');}
    const bounds=index=>{const sheet=book?.Sheets[names[index]];if(!sheet)throw new Error('Worksheet unavailable.');const range=globalThis.XLSX.utils.decode_range(sheet['!ref']||'A1:A1');if(range.e.r>=10000||range.e.c>=16384)throw new Error('Worksheet exceeds the bounded viewer range.');return {sheet,totalRows:range.e.r+1,totalColumns:range.e.c+1};};
    return {tabs:names,window({rowStart=1,columnStart=1,tabIndex=0}={}){if(signal?.aborted||!book)throw new Error('Workbook closed.');const {sheet,totalRows,totalColumns}=bounds(tabIndex);const rows=[];for(let row=rowStart;row<Math.min(rowStart+50,totalRows+1);row++){const values=[];for(let column=columnStart;column<Math.min(columnStart+26,totalColumns+1);column++){const cell=sheet[globalThis.XLSX.utils.encode_cell({r:row-1,c:column-1})];const value=cell?String(cell.w??cell.v??''):'';if(value.length>1000)throw new Error('Cell requires a separate long-content reader.');values.push(value);}rows.push(values);}return {tabs:names,active:tabIndex,rowStart,columnStart,totalRows,totalColumns,rows};},dispose(){book=null;}};
  }
  globalThis.JarvisOfficePreview = Object.freeze({ renderDocx, renderWorkbook, openWorkbook, limit: LIMIT });
}());
