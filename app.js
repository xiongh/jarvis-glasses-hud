(function exposeJarvisGlassesHud(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.jarvisGlassesHud = api;
}(globalThis, function createJarvisGlassesHud() {
  'use strict';

  const YOUTUBE_API_PREFIX = '/v1/youtube';
  const DEFAULT_YOUTUBE_WORKER_ORIGIN = 'https://jarvis-glasses-youtube.hlao-xiong.workers.dev';
  const RELEASE_MANIFEST_URL = './release-manifest.json';
  const GOOGLE_APP_TERMS = /\b(?:e-?mails?|gmail|inbox|mail|messages?|calendar|meetings?|appointments?|events?|contacts?|phone number|email address|drive|gle|files?|folders?|doc(?:ument)?s?|sheets?|spreadsheets?|tasks?|to-do|todo|reminders?)\b/i;
  const GOOGLE_READ_TERMS = /\b(?:what(?:'s|s| is)?|show|find|search|look up|list|read|open|summari[sz]e|summeri[sz]e|upcoming|latest|newest|unfinished|completed|first|last|next)\b/i;
  const DRIVE_SELECTION_TERMS = /\b(?:doc(?:ument)?|file|item|pdf|sheet|spreadsheet)\s*(?:number\s*)?\d{1,2}\b|\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+(?:doc(?:ument)?|file|item|pdf|sheet|spreadsheet)\b/i;

  // Meta's Web App runtime maps Neural Band gestures to the normal D-pad
  // key set. Capture is intentional: the device browser can target a focused
  // control with a non-bubbling event, which a document bubble listener misses.
  // `code` and legacy numeric values keep this compatible with sparse events
  // from embedded WebViews without widening the accepted input.
  function navigationKey(event) {
    const key = String(event?.key || '');
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Backspace', ' ', 'BrowserBack', 'GoBack', 'Back'].includes(key)) return ['BrowserBack', 'GoBack', 'Back'].includes(key) ? 'Escape' : key;
    const code = String(event?.code || '');
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Backspace', 'Space'].includes(code)) return code === 'Space' ? ' ' : code;
    return ({ 4: 'Escape', 8: 'Backspace', 13: 'Enter', 27: 'Escape', 32: ' ', 166: 'Escape', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' })[Number(event?.keyCode || event?.which)] || '';
  }

  function bindHudKeyboard(target, listener) {
    if (!target?.addEventListener || typeof listener !== 'function') return () => {};
    target.addEventListener('keydown', listener, true);
    return () => target.removeEventListener?.('keydown', listener, true);
  }

  // This is a routing hint only. The Connected Apps Worker performs the
  // authoritative, owner-bound app allowlist and exposes read-only adapters.
  function isGoogleReadRequest(value) {
    const text = String(value || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'").trim();
    return text.length > 0 && text.length <= 1200 && GOOGLE_APP_TERMS.test(text) && (GOOGLE_READ_TERMS.test(text) || DRIVE_SELECTION_TERMS.test(text));
  }
  function googleAppHint(value) {
    const text = String(value || '').toLowerCase();
    if (/\b(?:e-?mails?|gmail|inbox|mail|messages?)\b/.test(text)) return 'gmail';
    if (/\b(?:calendar|meeting|appointment|event)\b/.test(text)) return 'calendar';
    if (/\bcontacts?|phone number|email address\b/.test(text)) return 'contacts';
    if (/\b(?:drive|gle|files?|folders?)\b/.test(text)) return 'drive';
    if (/\b(?:docs?|documents?)\b/.test(text)) return 'documents';
    if (/\b(?:sheets?|spreadsheets?)\b/.test(text)) return 'sheets';
    if (/\b(?:tasks?|to-do|todo|reminder)\b/.test(text)) return 'tasks';
    return '';
  }
  function isGoogleFollowUp(value) {
    const text = String(value || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'").trim();
    return text.length > 0 && text.length <= 300 && /\b(?:it|them|that|those|one|ones|number|email|emails|message|messages|first|second|third|latest|next|last)\b/i.test(text) && /\b(?:what|how|show|find|read|open|about|summari[sz]e|summeri[sz]e|first|second|third|latest|next|last)\b/i.test(text);
  }
  const subjectWords = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((word) => word.length >= 3);
  const nearWord = (left, right) => { if (left === right) return true; if (Math.abs(left.length - right.length) > 1) return false; let a = 0; let b = 0; let edits = 0; while (a < left.length && b < right.length) { if (left[a] === right[b]) { a += 1; b += 1; continue; } if (++edits > 1) return false; if (left.length > right.length) a += 1; else if (right.length > left.length) b += 1; else { a += 1; b += 1; } } return true; };
  function matchesRecentGmailSubject(value, subjects) {
    const phrase = String(value || '').trim().toLowerCase(); const words = subjectWords(phrase);
    if (!phrase || phrase.length > 240 || !words.length || !Array.isArray(subjects)) return false;
    return subjects.some((subject) => { const normalizedSubject = String(subject || '').toLowerCase(); const candidates = subjectWords(subject); const matches = words.filter((word) => normalizedSubject.includes(word) || word.length >= 5 && candidates.some((candidate) => nearWord(word, candidate))).length; return normalizedSubject.includes(phrase) || matches >= (words.length > 2 ? 2 : 1); });
  }
  // Status questions must not be answered by the model.  The authenticated
  // Connected Apps status endpoint is the only source of truth for whether an
  // owner-bound Google grant exists and which app adapters remain enabled.
  function isGoogleStatusRequest(value) {
    const text = String(value || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'").trim();
    return text.length > 0 && text.length <= 500
      && /\b(?:connected|connection|access|available|authorized|authorization|applications?|apps?)\b|\bcan\s+you\s+(?:see|access)\s+(?:my\s+)?/i.test(text)
      && /\b(?:google|gmail|drive|calendar|contacts?|docs?|documents?|sheets?|tasks?)\b/i.test(text);
  }
  function isGoogleRetryRequest(value) {
    const text = String(value || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'").trim();
    return /^(?:please\s+)?(?:try\s+again|retry(?:\s+(?:that|it))?)\.?$/i.test(text);
  }
  function usableGoogleRetry(operation, stamp = Date.now()) {
    return Boolean(operation && typeof operation.message === 'string' && operation.message.length > 0 && operation.message.length <= 1200
      && ['gmail', 'calendar', 'contacts', 'drive', 'documents', 'sheets', 'tasks'].includes(operation.app)
      && Number.isFinite(operation.createdAt) && stamp - operation.createdAt >= 0 && stamp - operation.createdAt <= 5 * 60 * 1000);
  }
  function isGoogleStatusFollowUp(value) {
    const text = String(value || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'").trim();
    return text.length > 0 && text.length <= 160 && /\b(?:how|what|and)\s+(?:about\s+)?now\b|\bnow\?$/i.test(text);
  }
  function googleStatusReply(grant, requestedApp = '') {
    const appLabels = { gmail: 'Gmail', calendar: 'Google Calendar', contacts: 'Google Contacts', drive: 'Google Drive', documents: 'Google Docs', sheets: 'Google Sheets', tasks: 'Google Tasks' };
    const grantApps = { gmail: 'gmail', calendar: 'google-calendar', contacts: 'google-contacts', drive: 'google-drive', documents: 'google-docs', sheets: 'google-sheets', tasks: 'google-tasks' };
    const app = requestedApp && appLabels[requestedApp] ? requestedApp : '';
    const label = appLabels[app] || 'Google Apps';
    const enabled = new Set(Array.isArray(grant?.apps) ? grant.apps : []);
    const disabled = new Set(Array.isArray(grant?.disabledApps) ? grant.disabledApps : []);
    const state = String(grant?.authorizationState || (grant?.reconnectRequired ? 'revoked' : grant?.connected ? 'connected' : 'disconnected'));
    if (state === 'revoked') return 'Google Apps authorization was revoked and must be reconnected by the owner. No Google read was sent.';
    if (state === 'disconnected' || !grant?.connected) return 'Google Apps is not connected for this owner session. No Google read was sent.';
    if (app && !enabled.has(grantApps[app])) return `${label} is not authorized for this owner session. No Google read was sent.`;
    if (app && disabled.has(grantApps[app])) return `${label} is authorized but currently disabled. Enable it in CONNECT APPS before making a read-only request.`;
    if (state === 'expired') return app ? `${label} authorization is present, but its temporary provider access has expired. JARVIS will securely renew it only when you make an allowed read-only request.` : 'Google Apps authorization is present, but its temporary provider access has expired. JARVIS will securely renew it only when you make an allowed read-only request.';
    if (app) return `${label} is authorized and enabled for read-only JARVIS requests. This confirms authorization, not current Gmail/Google API availability. No Google read was sent.`;
    return `Google Apps authorization is active for ${enabled.size} approved read-only app${enabled.size === 1 ? '' : 's'}. No Google read was sent.`;
  }
  // These labels intentionally contain no provider text, account data, IDs,
  // tokens, or URLs. They let the glasses distinguish a device approval
  // problem from the sanctioned Worker result for a real empty calendar.
  function googleAppOutcomeLabel(title, outcome) {
    const status = String(outcome?.status || 'completed');
    if (status === 'empty') return title === 'CALENDAR' ? 'CALENDAR · NO EVENTS FOR THIS DAY' : `${title} · NO MATCHING RESULTS`;
    if (status === 'reconnect_required') return `${title} NEEDS GOOGLE RECONNECT · OPEN CONNECTIONS ON PHONE`;
    if (status === 'not_authorized') return `${title} WAS NOT APPROVED FOR THIS DEVICE`;
    if (status === 'scope_denied' || status === 'permission_denied') return `${title} GOOGLE PERMISSION NEEDS RECONNECT · OPEN CONNECTIONS ON PHONE`;
    if (status === 'api_unavailable') return `${title} GOOGLE SERVICE IS UNAVAILABLE · RETRY LATER`;
    if (status === 'temporary_error') return `${title} TEMPORARILY UNAVAILABLE · RETRY`;
    if (status === 'unsupported') return `${title} FORMAT IS NOT SUPPORTED FOR READ-ONLY VIEWING`;
    if (status === 'unavailable') return `${title} REQUESTED CONTENT IS UNAVAILABLE`;
    if (status === 'invalid_request') return `${title} REQUEST COULD NOT BE READ`;
    if (status === 'needs_selection') return `${title} SELECT AN ITEM TO OPEN IT`;
    if (status === 'app_disabled') return `${title} ACCESS UNAVAILABLE · REVIEW PHONE SETTINGS`;
    return `${title} · READ-ONLY · COMPLETE`;
  }
  function googleAppFailureLabel(title, error) {
    if (error?.status === 401) return `${title} PHONE APPROVAL EXPIRED OR REVOKED · APPROVE AGAIN ON PHONE`;
    if (error?.status === 403) return `${title} REQUEST DENIED BY STAGING POLICY · RELOAD THEN RETRY`;
    if (error?.status === 429) return `${title} REQUEST LIMIT REACHED · WAIT THEN RETRY`;
    if (error?.status === 503) return `${title} GOOGLE READ SERVICE TEMPORARILY UNAVAILABLE · RETRY`;
    if (error?.category === 'network-timeout') return `${title} NETWORK TIMED OUT · RETRY`;
    if (error?.category === 'network-unreachable') return `${title} NETWORK UNAVAILABLE · CHECK CONNECTION THEN RETRY`;
    if (error?.category === 'network-or-cors') return `${title} AUTHORIZATION RELAY COULD NOT BE REACHED · CHECK STAGING DIAGNOSTICS`;
    return `${title} COULD NOT BE READ · RETRY`;
  }
  function safeCalendarModel(value) {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value.date || '') || typeof value.timeZone !== 'string' || value.timeZone.length > 64) return null;
    const validEvent = (event) => Number.isInteger(event?.number) && event.number >= 1 && event.number <= 10 && typeof event.summary === 'string' && event.summary.length <= 180 && typeof event.start === 'string' && event.start.length <= 80 && typeof event.end === 'string' && event.end.length <= 80 && typeof event.allDay === 'boolean';
    const validTask = (task) => Number.isInteger(task?.number) && task.number >= 1 && task.number <= 5 && typeof task?.title === 'string' && task.title.length <= 180 && typeof task.due === 'string' && task.due.length <= 80;
    return { date: value.date, timeZone: value.timeZone, events: (Array.isArray(value.events) ? value.events : []).filter(validEvent).slice(0, 10).map((event) => ({ number: event.number, summary: event.summary, start: event.start, end: event.end, allDay: event.allDay })), tasks: (Array.isArray(value.tasks) ? value.tasks : []).filter(validTask).slice(0, 5).map((task) => ({ number: task.number, title: task.title, due: task.due })) };
  }
  function calendarMinutes(value, date, timeZone, end = false) {
    if (!value) return end ? 1440 : 0;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value <= date ? (end ? 1440 : 0) : (end ? 1440 : 0);
    const instant = new Date(value); if (Number.isNaN(instant.getTime())) return end ? 1440 : 0;
    try { const pieces = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value])); return `${pieces.year}-${pieces.month}-${pieces.day}` === date ? Number(pieces.hour) * 60 + Number(pieces.minute) : (end ? 1440 : 0); } catch { return instant.getHours() * 60 + instant.getMinutes(); }
  }
  // Presentation only: retain the original ISO instants for layout and relay
  // commands, but consistently show a compact 12-hour clock to the wearer.
  function calendarDisplayTime(value, timeZone) {
    const instant = new Date(value);
    if (Number.isNaN(instant.getTime())) return '';
    try { return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true }).format(instant); } catch { return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).format(instant); }
  }
  function calendarDisplayRange(start, end, timeZone) {
    const startText = calendarDisplayTime(start, timeZone), endText = calendarDisplayTime(end, timeZone);
    return startText && endText ? `${startText} – ${endText}` : startText || endText;
  }
  function calendarHourLabel(hour) {
    const normalized = ((Number(hour) % 24) + 24) % 24;
    return `${normalized % 12 || 12} ${normalized < 12 ? 'AM' : 'PM'}`;
  }
  // The device relay returns only bounded text for non-calendar Google Apps.
  // Turn its numbered, server-sanitized listing into presentational rows; this
  // never creates a client-side query or retains provider identifiers.
  function googleListRows(content, limit = 10) {
    return String(content || '').split(/\r?\n/).map((line) => line.match(/^\s*(\d{1,2})\.\s+(.{1,420})\s*$/)).filter(Boolean).slice(0, limit).map((match) => {
      const number = Number(match[1]); const pieces = match[2].split(/\s+[—–-]\s+/, 2);
      return number >= 1 && number <= limit ? { number, title: pieces[0].trim().slice(0, 220), meta: (pieces[1] || '').trim().slice(0, 180) } : null;
    }).filter(Boolean);
  }
  const googleAppNativeLabel = (id) => ({ gmail: 'PRIMARY INBOX', contacts: 'ALL CONTACTS', drive: 'MY DRIVE', documents: 'RECENT DOCUMENTS', sheets: 'RECENT SPREADSHEETS', tasks: 'MY TASKS' }[id] || 'READ-ONLY RESULTS');
  const googleRowKind = (appId, title) => appId === 'drive' && /^\[FOLDER\]\s*/i.test(title) ? 'folder' : appId === 'gmail' ? 'mail' : appId === 'contacts' ? 'contact' : appId === 'documents' ? 'document' : appId === 'sheets' ? 'sheet' : appId === 'tasks' ? 'task' : 'file';
  const googleRowTitle = (title) => String(title || '').replace(/^\[FOLDER\]\s*/i, '').trim();
  function googleSheetGrid(content, limit = 12) {
    return String(content || '').split(/\r?\n/).filter(Boolean).slice(0, limit).map((line) => line.split('|').map((cell) => cell.trim().slice(0, 120)).slice(0, 8)).filter((row) => row.length > 0);
  }
  function safePdfEntries(values) {
    return Array.isArray(values)?values.slice(0,4).filter(pdf=>typeof pdf?.title==='string'&&(pdf.available===false||pdf.available===true&&/^[A-Za-z0-9_-]{43}$/.test(pdf.ref||''))).map(pdf=>({title:pdf.title.trim().slice(0,100)||'PDF attachment',available:pdf.available,...(pdf.available?{ref:pdf.ref}:{})})):[];
  }
  function safeGoogleViewer(value) {
    if (!value || !['calendar-event', 'task', 'document', 'sheet', 'pdf', 'text', 'table'].includes(value.kind) || typeof value.title !== 'string' || typeof value.text !== 'string') return null;
    const viewer = { kind: value.kind, title: value.title.slice(0, 180), text: value.text.slice(0, 6000) };
    if(value.kind==='document'&&Array.isArray(value.pdfs))viewer.pdfs=safePdfEntries(value.pdfs);
    if(value.document&&Number.isInteger(value.document.startBlock)&&Number.isInteger(value.document.totalBlocks)&&value.document.totalBlocks<=10000&&typeof value.document.complete==='boolean')viewer.document={startBlock:value.document.startBlock,totalBlocks:value.document.totalBlocks,nextBlock:Number.isInteger(value.document.nextBlock)?value.document.nextBlock:null,complete:value.document.complete};
    if (Array.isArray(value.blocks)) viewer.blocks = value.blocks.filter((block) => block && ['heading', 'paragraph', 'list', 'table'].includes(block.kind) && typeof block.text === 'string').slice(0, 60).map((block) => ({ kind: block.kind, text: block.text.slice(0, 1000) }));
    if (value.sheet && Array.isArray(value.sheet.tabs) && Array.isArray(value.sheet.rows)) viewer.sheet = { tabs: value.sheet.tabs.filter((tab) => typeof tab === 'string').slice(0, 20), activeTab: typeof value.sheet.activeTab === 'string' ? value.sheet.activeTab.slice(0, 120) : '', tabIndex: Number.isInteger(value.sheet.tabIndex) ? Math.max(0, Math.min(19, value.sheet.tabIndex)) : 0, startRow: Number.isInteger(value.sheet.startRow) ? value.sheet.startRow : 1, columnStart: Number.isInteger(value.sheet.columnStart) ? Math.max(1, Math.min(16384, value.sheet.columnStart)) : 1, ...(Number.isInteger(value.sheet.totalRows)?{totalRows:Math.max(0,Math.min(1000000,value.sheet.totalRows))}:{}), ...(Number.isInteger(value.sheet.totalColumns)?{totalColumns:Math.max(0,Math.min(16384,value.sheet.totalColumns))}:{}), rows: value.sheet.rows.filter(Array.isArray).slice(0, 50).map((row) => row.filter((cell) => typeof cell === 'string').slice(0, 26).map((cell) => cell.slice(0, 240))) };
    return viewer;
  }
  function safeGoogleEmail(value) {
    if (!value || typeof value !== 'object' || typeof value.subject !== 'string' || typeof value.from !== 'string' || typeof value.to !== 'string' || typeof value.date !== 'string' || typeof value.body !== 'string') return null;
    const email = { subject: value.subject.slice(0, 180), from: value.from.slice(0, 180), to: value.to.slice(0, 360), date: value.date.slice(0, 180), body: value.body.slice(0, 6000) };
    if (Array.isArray(value.blocks)) email.blocks = value.blocks.filter((block) => block && ['heading', 'paragraph', 'list', 'table', 'image'].includes(block.kind) && typeof block.text === 'string').slice(0, 60).map((block) => ({ kind: block.kind, text: block.text.slice(0, 1000) }));
    if (typeof value.html === 'string') email.html = value.html.slice(0, 60000);
    if (Array.isArray(value.images)) {
      const images = [];
      for (const image of value.images.slice(0, 2)) {
        if (!/^mail-image-[12]$/.test(image?.key) || images.some(entry => entry.key === image.key) ||
            !['image/png','image/jpeg'].includes(image.mime) || typeof image.data !== 'string' ||
            image.data.length > 65536 || !/^[A-Za-z0-9_-]+={0,2}$/.test(image.data) ||
            typeof image.attachment !== 'boolean') continue;
        images.push({key:image.key,mime:image.mime,data:image.data,attachment:image.attachment});
      }
      if (images.length) email.images = images;
    }
    if (value.blockedAttachment === true) email.blockedAttachment = true;
    if (Array.isArray(value.pdfs)) email.pdfs = safePdfEntries(value.pdfs);
    if(value.pagination && Number.isInteger(value.pagination.startBlock) && Number.isInteger(value.pagination.totalBlocks) && value.pagination.totalBlocks<=1000 && value.pagination.startBlock>=0 && value.pagination.startBlock<value.pagination.totalBlocks && (value.pagination.nextBlock===null || Number.isInteger(value.pagination.nextBlock)&&value.pagination.nextBlock>value.pagination.startBlock&&value.pagination.nextBlock<value.pagination.totalBlocks)) email.pagination={...value.pagination};
    return email;
  }
  function renderSafeEmailHtml(value) {
    const template = document.createElement('template'); template.innerHTML = String(value || '');
    const allowed = new Set(['DIV','SPAN','P','BR','H1','H2','H3','H4','H5','H6','STRONG','B','EM','I','U','UL','OL','LI','TABLE','THEAD','TBODY','TR','TD','TH','A','BLOCKQUOTE']);
    for (const node of [...template.content.querySelectorAll('*')]) {
      if (!allowed.has(node.tagName)) { node.replaceWith(...node.childNodes); continue; }
      for (const attribute of [...node.attributes]) {
        if (attribute.name !== 'style' && attribute.name !== 'class') node.removeAttribute(attribute.name);
        if (attribute.name === 'class' && attribute.value !== 'jarvis-email-image') node.removeAttribute('class');
        if (attribute.name === 'style' && (/url\s*\(|expression\s*\(|@import|position\s*:/i.test(attribute.value) || attribute.value.length > 800)) node.removeAttribute('style');
      }
      if (node.tagName === 'A') { node.removeAttribute('href'); node.setAttribute('role', 'text'); }
    }
    return template.content;
  }
  function safeViewerStatus(value) {
    if (!value || typeof value !== 'object' || typeof value.present !== 'boolean' || !['none', 'email', 'calendar-event', 'task', 'document', 'sheet', 'pdf', 'text', 'table'].includes(value.kind)) return null;
    const count = (key, max) => Number.isInteger(value[key]) && value[key] >= 0 && value[key] <= max ? value[key] : 0;
    return { present: value.present, kind: value.kind, textChars: count('textChars', 6000), blocks: count('blocks', 60), rows: count('rows', 100), tabs: count('tabs', 20) };
  }
  function googleDocumentBlocks(content, limit = 18) {
    const text = String(content || '').replace(/\r/g, '').trim(); if (!text) return [];
    const lines = text.split(/\n{1,2}/).flatMap((line) => line.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || []).map((line) => line.trim()).filter(Boolean);
    return lines.slice(0, limit).map((line, index) => ({ text: line.slice(0, 420), heading: index === 0 && line.length <= 100 }));
  }
  function calendarLayout(model) {
    const timed = model.events.filter((event) => !event.allDay).map((event) => ({ ...event, startMinute: calendarMinutes(event.start, model.date, model.timeZone), endMinute: Math.max(calendarMinutes(event.end, model.date, model.timeZone, true), calendarMinutes(event.start, model.date, model.timeZone) + 20) })).filter((event) => event.startMinute < 1440 && event.endMinute > 0).sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);
    const active = []; for (const event of timed) { for (let i = active.length - 1; i >= 0; i -= 1) if (active[i].endMinute <= event.startMinute) active.splice(i, 1); const used = new Set(active.map((item) => item.column)); event.column = [...Array(4).keys()].find((column) => !used.has(column)) ?? 3; active.push(event); event.columns = Math.max(1, active.length); for (const item of active) item.columns = Math.max(item.columns || 1, event.columns); }
    return { allDay: model.events.filter((event) => event.allDay), timed };
  }
  function isConversationRecapRequest(value) {
    const text = String(value || '').normalize('NFKC').toLowerCase();
    return /\b(?:summari[sz](?:e|es)|summeri[sz](?:e|es)|recap)\b/.test(text) && /\b(?:we|conversation|chat|talked|discussed|just)\b/.test(text);
  }
  function isConversationTimelineFollowUp(value) {
    const text = String(value || '').normalize('NFKC').toLowerCase();
    return /\b(?:before|after)\b/.test(text) && /\b(?:about|aobut|that|it)\b/.test(text);
  }
  function createConversationMemory() {
    let entries = [];
    const short = (value, limit) => String(value || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit);
    const add = (entry) => { entries.push(entry); if (entries.length > 12) entries = entries.slice(-12); };
    const appName = (app) => ({ gmail: 'Gmail', calendar: 'Calendar', contacts: 'Contacts', drive: 'Google Drive', documents: 'Google Docs', sheets: 'Google Sheets', tasks: 'Google Tasks' }[app] || 'Google Apps');
    return Object.freeze({
      clear: () => { entries = []; },
      get size() { return entries.length; },
      recordChat: (user, assistant, model) => add({ kind: 'chat', user: short(user, 260), assistant: short(assistant, 320), model: model === 'granite' ? 'Granite' : 'GLM' }),
      recordGoogle: (app, status) => add({ kind: 'google', app: appName(app), status: ['completed', 'empty', 'selected', 'analyzing'].includes(status) ? status : 'requested' }),
      safeModelContext: () => entries.filter((entry) => entry.kind === 'google').slice(-2).map((entry) => ({ role: 'assistant', content: `[Session note: a read-only ${entry.app} request ${entry.status}. Private Google results are not included in AI context.]` })),
      recap: () => entries.length ? `Session recap for this unlocked session:\n${entries.map((entry, index) => entry.kind === 'chat' ? `${index + 1}. You asked: “${entry.user}” JARVIS (${entry.model}) replied: “${entry.assistant}”` : `${index + 1}. You made a read-only ${entry.app} request (${entry.status}). Its private result details are not included in AI memory.`).join('\n')}` : 'There are no earlier messages in this unlocked session to recap.',
    });
  }
  // The transport accepts `{ role, text }`; memory's provider-safe notes use
  // `content` so they cannot be accidentally rendered as ordinary chat.  Make
  // that boundary explicit here and retain only the newest valid context that
  // fits the relay's fixed limits.
  function boundedModelHistory(items) {
    const source = Array.isArray(items) ? items.slice(-12) : [];
    const accepted = []; let size = 0;
    for (let index = source.length - 1; index >= 0 && accepted.length < 6; index -= 1) {
      const item = source[index] || {};
      if (!['user', 'assistant'].includes(item.role)) continue;
      const text = String(item.text ?? item.content ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 800);
      if (!text || size + text.length > 3600) continue;
      accepted.push({ role: item.role, text }); size += text.length;
    }
    return accepted.reverse();
  }
  function createVisibleTranscript(limit = 120) {
    const boundedLimit = Number.isInteger(limit) && limit >= 12 && limit <= 240 ? limit : 120;
    const streams = { glm: [], granite: [] };
    return Object.freeze({
      append(model, ...entries) {
        const stream = streams[model] || streams.glm;
        for (const entry of entries) if (entry && ['user', 'assistant'].includes(entry.role) && typeof entry.text === 'string') stream.push({ role: entry.role, text: entry.text, kind: entry.kind || '' });
        if (stream.length > boundedLimit) stream.splice(0, stream.length - boundedLimit);
      },
      entries: (model) => [...(streams[model] || streams.glm)],
      clear: () => { streams.glm = []; streams.granite = []; },
    });
  }

  function normalizeBackendOrigin(value) {
    try {
      const parsed = new URL(String(value || '').trim());
      const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
      const ipLiteral = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':');
      const privateSuffix = host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.home.arpa') || host.endsWith('.ts.net');
      if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || parsed.hash || parsed.username || parsed.password || privateSuffix || ipLiteral) return '';
      return parsed.origin;
    } catch { return ''; }
  }

  function createRequestGate({ AbortControllerImpl = globalThis.AbortController } = {}) {
    let generation = 0;
    let activeKey = '';
    let controller = null;
    return {
      begin(key) {
        const requestKey = String(key || '');
        if (controller && !controller.signal.aborted && requestKey === activeKey) return null;
        controller?.abort();
        const id = ++generation;
        controller = new AbortControllerImpl();
        activeKey = requestKey;
        return { id, signal: controller.signal, isCurrent: () => id === generation, finish: () => { if (id === generation) { controller = null; activeKey = ''; } } };
      },
      cancel() { controller?.abort(); controller = null; activeKey = ''; generation += 1; },
    };
  }

  function createYouTubeClient({ fetchImpl = globalThis.fetch, backendOrigin = DEFAULT_YOUTUBE_WORKER_ORIGIN, now = Date.now, storage: storageOverride } = {}) {
    let base = normalizeBackendOrigin(backendOrigin) || DEFAULT_YOUTUBE_WORKER_ORIGIN;
    let deviceCredential = '';
    let expiresAt = 0;
    let deviceId = '';
    let pairing = null;
    let persistentSession = false;
    let storage = storageOverride || null;
    if (!storage) { try { storage = globalThis.localStorage || null; } catch {} }
    const sessionKey = () => `jarvis.youtube.device-session:${base}`;
    const readSavedSession = () => {
      if (!storage || !base) return null;
      try {
        const saved = JSON.parse(storage.getItem(sessionKey()) || 'null');
        if (!saved || typeof saved.credential !== 'string' || !/^[A-Za-z0-9_-]{40,128}$/.test(saved.credential)
          || typeof saved.device !== 'string' || !/^dev_[A-Za-z0-9_-]{24,64}$/.test(saved.device)
          || !Number.isFinite(Number(saved.expiresAt))) return null;
        return { token: saved.credential, id: saved.device, expiresAt: Number(saved.expiresAt) };
      } catch { return null; }
    };
    const persistSession = () => {
      if (!storage || !deviceCredential || !deviceId || !expiresAt) { persistentSession = false; return false; }
      // This is only the 30-day, account-bound HUD device bearer; Google OAuth
      // access and refresh tokens remain encrypted in Worker D1 storage.
      try { storage.setItem(sessionKey(), JSON.stringify({ credential: deviceCredential, device: deviceId, expiresAt })); persistentSession = true; return true; }
      catch { persistentSession = false; return false; }
    };
    const savedSession = readSavedSession();
    if (savedSession && savedSession.expiresAt > now()) { deviceCredential = savedSession.token; deviceId = savedSession.id; expiresAt = savedSession.expiresAt; persistentSession = true; }
    const clear = () => {
      deviceCredential = ''; expiresAt = 0; deviceId = ''; pairing = null; persistentSession = false;
      try { storage?.removeItem(sessionKey()); } catch {}
    };
    const setBackendOrigin = (value) => {
      const normalized = normalizeBackendOrigin(value);
      if (normalized !== base) clear();
      base = normalized;
      return base;
    };
    const request = async (path, { method = 'GET', body, anonymous = false, signal } = {}) => {
      if (!base) throw new Error('Set the HTTPS JARVIS YouTube Worker origin first.');
      if (!anonymous && (!deviceCredential || expiresAt <= now())) { clear(); const error = new Error('Glasses session expired or was revoked. Pair again from the phone connection page.'); error.status = 401; error.code = 'DEVICE_SESSION_EXPIRED'; throw error; }
      const response = await fetchImpl(`${base}${path}`, { method, mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(!anonymous ? { Authorization: `Bearer ${deviceCredential}` } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), ...(signal ? { signal } : {}) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        let code = typeof data.code === 'string' ? data.code : '';
        if (['DEVICE_SESSION_REQUIRED', 'DEVICE_SESSION_INVALID', 'DEVICE_SESSION_EXPIRED'].includes(code)) {
          const saved = readSavedSession();
          if (saved && saved.token !== deviceCredential && saved.expiresAt > now()) {
            deviceCredential = saved.token; deviceId = saved.id; expiresAt = saved.expiresAt; persistentSession = true; code = 'DEVICE_SESSION_ROTATED';
          } else clear();
        }
        const error = new Error(data.error || `JARVIS YouTube request failed (${response.status}).`); error.status = response.status; error.code = code; throw error;
      }
      return data;
    };
    const probe = async () => {
      if (!base) throw new Error('Set the HTTPS JARVIS YouTube Worker origin first.');
      let response; const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 8_000);
      try { response = await fetchImpl(`${base}/health`, { method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' }, signal: controller.signal }); }
      catch { throw new Error('Could not reach the secure YouTube service. Check its HTTPS URL, certificate, DNS, and browser network access.'); }
      finally { clearTimeout(timer); }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `YouTube Worker check failed (${response.status}).`);
      if (data.ready !== true) throw new Error('The YouTube service is reachable but is not fully configured yet.');
      return { reachable: true };
    };
    return {
      setBackendOrigin,
      get backendOrigin() { return base; },
      paired: () => Boolean(deviceCredential && expiresAt > now()),
      hasSession: () => Boolean(deviceCredential && expiresAt > now()),
      get persistentSession() { return persistentSession; },
      clear,
      restore: async () => {
        if (!deviceCredential || expiresAt <= now()) { clear(); return { paired: false, verified: true, needsReauth: false }; }
        const previousDeviceId = deviceId;
        try {
          let value;
          for (let attempt = 0; attempt < 2; attempt++) {
            try { value = await request('/v1/device/session', { method: 'POST', body: {} }); break; }
            catch (error) { if (error.code === 'DEVICE_SESSION_ROTATED' && attempt === 0) continue; throw error; }
          }
          if (value.deviceId !== previousDeviceId || typeof value.accessToken !== 'string' || !/^[A-Za-z0-9_-]{40,128}$/.test(value.accessToken)
            || !Number.isFinite(Number(value.expiresAt)) || Number(value.expiresAt) <= now() || Number(value.expiresAt) > expiresAt) {
            clear(); return { paired: false, verified: true, needsReauth: false };
          }
          deviceCredential = value.accessToken; expiresAt = Number(value.expiresAt); persistSession();
          return { paired: true, verified: true, needsReauth: value.needsReauth === true, persistent: persistentSession };
        } catch (error) {
          if (!deviceCredential) return { paired: false, verified: true, needsReauth: false, error };
          return { paired: true, verified: false, needsReauth: false, error };
        }
      },
      probe,
      startPairing: async () => { const value = await request('/v1/pairings', { method: 'POST', body: {}, anonymous: true }); let connectUrl; try { connectUrl = new URL(value.connectUrl); } catch {} if (typeof value.pairingId !== 'string' || typeof value.pollSecret !== 'string' || !/^\d{8}$/.test(value.userCode || '') || !connectUrl || connectUrl.protocol !== 'https:' || connectUrl.origin !== base || connectUrl.pathname !== '/connect' || connectUrl.search || connectUrl.hash !== `#pair=${value.userCode}`) throw new Error('The YouTube service returned an invalid pairing request.'); pairing = value; return { userCode: value.userCode, expiresAt: value.expiresAt, connectUrl: connectUrl.href }; },
      checkPairing: async () => { if (!pairing) throw new Error('Start a new pairing request on the glasses first.'); const value = await request('/v1/pairings/poll', { method: 'POST', body: { pairingId: pairing.pairingId, pollSecret: pairing.pollSecret }, anonymous: true }); if (value.status === 'pending') return { paired: false }; if (value.status !== 'paired' || typeof value.accessToken !== 'string' || !/^[A-Za-z0-9_-]{40,128}$/.test(value.accessToken) || typeof value.deviceId !== 'string' || !/^dev_[A-Za-z0-9_-]{24,64}$/.test(value.deviceId) || !Number.isFinite(Number(value.expiresAt)) || Number(value.expiresAt) <= now()) throw new Error('The YouTube service returned an invalid device session.'); deviceCredential = value.accessToken; deviceId = value.deviceId; expiresAt = Number(value.expiresAt); pairing = null; persistSession(); return { paired: true, expiresAt, persistent: persistentSession }; },
      home: (pageToken = '', signal) => request(`${YOUTUBE_API_PREFIX}/home${pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : ''}`, { signal }),
      search: (query, pageToken = '', signal) => request(`${YOUTUBE_API_PREFIX}/search?q=${encodeURIComponent(query)}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`, { signal }),
      account: (signal) => request(`${YOUTUBE_API_PREFIX}/account`, { signal }),
      subscriptions: (pageToken = '', signal) => request(`${YOUTUBE_API_PREFIX}/subscriptions${pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : ''}`, { signal }),
      subscriptionVideos: (channelId, signal) => request(`${YOUTUBE_API_PREFIX}/subscriptions/videos?channelId=${encodeURIComponent(channelId)}`, { signal }),
      history: (signal) => request(`${YOUTUBE_API_PREFIX}/history`, { signal }),
      record: (item) => request(`${YOUTUBE_API_PREFIX}/history`, { method: 'POST', body: item }),
      recordSearch: async () => null,
      favorites: (signal) => request(`${YOUTUBE_API_PREFIX}/favorites`, { signal }),
      saveFavorite: (item) => request(`${YOUTUBE_API_PREFIX}/favorites`, { method: 'POST', body: item }),
      removeFavorite: (id) => request(`${YOUTUBE_API_PREFIX}/favorites?videoId=${encodeURIComponent(id)}`, { method: 'DELETE' }),
    };
  }

// Exact whole-utterance intents. Never dispatch arbitrary text as an action.
const commands=[
 ['stop','stop listening',/stop listening|end (?:the )?conversation|microphone off/],
 ['lock','lock JARVIS',/lock(?: jarvis| the glasses)?/],
 ['emergency','emergency stop',/emergency stop|stop everything/],
 ['cancel','cancel',/cancel(?: that)?|stop|never mind|interrupt|be quiet/],
 ['pause','pause',/pause(?: conversation| listening)?/],
 ['resume','resume',/resume(?: conversation| listening)?/],
 ['repeat','repeat that',/repeat(?: that)?|say that again|explain (?:that|it) again/],
 ['menu','main menu',/(?:go to |open |show )?(?:the )?(?:main menu|home|jarvis menu)/],
 ['back','go back',/(?:go )?back|exit(?: vision)?/],
 ['next','next item',/next(?: item| option)?|move down/],
 ['previous','previous item',/previous(?: item| option)?|move up/],
 ['select','select',/select(?: this| that| item)?|open selected item/],
 ['open','open vision',/(?:open|launch|go to|show me) (?:the )?(vision|camera|ai|ai chat|chat|apps|media|weather|youtube|slack|gmail|calendar|contacts|google docs|google calendar|google tasks|google apps|connect)/],
 ['focus','start camera',/start (?:the )?camera|intelligent focus|look again|focus(?: here)?/],
 ['snapshot','take a snapshot',/manual snapshot|(?:take |capture )?(?:a )?(?:photo|snapshot|picture)/],
 ['cameraOff','stop camera',/camera off|stop (?:the )?(?:camera|capture|vision)/],
 ['pc','check pc',/check (?:my )?(?:pc|desktop|computer)/],
 ['read','read this menu',/continue reading|read (?:the )?next part|read (?:the |your )?(?:last )?(?:answer|reply)(?: aloud)?|read (?:this|the|that) (menu|document|text|label|page|sign|price|prices)(?: aloud| to me)?|read this|scan (?:the )?document/],
 ['price','how much is the chicken salad',/(?:how much (?:is|was)|what is the price of) (?:the )?((?!(?:this|that) card worth$)[a-z][a-z' -]{0,50})/],
 ['cheapest','which item costs least',/which (?:one|item|dish) (?:is (?:the )?cheapest|costs least)|what is the cheapest item/],
 ['identify','what am I looking at',/what am i looking at|what is (?:this|that)|identify (?:this|that|the object)/],
 ['explain','explain what I am seeing',/explain what (?:i am seeing|you see)|what is this used for|how do i use this|help me (?:fix this|figure (?:this|it) out)|is (?:this|that) card valuable|how much is (?:this|that) card worth|what (?:objects|things) (?:are here|do you see)|where are (?:they|the objects)|what should i do next|summarize (?:this|that|the document)|what (?:pokemon|pokémon) card is this|what set is this from|is this a rare card|what makes this card valuable|what is the estimated market value|what (?:variant|condition) is (?:this|it)|describe (?:this|the scene|what you see)|tell me more(?: about (?:it|that))?/],
 ['change','what changed',/what (?:has )?changed|scene change/],
 ['board','analyze this board',/(?:analyze|analyse|read|scan) (?:this|the) (?:chess ?)?board(?: again)?|help me (?:play )?(?:chess|with this board game)/],
 ['color','I am playing white',/(?:i am|i'm) (?:playing )?(white|black)/],
 ['turn','black to move',/(white|black) to move/],
 ['best','what should I move next',/what should i move next|which move (?:is best|should i play)|what is my best move|best move/],
 ['why','why should I make that move',/why should i make that move|why is that move better|why that move/],
 ['threat','what is my opponent threatening',/what is my opponent (?:threatening|planning)/],
 ['mistake','did I make a mistake',/did i make a mistake/],
 ['alternative','show me another option',/show me another option|another move/],
 ['help','voice help',/(?:voice )?help|what can i say/],
 ['chat','ask JARVIS about stars',/(?:ask jarvis |ask |question )(.{2,210})/]
].map(([id,example,re])=>Object.freeze({id,example,match:new RegExp('^(?:'+re.source+')$','i')}));
function localQuestion(text){
 if(/^(?:how much is (?:this|that) card|how much does (?:this|that) card cost|what is the (?:price|value) of (?:this|that) card)$/i.test(text))return 'how much is this card worth';
 if(/^(?:what is that used for|what do i use (?:it|this|that) for)$/i.test(text))return 'what is this used for';
 if(/^(?:what is the best move(?: here)?|what move should i play)$/i.test(text))return 'what should i move next';
 if(/^read (?:me )?(?:the|this) (?:menu|document) (?:out loud|please)$/i.test(text))return /menu/i.test(text)?'read this menu':'read this document';
 if(/^(?:(?:can|could|would) you (?:please )?)?(?:tell me )?what (?:i am looking at|this is|that is|you see in front of me)$/i.test(text))return 'what am i looking at';
 if(/^(?:read (?:me )?(?:the |this )?(?:sign|label|page|document)|what does (?:this|the) (?:sign|label|page|document) say)$/i.test(text))return 'read this document';
 if(/^(?:read (?:me )?(?:this |the )?menu|what is on (?:the|this) menu)$/i.test(text))return 'read this menu';
 if(/^(?:which (?:dish|item) is (?:the )?least expensive|what is the least expensive (?:dish|item)|what costs (?:the )?least)$/i.test(text))return 'which item costs least';
 if(/^(?:which (?:pokémon|pokemon) card (?:is this|am i holding)|identify (?:the|this) (?:pokemon|pokémon) card)$/i.test(text))return 'what pokémon card is this';
 if(/^(?:what move (?:would you suggest|do you recommend)|what should i play next)$/i.test(text))return 'what should i move next';
 if(/^(?:could you )?say (?:it|that) (?:once more|one more time)$/i.test(text))return 'repeat that';
 return text;
}
function parse(text,score=1){
 const clarify={id:'clarify'};
 if(typeof text!=='string'||text.length>240||/[\x00-\x1f]/.test(text))return clarify;
 const normalized=text.trim().replace(/\s+/g,' ').replace(/[.?!]+$/,'').replace(/^(?:hey +)?jarvis[, :]+/i,'').replace(/^(?:please |(?:could|can|would) you (?:please )?(?=read |open |show |tell me |explain |take |stop |look |help |repeat |analy[sz]e ))/i,'').replace(/’/g,"'").replace(/\bwhat's\b/ig,'what is').replace(/\bi'm\b/ig,'i am');
 const question=localQuestion(normalized);
 const urgent=['lock','emergency','stop','cancel','cameraOff'];
 for(const {id,match} of commands){
  const hit=match.exec(question);
  if(hit){
   if(!urgent.includes(id)&&(!Number.isFinite(score)||score<0.85||score>1))return clarify;
   return {id,arg:hit[1]||'',text:question};
  }
 }
 if(!Number.isFinite(score)||score<0.85||score>1||/\b(?:lock|unlock|stop|authorize|confirm|approve|send|delete|buy|password|passcode|transfer|share|pay|open|cancel)\b/i.test(normalized))return clarify;
 if(/^(?:what|where|when|who|how|why|can you explain|tell me about|explain|and what) .{2,200}$/i.test(normalized))
  return {id:'chat',text:normalized,arg:normalized};
 return clarify;
}
function route(c,ports){
 if(!ports.live())return;
 switch(c.id){
 case 'stop':case 'cancel':case 'lock':case 'emergency':case 'cameraOff':case 'repeat':case 'pause':case 'resume':
  return ports.control(c.id);
 case 'menu':case 'back':case 'next':case 'previous':case 'select':case 'open':
  return ports.navigate(c.id,c.arg.toLowerCase());
 case 'focus':case 'snapshot':case 'pc':return ports.prepare(c.id);
 case 'read':case 'price':case 'cheapest':case 'identify':case 'change':case 'explain':
  return ports.vision(c.id,c.arg,c.text);
 case 'board':case 'color':case 'turn':case 'best':case 'why':case 'threat':case 'mistake':case 'alternative':
  return ports.board(c.id,c.arg);
 case 'chat':return ports.draft(c.arg);
 case 'help':return 'Say “Open Vision”, “Take a snapshot”, “Open chat” or “Stop listening”.';
 default:return 'Please say one command, or use the Band.';
 }
}
if(typeof module!=='undefined'&&module.exports)module.exports={commands,parse,route};
// One visible session. Local engine only. A recognizer is never rearmed after denial,
// interruption, backgrounding, lock, session loss, timeout or an ambiguous end event.
function conversation(env,ui,ports){
 let rec,epoch=0,halted=true,paused=false,last='',turn,limit,voice,quiet,deadline=0,speaking=false;
 const live=()=>ports.live()&&ui.visible();
 const clear=()=>{clearTimeout(turn);clearTimeout(limit);clearTimeout(quiet)};
 function abort(){
  epoch++;clear();halted=true;deadline=0;
  const old=rec;rec=null;
  if(old){old.onresult=old.onerror=old.onend=null;try{old.abort()}catch{}}
  if(speaking){speaking=false;try{env.speechSynthesis.cancel()}catch{}}
  ui.mode('Mic off')
 }
 function close(){abort();paused=false;last='';ui.close()}
 const valid=key=>key===epoch&&live()&&!halted&&Date.now()<deadline;
 function halt(message){abort();if(live())ui.show(message)}
 function listen(key){
  if(!valid(key)||speaking||rec)return;
  let result;
  try{
   const r=new env.SpeechRecognition();
   if(!('processLocally' in r))throw Error();
   r.processLocally=true;if(r.processLocally!==true)throw Error();
   r.lang='en-US';r.continuous=false;r.interimResults=false;r.maxAlternatives=2;
   rec=r;
   const current=()=>rec===r&&valid(key);
   r.onresult=e=>{
    if(!current()||result)return;
    const list=e.results?.[e.resultIndex];
    if(!list?.isFinal)return;
    const a=list[0],b=list[1];
    let c=parse(a?.transcript,Number(a?.confidence));
    if(b&&Math.abs(a.confidence-b.confidence)<0.12&&a.transcript.trim().toLowerCase()!==b.transcript.trim().toLowerCase()&&!['lock','emergency','stop','cameraOff','cancel'].includes(c.id))c={id:'clarify'};
    if(['lock','emergency','stop','cameraOff','cancel','pause'].includes(c.id)){abort();command(c);return}
    result=c;
    try{r.stop()}catch{halt('Input interrupted. Try again.')}
   };
   r.onerror=e=>{if(current())halt(e.error==='not-allowed'?'Microphone denied. Use text.':'Could not hear clearly. Use text or try again.')};
   r.onend=()=>{
    if(!current())return;
    clearTimeout(turn);rec=null;ui.mode('Mic off');
    if(!result)return halt('No speech heard. Select Talk to retry.');
    command(result)
   };
   turn=setTimeout(()=>{if(current())halt('Listening ended. Select Talk to retry.')},12000);
   ui.mode('Listening · 12s');r.start()
  }catch{halt('Local speech unavailable. Use system dictation or text.')}
 }
 async function start(){
  if(!live()||!halted)return;
  paused=false;halted=false;const key=++epoch;
  deadline=Date.now()+60000;limit=setTimeout(()=>{if(key===epoch)halt('Session ended. Mic off.')},60000);
  ui.mode('Checking device');
  try{
   const R=env.SpeechRecognition;
   if(!R||!('processLocally' in R.prototype)||typeof R.available!=='function'||await R.available({langs:['en-US'],processLocally:true})!=='available')throw Error();
   if(valid(key))listen(key)
  }catch{if(key===epoch)halt('Use the text field for system dictation. Local speech unavailable.')}
 }
 function reply(text,save=true){
  if(!live()||!text)return;
  if(save)last=text;
  ui.show(text);
  const key=epoch;
  const again=()=>{if(valid(key))quiet=setTimeout(()=>listen(key),500)};
  if(!ui.audio()){again();return}
  try{
   const synth=env.speechSynthesis;
   voice=synth.getVoices().find(v=>v.localService===true&&/^en[-_]/i.test(v.lang));
   if(!voice||!env.SpeechSynthesisUtterance)throw Error();
   const u=new env.SpeechSynthesisUtterance(text.slice(0,200));
   u.voice=voice;u.lang=voice.lang;
   speaking=true;ui.mode('Speaking · mic off');
   const finish=ok=>{if(key!==epoch||!speaking)return;clearTimeout(turn);speaking=false;ui.mode('Mic off');if(ok)again();else abort()};
   u.onend=()=>finish(true);u.onerror=()=>finish(false);
   turn=setTimeout(()=>{if(key===epoch)abort()},12000);
   synth.speak(u)
  }catch{if(speaking)abort();ui.mode('Text only · mic off');again()}
 }
 function command(c){
  if(!live())return close();
  if(paused&&!['resume','stop','cancel','emergency','lock','cameraOff'].includes(c.id))return ui.show('Paused. Choose Resume.');
  const control=id=>{
   if(id==='repeat'){reply(last||'Nothing to repeat.',false);return}
   if(id==='pause'){abort();paused=true;ui.mode('Paused · mic off');ui.show('Paused. Choose Resume.');return}
   if(id==='resume'){if(paused)return start();return 'Already active.'}
   if(['lock','emergency','cameraOff','cancel'].includes(id))ports.control(id);
   close()
  };
  const text=route(c,{...ports,control});
  if(text)reply(text);
 }
 return {start,close,abort,submit(text){if(!live())return close();abort();command(parse(text))},paused:()=>paused}
}
function activeHudPopup(doc){
 return doc.querySelector('#voice-session[open]')||doc.querySelector('dialog[open]')||doc.querySelector('#hud-input-diagnostics:not([hidden])')
}
function popupKey(event){
 if(['Select','NumpadEnter'].includes(event.key)||event.code==='NumpadEnter'||Number(event.keyCode||event.which)===23)return 'Enter';
 return navigationKey(event)
}
function installVoice(doc,hud){
 if(!doc?.createElement||!doc.querySelector||!globalThis.addEventListener||doc.getElementById('voice-session'))return;
 const w=globalThis,cam=w.m23CameraCheck===true;
 const live=()=>w.m23SessionActive?.()===true&&doc.body.dataset.jarvisSession==='authenticated'&&!doc.hidden&&doc.hasFocus()&&navigator.onLine&&w===top&&w.isSecureContext;
 const make=(tag,label,css='')=>{const e=doc.createElement(tag);e.textContent=label;e.style.cssText=css;return e};
 const button=label=>{const e=make('button',label,'color:#fff;background:#102732;border:1px solid #6bb2c8;border-radius:8px;min-height:43px;padding:5px 9px;font:600 17px system-ui');e.type='button';return e};
 const open=cam?doc.getElementById('vision-voice'):button('Voice');
 if(!open)return;
 if(!cam){
  const brand=doc.querySelector('.hud-header .online');if(!brand)return;
  open.style.cssText='color:#adfaff;background:#061821;border:1px solid #46cdd4;border-radius:6px;font:bold 16px system-ui;padding:3px 10px';
  brand.replaceWith(open)
 }
 const dialog=make('dialog','','margin:auto;width:min(92vw,510px);max-height:94dvh;background:#031016;border:2px solid #65cedc;color:white;border-radius:16px;padding:14px;overflow:auto;box-sizing:border-box;font:18px/1.2 system-ui');
 dialog.id='voice-session';dialog.setAttribute('aria-label','JARVIS voice commands');
 const title=make('div','Mic off','font-weight:700;color:#89fff2;font-size:20px');
 const note=make('p','','margin:9px 0;min-height:2.5em;overflow-wrap:anywhere');
 note.setAttribute('role','status');
 const field=make('input','','color:white;background:#081923;border:1px solid #aaeaf4;border-radius:6px;font:18px system-ui;padding:8px;width:100%;box-sizing:border-box');
 field.type='text';field.placeholder='Dictate or type a command';field.autocomplete='off';field.maxLength=240;field.spellcheck=false;field.setAttribute('aria-label','Voice command');
 const grid=make('div','','display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:9px 0 0');
 const talk=button('Talk'),run=button('Run text'),mute=button('Speech off'),cancel=button('Cancel'),lock=button('LOCK'),stop=button('Emergency Stop');
 grid.append(talk,run,mute,cancel,lock,stop);
 dialog.append(title,note,field,grid);doc.body.append(dialog);
 let audio=false,voice,reading,restore;
 function restorePosition(){
  const prior=restore;restore=undefined;
  if(!prior||!live())return;
  if(prior.focus?.isConnected)prior.focus.focus({preventScroll:true});
  for(const [el,left,top] of prior.scroll)if(el.isConnected){el.scrollLeft=left;el.scrollTop=top}
 }
 dialog.addEventListener('close',()=>{if(!dialog.open)restorePosition()});
 dialog.style.overscrollBehavior='contain';
 const guardScroll=e=>{
  if(dialog.open&&(!e.target?.nodeType||!dialog.contains(e.target)||dialog.scrollHeight<=dialog.clientHeight))e.preventDefault()
 };
 for(const type of ['wheel','touchmove'])w.addEventListener(type,guardScroll,{capture:true,passive:false});
 function readReply(advance){
  const line=doc.querySelector('.chat-log .chat-message:last-child.assistant');
  if(!line?.isConnected||!line.textContent.startsWith('JARVIS: ')){reading=undefined;return 'No current JARVIS reply to read.'}
  const answer=line.textContent.slice(8).trim();
  if(!answer){reading=undefined;return 'No current reply.'}
  if(advance&&(!reading||reading.line!==line||reading.answer!==answer)){
   reading=undefined;return 'Say “Read your last reply” first.'
  }
  const rest=advance?answer.slice(reading.offset):answer;
  if(!rest)return 'End of reply.';
  let length=rest.length;
  if(length>155){
   const part=rest.slice(0,136);
   length=Math.max(part.lastIndexOf(' '),part.lastIndexOf('\n'))+1;
   if(length<55)length=/[\uD800-\uDBFF]/.test(part.at(-1))?135:136;
  }
  reading={answer,line,offset:answer.length-rest.length+length};
  return rest.slice(0,length).trim()+(length<rest.length?' … Say “Continue reading.”':'')
 }
 const stopCam=()=>{if(cam)doc.dispatchEvent(new Event('jarvis-cancel-camera'))};
 function control(id){
  if(id==='emergency')w.dispatchEvent(new Event('jarvis-emergency-stop'));
  else if(id==='lock')doc.getElementById('hud-lock')?.click();
  else if(id==='cameraOff'||id==='cancel')stopCam()
 }
 function navigate(id,arg){
  if(!live())return;
  if(cam){
   if(id==='menu'||id==='back'){voice.close();stopCam();location.replace(location.pathname+'#menu');location.reload();return}
   return 'Return to the main menu first.'
  }
  if(['next','previous','select'].includes(id)){
   const s=hud.snapshot();
   if(!['menu','media-apps'].includes(s.screen))return 'Open the menu first.';
   if(id==='select'&&s.screen==='menu'&&!s.item?.available)return 'That app is unavailable.';
   voice.close();
   if(id==='select')hud.select();else hud.move(id==='next'?1:-1);
   return
  }
  if(id==='back'){voice.close();hud.back();return}
  const target=({apps:'media',chat:'ai','ai chat':'ai',camera:'vision','google calendar':'calendar','google tasks':'tasks','google docs':'docs'})[arg]||arg;
  const choices=hud.apps();
  const child=choices.findIndex(a=>a.id===target||a.title?.toLowerCase()===target);
  const index=MENU.findIndex(x=>x.available&&x.id===(child>=0?'media':target));
  if(id!=='menu'&&index<0)return 'That app is not in your current menu.';
  voice.close();
  for(let i=0;i<3&&hud.snapshot().screen!=='menu';i++){
   if(hud.snapshot().screen==='welcome')hud.select();else hud.back()
  }
  if(id==='menu'||hud.snapshot().screen!=='menu'||!live())return;
  hud.move(index-hud.snapshot().selected);hud.select();
  if(child>=0&&live()&&hud.snapshot().screen==='media-apps'&&hud.apps()[child]?.id===choices[child].id){hud.chooseMedia(child);hud.select()}
 }
 const ports={live,navigate,control,
  prepare(id){
   if(!cam)return 'Open Vision first. No camera or PC connection started.';
   const b=doc.getElementById('voice-target-'+id);
   if(!b||b.disabled)return 'Control unavailable. Check Vision access.';
   voice.close();b.focus();b.scrollIntoView({block:'nearest'});return
  },
  vision(id,arg,phrase){
   if(!cam&&hud.snapshot().screen==='chat'){
    if(id==='read'&&/^(?:continue reading|read (?:the )?next part)$/i.test(phrase))return readReply(true);
    if(id==='read'&&/^read (?:the |your )?(?:last )?(?:reply|answer)(?: aloud)?$/i.test(phrase))return readReply(false);
    if(id==='explain'&&/^(?:tell me more(?: about (?:it|that))?|what should i do next)$/i.test(phrase)){
     if(!doc.querySelector('.chat-log .chat-message:last-child.assistant'))return 'Wait for a reply first.';
     return ports.draft(phrase)
    }
   }
   if(id==='change'&&cam)return doc.querySelector('[data-scene-status]')?.textContent.match(/Scene change|No clear change|First scene/i)?.[0]||'No current comparison.';
   return 'Desktop analysis is unavailable. No image sent.'
  },
  board(){return 'No verified board position. No move suggested.'},
  draft(text){
   if(cam)return 'Use AI Chat for a new question. No image sent.';
   if(hud.snapshot().screen!=='chat')navigate('open','ai');else voice.close();
   const input=doc.querySelector('input[aria-label="Message for JARVIS"]');
   if(!input||!live())return;
   if(input.value.trim())return;
   input.value=text;input.dispatchEvent(new Event('input'));input.focus()
  }};
 const ui={visible:()=>dialog.open,audio:()=>audio,show:t=>note.textContent=t,
  mode:t=>{title.textContent=t;talk.textContent=t==='Paused · mic off'?'Resume':t==='Mic off'||t.startsWith('Text only')?'Talk':'Interrupt'},
  close(){reading=undefined;note.textContent='';field.value='';audio=false;mute.textContent='Speech off';if(dialog.open)dialog.close();restorePosition()}};
 voice=conversation(w,ui,ports);
 function present(){
  if(!live()||activeHudPopup(doc))return;
  const focus=doc.activeElement,scroll=[];
  const anchors=[focus,doc.querySelector('[aria-current="true"]'),doc.scrollingElement];
  const seen=new Set();
  for(let el of anchors)while(el&&!seen.has(el)){
   seen.add(el);scroll.push([el,el.scrollLeft,el.scrollTop]);el=el.parentElement
  }
  restore={focus,scroll};
  note.textContent='Talk uses local speech for up to 1 minute. Camera and PC commands select a button. Pinch to start.';
  dialog.showModal();talk.focus()
 }
 open.onclick=e=>{if(e.isTrusted)present()};
 talk.onclick=e=>{if(!e.isTrusted)return;if(talk.textContent==='Interrupt')voice.abort();else voice.start()};
 field.onfocus=()=>voice.abort();
 run.onclick=e=>{if(e.isTrusted){const s=field.value;field.value='';voice.submit(s)}};
 mute.onclick=e=>{if(e.isTrusted){voice.abort();audio=!audio;mute.textContent=audio?'Speech on':'Speech off'}};
 cancel.onclick=()=>voice.submit('cancel');stop.onclick=()=>voice.submit('emergency stop');lock.onclick=()=>voice.submit('lock');
 dialog.oncancel=e=>{e.preventDefault();voice.close()};
 const end=()=>voice.close();
 for(const e of ['pagehide','blur','offline','popstate','hashchange','jarvis-emergency-stop'])w.addEventListener(e,end);
 for(const e of ['visibilitychange','freeze','jarvis-session-locked','jarvis-session-revoked'])doc.addEventListener(e,end);
 doc.getElementById('hud-lock')?.addEventListener('click',end,true);
 w.addEventListener('keydown',e=>{
  if(!dialog.open)return;
  e.stopImmediatePropagation();
  if(e.defaultPrevented||!live()){e.preventDefault();return}
  const k=popupKey(e);
  if(k==='Escape'&&e.repeat){e.preventDefault();return}
  if(k==='Escape'||(k==='Backspace'&&e.target!==field)){e.preventDefault();voice.close();return}
  if(e.target===field&&['ArrowLeft','ArrowRight','Backspace',' '].includes(k))return;
  if(e.target===field&&k==='Enter'){e.preventDefault();if(!e.repeat&&e.isTrusted){const s=field.value;field.value='';voice.submit(s)}return}
  if(k==='Enter'||k===' '){
   e.preventDefault();
   const focused=doc.activeElement;
   if(!e.repeat&&e.isTrusted&&dialog.contains(focused)&&focused.tagName==='BUTTON'&&!focused.disabled)focused.onclick?.(e);
   return
  }
  if(!/^Arrow/.test(k))return;
  e.preventDefault();
  const list=[talk,field,run,mute,cancel,lock,stop],i=list.indexOf(doc.activeElement);
  list[(i+list.length+(/Down|Right/.test(k)?1:-1))%list.length].focus()
 },true);
 return present
}
let presentVoice;
  const MENU = [
    { id: 'ai', title: 'AI', detail: 'Pair a separately hosted, least-privilege AI gateway to chat. No desktop JARVIS endpoint is exposed.', available: true },
    { id: 'vision', title: 'VISION', detail: 'Owner camera check. Access requires a current grant.', available: globalThis.JARVIS_AUTH_CONFIG?.enabled === true && globalThis.location?.origin === globalThis.JARVIS_AUTH_CONFIG.hudOrigin },
    { id: 'media', title: 'MEDIA', detail: 'Open JARVIS apps. Account connections and permissions are managed only from the JARVIS phone app.', available: true },
    ...(globalThis.document?.createElement&&globalThis.JARVIS_AUTH_CONFIG?.enabled===true?[{id:'voice',title:'VOICE',available:true,detail:'Foreground commands'}]:[]),
    { id: 'settings', title: 'SETTINGS', detail: 'Connection mode is standalone. This build contains no JARVIS server address, credentials, or development controls.', available: false },
  ];

  // This is a launcher, not a connector manager.  Each entry either opens an
  // existing device-authorized experience or accurately explains why it cannot
  // yet run on glasses. Provider sign-in always remains in the phone hub.
  const MEDIA_APPS = [
    { id: 'youtube', title: 'YOUTUBE', status: 'DEVICE APPROVAL REQUIRED', experience: 'youtube' },
    { id: 'gmail', title: 'GMAIL', status: 'PHONE-MANAGED CONNECTION', experience: 'google-app' },
    { id: 'calendar', title: 'CALENDAR', status: 'PHONE-MANAGED CONNECTION', experience: 'google-app' },
    { id: 'contacts', title: 'CONTACTS', status: 'PHONE-MANAGED CONNECTION', experience: 'google-app' },
    // Viewer work is preserved behind this temporary availability gate.  It
    // deliberately changes neither the phone-managed grant nor any relay
    // route, so Drive can be restored by changing this launcher record only.
    { id: 'drive', title: 'DRIVE', status: 'TEMPORARILY UNAVAILABLE', experience: 'status' },
    { id: 'documents', title: 'DOCS', status: 'PHONE-MANAGED CONNECTION', experience: 'google-app' },
    // Sheets is likewise paused without disconnecting its read-only grant.
    { id: 'sheets', title: 'SHEETS', status: 'TEMPORARILY UNAVAILABLE', experience: 'status' },
    { id: 'tasks', title: 'TASKS', status: 'PHONE-MANAGED CONNECTION', experience: 'google-app' },
    { id: 'slack', title: 'SLACK', status: 'PHONE-MANAGED CONNECTION', experience: 'slack' },
    { id: 'outlook-mail', title: 'OUTLOOK MAIL', status: 'GLASSES ADAPTER NOT AVAILABLE', experience: 'status' },
    { id: 'outlook-calendar', title: 'OUTLOOK CALENDAR', status: 'GLASSES ADAPTER NOT AVAILABLE', experience: 'status' },
    { id: 'facebook', title: 'FACEBOOK', status: 'GLASSES ADAPTER NOT AVAILABLE', experience: 'status' },
    { id: 'instagram', title: 'INSTAGRAM', status: 'GLASSES ADAPTER NOT AVAILABLE', experience: 'status' },
    { id: 'tiktok', title: 'TIKTOK', status: 'GLASSES ADAPTER NOT AVAILABLE', experience: 'status' },
    { id: 'x', title: 'X', status: 'GLASSES ADAPTER NOT AVAILABLE', experience: 'status' },
    { id: 'maps', title: 'MAPS', status: 'HUD EXPERIENCE PLANNED · NO ACCOUNT REQUIRED', experience: 'status' },
    { id: 'weather', title: 'WEATHER', status: 'PHONE LOCATION · NO PROVIDER ACCOUNT REQUIRED', experience: 'weather' },
  ];

  function registerHudUpdates(navigatorObject = globalThis.navigator, target = globalThis, documentObject = globalThis.document) {
    const serviceWorker = navigatorObject?.serviceWorker;
    const collect = (selector, id) => {
      const found = [...(documentObject?.querySelectorAll?.(selector) || [])];
      const fallback = documentObject?.getElementById?.(id);
      return found.length ? found : fallback ? [fallback] : [];
    };
    const statuses = collect('[data-hud-update-status]', 'hud-update-status');
    const versions = collect('[data-hud-build-version]', 'hud-build-version');
    const checkButtons = collect('[data-hud-check-updates]', 'hud-check-updates');
    const reloadButtons = collect('[data-hud-reload-update]', 'hud-reload-update');
    const updateDialog = documentObject?.getElementById?.('jarvis-update-confirm');
    const updateReload = documentObject?.getElementById?.('jarvis-update-confirm-reload');
    const updateCancel = documentObject?.getElementById?.('jarvis-update-cancel');
    if (!serviceWorker?.register) {
      checkButtons.forEach((button) => { button.disabled = true; });
      reloadButtons.forEach((button) => { button.hidden = true; });
      statuses.forEach((status) => { status.textContent = 'Update controls are unavailable in this Web App runtime.'; });
      return null;
    }
    let registration = null;
    let reloadRequested = false;
    let reloadStarted = false;
    let latestBuildId = '';
    let activatedUpdateId = '';
    let installingTimer = null;
    let updatePromptOpen = false;
    const show = (message) => { statuses.forEach((status) => { status.textContent = message; }); };
    const showReload = (visible) => { reloadButtons.forEach((button) => { button.hidden = !visible; }); };
    const currentBuild = () => versions[0]?.dataset?.buildId || '';
    const setCurrentBuild = (buildId) => {
      if (!/^(?:local|[a-f0-9]{40})$/.test(buildId || '')) return;
      versions.forEach((version) => { version.dataset.buildId = buildId; version.textContent = `BUILD ${buildId === 'local' ? 'LOCAL' : buildId.slice(0, 12)}`; });
    };
    const checkManifest = async (signal) => {
      if (!globalThis.fetch) return false;
      try {
        // A unique query key bypasses this release's cache-first service worker.
        const response = await globalThis.fetch(`${RELEASE_MANIFEST_URL}?check=${Date.now()}`, { signal, cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json' } });
        const manifest = await response.json();
        if (!response.ok || !/^(?:local|[a-f0-9]{40})$/.test(manifest.buildId || '') || !manifest.files || typeof manifest.files !== 'object') throw new Error('invalid manifest');
        return manifest;
      } catch {
        if (!signal?.aborted) show('Release check unavailable. The current HUD remains available.');
        return false;
      }
    };
    const checkWithoutWorker = async (signal) => {
      const manifest = await checkManifest(signal);
      if(signal.aborted)return false;
      if (!manifest) return false;
      latestBuildId = manifest.buildId;
      if (manifest.buildId === currentBuild()) show(`JARVIS ${currentBuild().slice(0, 12)} is current.`);
      else show(`JARVIS ${manifest.buildId.slice(0, 12)} is available. This Web App runtime cannot activate updates automatically; close and reopen JARVIS to load it.`);
      return true;
    };
    const releaseReady = () => {
      if (installingTimer) { target.clearTimeout?.(installingTimer); installingTimer = null; }
      showReload(true);
      show('A Pages-verified JARVIS update is ready. Choose RELOAD LATEST when convenient.');
    };
    const watchInstalling = () => {
      const installing = registration?.installing;
      if (!installing) return;
      const settled = () => {
        if (registration?.waiting) { releaseReady(); return; }
        if (installing.state === 'redundant') show('The verified update did not install. Check again when online.');
      };
      installing.addEventListener?.('statechange', settled);
      settled();
      if (installingTimer) target.clearTimeout?.(installingTimer);
      installingTimer = target.setTimeout?.(() => {
        installingTimer = null;
        if (registration?.waiting) releaseReady();
        else if (registration?.installing) show('The verified update is still downloading. The current HUD remains usable; CHECK UPDATES will retry safely.');
      }, 20_000) || null;
    };
    // Public release metadata has no dependency on a signed-in application.
    let away=false, disconnected=false;
    const updates=createBackgroundActivityManager({
      authorized:()=>true, visible:()=>!away&&!documentObject?.hidden&&documentObject?.visibilityState!=='hidden',
      online:()=>!disconnected&&target.navigator?.onLine!==false
    });
    const check = () => {
      const view=updates.enter('release');
      if(!view)return Promise.resolve(false);
      return view.run('manifest',performCheck).catch(()=>false)
    };
    const stopUpdates=()=>{
      updates.leave();
      checkButtons.forEach(button=>{button.disabled=false})
    };
    const performCheck = async (signal) => {
      if (!registration) return checkWithoutWorker(signal);
      checkButtons.forEach((button) => { button.disabled = true; });
      show('Checking for a verified JARVIS release…');
      const manifest = await checkManifest(signal);
      if(signal.aborted)return false;
      if (manifest) latestBuildId = manifest.buildId;
      return registration.update().then(() => {
        if(signal.aborted)return false;
        if (manifest && manifest.buildId !== currentBuild()) {
          if (registration.waiting) releaseReady();
          else { show(`JARVIS ${manifest.buildId.slice(0, 12)} found. The verified update is installing…`); watchInstalling(); }
        } else if (registration.waiting) releaseReady();
        else if (manifest) show(`JARVIS ${currentBuild().slice(0, 12) || manifest.buildId.slice(0, 12)} is current.`);
        return true;
      }).catch(() => {
        if(!signal.aborted)show('Update check unavailable. The current HUD remains available.');
        return false;
      }).finally(() => { if(!signal.aborted)checkButtons.forEach((button) => { button.disabled = false; }); });
    };
    const activateLatest = () => {
      if (!registration?.waiting) {
        if (activatedUpdateId && activatedUpdateId !== currentBuild()) {
          reloadRequested = true;
          show('Loading the latest JARVIS release…');
          reloadAfterActivation();
          return;
        }
        show('No verified update is ready yet. Check again shortly.'); return;
      }
      reloadRequested = true;
      show('Loading the verified JARVIS release…');
      registration.waiting.postMessage({ type: 'ACTIVATE_UPDATE' });
      if (!serviceWorker.controller && target.location?.reload) reloadAfterActivation();
    };
    const reloadAfterActivation = () => {
      if (!reloadRequested || reloadStarted) return;
      reloadStarted = true;
      reloadRequested = false;
      target.location?.reload?.();
    };
    checkButtons.forEach((button) => button.addEventListener?.('click', () => { void check(); }));
    const requestActivateLatest = () => {
      if (!registration?.waiting) return activateLatest();
      if (updatePromptOpen) return;
      updatePromptOpen = true;
      if (typeof updateDialog?.showModal === 'function') updateDialog.showModal();
      else if (target.confirm?.("Reloading JARVIS will apply the latest version.\n\nYour active session will be restored automatically if it is still valid. Otherwise, you'll need to unlock again with your iPhone.")) activateLatest();
      else activateLatest(); // non-DOM test/runtime fallback; reviewed HUD releases always include the dialog
    };
    reloadButtons.forEach((button) => button.addEventListener?.('click', requestActivateLatest));
    updateReload?.addEventListener?.('click', () => { updatePromptOpen = false; activateLatest(); });
    updateCancel?.addEventListener?.('click', () => { updatePromptOpen = false; show('Update cancelled. The current JARVIS session remains unchanged.'); });
    documentObject?.addEventListener?.('keydown', (event) => { if (handleUpdateControlsKey(event, documentObject)) event.stopImmediatePropagation?.(); }, true);
    serviceWorker.addEventListener?.('controllerchange', () => {
      reloadAfterActivation();
    });
    serviceWorker.addEventListener?.('message', (event) => {
      if (event.data?.type === 'JARVIS_HUD_UPDATE_ACTIVATED') {
        const activatedBuildId = event.data.buildId;
        if (activatedBuildId && activatedBuildId !== currentBuild()) {
          activatedUpdateId = activatedBuildId;
          showReload(true);
          show('A verified JARVIS update is ready. Choose RELOAD LATEST when convenient.');
          // An activation notice can arrive from another tab. Keep this page
          // usable and let its explicit RELOAD LATEST action decide when to
          // switch controllers.
        }
        else if (reloadRequested) reloadAfterActivation();
      }
    });
    target.addEventListener?.('offline',()=>{disconnected=true;stopUpdates()});
    target.addEventListener?.('pagehide',()=>{away=true;stopUpdates()});
    target.addEventListener?.('pageshow',()=>{if(away){away=false;void check()}});
    target.addEventListener?.('online', () => { disconnected=false;show('');void check(); });
    documentObject?.addEventListener?.('visibilitychange', () => {
      if (documentObject.visibilityState === 'visible') void check(); else stopUpdates();
    });
    // Explicit check, foreground transition and reconnect only.
    serviceWorker.register('./service-worker.js', { updateViaCache: 'none' }).then((value) => {
      registration = value;
      registration.addEventListener?.('updatefound', () => {
        watchInstalling();
      });
      // A browser can restore a page while a previous update is already
      // installing, before this page's updatefound listener exists.
      watchInstalling();
      setCurrentBuild(currentBuild());
      void check();
    }).catch(() => { if(!registration)void check(); });
    return { check, activateLatest };
  }

  function handleUpdateControlsKey(event, documentObject = globalThis.document) {
    const key = navigationKey(event);
    const group = event.target?.closest?.('[data-update-controls]');
    if (!group) return false;
    const controls = [...(group.querySelectorAll?.('[data-update-focus]:not(:disabled):not([hidden])') || [])];
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
      if (!controls.length) return false;
      event.preventDefault();
      const index = controls.indexOf(documentObject.activeElement);
      controls[(index + (['ArrowUp', 'ArrowLeft'].includes(key) ? controls.length - 1 : 1)) % controls.length].focus();
      return true;
    }
    if ((key === 'Enter' || key === ' ') && controls.includes(documentObject.activeElement)) {
      event.preventDefault();
      documentObject.activeElement.click();
      return true;
    }
    return false;
  }

  function createHud({ render = () => {}, managed = false, youtubeManaged = false, invalidateApplications = () => {} } = {}) {
    let mediaApps=managed?MEDIA_APPS.filter(a=>a.id==='youtube'&&!youtubeManaged):MEDIA_APPS;
    let state = { screen: 'welcome', selected: 0, mediaSelected: 0, mediaAppId: '', mediaBackFocused: false, launch: '' };
    const snapshot = () => ({ ...state, item: MENU[state.selected] && { ...MENU[state.selected] }, mediaItem: mediaApps[state.mediaSelected] && { ...mediaApps[state.mediaSelected] } });
    const commit = () => { render(snapshot()); return snapshot(); };
    const move = (delta) => {
      if (state.screen === 'media-apps') {
        const direction = Math.sign(delta || 0);
        if (!direction) return commit();
        if (state.mediaBackFocused) state = { ...state, mediaBackFocused: false, mediaSelected: direction < 0 ? mediaApps.length - 1 : 0 };
        else if ((direction > 0 && state.mediaSelected === mediaApps.length - 1) || (direction < 0 && state.mediaSelected === 0)) state = { ...state, mediaBackFocused: true };
        else state = { ...state, mediaSelected: state.mediaSelected + direction };
      }
      else state = { ...state, screen: 'menu', selected: (state.selected + delta + MENU.length) % MENU.length };
      return commit();
    };
    const select = () => {
      if (state.screen === 'welcome') state = { ...state, screen: 'menu', selected: 0 };
      else if (state.screen === 'menu') {
        const item = MENU[state.selected];
        if(item?.id==='voice'){presentVoice?.();return snapshot()}
        if(item?.id==='vision'&&item.available&&globalThis.document?.body?.dataset.jarvisSession==='authenticated'){
          location.hash='camera-check';location.reload();return snapshot()
        }
        state = { ...state, screen: item?.id === 'ai' ? 'chat' : item?.id === 'media' ? 'media-apps' : 'detail', launch: '' };
      } else if (state.screen === 'media-apps') {
        const app = mediaApps[state.mediaSelected];
        state = state.mediaBackFocused ? { ...state, screen: 'menu', mediaBackFocused: false, launch: '' } : { ...state, screen: app?.experience === 'weather' ? 'weather' : app?.experience === 'slack' ? 'slack' : app?.experience === 'youtube' ? 'youtube' : app?.experience === 'google-app' ? 'google-app' : app?.experience==='connect-app'?'connect-app':'media-status', mediaAppId: app?.id || '', launch: 'media' };
      }
      else state = { screen: 'menu', selected: state.selected };
      return commit();
    };
    const back = () => {
      if (state.screen === 'weather' || state.screen === 'slack' || state.screen === 'media-status' || state.screen === 'google-app' || state.screen === 'connect-app' || state.screen === 'youtube' || (state.screen === 'chat' && state.launch === 'media')) state = { ...state, screen: 'media-apps', mediaBackFocused: false, launch: '' };
      else if (state.screen === 'detail' || state.screen === 'chat' || state.screen === 'connect-apps' || state.screen === 'media-apps') state = { ...state, screen: 'menu', mediaBackFocused:false, mediaAppId:'', launch:'' };
      else if (state.screen === 'menu') state = { ...state, screen: 'welcome' };
      return commit();
    };
    const handleKey = (event) => {
      const key = navigationKey(event);
      if (key === 'ArrowUp' || key === 'ArrowLeft') { event?.preventDefault?.(); return move(-1); }
      if (key === 'ArrowDown' || key === 'ArrowRight') { event?.preventDefault?.(); return move(1); }
      if (key === 'Enter' || key === ' ') { event?.preventDefault?.(); return select(); }
      if (key === 'Escape' || key === 'Backspace') { event?.preventDefault?.(); return back(); }
      return snapshot();
    };
    const openMediaChat = () => { state = { ...state, screen: 'chat', launch: 'media' }; return commit(); };
    const chooseMedia = (index) => { if (Number.isInteger(index) && index >= 0 && index < mediaApps.length) state = { ...state, mediaSelected: index, mediaBackFocused: false }; return commit(); };
    const leaveSlack = (destination) => {
      if(state.screen==='slack'&&['media','menu'].includes(destination))state={...state,screen:destination==='media'?'media-apps':'menu',mediaBackFocused:false,launch:''};
      return commit();
    };
    const leaveWeather=destination=>{if(state.screen==='weather'&&['media','menu'].includes(destination))state={...state,screen:destination==='media'?'media-apps':'menu',mediaBackFocused:false,launch:''};return commit();};
    const setApplications=(catalog,{locked=false}={})=>{
      const selected=mediaApps[state.mediaSelected]?.id,next=[...(!youtubeManaged?[MEDIA_APPS.find(a=>a.id==='youtube')]:[]),...(catalog.apps||[]).filter(a=>!['drive','sheets','notion','todoist'].includes(a.id)&&(!youtubeManaged?a.id!=='youtube':true)).map(a=>({...MEDIA_APPS.find(old=>old.id===a.id),id:a.id,title:a.name.toUpperCase(),status:'PHONE-MANAGED CONNECTION',experience:a.id==='youtube'&&youtubeManaged?'connect-app':MEDIA_APPS.find(old=>old.id===a.id)?.experience||'connect-app',revision:a.revision,tools:a.tools,viewers:a.viewers}))];
      const changed=mediaApps.filter(a=>(a.id!=='youtube'||youtubeManaged)&&(!next.some(n=>n.id===a.id)||next.find(n=>n.id===a.id).revision!==a.revision)).map(a=>a.id);
      invalidateApplications(changed);mediaApps=next;
      if(!locked&&changed.includes(state.mediaAppId))state={...state,screen:'media-apps',mediaAppId:'',launch:'',mediaBackFocused:false};
      state={...state,mediaSelected:Math.max(0,next.findIndex(a=>a.id===selected))};return locked?snapshot():commit();
    };
    const leaveConnect=destination=>{if(state.screen==='connect-app'&&['media','menu'].includes(destination))state={...state,screen:destination==='media'?'media-apps':'menu',mediaBackFocused:false,launch:''};return commit();};
    return { snapshot, apps:()=>mediaApps, setApplications, move, select, back, handleKey, openMediaChat, chooseMedia, leaveSlack, leaveWeather, leaveConnect, render: commit };
  }

  function handleConnectAppsKey(event, { hud, outlet, document }) {
    const key = navigationKey(event);
    if (!['connect-apps', 'media-device-access'].includes(hud.snapshot().screen)) return false;
    if (['INPUT', 'TEXTAREA'].includes(event.target?.tagName) && key !== 'Escape') return true;
    if (key === 'Escape' || key === 'Backspace' || event.key === 'BrowserBack' || event.key === 'GoBack') { event.preventDefault(); hud.back(); return true; }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
      event.preventDefault();
      const controls = [...outlet.querySelectorAll('[data-connectors-focus]:not(:disabled)')];
      if (controls.length) {
        const current = controls.indexOf(document.activeElement);
        const direction = ['ArrowUp', 'ArrowLeft'].includes(key) ? -1 : 1;
        controls[(current + direction + controls.length) % controls.length].focus();
      }
      return true;
    }
    if (key === 'Enter' || key === ' ') {
      // Consume activation keys even when focus was lost during a rerender.
      // Falling through to hud.handleKey() selects the current screen and exits.
      event.preventDefault();
      if (document.activeElement?.matches?.('[data-connectors-focus]:not(input)')) document.activeElement.click();
      return true;
    }
    return false;
  }

  function handleAppScreenKey(event, { hud, outlet, document }) {
    const key = navigationKey(event);
    if (!['google-app','slack','weather','connect-app'].includes(hud.snapshot().screen)) return false;
    // Generic Connect readers sit between tool controls and Refresh. Follow
    // that DOM order when leaving the reader, rather than cycling back to the
    // first tool and trapping focus between it and the reader.
    const connectReader = hud.snapshot().screen==='connect-app' && document.activeElement?.closest?.('[data-universal-reader]');
    if(connectReader && ['ArrowLeft','ArrowRight'].includes(key) && connectReader.scrollWidth<=connectReader.clientWidth+1){
      const controls=[...outlet.querySelectorAll('[data-app-focus]:not(:disabled)')].filter(n=>n===connectReader||!connectReader.contains(n));
      const index=controls.indexOf(connectReader),direction=key==='ArrowLeft'?-1:1;
      if(index>=0&&controls.length){event.preventDefault();const target=controls[(index+direction+controls.length)%controls.length];target.focus({preventScroll:false});target.scrollIntoView?.({block:'nearest'});return true;}
    }
    const shared = document.activeElement?.closest?.('[data-universal-reader]')?.jarvisViewer;
    if(shared?.navigate?.(event)===true)return true;
    if (key === 'Escape' || key === 'Backspace') { event.preventDefault(); hud.back(); return true; }
    if (['INPUT', 'TEXTAREA'].includes(event.target?.tagName)) return key !== 'Escape';
    const reader = document.activeElement?.closest?.('.google-viewer, .google-email-reader, .google-sheet-grid, .google-document-page, .google-native-detail');
    const leaveReader = (direction) => {
      const controls = [...outlet.querySelectorAll('[data-app-focus]:not(:disabled)')];
      const current = controls.indexOf(reader);
      if (current < 0 || !controls.length) return false;
      const target = controls[(current + direction + controls.length) % controls.length];
      target.focus?.({ preventScroll: false }); target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      return true;
    };
    if (reader && ['ArrowUp', 'ArrowDown'].includes(key)) {
      // Sheets owns its horizontal/vertical grid inside the outer viewer. On
      // embedded glasses browsers, scroll the element that actually overflows
      // rather than a visible-but-static wrapper.
      // A sheet is the scroll viewport itself.  Some Display runtimes report
      // its first layout height late; selecting it unconditionally avoids
      // scrolling the outer article while the visible grid stays still.
      const nested = reader.querySelector?.('.google-sheet-grid, .google-document-page');
      const target = nested || reader;
      const direction = key === 'ArrowUp' ? -1 : 1;
      const atEdge = direction < 0 ? target.scrollTop <= 0 : target.scrollTop + target.clientHeight >= target.scrollHeight - 1;
      event.preventDefault();
      if (atEdge && target.matches?.('.google-sheet-grid')) {
        target.dispatchEvent(new CustomEvent('jarvis-sheet-boundary', { bubbles: true, detail: { axis: 'row', direction } }));
        return true;
      }
      if (atEdge) return leaveReader(direction) || true;
      const delta = direction * Math.max(96, target.clientHeight * .72);
      if (typeof target.scrollBy === 'function') target.scrollBy({ top: delta, behavior: 'auto' });
      else target.scrollTop += delta;
      return true;
    }
    if (reader && ['ArrowLeft', 'ArrowRight'].includes(key)) {
      if(reader.matches?.('.weather-reader')){
        event.preventDefault();const days=[...reader.querySelectorAll('[data-weather-day]')],direction=key==='ArrowLeft'?-1:1;
        const current=days.indexOf(document.activeElement),next=current+direction;
        if(next>=0&&next<days.length){days[next].focus({preventScroll:true});days[next].scrollIntoView({block:'nearest',inline:'nearest'});}
        else leaveReader(direction);
        return true;
      }
      const sheet = reader.matches?.('.google-sheet-grid') ? reader : reader.querySelector?.('.google-sheet-grid');
      if (sheet && sheet.scrollWidth > sheet.clientWidth) {
        event.preventDefault();
        const direction = key === 'ArrowLeft' ? -1 : 1;
        const atEdge = direction < 0 ? sheet.scrollLeft <= 0 : sheet.scrollLeft + sheet.clientWidth >= sheet.scrollWidth - 1;
        if (atEdge) { sheet.dispatchEvent(new CustomEvent('jarvis-sheet-boundary', { bubbles: true, detail: { axis: 'column', direction } })); return true; }
        const delta = direction * Math.max(96, sheet.clientWidth * .72);
        if (typeof sheet.scrollBy === 'function') sheet.scrollBy({ left: delta, behavior: 'auto' });
        else sheet.scrollLeft += delta;
        return true;
      }
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
      event.preventDefault();
      const controls = [...outlet.querySelectorAll('[data-app-focus]:not(:disabled)')];
      if (controls.length) { const current = controls.indexOf(document.activeElement); const direction = ['ArrowUp', 'ArrowLeft'].includes(key) ? -1 : 1; const target = controls[(current + direction + controls.length) % controls.length]; target.focus?.({ preventScroll: false }); target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
      return true;
    }
    if (key === 'Enter' || key === ' ') { event.preventDefault(); if (document.activeElement?.matches?.('[data-app-focus]:not(input)')) document.activeElement.click(); return true; }
    return false;
  }

  function createGoogleAppsActions({ state, connector, hud, render = () => {}, activity }) {
    const redraw = () => render(hud.snapshot());
    let restoreInFlight = null;
    let retryCount = 0;
    const retry = () => {
      if (retryCount >= 3 || globalThis.navigator?.onLine === false) return;
      const delay = 1000 * (2 ** retryCount++);
      if(activity) {
        const scope=activity.current();
        if(scope)scope.later('restore',delay,()=>{void api.restore()});
        else state.restoring=false;
      }else setTimeout(() => { void api.restore(); }, delay);
    };
    const api = {
      async restore() {
        if(activity&&!activity.foreground())return;
        if (restoreInFlight) return restoreInFlight;
        if (!connector?.restore) return;
        const original=activity?.current();
        state.busy = true; state.restoring = true; state.status = 'Restoring saved Google Apps approval…'; redraw();
        restoreInFlight = Promise.resolve(connector.restore()).then((value) => {
          if (value.paired) { retryCount = 0; state.restoring = false; state.status = `Connected: ${value.apps.join(', ')}. Approval expires after 30 days.`; }
          else if (value.transient && (!activity||original?.valid())) { state.status = 'Saved approval is waiting for a connection. Retrying automatically…'; retry(); }
          else { state.restoring = false; state.status = value.storageAvailable ? 'No saved Google Apps approval. Start phone approval.' : 'Persistent browser storage is unavailable. Pairing works until this session expires.'; }
        }).catch(() => { if(activity&&!original?.valid()){state.restoring=false;return} state.status = 'Saved approval is waiting for a connection. Retrying automatically…'; retry(); }).finally(() => { state.busy = false; restoreInFlight = null; redraw(); });
        return restoreInFlight;
        if(!connector?.restore)return;
        state.busy=true;state.status='Restoring saved Google Apps approval…';redraw();
        try { const value=await connector.restore();state.status=value.paired?`Connected: ${value.apps.join(', ')}. Approval expires after 30 days.`:value.transient?'Saved approval could not be checked. Check network and retry.':value.storageAvailable?'No saved Google Apps approval. Start phone approval.':'Persistent browser storage is unavailable. Pairing works until this session expires.'; }
        finally { state.busy=false;redraw(); }
      },
      async startPairing() {
        state.busy = true; state.status = 'Creating a short-lived pairing request…'; redraw();
        try { state.pairing = await connector.startPairing(); state.status = 'Approve this pairing in Apps & Connections on your iPhone.'; return state.pairing; }
        catch (error) { state.status = error.message || 'Could not start pairing.'; }
        finally { state.busy = false; redraw(); }
      },
      async pollPairing() {
        state.busy = true; state.status = 'Checking phone approval…'; redraw();
        try {
          const value = await connector.pollPairing();
          state.status = value.paired ? value.persistent ? `Connected: ${value.apps.join(', ')}. Approval expires after 30 days.` : `Connected for this session: ${value.apps.join(', ')}. Browser storage is unavailable; approval lasts at most 15 minutes.` : 'Waiting for owner approval on the phone.';
          if (value.paired) state.pairing = null;
          return value;
        } catch (error) { state.status = error.message || 'Pairing check failed.'; }
        finally { state.busy = false; redraw(); }
      },
      async runCommand(command) {
        const help = connector?.commandHelp?.(command);
        if (help) { state.result = help; state.status = 'No Google request was sent.'; redraw(); return; }
        const view=activity?.current();if(activity&&!view||state.busy)return;
        state.busy = true; state.status = 'Reading your authorized Google app…'; state.result = ''; redraw();
        try { const reply=await connector.runCommand(command,{signal:view?.abort.signal});if(view&&!view.valid())return;state.result=reply; state.status = 'Read-only lookup complete.'; }
        catch (error) { if(view&&!view.valid())return;state.status = error.message || 'Google lookup failed.'; }
        finally { state.busy = false; if(!view||view.valid())redraw(); }
      },
      async testAllApps() {
        const view=activity?.current();if(activity&&!view||state.busy)return;
        state.busy = true; state.status = 'Testing seven read-only Google Apps connections…'; state.result = ''; redraw();
        try { const reply=await connector.runCommand(globalThis.jarvisGoogleConnectors?.CONNECTIVITY_TEST_COMMAND || '__JARVIS_GOOGLE_CONNECTIVITY_TEST_V1__',{signal:view?.abort.signal});if(view&&!view.valid())return;state.result=reply; state.status = 'Google Apps connectivity test complete.'; }
        catch (error) { if(view&&!view.valid())return;state.status = error.message || 'Google Apps connectivity test failed.'; }
        finally { state.busy = false; if(!view||view.valid())redraw(); }
      },
      clear() {
        connector.clear(); state.pairing = null; state.result = ''; state.status = 'Authorization cleared from this glasses session.'; redraw();
      },
    };
    return api;
  }

  // This client deliberately keeps only the one-use handoff in memory.  The
  // Connected Apps Worker converts it to an HttpOnly, owner-bound cookie; no
  // No authentication credential or Google credential is ever exposed to HUD JavaScript.
  function createOwnerAppsClient({ authWorker, appsWorker, deviceReadOnly = false, fetchImpl = globalThis.fetch, onDiagnostic = () => {} } = {}) {
    const request = async (origin, path, options = {}) => {
      const stage = options.stage || 'unknown'; onDiagnostic({ stage, state: 'attempted' });
      let response;
      try { response = await fetchImpl(`${origin}${path}`, { method: options.method || 'GET', credentials: 'include', mode: 'cors', cache: 'no-store', referrerPolicy: 'no-referrer', ...(options.signal ? { signal: options.signal } : {}), headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...((options.handoff || options.csrf) ? { 'X-Jarvis-HUD': 'connected-apps' } : {}) }, ...(options.body ? { body: JSON.stringify(options.body) } : {}) }); }
      catch { const error = new Error('Owner authorization request could not be completed.'); error.category = 'network-or-cors'; onDiagnostic({ stage, state: 'failed', category: error.category }); throw error; }
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { const error = new Error(body.error || 'Owner authorization failed.'); error.status = response.status; error.category = response.status === 401 ? 'session-unavailable' : response.status === 409 ? 'handoff-replayed-or-expired' : response.status === 403 ? 'origin-or-csrf-denied' : response.status >= 500 ? 'service-unavailable' : 'request-rejected'; onDiagnostic({ stage, state: 'failed', status: response.status, category: error.category }); throw error; }
      onDiagnostic({ stage, state: 'success', status: response.status }); return body;
    };
    return Object.freeze({
      async authorize({signal} = {}) { const handoff = await request(authWorker, '/v1/connected-apps/handoff', { method: 'POST', body: {}, handoff: true, signal, stage: 'handoff-issuance' }); if (!/^[A-Za-z0-9_-]{43}$/.test(handoff.handoff || '')) { const error = new Error('Owner authorization failed.'); error.category = 'invalid-handoff-response'; onDiagnostic({ stage: 'handoff-issuance', state: 'failed', category: error.category }); throw error; } return request(appsWorker, '/v1/owner/session/handoff', { method: 'POST', body: { handoff: handoff.handoff }, handoff: true, signal, stage: 'handoff-redemption' }); },
      status: () => request(appsWorker, '/v1/owner/google/grant', { stage: 'google-grant-status' }),
      restoreDeviceCapability: () => request(appsWorker, '/v1/device/google/restore', { method: 'POST', body: {}, csrf: true, stage: 'device-capability-restore' }),
      async gmailPdf(ref, {signal} = {}) {
        if (!deviceReadOnly || !/^[A-Za-z0-9_-]{43}$/.test(ref)) throw Error('PDF_REFERENCE_INVALID');
        const response=await fetchImpl(`${appsWorker}/v1/device/google/gmail/pdf`,{method:'POST',credentials:'include',mode:'cors',cache:'no-store',referrerPolicy:'no-referrer',signal,headers:{'X-Jarvis-HUD':'connected-apps','Content-Type':'application/json'},body:JSON.stringify({ref})});
        if (response.status===401 || response.status===403) throw Error('PDF_ACCESS_DENIED');
        const limit=1048576, size=Number(response.headers.get('Content-Length'));
        if(!response.ok||response.headers.get('Content-Type')!=='application/pdf'||!Number.isInteger(size)||size<8||size>limit||!response.body)throw Error('PDF_UNAVAILABLE');
        const reader=response.body.getReader(),bytes=new Uint8Array(size);let offset=0;
        try {
          for (;;) {
            const chunk=await reader.read();if(chunk.done)break;
            if(offset+chunk.value.length>size)throw Error('PDF_UNAVAILABLE');
            bytes.set(chunk.value,offset);offset+=chunk.value.length;
          }
        } finally { await reader.cancel().catch(()=>{});reader.releaseLock(); }
        if(offset!==size||!/^%PDF-\d\.\d/.test(new TextDecoder().decode(bytes.subarray(0,8))))throw Error('PDF_UNSUPPORTED');
        return {blob:new Blob([bytes],{type:'application/pdf'}),mime:'application/pdf'};
      },
      readCommand: async (message, { signal } = {}) => {
        let timeZone = 'UTC'; try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || timeZone; } catch {}
        const value = await request(appsWorker, deviceReadOnly ? '/v1/device/google/commands' : '/v1/owner/google/commands', { method: 'POST', body: { message: String(message || '').trim(), timeZone }, csrf: true, signal, stage: 'google-read-command' });
        if (typeof value?.content !== 'string' || value.content.length > 5000) throw new Error('Google read response was invalid.');
        if (value.analysis !== undefined && (!value.analysis || typeof value.analysis.instruction !== 'string' || typeof value.analysis.text !== 'string' || value.analysis.instruction.length > 1200 || value.analysis.text.length > 6000)) throw new Error('Google read response was invalid.');
        const diagnostic = value?.diagnostic;
        if (diagnostic && typeof diagnostic === 'object' && ['provider-read', 'provider-response', 'grant-read', 'grant-refresh'].includes(diagnostic.stage) && /^[a-z0-9_-]{1,48}$/.test(diagnostic.category || '') && (diagnostic.providerStatus === undefined || Number.isInteger(diagnostic.providerStatus) && diagnostic.providerStatus >= 400 && diagnostic.providerStatus <= 599)) onDiagnostic({ stage: 'google-read-command', state: 'provider-failure', status: diagnostic.providerStatus, category: diagnostic.category });
        const calendar = safeCalendarModel(value.calendar); return { ...value, ...(calendar ? { calendar } : {}) };
      },
      ...(deviceReadOnly ? {} : { connect: (apps) => request(appsWorker, '/v1/owner/google/oauth/start', { method: 'POST', body: { apps }, csrf: true, stage: 'google-oauth-start' }), access: (action, apps) => request(appsWorker, '/v1/owner/google/apps/access', { method: 'POST', body: { action, apps }, csrf: true, stage: `google-app-${action}` }) }),
    });
  }

  function bindConnectAppsAction(element, action) {
    element.addEventListener('click', (event) => {
      if (!element.disabled) action(event);
    });
    return element;
  }

  // This runs while app.js is evaluated, before unlock.js can begin its
  // DOMContentLoaded flow. The assertion is passed directly to the existing
  // one-time exchange and is never saved in browser storage.
  function createStagingChatAuthorization({ root = globalThis, authConfig = root.JARVIS_AUTH_CONFIG || {}, stagingChatApi = root.JARVIS_STAGING_CHAT } = {}) {
    const STAGING_AUTH_WORKER = 'https://jarvis-auth-staging.hlao-xiong.workers.dev';
    let client = null; let exchangeInFlight = false; let renewalInFlight = null; let generation = 0;
    let status = 'DISCONNECTED · COMPLETE COMPANION UNLOCK TO CONNECT';
    try { client = stagingChatApi?.createClient({ relayUrl: authConfig.chatRelayUrl }); }
    catch { status = 'DISCONNECTED · AUTHENTICATED STAGING CHAT IS NOT CONFIGURED'; }
    const publish = (next) => {
      status = next;
      if (root.CustomEvent) root.dispatchEvent?.(new root.CustomEvent('jarvis-staging-chat-status', { detail: { status } }));
    };
    const clear = () => {
      generation += 1; exchangeInFlight = false; client?.clear();
      publish(client ? 'DISCONNECTED · COMPLETE COMPANION UNLOCK TO CONNECT' : 'DISCONNECTED · AUTHENTICATED STAGING CHAT IS NOT CONFIGURED');
    };
    root.addEventListener?.('jarvis-glasses-assertion', (event) => {
      const detail = event?.detail || {};
      // Replayed events cannot create another exchange. The relay still
      // validates the signed assertion and enforces its one-time use.
      if (!client || exchangeInFlight || client.ready) return;
      const run = ++generation; exchangeInFlight = true;
      publish('CONNECTING · VERIFYING COMPANION UNLOCK');
      void client.exchange(detail.assertion, detail.expiresAt).then(() => {
        if (run === generation && client.ready) publish('CONNECTED · AUTHORIZED STAGING CHAT');
      }).catch((error) => {
        if (run === generation) publish(error?.status === 409 ? 'DISCONNECTED · UNLOCK ASSERTION WAS ALREADY USED' : 'DISCONNECTED · COMPANION CHAT AUTHORIZATION FAILED');
      }).finally(() => { if (run === generation) exchangeInFlight = false; });
    });
    root.document?.addEventListener?.('jarvis-session-locked', clear);
    const ensureReady = async () => {
      if (client?.ready) return true;
      if (renewalInFlight) return renewalInFlight;
      if (!client || authConfig.workerUrl !== STAGING_AUTH_WORKER || typeof root.fetch !== 'function') { publish('DISCONNECTED - AUTHENTICATED STAGING CHAT IS NOT CONFIGURED'); return false; }
      const run = generation;
      renewalInFlight = (async () => {
        publish('CONNECTING - RESTORING OWNER SESSION');
        let response;
        try { response = await root.fetch(`${STAGING_AUTH_WORKER}/v1/hud/session/restore`, { method: 'POST', headers: { 'X-Jarvis-HUD': 'restore' }, credentials: 'include', mode: 'cors', cache: 'no-store', referrerPolicy: 'no-referrer' }); }
        catch { if (run === generation) publish('DISCONNECTED - OWNER SESSION RESTORE UNAVAILABLE'); return false; }
        const value = await response.json().catch(() => null);
        if (!response.ok || value?.authorized !== true || typeof value.assertion !== 'string' || !Number.isSafeInteger(value.assertionExpiresAt)) { if (run === generation) publish(response.status === 401 ? 'DISCONNECTED - OWNER SESSION EXPIRED' : 'DISCONNECTED - OWNER SESSION RESTORE UNAVAILABLE'); return false; }
        if (run !== generation || exchangeInFlight) return false;
        exchangeInFlight = true;
        try {
          await client.exchange(value.assertion, value.assertionExpiresAt * 1000);
          if (run !== generation || !client.ready) return false;
          publish('CONNECTED - AUTHORIZED STAGING CHAT');
          return true;
        } catch { if (run === generation) publish('DISCONNECTED - COMPANION CHAT AUTHORIZATION FAILED'); return false; }
        finally { if (run === generation) exchangeInFlight = false; }
      })().finally(() => { renewalInFlight = null; });
      return renewalInFlight;
    };
    return Object.freeze({ get client() { return client; }, get status() { return status; }, clear, ensureReady });
  }

  const protectedHud=()=>globalThis.JARVIS_AUTH_CONFIG?.enabled===true||globalThis.location?.hostname==='jarvis-hud-staging.hlao-xiong.workers.dev';
  const sessionReady=()=>!protectedHud()||globalThis.m23SessionActive?.()===true;
  // A scope belongs to one authenticated foreground view. No background grants.
  const createBackgroundActivityManager=(()=>{
'use strict';
// UNIVERSAL APPLICATION BACKGROUND ACTIVITY POLICY
// The runtime creates one instance per trusted authorization scope.
// App metadata cannot create a scope or acquire a background capability.
const modes = Object.freeze(['foreground','on-demand','scheduled','event-driven','notifications-only','background']);
function register(id) {
  if(typeof id!=='string'||!id.trim()||id.length>120) throw Error('APPLICATION_ID');
  return Object.freeze({id,mode:modes[0],background:false});
}
function createBackgroundActivityManager({authorized,visible,online,schedule=setTimeout,cancel=clearTimeout,attribute=()=>{}}) {
  let scope;
  const eligible=()=>authorized()===true&&visible()===true&&online()===true;
  function leave(){
    const old=scope;scope=undefined;
    if(!old)return;
    old.abort.abort();
    for(const drop of old.resources.values())try{drop()}catch{}
    old.resources.clear();
    old.requests.clear()
  }
  function enter(view){
    if(!view||!eligible()){leave();return}
    if(scope?.view===view)return scope;
    leave();
    const current=scope={view,policy:register(view),abort:new AbortController(),resources:new Map(),requests:new Map()};
    current.valid=()=>current===scope&&eligible();
    current.own=(name,drop)=>{
      if(!current.valid()||current.resources.has(name)){drop();return false}
      current.resources.set(name,drop);return true
    };
    current.later=(name,wait,fn)=>{
      if(!current.valid()||current.resources.has(name))return;
      const id=schedule(()=>{current.resources.delete(name);if(current.valid())fn()},wait);
      current.own(name,()=>cancel(id))
    };
    current.run=(name,operation)=>{
      if(!current.valid())return Promise.reject(Error('INACTIVE'));
      if(current.requests.has(name))return current.requests.get(name);
      const p=Promise.resolve().then(()=>{
        if(!current.valid())throw Error('INACTIVE');
        attribute(view,name);
        return operation(current.abort.signal)
      }).then(value=>{if(!current.valid())throw Error('STALE');return value})
        .finally(()=>current.requests.delete(name));
      current.requests.set(name,p);return p
    };
    return current
  }
  return {enter,leave,current:()=>scope?.valid()?scope:undefined,foreground:()=>!!scope?.valid(),allowBackground:()=>false}
}

return createBackgroundActivityManager})();
  function boot(document) {
    if(!sessionReady())return null;
    const outlet = document.querySelector('#hud-screen');
    if (!outlet) return null;
    const activity=createBackgroundActivityManager({
      authorized:sessionReady,visible:()=>!document.hidden&&document.visibilityState!=='hidden',
      online:()=>globalThis.navigator?.onLine!==false
    });
    let hud; const conversations = { glm: [], granite: [] }; const visibleTranscript = createVisibleTranscript(); const chatScrollPositions = { glm: 0, granite: 0 }; const conversationMemory = createConversationMemory(); let visibleConversation = 'glm'; let chatStatus = 'DISCONNECTED · COMPLETE COMPANION UNLOCK TO CONNECT'; let chatBusy = false; let pendingChatMessage = ''; let retryChatMessage = ''; let lastGoogleApp = ''; let lastGmailSubjects = []; let lastGoogleOperation = null; let lastGoogleStatusCheck = false; let chatRequestGeneration = 0; let lastChatTransport = { category: 'none', status: null };
    const appendConversation = (model, ...entries) => { conversations[model].push(...entries); if (conversations[model].length > 12) conversations[model] = conversations[model].slice(-12); visibleTranscript.append(model, ...entries); };
    const authConfig = globalThis.JARVIS_AUTH_CONFIG || {};
    let stagingChat = null;
    try { stagingChat = globalThis.JARVIS_STAGING_CHAT?.createClient({ relayUrl: authConfig.chatRelayUrl }); }
    catch { chatStatus = 'DISCONNECTED · AUTHENTICATED STAGING CHAT IS NOT CONFIGURED'; }
    if (!globalThis.JARVIS_STAGING_CHAT_AUTHORIZATION) globalThis.addEventListener?.('jarvis-glasses-assertion', (event) => {
      const detail = event?.detail || {};
      if (!stagingChat) return;
      chatStatus = 'CONNECTING · VERIFYING COMPANION UNLOCK';
      void stagingChat.exchange(detail.assertion, detail.expiresAt).then(() => {
        chatStatus = 'CONNECTED · AUTHORIZED STAGING CHAT';
      }).catch((error) => {
        chatStatus = error?.status === 409 ? 'DISCONNECTED · UNLOCK ASSERTION WAS ALREADY USED' : 'DISCONNECTED · COMPANION CHAT AUTHORIZATION FAILED';
      }).finally(() => { if (hud) render(hud.snapshot()); });
    });
    const chatAuthorization = globalThis.JARVIS_STAGING_CHAT_AUTHORIZATION || null;
    if (chatAuthorization) {
      stagingChat = chatAuthorization.client;
      chatStatus = chatAuthorization.status;
      globalThis.addEventListener?.('jarvis-staging-chat-status', (event) => { chatStatus = event?.detail?.status || chatStatus; if (hud) render(hud.snapshot()); });
    }
    let youtubeBackend = '';
    try { youtubeBackend = normalizeBackendOrigin(globalThis.localStorage?.getItem('jarvis.youtube.backend-origin') || '') || DEFAULT_YOUTUBE_WORKER_ORIGIN; } catch { youtubeBackend = DEFAULT_YOUTUBE_WORKER_ORIGIN; }
    const youtube = createYouTubeClient({ backendOrigin: youtubeBackend });
    const relayConfig = globalThis.JARVIS_CONNECTORS_CONFIG || {};
    const googleConnectors = globalThis.jarvisGoogleConnectors?.createGoogleConnectorClient({ workerOrigin: relayConfig.workerOrigin, enabled: relayConfig.enabled === true });
    const phoneCompanionUrl = globalThis.jarvisGoogleConnectors?.normalizeCompanionUrl?.(relayConfig.phoneCompanionUrl) || '';
    // Strict allowlist: this record deliberately never holds request URLs,
    // cookies, credentials, provider data, or server error strings.
    const ownerAppsDiagnostics = { hud: document.body?.dataset?.jarvisSession === 'authenticated' ? 'active' : 'unavailable', handoffIssuance: 'not-attempted', handoffRedemption: 'not-attempted', session: 'unavailable', googleStatus: 'not-attempted', lastStage: 'not-attempted', lastStatus: 'none', category: 'none' };
    const stagingDiagnostics = authConfig.hudOrigin === 'https://jarvis-hud-staging.hlao-xiong.workers.dev' && globalThis.location?.origin === authConfig.hudOrigin;
    const updateOwnerAppsDiagnostic = ({ stage, state, status, category }) => {
      // These fields describe the last *failure*. A successful recovery must
      // not leave a prior revoked-session 401 displayed as current state.
      if (state === 'attempted' && stage === 'handoff-issuance') { ownerAppsDiagnostics.lastStage = 'not-attempted'; ownerAppsDiagnostics.lastStatus = 'none'; ownerAppsDiagnostics.category = 'none'; }
      if (state === 'failed' || state === 'provider-failure') { ownerAppsDiagnostics.lastStage = stage; if (Number.isInteger(status)) ownerAppsDiagnostics.lastStatus = String(status); if (typeof category === 'string') ownerAppsDiagnostics.category = category; }
      if (state === 'success' && stage === 'google-grant-status') { ownerAppsDiagnostics.lastStage = 'not-attempted'; ownerAppsDiagnostics.lastStatus = 'none'; ownerAppsDiagnostics.category = 'none'; }
      if (stage === 'handoff-issuance') ownerAppsDiagnostics.handoffIssuance = state;
      if (stage === 'handoff-redemption') { ownerAppsDiagnostics.handoffRedemption = state; ownerAppsDiagnostics.session = state === 'success' ? 'active' : 'unavailable'; }
      if (stage === 'google-grant-status') ownerAppsDiagnostics.googleStatus = state === 'success' ? 'loaded' : state === 'failed' ? 'unavailable' : 'not-attempted';
    };
    const ownerApps = authConfig.workerUrl && relayConfig.workerOrigin ? createOwnerAppsClient({ authWorker: authConfig.workerUrl, appsWorker: relayConfig.workerOrigin, onDiagnostic: updateOwnerAppsDiagnostic }) : null;
    // This client shares the authenticated glasses session with the phone's
    // existing Google grant, but is limited server-side to fixed read-only
    // commands. It has no grant, OAuth, connector-management, or pairing API.
    const deviceApps = authConfig.workerUrl && relayConfig.workerOrigin ? createOwnerAppsClient({ authWorker: authConfig.workerUrl, appsWorker: relayConfig.workerOrigin, deviceReadOnly: true, onDiagnostic: updateOwnerAppsDiagnostic }) : null;
    const ownerAppsState = { status: ownerApps ? 'Verifying your unlocked owner session…' : 'Google Apps owner authorization is not configured.', busy: false, ready: false, grantState: 'checking', selected: new Set(), connected: new Set(), disabled: new Set() };
    const googleConnectorState = { status: googleConnectors?.available() ? 'Not paired. Start a short-lived phone approval.' : 'Google Apps relay is not configured in this HUD release.', pairing: null, busy: false, result: '' };
    const youtubeState = { section: 'subscriptions', status: 'Checking saved YouTube connection…', query: '', pageToken: '', videos: [], channels: [], subscriptions: [], history: [], favorites: [], current: null, resumeAt: 0, playerStatus: 'Player is not open.', pairing: null, sessionReady: false, sessionVerified: false, needsReauth: false, loadSucceeded: false, initialLoadPending: false, errorCode: '' };
    const youtubeRequestGate = createRequestGate();
    let youtubePlayer = null;
    let youtubeProgressTimer = null;
    let youtubeRecordedStart = false;
    let youtubePairTimer = null;
    let youtubePairCheckBusy = false;


    let deviceAppsReady = false;
    const managedGmail = authConfig.applicationManagement === true && deviceApps;
    async function readAuthorizedGmail(message, signal) {
      if (!deviceAppsReady) {
        await deviceApps.authorize({signal});
        if (!signal?.aborted) deviceAppsReady = true;
      }
      if (signal?.aborted) throw new Error('SESSION_UNAVAILABLE');
      return deviceApps.readCommand(message, {signal});
    }
    const GOOGLE_APP_SCREENS = Object.freeze({
      gmail: { grant: 'gmail', title: 'GMAIL', collection: 'INBOX', initial: 'SHOW MY LATEST 10 EMAILS', itemLabel: 'EMAIL', select: (n) => `READ EMAIL ${n}` },
      calendar: { grant: 'google-calendar', title: 'CALENDAR', collection: 'TODAY', initial: "WHAT'S ON MY CALENDAR TODAY?", itemLabel: 'EVENT', select: (n) => `SHOW CALENDAR EVENT ${n}` },
      contacts: { grant: 'google-contacts', title: 'CONTACTS', collection: 'CONTACTS', initial: 'SHOW MY CONTACTS', itemLabel: 'CONTACT', select: (n) => `SHOW CONTACT ${n}` },
      drive: { grant: 'google-drive', title: 'DRIVE', collection: 'FILES', initial: 'SHOW MY DRIVE FILES', itemLabel: 'FILE', select: (n) => `OPEN FILE ${n}` },
      documents: { grant: 'google-docs', title: 'DOCS', collection: 'DOCUMENTS', initial: 'SHOW MY GOOGLE DOCS', itemLabel: 'DOCUMENT', select: (n) => `READ DOCUMENT ${n}` },
      sheets: { grant: 'google-sheets', title: 'SHEETS', collection: 'SPREADSHEETS', initial: 'SHOW MY GOOGLE SHEETS', itemLabel: 'SHEET', select: (n) => `READ SHEET ${n}` },
      tasks: { grant: 'google-tasks', title: 'TASKS', collection: 'TASKS', initial: 'SHOW MY UNFINISHED TASKS', itemLabel: 'TASK', select: (n) => `SHOW TASK ${n}` },
    });
    let visualSessionEpoch = 0;
    const newVisualScope = () => globalThis.JarvisViewerShell ? new globalThis.JarvisViewerShell.Scope({ identity: 'hud-unlock-' + (++visualSessionEpoch), isAuthorized: () => authConfig.enabled !== true || document.body?.dataset?.jarvisSession === 'authenticated' }) : null;
    let visualScope = newVisualScope();
    const visualRegistry = globalThis.JarvisVisualRenderers?.createRegistry({calendar:{layout:calendarLayout,displayRange:calendarDisplayRange,hourLabel:calendarHourLabel,displayTime:calendarDisplayTime}});
    const mountVisual = async (host, model, view, extra = {}) => { const scope=visualScope; if(!scope?.valid()||!visualRegistry)return; const instance=await visualRegistry.mount(host,model,{scope,key:stateKey(model),isAuthorized:()=>scope===visualScope&&scope.valid(),controls:()=>[...outlet.querySelectorAll('[data-app-focus]')],onBack:()=>hud.back(),...extra}); if(scope!==visualScope||!scope.valid()||!host.isConnected){instance.dispose();return;}view.universal=instance; };
    const stateKey = model => model.type+':'+model.title;
    const openProtectedPdf = (view, pdf, button, {resource,readRange} = {}) => {
      const scope=visualScope;
      if(!scope?.valid()||!button.isConnected||view.closePdf)return;
      const dialog=document.createElement('dialog'),host=document.createElement('section'),back=document.createElement('button');
      dialog.className='universal-pdf-dialog';dialog.setAttribute('aria-label',pdf.title);dialog.dataset.protectedPdf='true';
      host.className='google-viewer universal-pdf-preview';host.textContent='LOADING PDF…';
      back.className='action';back.type='button';back.textContent='BACK';back.dataset.appFocus='true';
      const controller=new AbortController(),key='pdf:'+pdf.ref;let instance,closed=false,unregister,delivery;
      const authorized=()=>!closed&&scope===visualScope&&scope.valid()&&button.isConnected;
      const close=()=>{
        if(closed)return;const restore=authorized();closed=true;controller.abort();scope.cancel(key);unregister?.();delivery?.dispose();instance?.dispose();dialog.remove();view.closePdf=null;
        if(restore)button.focus({preventScroll:true});
      };
      view.closePdf=close;unregister=scope.register(close);
      back.addEventListener('click',close);dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
      dialog.append(host,back);outlet.append(dialog);dialog.showModal();back.focus({preventScroll:true});
      view.pdfPositions??=new Map();
      const rangeSource=readRange?async ref=>{
        if(ref!==pdf.ref||!authorized())throw Error('PDF_ACCESS_DENIED');
        delivery=new globalThis.JarvisVisualDelivery.Delivery(scope);
        delivery.register(ref,{mime:'application/pdf',read:readRange});
        const first=await delivery.range(ref,0,262144);
        return {total:first.total,first:first.bytes,requestRange:(offset,length)=>delivery.range(ref,offset,length)};
      }:undefined;
      void(async()=>{
        if(!globalThis.JarvisPdfPreview)await import('./staging-pdf-viewer.js');
        if(!authorized())return;
        instance=await visualRegistry.mount(host,{version:1,type:'pdf',title:pdf.title,resource:pdf.ref,mime:'application/pdf',coverage:{complete:true}},{
          scope,key,isAuthorized:authorized,resource,rangeSource,onBack:close,controls:()=>[...dialog.querySelectorAll('button')],pdfSignal:controller.signal,
          initialPdfState:view.pdfPositions.get(pdf.ref),onPdfState:state=>{
            if(!authorized())return;
            if(view.pdfPositions.size>=8&&!view.pdfPositions.has(pdf.ref))view.pdfPositions.delete(view.pdfPositions.keys().next().value);
            view.pdfPositions.set(pdf.ref,state);
          }
        });
        if(authorized())instance.scrollElement?.focus({preventScroll:true});else instance.dispose();
      })().catch(error=>{
        if(authorized())host.textContent=error?.message==='PDF_ACCESS_DENIED'?'PDF ACCESS ENDED':error?.message==='PDF_UNSUPPORTED'||host.textContent.includes('PASSWORD PROTECTED')?'PDF FORMAT UNSUPPORTED':'PDF UNAVAILABLE · REOPEN TO RETRY';
      });
      return close;
    };
    const googleAppViews = Object.fromEntries(Object.keys(GOOGLE_APP_SCREENS).map((id) => [id, { busy: false, status: 'RESTORING PHONE-MANAGED CONNECTION…', result: '', calendar: null, email: null, viewer: null, binary: null, viewerStatus: null, viewerReceipt: null, initialized: false, detail: false, dateOffset: 0 }]));
    const localCalendarDate = (offset = 0) => { const value = new Date(); value.setDate(value.getDate() + offset); return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; };
    const googleBrowseCommand = (appId, view) => appId === 'calendar' ? `WHAT'S ON MY CALENDAR FOR ${localCalendarDate(view.dateOffset)}?` : GOOGLE_APP_SCREENS[appId]?.initial || '';
    const clearYoutubeProgress = () => { if (youtubeProgressTimer) clearInterval(youtubeProgressTimer); youtubeProgressTimer = null; };
    const saveYoutubeProgress = async () => {
      if (!youtubePlayer?.active || !youtubeState.current || !youtubeRecordedStart) return;
      await youtube.record({ ...youtubeState.current, positionSeconds: youtubePlayer.position(), watchSeconds: youtubePlayer.position(), durationSeconds: youtubePlayer.duration(), incrementView: false, kind: youtubeState.current.kind === 'short' || youtubeState.section === 'shorts' ? 'short' : 'video' }).catch(() => {});
    };
    const leaveYoutubePlayer = () => { clearYoutubeProgress(); void saveYoutubeProgress(); youtubePlayer?.close(); youtubePlayer = null; youtubeState.current = null; youtubeRecordedStart = false; };
    const openYoutubeVideo = (video) => {
      if (!video?.videoId || !/^[A-Za-z0-9_-]{11}$/.test(video.videoId)) return;
      clearYoutubeProgress(); void saveYoutubeProgress(); youtubePlayer?.close(); youtubePlayer = null;
      youtubeState.current = { ...video, kind: youtubeState.section === 'shorts' ? 'short' : video.kind };
      youtubeState.resumeAt = Math.max(0, Number(video.positionSeconds) || 0); youtubeState.playerStatus = 'Loading the official embedded player…'; youtubeRecordedStart = false;
      render(hud.snapshot());
      const shell = outlet.querySelector('#hud-youtube-player');
      const api = globalThis.jarvisYouTube;
      if (!shell || !api?.createPlayerController) { youtubeState.playerStatus = 'Embedded playback is unavailable in this browser.'; const status = outlet.querySelector('#hud-youtube-player-status'); if (status) status.textContent = youtubeState.playerStatus; return; }
      const playback=activity.current();if(!playback?.valid())return;
      youtubePlayer = api.createPlayerController({ document, window: globalThis, container: shell, onStateChange: (event) => {
        if(!playback.valid())return;
        youtubeState.playerStatus = event.detail || event.state;
        const status = outlet.querySelector('#hud-youtube-player-status'); if (status) status.textContent = youtubeState.playerStatus;
        if (event.state === 'ready') { if (youtubeState.resumeAt > 0) youtubePlayer?.seek(youtubeState.resumeAt); }
        if (event.state === 'playing') {
          if (!youtubeRecordedStart) { youtubeRecordedStart = true; void youtube.record({ ...youtubeState.current, positionSeconds: youtubePlayer?.position() || 0, watchSeconds: youtubePlayer?.position() || 0, durationSeconds: youtubePlayer?.duration() || 0, incrementView: true, kind: youtubeState.current?.kind === 'short' || youtubeState.section === 'shorts' ? 'short' : 'video' }).catch(() => {}); }
          if (!youtubeProgressTimer) youtubeProgressTimer = setInterval(() => {
            if(!playback.valid()){clearYoutubeProgress();return}
            void playback.run('playback-progress',saveYoutubeProgress).catch(()=>{})
          }, 15_000);
        } else if (event.state === 'paused' || event.state === 'ended' || event.state === 'error') { clearYoutubeProgress(); void saveYoutubeProgress(); }
      } });
      if (globalThis.JarvisVisualDelivery) youtubePlayer = globalThis.JarvisVisualDelivery.mediaAdapter(youtubePlayer);
      const player=youtubePlayer;
      if(!playback.own(player,()=>{
        if(player!==youtubePlayer)return;
        clearYoutubeProgress();player.close();youtubePlayer=null;
        youtubeState.current=null;youtubeRecordedStart=false;
      }))return;
      void youtubePlayer.load(video.videoId);
    };
    const loadYoutubeSection = async (section = youtubeState.section, append = false) => {
      if (!youtube.paired() || !youtubeState.sessionVerified) { youtubeRequestGate.cancel(); youtubeState.status = youtubeState.sessionReady ? 'Verify this JARVIS device session before loading YouTube.' : 'Checking the saved JARVIS device session…'; render(hud.snapshot()); return; }
      if (youtubeState.current) leaveYoutubePlayer();
      const queryKey = section === 'home' ? '' : youtubeState.query.trim();
      const requestKey = `${section}|${queryKey}|${append ? youtubeState.pageToken : ''}`;
      const loadRequest = youtubeRequestGate.begin(requestKey);
      if (!loadRequest) return;
      youtubeState.section = section; youtubeState.status = section === 'shorts' ? 'Searching embeddable videos matching #shorts. This is not an official Shorts feed.' : 'Loading YouTube…';
      if (!append) { youtubeState.videos = []; youtubeState.channels = []; youtubeState.subscriptions = []; youtubeState.history = []; youtubeState.pageToken = ''; youtubeState.loadSucceeded = false; youtubeState.errorCode = ''; }
      render(hud.snapshot());
      try {
        if (section === 'home' || section === 'search' || section === 'shorts') {
          const query = section === 'home' ? '' : (youtubeState.query.trim() || (section === 'shorts' ? 'popular' : ''));
          if (section !== 'home' && !query) throw new Error('Enter a search query.');
          if (section === 'search' || section === 'shorts') await youtube.recordSearch(query).catch(() => {});
          const searchQuery = section === 'shorts' ? `${query} #shorts` : query;
          const data = section === 'home' ? await youtube.home(youtubeState.pageToken, loadRequest.signal) : await youtube.search(searchQuery, youtubeState.pageToken, loadRequest.signal);
          if (!loadRequest.isCurrent()) return;
          const newVideos = Array.isArray(data.videos) ? data.videos : [];
          youtubeState.videos = append ? [...youtubeState.videos, ...newVideos.filter((video) => !youtubeState.videos.some((old) => old.videoId === video.videoId))] : newVideos;
          youtubeState.channels = append ? youtubeState.channels : (Array.isArray(data.channels) ? data.channels : []);
          youtubeState.pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : '';
          youtubeState.loadSucceeded = true;
          youtubeState.status = section === 'home' ? (data.message || 'Recent authorized YouTube account activity; not official watch history or YouTube recommendations.') : section === 'shorts' ? 'Showing one embeddable result matching #shorts. This is not a complete official Shorts feed.' : `Search results for “${query}”.`;
          if (section === 'shorts' && !append && newVideos.length) {
            youtubeState.status = 'Opening one embeddable #shorts search result. This is not a complete official Shorts feed.';
            loadRequest.finish();
            openYoutubeVideo(newVideos[0]);
            return;
          }
        } else if (section === 'subscriptions') {
          const data = await youtube.subscriptions(youtubeState.pageToken, loadRequest.signal);
          if (!loadRequest.isCurrent()) return;
          const newChannels = Array.isArray(data.subscriptions) ? data.subscriptions : [];
          youtubeState.subscriptions = append ? [...youtubeState.subscriptions, ...newChannels.filter((channel) => !youtubeState.subscriptions.some((old) => old.channelId === channel.channelId))] : newChannels;
          youtubeState.pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : '';
          youtubeState.loadSucceeded = true;
          youtubeState.status = youtubeState.subscriptions.length ? 'Channels authorized by the connected YouTube account.' : 'Subscription list loaded.';
        } else if (section === 'history') {
          const data = await youtube.history(loadRequest.signal); if (!loadRequest.isCurrent()) return; youtubeState.history = Array.isArray(data.items) ? data.items : [];
          youtubeState.status = data.disclaimer || 'JARVIS watch history only; this is not YouTube’s official watch history.';
        } else if (section === 'favorites') {
          const data = await youtube.favorites(loadRequest.signal); if (!loadRequest.isCurrent()) return; youtubeState.favorites = Array.isArray(data.items) ? data.items : [];
          youtubeState.status = 'Saved videos for this connected Google account.';
        } else if (section === 'account') {
          const data = await youtube.account(loadRequest.signal); if (!loadRequest.isCurrent()) return; youtubeState.status = data.connected ? `Connected as ${data.email || 'Google account'}. Manage access and devices on your iPhone.` : 'Connect a Google account on the iPhone connection page.';
          youtubeState.account = data.connected ? { email: data.email } : null;
        }
      } catch (error) { if (!loadRequest.isCurrent() || error?.name === 'AbortError') return; youtubeState.status = error.message || 'YouTube is temporarily unavailable. Try again.'; youtubeState.errorCode = error.code || ''; youtubeState.needsReauth = ['GOOGLE_REAUTH_REQUIRED', 'YOUTUBE_SCOPE_REQUIRED'].includes(youtubeState.errorCode); youtubeState.sessionVerified = youtube.paired(); }
      finally { loadRequest.finish(); }
      if (!loadRequest.isCurrent()) return;
      render(hud.snapshot());
    };
    const checkYoutubePairing = async () => {
      if (youtubePairCheckBusy || !youtubeState.pairing) return;
      youtubePairCheckBusy = true;
      try {
        const result = await youtube.checkPairing();
        if (!result.paired) return;
        if (youtubePairTimer) clearInterval(youtubePairTimer); youtubePairTimer = null;
        youtubeState.pairing = null;
        youtubeState.sessionReady = true; youtubeState.sessionVerified = true; youtubeState.needsReauth = false;
        youtubeState.status = 'YouTube connected. Loading your account…';
        await loadYoutubeSection('subscriptions');
      } catch (error) {
        if (youtubePairTimer) clearInterval(youtubePairTimer); youtubePairTimer = null;
        youtubeState.pairing = null;
        youtubeState.status = error.message || 'Pairing expired or failed. Start a new request.';
        render(hud.snapshot());
      } finally { youtubePairCheckBusy = false; }
    };
    const documentTarget = (appId, command) => {
      const number = Number((String(command || '').match(/\b(\d{1,2})\b/) || [])[1]);
      if (!Number.isInteger(number) || number < 1 || number > 10) return null;
      if (appId === 'drive') return { target: /OPEN FOLDER/i.test(command) ? 'folder' : 'drive', number };
      if (appId === 'documents') return { target: 'document', number };
      if (appId === 'sheets') return { target: 'spreadsheet', number };
      return null;
    };
    const documentPreviewResult = async (appId, command, signal, requestedWindow = {}) => {
      const selected = documentTarget(appId, command);
      if (!selected || !googleConnectors?.paired() || typeof googleConnectors.documentPreview !== 'function') return null;
      const timeZone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'UTC'; } })();
      const view = googleAppViews[appId];
      const window = appId === 'sheets' && view?.sheetWindow ? view.sheetWindow : {};
      const value = await googleConnectors.documentPreview({ ...selected, timeZone, ...window, ...requestedWindow, signal });
      if(value?.resourceRef)view.documentReference=value.resourceRef;
      if (value?.state === 'rendered' && value.viewer) return { content: value.viewer.text || '', status: 'completed', viewer: value.viewer, viewerStatus: { present: true, kind: value.receipt?.viewer || value.viewer.kind, textChars: value.receipt?.textChars || 0, blocks: value.receipt?.blocks || 0, rows: value.receipt?.rows || 0, tabs: value.receipt?.tabs || 0 } };
      if (value?.state === 'folder') return { content: (value.entries || []).map((entry) => `${entry.number}. ${entry.kind === 'folder' ? '[FOLDER] FOLDER' : 'FILE'} ${entry.number}`).join('\n'), status: 'completed', documentFolder: true };
      if (value?.state === 'binary' && value?.format?.family === 'pdf' && typeof googleConnectors.documentRange === 'function') { const first = await googleConnectors.documentRange(selected.number, 0, 262144, { signal }); if (first?.state === 'content' && first.mime === 'application/pdf' && first.start === 0 && Number.isSafeInteger(first.total)) return { content: '', status: 'completed', binary: { kind: 'pdf-range', number: selected.number, first: first.bytes, total: first.total, requestRange: (offset, length, options) => googleConnectors.documentRange(selected.number, offset, length, options) } }; return { content: '', status: first?.state === 'unavailable' ? 'temporary_error' : 'unsupported', ...(first?.diagnostic ? { transportDiagnostic: first.diagnostic } : {}) }; }
      if (value?.state === 'binary' && typeof googleConnectors.documentContent === 'function') { const content = await googleConnectors.documentContent(selected.number, { signal }); if (content?.state === 'content' && content.blob instanceof Blob) return { content: '', status: 'completed', binary: { blob: content.blob, mime: content.mime, total: content.total } }; return { content: '', status: ['too_large', 'unsupported', 'range_unsupported'].includes(content?.state) ? 'unsupported' : 'temporary_error' }; }
      // A transport-successful selection with no viewer is a rendering
      // failure, not a completed document. Explicit supported failure states
      // remain visible; an otherwise unavailable payload retains the existing
      // CONTENT DID NOT RENDER diagnostic path.
      const state = typeof value?.state === 'string' ? value.state : 'unavailable';
      return { content: '', status: ['unsupported', 'needs_selection', 'empty', 'not_authorized'].includes(state) ? state : 'completed' };
    };
    const runGoogleAppCommand = async (appId, command, detail = false) => {
      const screen = GOOGLE_APP_SCREENS[appId], view = googleAppViews[appId];
      if (!screen || !view || view.busy || !activity.foreground() || hud.snapshot().mediaAppId!==appId) return;
      const message = String(command || '').trim();
      if (!message || message.length > 1200) { view.status = `${screen.title} REQUEST IS UNAVAILABLE`; render(hud.snapshot()); return; }
      const scope = visualScope, operation = (view.operation || 0) + 1; view.operation = operation;
      if (scope && !scope.valid()) return;
      const retainedCalendar = detail ? view.calendar : null;
      view.busy = true; view.result = ''; view.calendar = retainedCalendar; view.status = detail ? `LOADING ${screen.itemLabel}…` : `LOADING ${screen.collection}…`; render(hud.snapshot());
      try {
        // A relay-paired device uses the newer device-scoped transport. A
        // device approved before 050ae11 has no persisted relay credential,
        // so it keeps the owner-verified, fixed read-only route instead. That
        // route validates the same parent phone session on every request and
        // seals selection context server-side; it cannot manage OAuth, pair
        // devices, or expose a provider resource identifier.
        const foreground=activity.current();
        const performRead = async (signal) => {
          if(!foreground?.valid()||signal?.aborted)throw new Error('Read cancelled.');
          if (appId === 'gmail' && managedGmail) return readAuthorizedGmail(message, signal);
          if (!googleConnectors?.paired()) await googleAppsActions.restore();
          if(!foreground.valid()||signal?.aborted)throw new Error('Read cancelled.');
          const documentPreview = detail ? await documentPreviewResult(appId, message, signal) : null;
          if (documentPreview) return documentPreview;
          if (googleConnectors?.paired()) return googleConnectors.runCommand(message, { structured: true, signal });
          if (!deviceApps) { view.status = `${screen.title} IS NOT CONFIGURED IN THIS HUD RELEASE`; return null; }
          if (!deviceAppsReady) { await deviceApps.authorize(); deviceAppsReady = true; }
          return deviceApps.readCommand(message, { signal });
        };
        let result;
        const read = () => scope ? scope.request('google:' + appId, performRead) : performRead();
        try { result = await read(); }
        catch (error) {
          // Google reads are fixed, idempotent requests. A single bounded
          // retry absorbs a transient Worker/provider 5xx without changing
          // authorization, selection context, or any account state.
          if (!Number.isInteger(error?.status) || error.status < 500 || error.status > 599) throw error;
          result = await read();
        }
        if (scope && (!scope.valid() || scope !== visualScope) || operation !== view.operation) return;
        if(appId==='gmail'&&!detail)view.mailbox=typeof result?.mailbox?.hasNext==='boolean'&&typeof result?.mailbox?.hasPrevious==='boolean'?{hasNext:result.mailbox.hasNext,hasPrevious:result.mailbox.hasPrevious}:null;
        view.binary?.dispose?.(); view.result = String(result?.content || 'No matching information was found.'); view.calendar = result?.calendar || retainedCalendar || null; view.email = result?.email && typeof result.email.body === 'string' ? result.email : null; view.viewer = safeGoogleViewer(result?.viewer); view.binary = result?.binary && (result.binary.kind === 'pdf-range' || result.binary.blob instanceof Blob) ? result.binary : null; view.transportDiagnostic = result?.transportDiagnostic || null; if (['sheets','documents','drive'].includes(appId) && detail) view.documentNumber = documentTarget(appId, message)?.number || view.documentNumber || 1;
        const receivedStatus = safeViewerStatus(result?.viewerStatus);
        if (receivedStatus) view.viewerStatus = receivedStatus;
        else if (view.viewer) view.viewerStatus = { present: true, kind: view.viewer.kind, textChars: view.viewer.text.length, blocks: view.viewer.blocks?.length || 0, rows: view.viewer.sheet?.rows?.length || 0, tabs: view.viewer.sheet?.tabs?.length || 0 };
        else if (view.binary) view.viewerStatus = { present: true, kind: 'document', textChars: 0, blocks: 0, rows: 0, tabs: 0 };
        else if (view.email) view.viewerStatus = { present: true, kind: 'email', textChars: view.email.body.length, blocks: 0, rows: 0, tabs: 0 };
        else view.viewerStatus = { present: false, kind: 'none', textChars: 0, blocks: 0, rows: 0, tabs: 0 };
        view.detail = result?.documentFolder ? false : detail;
        view.email = safeGoogleEmail(view.email);
        if(appId==='gmail'&&detail)view.emailNumber=Number(message.match(/READ EMAIL (\d+)/i)?.[1])||view.emailNumber||1;
        if (appId === 'calendar' && detail && view.calendar) {
          const selected = view.calendar.events.find((event) => String(message).match(new RegExp(`\\b${event.number}\\b`)));
          if (selected && !selected.allDay) {
            const range = calendarDisplayRange(selected.start, selected.end, view.calendar.timeZone);
            if (range && !view.result.includes(range)) view.result = `${range}\n${view.result}`;
          }
        }
        const hasPresentation = Boolean(view.viewer || view.binary || (appId === 'gmail' && view.email));
        const declaredOutcome = String(result?.status || 'completed');
        const receivedOutcomeInsteadOfViewer = new Set(['empty', 'unsupported', 'unavailable', 'invalid_request', 'needs_selection', 'reconnect_required', 'not_authorized', 'scope_denied', 'permission_denied', 'api_unavailable', 'temporary_error']).has(declaredOutcome);
        // Receipt state is deliberately per app. A successful Sheet must
        // never be reported while rendering a Task (or any other app).
        view.viewerReceipt = { appId: screen.title, detail: Boolean(detail), dataReceived: hasPresentation, rendered: false, ...view.viewerStatus };
        view.status = detail && !hasPresentation && !receivedOutcomeInsteadOfViewer ? `${screen.title} · CONTENT DID NOT RENDER · RETRY OR CHECK STAGING DIAGNOSTICS` : googleAppOutcomeLabel(screen.title, result);
      } catch (error) {
        if (scope && (!scope.valid() || scope !== visualScope) || operation !== view.operation) return;
        if (error?.status === 401) deviceAppsReady = false;
        // The staging screen intentionally exposes only a bounded transport
        // receipt.  It never includes a URL, account data, cookie, token, or
        // server error text, but makes a physical-device failure actionable.
        view.transportDiagnostic = { stage: ownerAppsDiagnostics.lastStage, status: ownerAppsDiagnostics.lastStatus, category: ownerAppsDiagnostics.category };
        view.status = googleAppFailureLabel(screen.title, error);
      } finally { if ((!scope || scope.valid() && scope === visualScope) && operation === view.operation) { view.busy = false; render(hud.snapshot()); } }
    };
    const loadGoogleBrowser = (appId) => { const view = googleAppViews[appId]; if (view) void runGoogleAppCommand(appId, googleBrowseCommand(appId, view), false); };
    const weatherApi=globalThis.jarvisWeather;
    const weatherClient=weatherApi?.createClient({isUnlocked:()=>document.body?.dataset?.jarvisSession==='authenticated'});
    const weather={initialized:false,busy:false,report:null,status:'',generation:0};
    const readWeather=async()=>{
      if(weather.busy||!weatherClient)return;
      const generation=++weather.generation;weather.busy=true;weather.status='Loading weather…';render(hud.snapshot());
      try{const report=await weatherClient.read();if(generation!==weather.generation)return;weather.report=report;weather.status=report.forecastError?'Current conditions available · forecast temporarily unavailable.':'Read-only weather · forecast in 3-hour samples';}
      catch(error){if(generation===weather.generation){weather.report=null;weather.status=weatherApi.errorText(error.message);}}
      finally{if(generation===weather.generation){weather.busy=false;render(hud.snapshot());}}
    };
    const slack={initialized:false,busy:false,kind:'channels',items:[],next:null,selected:null,status:'',generation:0,channels:null,cooldownUntil:0,showOtherChannels:false};
    const readSlack=async(selection=null,kind=slack.kind)=>{
      if(slack.busy)return;
      if(slack.cooldownUntil>Date.now()){slack.status=`Slack cooldown: wait ${Math.ceil((slack.cooldownUntil-Date.now())/1000)} seconds, then Refresh.`;render(hud.snapshot());return;}
      if(slack.kind!==kind)slack.items=[];
      slack.kind=kind;slack.selected=selection;
      const generation=++slack.generation;slack.controller?.abort();slack.controller=new AbortController();slack.busy=true;slack.status='Loading Slack…';render(hud.snapshot());
      try{
        if(document.body?.dataset?.jarvisSession!=='authenticated')throw Error('Unlock JARVIS to read Slack.');
        const auth=await fetch('https://jarvis-auth-staging.hlao-xiong.workers.dev/v1/connect/slack-read/handoff',{method:'POST',credentials:'include',headers:{'X-Jarvis-HUD':'slack-read'},cache:'no-store',referrerPolicy:'no-referrer',signal:slack.controller.signal});
        const handoff=await auth.json();
        if(!auth.ok||typeof handoff.handoff!=='string')throw Error('Your glasses session could not be validated. Unlock JARVIS and retry.');
        const response=await fetch('https://jarvis-connect-staging.hlao-xiong.workers.dev/v1/device/slack/read',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json','X-Jarvis-Slack-Handoff':handoff.handoff},body:JSON.stringify(selection?{selection}:{operation:'channels'}),cache:'no-store',referrerPolicy:'no-referrer',signal:slack.controller.signal});
        const result=await response.json();
        if(generation!==slack.generation)return;
        if(!response.ok){
          if(response.status===429){const delay=Number(response.headers.get('Retry-After'));slack.cooldownUntil=Date.now()+1000*(Number.isFinite(delay)&&delay>0?Math.min(delay,86400):60);}
          const labels={SLACK_NOT_IN_CHANNEL:'The Slack bot is not in this channel. Add the existing JARVIS Connect Staging app to this channel in Slack on your phone.',SLACK_CHANNEL_UNAVAILABLE:'This channel is unavailable to the connected Slack bot.',SLACK_SCOPE_MISSING:'Slack rejected the existing grant. Review this connection on the phone; no permissions were changed.',SLACK_TOKEN_INVALID:'Slack rejected its token. Review the connection on your phone.',SLACK_TOKEN_REVOKED:'Slack access was revoked. Review the connection on your phone.',SLACK_ACCOUNT_INACTIVE:'The Slack workspace or bot account is inactive.',PROVIDER_NOT_CONNECTED:'Connect Slack from your phone.'};
          const diagnostic=result.diagnostic;
          const detail=diagnostic&&/^slack-(channels|history)$/.test(diagnostic.stage)&&/^[A-Za-z0-9_]{1,60}$/.test(diagnostic.category)?` STEP ${diagnostic.stage} · HTTP ${Number.isInteger(diagnostic.http)?diagnostic.http:'none'} · ${diagnostic.category}`:'';
          throw Error((response.status===429?`Slack cooldown: wait ${Math.ceil((slack.cooldownUntil-Date.now())/1000)} seconds, then Refresh.`:labels[result.code]||'Slack read unavailable. Code: '+(result.code||'NETWORK'))+detail);
        }
        if(!['channels','messages'].includes(result.kind)||!Array.isArray(result.items))throw Error('Slack response is unavailable.');
        slack.kind=result.kind;slack.items=result.kind==='channels'?[...new Map(result.items.map((item,index)=>[item.key||item.selection||index,item])).values()]:result.items;slack.next=result.next;slack.selected=selection;
        if(result.kind==='channels')slack.channels={items:slack.items,next:result.next,selection,expiresAt:Date.now()+600000};
        slack.status=result.items.length?'Read-only':'No '+result.kind+' found.';
      }catch(error){if(generation===slack.generation){slack.items=[];slack.next=null;slack.status=error.message||'Slack network error. Refresh to retry.';}}
      finally{if(generation===slack.generation){slack.busy=false;render(hud.snapshot());}}
    };
    const chatReadApps=new Set();
    const managed=authConfig.applicationManagement===true&&Boolean(globalThis.JarvisAppManagement);
    const appClient=managed?globalThis.JarvisAppManagement.createClient({youtubeManaged:authConfig.youtubeManagement===true}):null;
    const connectView={app:'',tool:'',input:{},result:null,status:'',busy:false,generation:0,youtubeHistory:[],youtubeIndex:-1,youtubeQuery:'',youtubePlayOnReady:false};
    const readConnect=async(app,tool,input={limit:10},navigation=null)=>{
      if(!appClient||connectView.busy||!activity.foreground()||hud.snapshot().mediaAppId!==app.id)return;const generation=++connectView.generation;Object.assign(connectView,{app:app.id,tool,input,busy:true,status:'Loading read-only content…',youtubePlayOnReady:false});render(hud.snapshot());
      try{const result=await visualScope.request('connect:'+app.id,signal=>appClient.read(app.id,tool,input,signal));if(generation!==connectView.generation)return;connectView.result=result;connectView.status=result.items.length?'Read-only bounded content':'No results.';
        if(app.id==='youtube'){connectView.youtubePlayOnReady=tool==='get_video'&&navigation===null;if(Number.isInteger(navigation))connectView.youtubeIndex=navigation;else if(navigation!=='refresh'){const entry={tool,input:{...input}},previous=connectView.youtubeHistory[connectView.youtubeIndex];if(!previous||JSON.stringify(previous)!==JSON.stringify(entry)){connectView.youtubeHistory=connectView.youtubeHistory.slice(0,connectView.youtubeIndex+1);connectView.youtubeHistory.push(entry);if(connectView.youtubeHistory.length>16)connectView.youtubeHistory.shift();connectView.youtubeIndex=connectView.youtubeHistory.length-1;}}}}
      catch(error){if(generation===connectView.generation){connectView.result=null;connectView.status='Content unavailable. Code: '+(error.message||'APP_SERVICE_UNAVAILABLE');}}
      finally{if(generation===connectView.generation){connectView.busy=false;render(hud.snapshot());}}
    };

    // Native YouTube presentation from the pre-managed screen. Authorization and
    // selected references still come exclusively from the approved-device API.
    const renderManagedYoutube=(app,make)=>{
      const action=(label,run,className='action')=>{const button=make('button',className,label);button.type='button';button.dataset.appFocus='true';button.disabled=connectView.busy;button.addEventListener('click',run);return button;};
      const toolAvailable=id=>app.tools.some(tool=>tool.id===id);
      if(connectView.app!==app.id){Object.assign(connectView,{app:app.id,result:null,youtubeHistory:[],youtubeIndex:-1,youtubeQuery:''});queueMicrotask(()=>void readConnect(app,'list_subscriptions'));}
      const header=make('header','hud-youtube-header',''),brand=make('div','hud-youtube-brand',''),mark=make('span','hud-youtube-mark','▶');mark.setAttribute('aria-hidden','true');brand.append(mark,make('h1','hud-youtube-title','YouTube'));
      const account=make('span','hud-youtube-account-control','CONNECTED');account.setAttribute('aria-label','YouTube account managed on phone');header.append(brand,account);
      const status=make('p','status hud-youtube-status',connectView.status||'Read-only YouTube');
      const form=document.createElement('form');form.className='hud-youtube-search';const query=make('input','','');query.type='search';query.maxLength=100;query.value=connectView.youtubeQuery;query.placeholder='Search videos, channels, or topics';query.setAttribute('aria-label','Search YouTube');query.dataset.appFocus='true';query.disabled=connectView.busy||!toolAvailable('search_videos');
      const search=action('SEARCH',()=>{},'action hud-youtube-search-button');search.type='submit';search.disabled=query.disabled;form.append(query,search);form.addEventListener('submit',event=>{event.preventDefault();const value=query.value.trim();if(!value||value.length>100){status.textContent='Enter a search of 1 to 100 characters.';return;}connectView.youtubeQuery=value;void readConnect(app,'search_videos',{query:value,limit:10});});
      const nav=make('nav','hud-youtube-nav','');nav.setAttribute('aria-label','YouTube sections');for(const [id,title] of [['list_subscriptions','SUBSCRIPTIONS'],['search_videos','SHORTS']]){if(!toolAvailable(id))continue;const button=action(title,()=>void readConnect(app,id,id==='search_videos'?{query:'#shorts',limit:10}:{limit:10}),'action hud-youtube-tab');button.setAttribute('aria-pressed',String(connectView.tool===id&&(id!=='search_videos'||connectView.input.query==='#shorts')));nav.append(button);}
      outlet.append(header,status,form,nav);
      const result=connectView.busy?null:connectView.result,video=connectView.tool==='get_video'?result?.items?.[0]:null;
      let playControl;
      if(video?.media?.provider==='youtube'&&/^[A-Za-z0-9_-]{11}$/.test(video.media.id)){
        const host=make('section','hud-youtube-media','');host.tabIndex=0;host.dataset.appFocus='true';host.setAttribute('aria-label','YouTube video player');outlet.append(make('h2','hud-youtube-video-title',video.title||'YouTube video'),host);
        const id=video.media.id,resource='youtube-video-'+id,scope=visualScope,shouldStart=connectView.youtubePlayOnReady;
        connectView.youtubePlayOnReady=false;
        let playCurrent;
        playControl=action('PLAY',()=>playCurrent?.());playControl.disabled=true;
        queueMicrotask(()=>void mountVisual(host,{version:1,type:'media',title:video.title||'YouTube video',resource,coverage:{complete:true}},connectView,{nativeControls:true,openMedia:async requested=>{
          if(requested!==resource||scope!==visualScope||!scope.valid()||!host.isConnected)throw Error('MEDIA_UNAUTHORIZED');
          const container=make('div','hud-youtube-player-shell',''),target=make('div','','');container.append(target);host.append(container);
          const authorized=()=>host.isConnected&&scope===visualScope&&scope.valid()&&hud.apps().some(a=>a.id===app.id&&a.revision===app.revision);
          const stopAutomaticPlayback=()=>{visibility?.disconnect();visibility=null;};
          let visibility;
          const player=globalThis.jarvisYouTube.createPlayerController({document,window:globalThis,container:target,onStateChange:event=>{
            if(event.state==='closed'||event.state==='error')stopAutomaticPlayback();
            if(!authorized())return;
            status.textContent=event.detail||event.state;
            if(event.state==='error'||event.state==='closed')playControl.disabled=true;
            if(event.state!=='ready')return;
            playControl.disabled=false;
            const frame=container.querySelector('iframe');
            // Try once for a new selection, when the actual player is visible.
            // The browser may still require direct interaction with the iframe.
            if(!shouldStart||!frame||document.hidden||typeof globalThis.IntersectionObserver!=='function')return;
            visibility=new globalThis.IntersectionObserver(entries=>{
              if(!visibility||!entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>0.5))return;
              stopAutomaticPlayback();
              if(authorized()&&!document.hidden)player.play();
            },{threshold:0.51});
            visibility.observe(frame);
          }}),unregister=scope.register(()=>player.close());connectView.pendingMedia=player;
          playCurrent=()=>{if(authorized()){stopAutomaticPlayback();player.play();}};
          host.addEventListener('keydown',event=>{if(event.target!==host||!['Enter',' '].includes(event.key))return;event.preventDefault();event.stopPropagation();if(event.key==='Enter')playCurrent();else if(authorized())player.pause();});
          try{if(await player.load(id)!==true||!host.isConnected||scope!==visualScope||!scope.valid()||!hud.apps().some(a=>a.id===app.id&&a.revision===app.revision)){player.close();throw Error('MEDIA_UNAVAILABLE');}return player;}finally{unregister();if(connectView.pendingMedia===player)connectView.pendingMedia=null;}
        }}).then(()=>{if(host.isConnected){host.focus({preventScroll:true});host.scrollIntoView({block:'center'});}}).catch(()=>{if(host.isConnected)host.textContent='Playback unavailable. Refresh or Back.';}));
      }else if(result){
        const results=make('div','hud-youtube-results','');results.setAttribute('aria-live','polite');
        for(const item of result.items){const button=action('',()=>{if(!item.selection)return;void readConnect(app,item.type==='channel'?'list_channel_videos':'get_video',{selection:item.selection,limit:10});},'hud-youtube-result');button.setAttribute('aria-label',item.title||'YouTube');const copy=make('span','hud-youtube-result-copy','');copy.append(make('strong','hud-youtube-result-title',item.title||'YouTube'),make('small','hud-youtube-result-channel',item.type==='channel'?'CHANNEL · SELECT FOR RECENT VIDEOS':item.text||'YouTube'));button.append(copy);button.disabled=connectView.busy||!item.selection;results.append(button);}
        if(!result.items.length)results.append(make('p','copy','No results. Try another search.'));outlet.append(results);
        if(result.next)outlet.append(action('LOAD MORE',()=>void readConnect(app,connectView.tool,{...connectView.input,selection:result.next})));
      }
      const navigation=make('nav','hud-youtube-browse','');navigation.setAttribute('aria-label','YouTube navigation');
      for(const [label,delta] of [['BACK',-1],['FORWARD',1]]){const index=connectView.youtubeIndex+delta,entry=connectView.youtubeHistory[index],button=action(label,()=>{if(entry)void readConnect(app,entry.tool,entry.input,index);});button.disabled=connectView.busy||!entry;navigation.append(button);}
      navigation.append(action('REFRESH',()=>void readConnect(app,connectView.tool||'list_subscriptions',connectView.input,'refresh')));
      if(playControl)navigation.append(playControl);
      const back=action('BACK TO MEDIA',()=>hud.leaveConnect('media'));back.disabled=false;const main=action('MAIN MENU',()=>hud.leaveConnect('menu'));main.disabled=false;outlet.append(navigation,back,main);
    };

    const invalidateApplications=ids=>{
      if(ids.some(id=>chatReadApps.has(id))){
        chatRequestGeneration++;chatBusy=false;pendingChatMessage='';retryChatMessage='';lastGoogleApp='';lastGmailSubjects=[];lastGoogleOperation=null;
        const kept={glm:visibleTranscript.entries('glm').filter(item=>!(item.kind==='google'&&ids.some(id=>GOOGLE_APP_SCREENS[id])||item.kind==='weather'&&ids.includes('weather'))),granite:visibleTranscript.entries('granite')};visibleTranscript.clear();for(const conversation of ['glm','granite'])for(const item of kept[conversation])visibleTranscript.append(conversation,item);
        if(ids.some(id=>GOOGLE_APP_SCREENS[id]))conversations.glm=conversations.glm.filter(item=>item.kind!=='google');for(const id of ids)chatReadApps.delete(id);
      }
      for(const id of ids){visualScope?.cancel('google:'+id);visualScope?.cancel('connect:'+id);
        const view=googleAppViews[id];if(view){view.operation=(view.operation||0)+1;view.closePdf?.();view.pdfPositions?.clear();view.binary?.dispose?.();view.universal?.dispose?.();Object.assign(view,{busy:false,status:'',result:'',calendar:null,email:null,viewer:null,binary:null,viewerStatus:null,viewerReceipt:null,transportDiagnostic:null,mailbox:null,initialized:false,detail:false,sheetWindow:null,documentReference:null});}
        if(id==='slack'){slack.generation++;slack.controller?.abort();slack.universal?.dispose?.();Object.assign(slack,{items:[],channels:null,next:null,selected:null,initialized:false,busy:false,status:''});}
        if(id==='weather'){weather.generation++;weatherClient?.clear();Object.assign(weather,{initialized:false,busy:false,report:null,status:''});}
        if(connectView.app===id){connectView.generation++;connectView.pendingMedia?.close?.();connectView.pendingMedia=null;connectView.universal?.dispose?.();Object.assign(connectView,{app:'',result:null,busy:false,status:'',youtubeHistory:[],youtubeIndex:-1,youtubeQuery:''});}
      }
    };
    // Only a view using managed data needs the catalog. Keep revocation
    // checks while a managed view is active, then revalidate before showing it again.
    let catalogSync, catalogActive=false, menuEntered=false;
    let pausingCatalog=false, needsCatalog=false;
    // Suspend network and presentation, without treating navigation as revocation.
    // Invalidation on logout, removal and revision changes remains unconditional.
    const pauseCatalog=()=>{
      pausingCatalog=true;needsCatalog=true;
      try{catalogSync.clear(true)}finally{pausingCatalog=false}
    };
    const updateCatalogInterest=screen=>{
      if(!catalogSync)return;
      const next=activity.foreground()&&!['welcome','menu','detail'].includes(screen);
      // Warm the Media shortcuts once on entry, without an idle timer.
      const entering=screen==='menu'&&!menuEntered;
      if(menuEntered&&screen!=='menu')catalogSync.cancelPending();
      menuEntered=screen==='menu';
      if(entering&&!next&&!catalogActive&&activity.foreground()){
        catalogActive=true;
        try{void catalogSync.check()}finally{catalogActive=false}
      }
      if(next===catalogActive)return;
      catalogActive=next;
      if(next)void catalogSync.check();
      else pauseCatalog()
    };
    const render = (state) => {
      if(!sessionReady()||document.hidden||document.visibilityState==='hidden')return;
      const view=activity.enter(state.screen+'/' + (state.mediaAppId||''));
      updateCatalogInterest(state.screen);
      if(catalogActive&&needsCatalog){
        connectView.pendingMedia?.close?.();connectView.pendingMedia=null;
        connectView.universal?.dispose?.();connectView.universal=null;
        outlet.replaceChildren();outlet.textContent='Checking access…';
        return
      }
      if(view&&catalogActive&&!view.watch){
        view.watch=true;
        const watch=()=>view.later('catalog',5000,()=>{void catalogSync.check();watch()});
        watch()
      }
      if(view&&!view.entered){
        view.entered=true;
        if(state.screen==='connect-apps'&&!googleConnectors?.paired())view.later('google',0,()=>void googleAppsActions.restore());
        if(state.screen==='youtube'&&authConfig.youtubeManagement!==true&&!youtubeState.sessionReady)
          view.later('youtube',0,()=>void restoreYoutubeSession().catch(()=>{youtubeState.sessionReady=true;youtubeState.status='Retry connection.';if(view.valid())render(hud.snapshot())}));
        const app=state.mediaAppId;
        view.own('reads',()=>{
          if(app){
            visualScope?.cancel('google:'+app);visualScope?.cancel('connect:'+app);
            if(app==='slack'&&slack.busy){slack.controller?.abort();slack.generation++;slack.busy=false;slack.initialized=false}
            if(app==='weather'&&weather.busy){weatherClient?.clear();weather.generation++;weather.busy=false;weather.initialized=false}
            if(connectView.app===app&&connectView.busy){connectView.generation++;connectView.busy=false;connectView.app=''}
            const google=googleAppViews[app];
            if(google?.busy){google.operation++;google.busy=false;google.initialized=false}
          }
          if(state.screen==='chat'&&chatBusy){
            chatRequestGeneration++;
            chatBusy=false;
            pendingChatMessage='';
            weatherClient?.clear();
          }
          if(state.screen==='youtube')leaveYoutubePlayer();
          if(googleConnectorState.restoring&&!googleConnectorState.busy)googleConnectorState.restoring=false;
        })
      }
      outlet.classList?.toggle('youtube-mode', state.screen === 'youtube'||state.screen==='connect-app'&&state.mediaAppId==='youtube');
      outlet.classList?.toggle('google-app-mode', state.screen === 'google-app' || state.screen === 'slack' || state.screen === 'weather' || state.screen==='connect-app'&&state.mediaAppId!=='youtube');
      outlet.classList?.toggle('weather-mode',state.screen==='weather');
      slack.universal?.dispose?.(); slack.universal = null;
      for (const view of Object.values(googleAppViews)) { view.universal?.dispose?.(); view.universal = null; }
      connectView.pendingMedia?.close?.();connectView.pendingMedia=null;connectView.universal?.dispose?.();connectView.universal=null;
      outlet.replaceChildren();
      const make = (tag, className, text) => { const node = document.createElement(tag); node.className = className; node.textContent = text; return node; };
      if(state.screen==='connect-app'&&state.mediaAppId==='youtube'){
        const app=hud.apps().find(a=>a.id==='youtube');if(!app){hud.back();return;}
        renderManagedYoutube(app,make);return;
      }
      if(state.screen==='connect-app'){
        const app=hud.apps().find(a=>a.id===state.mediaAppId);if(!app){hud.back();return;}
        outlet.append(make('h1','detail-title',app.title),make('p','status',connectView.app===app.id?connectView.status:'Read-only application'));
        const control=(label,run)=>{const button=make('button','action',label);button.type='button';button.dataset.appFocus='true';button.disabled=connectView.busy;button.addEventListener('click',run);outlet.append(button);return button;};
        for(const tool of app.tools.filter(t=>!t.needsSelection&&!(app.id==='youtube'&&t.id==='search_videos')))control(tool.title,()=>void readConnect(app,tool.id));
        if(connectView.app!==app.id&&app.tools.some(t=>!t.needsSelection)){connectView.app=app.id;connectView.result=null;queueMicrotask(()=>void readConnect(app,app.tools.find(t=>!t.needsSelection).id));}
        if(connectView.app===app.id&&connectView.result){
          const model=globalThis.JarvisVisualAdapters.fromConnect(connectView.result,{type:app.viewers.includes('tasks')?'tasks':app.viewers.includes('messages')?'messages':'files'}),host=make('section','google-viewer','');host.tabIndex=0;host.dataset.appFocus='true';host.style.cssText='max-height:45vh;overflow:auto';outlet.append(host);
          queueMicrotask(()=>void mountVisual(host,model,connectView,{select:ref=>{const selected=connectView.result.items.find(i=>i.selection===ref),choices=app.tools.filter(t=>t.needsSelection&&(app.id!=='youtube'||t.id===(selected?.type==='channel'?'list_channel_videos':'get_video')));if(app.id==='youtube'&&choices.length===1){void readConnect(app,choices[0].id,{selection:ref,limit:10});return;}for(const tool of choices)control(tool.title,()=>void readConnect(app,tool.id,{selection:ref,limit:10}));}}));
          if(connectView.result.next)control('LOAD MORE',()=>void readConnect(app,connectView.tool,{...connectView.input,selection:connectView.result.next}));
        }
        control('REFRESH',()=>void readConnect(app,connectView.tool||app.tools.find(t=>!t.needsSelection)?.id,connectView.input));
        const back=control('BACK TO MEDIA',()=>hud.back());back.disabled=false;
        const main=control('MAIN MENU',()=>{hud.back();hud.back();});main.disabled=false;return;
      }
      if(state.screen==='weather'){
        if(!weather.initialized){weather.initialized=true;queueMicrotask(()=>void readWeather());}
        outlet.append(make('h1','detail-title weather-title','WEATHER'),make('p','status weather-status',weather.status));
        if(weather.report)weatherApi.render(document,outlet,weather.report);
        else if(weatherApi)outlet.append(weatherApi.attribution(document));
        const controls=make('div','weather-actions','');
        for(const [label,run] of [['REFRESH',()=>void readWeather()],['BACK TO MEDIA',()=>hud.leaveWeather('media')],['MAIN MENU',()=>hud.leaveWeather('menu')]]){const button=make('button','action',label);button.type='button';button.dataset.appFocus='true';button.disabled=label==='REFRESH'&&weather.busy;button.addEventListener('click',run);controls.append(button);}outlet.append(controls);
        return;
      }
      if(state.screen==='slack'){
        if(!slack.initialized){slack.initialized=true;queueMicrotask(()=>void readSlack());}
        outlet.append(make('h1','detail-title','SLACK'),make('p','status',slack.status));
        const action=(label,run)=>{const button=make('button','action',label);button.type='button';button.dataset.appFocus='true';button.addEventListener('click',run);outlet.append(button);return button;};
        if(slack.kind==='channels'){
          // Membership organizes the list; it must not redefine authorization.
          // User OAuth can read public channels that the user has not joined.
          const joined=slack.items.filter(item=>item.isMember!==false),other=slack.items.filter(item=>item.isMember===false);
          if(joined.length)outlet.append(make('h2','copy','JOINED / AVAILABLE CHANNELS'));
          for(const item of joined)action('# '+item.title,()=>void readSlack(item.selection,'messages'));
          if(other.length){
            const toggle=action(`OTHER PUBLIC CHANNELS (${other.length})`,()=>{
              slack.showOtherChannels=!slack.showOtherChannels;render(hud.snapshot());
              queueMicrotask(()=>outlet.querySelector('[data-slack-other]')?.focus());
            });
            toggle.dataset.slackOther='true';toggle.setAttribute('aria-expanded',String(slack.showOtherChannels));
            if(slack.showOtherChannels){
              outlet.append(make('p','copy','Other public channels, grouped separately by membership. User-authorized channels remain readable without a bot invitation.'));
              for(const item of other)action('# '+item.title+(item.canRead===true?' · PUBLIC CHANNEL':' · BOT NOT IN CHANNEL'),()=>void readSlack(item.selection,'messages'));
            }
          }
        }else{
          const reader=make('article','google-viewer slack-message-reader','');
          reader.tabIndex=0;reader.dataset.appFocus='true';reader.setAttribute('aria-label','Slack messages');
          reader.style.cssText='max-height:45vh;overflow:auto;white-space:pre-wrap;font-size:22px;line-height:1.4';
          outlet.append(reader);
          if(visualRegistry){const model=globalThis.JarvisVisualAdapters.messages('slack',{title:'Slack',items:slack.items},{coverage:slack.next?{complete:false,limitation:'More messages available.'}:{complete:true},...(slack.next?{next:slack.next}:{})});queueMicrotask(()=>{void mountVisual(reader,model,slack).catch(()=>{if(reader.isConnected)reader.textContent='Messages could not render. Refresh to retry.';});});}
          else for(const item of slack.items)reader.append(make('p','',item.text));
        }
        if(slack.next)action('MORE '+slack.kind.toUpperCase(),()=>void readSlack(slack.next));
        const refresh=action('REFRESH',()=>void readSlack(slack.selected));refresh.disabled=slack.busy;
        action(slack.kind==='messages'?'BACK TO CHANNELS':'BACK TO MEDIA',()=>{
          if(slack.kind!=='messages'){hud.leaveSlack('media');return;}
          // Back must not consume another provider read or hit the channel
          // quota. Reuse only this unlocked document's bounded collection.
          if(slack.channels?.expiresAt>Date.now()){
            slack.generation++;slack.busy=false;slack.kind='channels';slack.items=slack.channels.items;
            slack.next=slack.channels.next;slack.selected=slack.channels.selection;slack.status='Read-only';render(hud.snapshot());
          }else void readSlack(null,'channels');
        });
        action('MAIN MENU',()=>hud.leaveSlack('menu'));
        queueMicrotask(()=>{const first=outlet.querySelector('[data-app-focus]');first?.focus();});
        return;
      }
      if (state.screen === 'welcome') {
        outlet.append(make('p', 'eyebrow', 'META RAY-BAN DISPLAY WEB APP'), make('h1', 'hero', 'JARVIS ONLINE'), make('p', 'copy', 'Standalone HUD ready. No private server connection is required for this hardware test.'), make('p', 'status', 'SYSTEM CONNECTION: STANDALONE · PRIVATE BACKEND DISABLED'));
        const begin = make('button', 'action', 'OPEN JARVIS MENU'); begin.type = 'button'; begin.addEventListener('click', () => hud.select()); outlet.append(begin); begin.focus();
        return;
      }
      if (state.screen === 'menu') {
        outlet.append(make('p', 'eyebrow', 'JARVIS MENU'));
        const menu = make('div', 'menu', '');
        MENU.forEach((item, index) => {
          const button = make('button', `menu-button${item.available ? '' : ' unavailable'}`, ''); button.type = 'button'; button.setAttribute('aria-current', String(index === state.selected));
          const title = make('strong', '', item.title); const stateText = make('small', '', item.available ? 'AVAILABLE' : 'UNAVAILABLE IN STANDALONE MODE'); button.append(title, stateText); button.addEventListener('click', () => { hud.move(index - hud.snapshot().selected); hud.select(); }); menu.append(button);
          if (index === state.selected) queueMicrotask(() => button.focus());
        });
        outlet.append(menu); return;
      }
      if (state.screen === 'media-apps') {
        outlet.append(make('p', 'eyebrow', 'JARVIS APPS'), make('h1', 'detail-title', 'MEDIA'));
        outlet.append(make('p', 'copy media-launcher-help', 'Use the Band or thumb controls to select an app. Connections, permissions, and account changes happen only in the JARVIS phone app.'));
        const grid = make('div', 'media-app-grid', ''); grid.setAttribute('aria-label', 'JARVIS app launcher');
        hud.apps().forEach((app, index) => {
          const tile = make('button', `media-app-tile${app.experience === 'status' ? ' unavailable' : ''}`, '');
          tile.type = 'button'; tile.setAttribute('aria-current', String(!state.mediaBackFocused && index === state.mediaSelected));
          tile.dataset.mediaApp = app.id;
          tile.append(make('strong', '', app.title), make('small', '', app.status));
          tile.addEventListener('click', () => { hud.chooseMedia(index); hud.select(); });
          grid.append(tile);
          if (!state.mediaBackFocused && index === state.mediaSelected) queueMicrotask(() => tile.focus());
        });
        const status = make('p', 'status media-phone-status', 'OWNER CONNECTIONS RESTORE AFTER JARVIS UNLOCK'); status.setAttribute('role', 'status');
        const backButton = make('button', 'action', 'BACK TO JARVIS MENU'); backButton.type = 'button'; backButton.setAttribute('aria-current', String(state.mediaBackFocused)); backButton.addEventListener('click', () => hud.back()); if (state.mediaBackFocused) queueMicrotask(() => backButton.focus());
        outlet.append(grid, status, backButton); return;
      }
      if (state.screen === 'media-status') {
        const app = hud.apps().find((candidate) => candidate.id === state.mediaAppId) || { title: 'JARVIS APP', status: 'UNAVAILABLE' };
        outlet.append(make('p', 'eyebrow', 'JARVIS APPS'), make('h1', 'detail-title', app.title), make('span', 'unavailable-label', app.status), make('p', 'copy', 'This app does not have an owner-scoped glasses experience yet. Do not enter provider credentials on glasses. If this service needs an account, connect or review it in the JARVIS phone app.'));
        const backButton = make('button', 'action', 'BACK TO MEDIA'); backButton.type = 'button'; backButton.addEventListener('click', () => hud.back()); outlet.append(backButton); return;
      }
      if (state.screen === 'google-app') {
        const app = GOOGLE_APP_SCREENS[state.mediaAppId], view = googleAppViews[state.mediaAppId];
        if (!app || !view) { hud.back(); return; }
        if (!view.initialized) { view.initialized = true; queueMicrotask(() => { loadGoogleBrowser(state.mediaAppId); }); }
        outlet.append(make('p', 'eyebrow', 'JARVIS APPS'), make('h1', 'detail-title', app.title));
        const collection = make('p', 'copy', state.mediaAppId === 'calendar' ? `${view.dateOffset === 0 ? 'TODAY' : view.dateOffset > 0 ? `${view.dateOffset} DAY${view.dateOffset === 1 ? '' : 'S'} AHEAD` : `${Math.abs(view.dateOffset)} DAY${Math.abs(view.dateOffset) === 1 ? '' : 'S'} AGO`} · ${localCalendarDate(view.dateOffset)}` : app.collection); collection.dataset.googleBrowser = 'true'; outlet.append(collection);
        const status = make('p', 'status', view.status); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); outlet.append(status);
        if (stagingDiagnostics && view.transportDiagnostic) outlet.append(make('p', 'google-viewer-diagnostic', `STAGING RELAY DIAGNOSTIC · STEP ${view.transportDiagnostic.stage} · HTTP ${view.transportDiagnostic.status} · ${view.transportDiagnostic.category}`));
        if (view.detail && !view.viewer && !(state.mediaAppId === 'gmail' && view.email) && view.viewerStatus) outlet.append(make('p', 'google-viewer-diagnostic', `STAGING VIEWER DIAGNOSTIC · RECEIVED ${view.viewerStatus.present ? view.viewerStatus.kind.toUpperCase() : 'NO VIEWER'} · ${view.viewerStatus.textChars} TEXT CHARS · ${view.viewerStatus.blocks} BLOCKS · ${view.viewerStatus.rows} ROWS · ${view.viewerStatus.tabs} TABS`));
        const controls = make('div', 'hud-youtube-nav', ''); controls.setAttribute('aria-label', `${app.title} browser controls`);
        const addControl = (label, action) => { const button = make('button', 'action hud-youtube-tab', label); button.type = 'button'; button.dataset.appFocus = 'true'; button.disabled = view.busy; button.addEventListener('click', action); controls.append(button); return button; };
        if (state.mediaAppId === 'calendar') {
          addControl('PREVIOUS DAY', () => { view.dateOffset -= 1; loadGoogleBrowser(state.mediaAppId); });
          addControl('TODAY', () => { view.dateOffset = 0; loadGoogleBrowser(state.mediaAppId); });
          addControl('NEXT DAY', () => { view.dateOffset += 1; loadGoogleBrowser(state.mediaAppId); });
        }
        if (view.detail) addControl(`BACK TO ${app.collection}`, () => { view.binary?.dispose?.(); view.detail = false; loadGoogleBrowser(state.mediaAppId); });
        if(state.mediaAppId==='gmail'&&!view.detail){
          if(view.mailbox?.hasPrevious)addControl('PREVIOUS EMAILS',()=>void runGoogleAppCommand('gmail','SHOW PREVIOUS EMAILS'));
          if(view.mailbox?.hasNext)addControl('NEXT EMAILS',()=>void runGoogleAppCommand('gmail','SHOW NEXT EMAILS'));
        }
        addControl('REFRESH', () => { if (view.detail) { view.detail = false; } loadGoogleBrowser(state.mediaAppId); });
        addControl('BACK TO MEDIA', () => hud.back());
        outlet.append(controls);
        if (state.mediaAppId === 'calendar' && view.calendar && !view.detail) {
          const calendarHost=make('section','calendar-shared','');outlet.append(calendarHost);
          const reference=(kind,number)=>'calendar-'+kind+'-'+String(number).padStart(10,'0');
          const model={version:1,type:'calendar',title:'Calendar',date:view.calendar.date,timeZone:view.calendar.timeZone,items:[...view.calendar.events.map(event=>({key:String(event.number),ref:reference('event',event.number),title:event.summary,start:event.start,end:event.end,allDay:event.allDay,kind:'event'})),...view.calendar.tasks.map(task=>({key:String(task.number),ref:reference('task',task.number),title:task.title,due:task.due,kind:'task'}))],coverage:{complete:false,limitation:'Bounded daily events and tasks from the approved calendar.'}};
          queueMicrotask(()=>{void mountVisual(calendarHost,model,view,{select:ref=>{const hit=/^calendar-(event|task)-(\d+)$/.exec(ref);if(hit)void runGoogleAppCommand('calendar',hit[1]==='task'?'SHOW TASK '+Number(hit[2]):app.select(Number(hit[2])),true);}}).catch(()=>{if(calendarHost.isConnected)calendarHost.textContent='Calendar could not render. Refresh to retry.';});});
        }
        if (view.result) {
          const nativeRows = state.mediaAppId !== 'calendar' && !view.detail ? googleListRows(view.result) : [];
          if (state.mediaAppId === 'contacts') nativeRows.sort((left, right) => googleRowTitle(left.title).localeCompare(googleRowTitle(right.title)));
          if (nativeRows.length) {
            const browser = make('section', `google-native-browser google-native-${state.mediaAppId}`, ''); browser.setAttribute('aria-label', `${app.title} ${googleAppNativeLabel(state.mediaAppId).toLowerCase()}`);
            browser.append(make('strong', 'google-native-caption', googleAppNativeLabel(state.mediaAppId)));
            nativeRows.forEach((item) => {
              const kind = googleRowKind(state.mediaAppId, item.title), title = googleRowTitle(item.title);
              const button = make('button', `google-native-row google-native-${kind}`, ''); button.type = 'button'; button.dataset.appFocus = 'true'; button.dataset.googleItem = String(item.number); button.disabled = view.busy;
              const icon = make('span', 'google-native-icon', kind === 'mail' ? '✉' : kind === 'contact' ? '●' : kind === 'folder' ? '▰' : kind === 'document' ? '▤' : kind === 'sheet' ? '▦' : kind === 'task' ? '✓' : '▱'); icon.setAttribute('aria-hidden', 'true');
              button.append(icon, make('span', 'google-native-index', String(item.number)), make('strong', 'google-native-title', title), ...(item.meta ? [make('small', 'google-native-meta', item.meta)] : []));
              button.setAttribute('aria-label', `${app.itemLabel} ${item.number}: ${title}${item.meta ? `, ${item.meta}` : ''}`);
              button.addEventListener('click', () => { void runGoogleAppCommand(state.mediaAppId, kind === 'folder' ? `OPEN FOLDER ${item.number}` : app.select(item.number), true); }); browser.append(button);
            });
            outlet.append(browser);
          } else if (!(state.mediaAppId === 'calendar' && view.calendar && !view.detail)) {
            const recordVisibleViewer = (element) => {
              if (!view.viewerReceipt) return;
              // "received" and "visible" are intentionally separate. A
              // typed response is not a successful glasses render until its
              // own current-app element has layout and readable text.
              const canvas=element.querySelector('canvas'),image=element.querySelector('img');
              const visible = Boolean(element.isConnected && element.getClientRects().length && (canvas?canvas.dataset.rendered==='true':image?image.complete&&image.naturalWidth>0:element.textContent.trim()));
              view.viewerReceipt.rendered = visible;
              if (!visible) {
                view.status = `${app.title} · CONTENT DID NOT RENDER · RETRY OR CHECK STAGING DIAGNOSTICS`;
                status.textContent = view.status;
              }
            };
            if (view.detail && view.binary) {
              const binary = make('article', 'google-viewer google-viewer-document', ''); binary.setAttribute('aria-label', 'Read-only document preview'); binary.tabIndex = 0; binary.dataset.appFocus = 'true'; binary.append(make('h2', 'google-viewer-title', 'AUTHORIZED DOCUMENT'));
              outlet.append(binary); if(view.viewerReceipt)view.viewerReceipt.rendered=false;
              queueMicrotask(async () => {
                try {
                  const mime = String(view.binary.mime || '').toLowerCase();
                  if (view.binary.kind === 'pdf-range' && visualRegistry && globalThis.JarvisVisualDelivery) {
                    if(!globalThis.JarvisPdfPreview?.renderRange)await import('./staging-pdf-viewer.js');
                    const source=view.binary,scope=visualScope,delivery=new globalThis.JarvisVisualDelivery.Delivery(scope),ref='pdf-'+crypto.randomUUID().replaceAll('-','');
                    delivery.register(ref,{mime:'application/pdf',read:async(offset,length,options)=>offset===0?{bytes:source.first.subarray(0,length),mime:'application/pdf',start:0,end:Math.min(source.first.length,length)-1,total:source.total}:source.requestRange(offset,length,options)});
                    source.dispose=()=>{delivery.dispose();view.universal?.dispose?.();};
                    await mountVisual(binary,{version:1,type:'pdf',title:'PDF',resource:ref,mime:'application/pdf',coverage:{complete:true}},view,{rangeSource:async requested=>{if(requested!==ref)throw Error('RESOURCE_UNAUTHORIZED');const first=await delivery.range(ref,0,262144);return {total:first.total,first:first.bytes,requestRange:(offset,length)=>delivery.range(ref,offset,length)};}});
                  }
                  else if (view.binary.kind === 'pdf-range') { if (!globalThis.JarvisPdfPreview?.renderRange) await import('./staging-pdf-viewer.js'); if (!globalThis.JarvisPdfPreview?.renderRange) throw new Error('PDF renderer unavailable'); const renderer = await globalThis.JarvisPdfPreview.renderRange(view.binary, binary); view.binary.dispose = () => renderer.dispose(); }
                  else if (mime === 'application/pdf') { if (!globalThis.JarvisPdfPreview?.render) await import('./staging-pdf-viewer.js'); if (!globalThis.JarvisPdfPreview?.render) throw new Error('PDF renderer unavailable'); const renderer = await globalThis.JarvisPdfPreview.render(view.binary.blob, binary); view.binary.dispose = () => renderer.dispose(); }
                  else if (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' && visualRegistry) { const ref='document-'+crypto.randomUUID().replaceAll('-',''); await mountVisual(binary,{version:1,type:'document',title:'Document',resource:ref,mime,coverage:{complete:false,limitation:'Read-only document preview.'}},view,{resource:async requested=>{if(requested!==ref||!visualScope.valid())throw Error('RESOURCE_UNAUTHORIZED');return {blob:view.binary.blob,mime};},openEmbeddedPdf:(pdf,blob,button)=>openProtectedPdf(view,pdf,button,{resource:async requested=>{if(requested!==pdf.ref||!visualScope.valid())throw Error('PDF_ACCESS_DENIED');return {blob,mime:'application/pdf'};}})}); }
                  else if (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' && globalThis.JarvisOfficePreview?.renderDocx) await globalThis.JarvisOfficePreview.renderDocx(view.binary.blob, binary);
                  else if (['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'application/vnd.oasis.opendocument.spreadsheet'].includes(mime) && visualRegistry) {const ref='workbook-'+crypto.randomUUID().replaceAll('-','');await mountVisual(binary,{version:1,type:'spreadsheet',title:'Workbook',resource:ref,mime,coverage:{complete:false,limitation:'Read-only workbook preview.'}},view,{resource:async requested=>{if(requested!==ref||!visualScope.valid())throw Error('RESOURCE_UNAUTHORIZED');return {blob:view.binary.blob,mime};}});}
                  else if (['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'application/vnd.oasis.opendocument.spreadsheet'].includes(mime) && globalThis.JarvisOfficePreview?.renderWorkbook) await globalThis.JarvisOfficePreview.renderWorkbook(view.binary.blob, binary);
                  else if (/^image\/(?:jpeg|png|gif|webp)$/.test(mime) && visualRegistry) { const ref='image-'+crypto.randomUUID().replaceAll('-',''); await mountVisual(binary,{version:1,type:'image',title:'Image',resource:ref,mime,coverage:{complete:true}},view,{resource:async requested=>{if(requested!==ref||!visualScope.valid())throw Error('RESOURCE_UNAUTHORIZED');return {blob:view.binary.blob,mime};}}); }
                  else if (/^text\/(?:plain|markdown|csv|tab-separated-values)$/.test(mime)) { const text = await view.binary.blob.text(); binary.replaceChildren(make('pre', 'google-viewer-line', text.slice(0, 120000))); }
                  else throw new Error('Unsupported safe document renderer');
                  binary.focus?.({ preventScroll: true }); recordVisibleViewer(binary);
                } catch { view.binary?.dispose?.(); view.binary = null; view.status = `${app.title} · CONTENT DID NOT RENDER · RETRY OR CHECK STAGING DIAGNOSTICS`; render(hud.snapshot()); }
              });
            } else if (view.detail && view.viewer) {
              const viewer = make('article', `google-viewer google-viewer-${view.viewer.kind}`, ''); viewer.setAttribute('aria-label', `Read-only ${view.viewer.kind} viewer`); viewer.tabIndex = 0; viewer.dataset.appFocus = 'true'; viewer.append(make('h2', 'google-viewer-title', view.viewer.title));
              if (view.viewer.kind === 'sheet' && visualRegistry) {
                const model=globalThis.JarvisVisualAdapters.legacyGoogle(view.viewer),number=view.documentNumber||1,resourceRef=view.documentReference;
                queueMicrotask(()=>{void mountVisual(viewer,model,view,{loadWindow:async request=>{const value=googleConnectors?.paired()?await googleConnectors.documentPreview({target:'spreadsheet',number,resourceRef,...request}):await deviceApps.readCommand('READ SHEET '+number+' ROWS '+request.rowStart+' COLUMNS '+request.columnStart+' TAB '+request.tabIndex,{signal:request.signal});return globalThis.JarvisVisualAdapters.legacyGoogle(value.viewer||value);}}).then(()=>recordVisibleViewer(viewer)).catch(()=>{if(viewer.isConnected){status.textContent=app.title+' · CONTENT DID NOT RENDER';}});});
              }
              else if (visualRegistry) {
                const type=view.viewer.kind==='task'?'tasks':view.viewer.kind==='calendar-event'?'calendar':state.mediaAppId==='contacts'?'contacts':'document';
                const model=globalThis.JarvisVisualAdapters.legacyGoogle(view.viewer,type);
                queueMicrotask(()=>{void mountVisual(viewer,model,view,{...(state.mediaAppId==='documents'&&googleConnectors?.paired()?{openPdf:(pdf,button)=>openProtectedPdf(view,pdf,button,{readRange:(offset,length,{signal})=>googleConnectors.documentRange(1,offset,length,{pdfRef:pdf.ref,signal})})}:{}),loadPage:async(cursor,{signal})=>{const hit=/^document-block-(\d{10})$/.exec(cursor);if(!hit)throw Error('CONTENT_REFERENCE_INVALID');const blockStart=Number(hit[1]),number=view.documentNumber||1;const result=googleConnectors?.paired()?await googleConnectors.documentPreview({target:'document',number,blockStart,resourceRef:view.documentReference,signal}):await deviceApps.readCommand('READ DOCUMENT '+number+' CONTENT PAGE '+(Math.floor(blockStart/50)+1),{signal});return globalThis.JarvisVisualAdapters.legacyGoogle(result.viewer||result);}}).then(()=>recordVisibleViewer(viewer)).catch(()=>{if(viewer.isConnected){view.status=app.title+' · CONTENT DID NOT RENDER';status.textContent=view.status;}});});
              } else String(view.viewer.text).split(/\n{1,2}/).filter(Boolean).forEach(line=>viewer.append(make('p','google-viewer-line',line)));
              outlet.append(viewer); recordVisibleViewer(viewer); queueMicrotask(() => { viewer.focus?.(); viewer.scrollIntoView?.({ block: 'nearest' }); });
            } else if (view.detail && state.mediaAppId === 'gmail' && view.email) {
              const email = make('article', 'google-email-reader', ''); email.setAttribute('aria-label', 'Read-only email message'); email.tabIndex = 0; email.dataset.appFocus = 'true';
              outlet.append(email);
              if(visualRegistry){const model=globalThis.JarvisVisualAdapters.legacyGoogle({email:view.email});queueMicrotask(()=>{void mountVisual(email,model,view,{...(managedGmail?{openPdf:(pdf,button)=>openProtectedPdf(view,pdf,button,{resource:(ref,options)=>deviceApps.gmailPdf(ref,options)})}:{}),loadPage:async(cursor,{signal})=>{const hit=/^email-block-(\d{10})$/.exec(cursor);if(!hit)throw Error('CONTENT_REFERENCE_INVALID');const command='READ EMAIL '+(view.emailNumber||1)+' CONTENT PAGE '+(Math.floor(Number(hit[1])/50)+1);const result=managedGmail?await readAuthorizedGmail(command,signal):googleConnectors?.paired()?await googleConnectors.runCommand(command,{structured:true,signal}):await deviceApps.readCommand(command,{signal});const email=safeGoogleEmail(result.email);if(!email)throw Error('CONTENT_DID_NOT_RENDER');return globalThis.JarvisVisualAdapters.legacyGoogle({email});}}).then(()=>{recordVisibleViewer(email);email.focus?.();email.scrollIntoView?.({block:'nearest'});}).catch(()=>{if(email.isConnected){view.status='GMAIL · CONTENT DID NOT RENDER';status.textContent=view.status;}});});}
              else {email.append(make('h2','google-email-subject',view.email.subject||'(no subject)'),make('p','google-email-body',view.email.body));recordVisibleViewer(email);}
            } else if (view.detail) {
              const missing = make('p', 'google-render-error', view.result || 'NO RENDERABLE CONTENT WAS RECEIVED. RETRY OR CHECK STAGING DIAGNOSTICS.'); missing.setAttribute('role', 'alert'); outlet.append(missing);
            } else {
              const result = make('pre', view.detail ? `google-native-detail google-native-${state.mediaAppId}-detail` : 'copy google-native-empty', view.result); result.setAttribute('aria-label', `${app.title} read-only result`); outlet.append(result);
            }
          }
          const numbered = [...view.result.matchAll(/^\s*(\d{1,2})\.\s+.+$/gm)].map((match) => Number(match[1])).filter((number, index, values) => number >= 1 && number <= 10 && values.indexOf(number) === index);
          if (!view.detail && numbered.length && !nativeRows.length && !(state.mediaAppId === 'calendar' && view.calendar)) { const choices = make('div', 'hud-youtube-nav', ''); choices.setAttribute('aria-label', `${app.title} item selection`); numbered.forEach((number) => { const button = make('button', 'action hud-youtube-tab', `${app.itemLabel} ${number}`); button.type = 'button'; button.dataset.appFocus = 'true'; button.disabled = view.busy; button.addEventListener('click', () => { void runGoogleAppCommand(state.mediaAppId, app.select(number), true); }); choices.append(button); }); outlet.append(choices); }
        }
        if (view.viewerReceipt) outlet.append(make('p', 'google-viewer-diagnostic', `STAGING VIEWER DIAGNOSTIC · ${view.viewerReceipt.appId} · ${view.viewerReceipt.detail ? 'DETAIL' : 'COLLECTION'} · DATA ${view.viewerReceipt.dataReceived ? 'RECEIVED' : 'NOT RECEIVED'} ${view.viewerReceipt.present ? view.viewerReceipt.kind.toUpperCase() : 'NO VIEWER'} · VISIBLE ${view.viewerReceipt.rendered ? 'YES' : 'NO'} · ${view.viewerReceipt.textChars} TEXT CHARS · ${view.viewerReceipt.blocks} BLOCKS · ${view.viewerReceipt.rows} ROWS · ${view.viewerReceipt.tabs} TABS`));
        outlet.append(make('p', 'copy hud-youtube-help', 'READ-ONLY · CONNECTIONS AND ACCOUNT MANAGEMENT STAY IN THE JARVIS PHONE APP'));
        return;
      }
      if (state.screen === 'chat') {
        outlet.append(make('p', 'eyebrow', 'JARVIS AI'), make('h1', 'detail-title', 'AI CHAT'));
        const status = make('p', 'status', chatStatus);
        const log = make('div', 'chat-log', ''); log.tabIndex = 0; log.setAttribute('aria-label', 'Current unlocked chat transcript'); visibleTranscript.entries(visibleConversation).forEach(({ role, text, kind }) => log.append(make('p', `chat-message ${role}`, `${role === 'user' ? 'YOU' : kind === 'google' ? 'GOOGLE APPS' : 'JARVIS'}: ${text}`))); if (pendingChatMessage) log.append(make('p', 'chat-message user pending', `YOU: ${pendingChatMessage}`)); log.addEventListener('scroll', () => { chatScrollPositions[visibleConversation] = log.scrollTop; }); outlet.append(status, log); queueMicrotask(() => { log.scrollTop = chatScrollPositions[visibleConversation] || 0; });
        if(weatherApi&&visibleTranscript.entries(visibleConversation).some(entry=>entry.kind==='weather'))outlet.append(weatherApi.attribution(document));
        const prompt = document.createElement('input'); prompt.type = 'text'; prompt.placeholder = 'ASK JARVIS'; prompt.maxLength = 1000; prompt.value = retryChatMessage; prompt.setAttribute('aria-label', 'Message for JARVIS');
        const send = make('button', 'action', 'SEND'); send.type = 'button'; send.disabled = chatBusy || (!stagingChat?.ready && !chatAuthorization);
        prompt.addEventListener('input',()=>{send.disabled=chatBusy||(!stagingChat?.ready&&!chatAuthorization&&!weatherApi?.intent(prompt.value));});
        send.addEventListener('click', async () => {
          const evaluation = send.dataset.evaluation === 'granite'; delete send.dataset.evaluation;
          const pendingMessage = prompt.value.trim(); if (!pendingMessage || chatBusy) return;
          const chatView=activity.current();
          if(!chatView)return;
          const requestGeneration = ++chatRequestGeneration;
          const currentRequest = () => requestGeneration === chatRequestGeneration;
          if(!evaluation&&weatherApi?.intent(pendingMessage)&&!isGoogleReadRequest(pendingMessage)){
            chatBusy=true;chatStatus='READING OPENWEATHER · NO AI INFERENCE';pendingChatMessage=pendingMessage;retryChatMessage='';render(hud.snapshot());
            try{chatReadApps.add('weather');const report=await weatherClient.read(weatherApi.query(pendingMessage));if(!currentRequest())return;visibleConversation='glm';visibleTranscript.append('glm',{role:'user',text:pendingMessage,kind:'weather'},{role:'assistant',text:weatherApi.reply(report,pendingMessage),kind:'weather'});chatStatus='OPENWEATHER · READ-ONLY · THREE-HOUR FORECAST';}
            catch(error){if(currentRequest()){retryChatMessage=pendingMessage;chatStatus=weatherApi.errorText(error.message);}}
            finally{if(currentRequest()){chatBusy=false;pendingChatMessage='';render(hud.snapshot());}}return;
          }
          const clearChatTransport = () => { lastChatTransport = { category: 'none', status: null }; };
          const rememberChatTransport = (error) => { const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : null; const category = ['network', 'capability-rejected', 'origin-denied', 'capability-replayed', 'relay-unavailable', 'request-rejected', 'invalid-response'].includes(error?.category) ? error.category : 'unknown'; lastChatTransport = { category, status }; };
          const statusCheck = !evaluation && (isGoogleStatusRequest(pendingMessage) || (lastGoogleStatusCheck && isGoogleStatusFollowUp(pendingMessage)));
          if (!statusCheck && !stagingChat?.ready && chatAuthorization) {
            chatBusy = true; chatStatus = 'CONNECTING - RESTORING OWNER SESSION'; render(hud.snapshot());
            const restored = await chatAuthorization.ensureReady();
            if(!chatView.valid()||!currentRequest())return;
            stagingChat = chatAuthorization.client; chatBusy = false;
            if (!restored || !stagingChat?.ready) { render(hud.snapshot()); return; }
          }
          if (!statusCheck && !stagingChat?.ready) { chatStatus = 'DISCONNECTED · COMPLETE COMPANION UNLOCK TO CONNECT'; render(hud.snapshot()); return; }
          const message = pendingMessage; const conversation = evaluation ? 'granite' : 'glm';
          // Never send a Connected Apps result to the AI provider as history.
          const history = boundedModelHistory([...conversations[conversation].filter((item) => item.kind !== 'google'), ...conversationMemory.safeModelContext()]); visibleConversation = conversation; chatBusy = true; pendingChatMessage = message; retryChatMessage = ''; prompt.value = ''; const startedAt = Date.now();
          const directGoogleApp = googleAppHint(message);
          const retryGoogleOperation = !evaluation && isGoogleRetryRequest(message) && usableGoogleRetry(lastGoogleOperation) ? lastGoogleOperation : null;
          const gmailContextFollowUp = lastGoogleApp === 'gmail' && (isGoogleFollowUp(message) || matchesRecentGmailSubject(message, lastGmailSubjects));
          const useGoogleApps = !evaluation && !statusCheck && (isGoogleReadRequest(message) || Boolean(retryGoogleOperation) || Boolean(lastGoogleApp && isGoogleFollowUp(message)) || gmailContextFollowUp);
          const googleMessage = retryGoogleOperation ? retryGoogleOperation.message : directGoogleApp ? message : lastGoogleApp ? `${message} ${lastGoogleApp}` : message;
          let activeGoogleOperation = retryGoogleOperation || (useGoogleApps && directGoogleApp ? { message, app: directGoogleApp, createdAt: Date.now() } : null);
          if (statusCheck) chatStatus = 'CHECKING AUTHORIZED GOOGLE APPS…';
          else if (useGoogleApps) chatStatus = googleConnectors?.paired() ? 'READING AUTHORIZED GOOGLE APPS…' : 'GOOGLE APPS APPROVAL REQUIRED · OPEN CONNECT APPS';
          else chatStatus = evaluation ? 'TESTING GRANITE · JARVIS IS THINKING…' : 'SENDING GLM · JARVIS IS THINKING…'; render(hud.snapshot());
          try {
            if((statusCheck||useGoogleApps)&&!googleConnectors?.paired()){
              await googleAppsActions.restore();
              if(!currentRequest()||!chatView?.valid())return
            }
            if (!evaluation && (isConversationRecapRequest(message) || (conversationMemory.size && isConversationTimelineFollowUp(message)))) {
              const reply = conversationMemory.recap(); appendConversation('glm', { role: 'user', text: message, kind: 'recap' }, { role: 'assistant', text: reply, kind: 'recap' });
              clearChatTransport(); chatStatus = `SESSION RECAP · ${Date.now() - startedAt} MS`;
            } else if (statusCheck) {
              const reply = googleConnectors?.paired() ? String(await googleConnectors.runCommand('__JARVIS_GOOGLE_CONNECTIVITY_TEST_V1__',{signal:chatView.abort.signal})) : 'Google Apps needs phone approval for this glasses session. Open Connect Apps, then approve the short-lived read-only device request on your phone.';
              if(!chatView.valid()||!currentRequest())return;
              appendConversation('glm', { role: 'user', text: message, kind: 'google' }, { role: 'assistant', text: reply, kind: 'google' });
              conversationMemory.recordGoogle(directGoogleApp || 'apps', googleConnectors?.paired() ? 'completed' : 'requested');
              lastGoogleStatusCheck = true;
              clearChatTransport(); chatStatus = `GOOGLE APPS STATUS · ${Date.now() - startedAt} MS`;
            } else if (useGoogleApps) {
              const app=(directGoogleApp||lastGoogleApp||'').replace(/^google-/,'');if(app)chatReadApps.add(app==='docs'?'documents':app);
              // Provider login and grant management remain phone-only. The
              // glasses use an already approved, short-lived device capability.
              const googleResult = googleConnectors?.paired() ? await googleConnectors.runCommand(googleMessage,{signal:chatView.abort.signal}) : 'Connect Google Apps from the JARVIS menu, then approve this glasses session on your phone before asking that read-only request.';
              if(!chatView.valid()||!currentRequest())return;
              const reply = googleResult?.analysis && stagingChat?.analyzeDocument ? await stagingChat.analyzeDocument(googleResult.analysis.instruction, googleResult.analysis.text,{signal:chatView.abort.signal}) : (typeof googleResult === 'string' ? googleResult : googleResult.content);
              if(!currentRequest())return;
              if(!chatView.valid()||!currentRequest())return;
              appendConversation('glm', { role: 'user', text: message, kind: 'google' }, { role: 'assistant', text: reply, kind: 'google' });
              if (directGoogleApp) lastGoogleApp = directGoogleApp;
              const routing = googleResult?.routing;
              if (routing?.app === 'gmail' && Array.isArray(routing.subjects) && routing.subjects.length <= 10 && routing.subjects.every((subject) => typeof subject === 'string' && subject.length <= 180)) lastGmailSubjects = routing.subjects;
              const resultStatus = typeof googleResult === 'string' ? 'completed' : String(googleResult?.status || 'completed');
              lastGoogleOperation = resultStatus === 'temporary_error' && activeGoogleOperation ? activeGoogleOperation : null;
              conversationMemory.recordGoogle(directGoogleApp || lastGoogleApp, googleResult?.analysis ? 'completed' : typeof googleResult === 'string' ? 'completed' : googleResult?.status);
              clearChatTransport(); chatStatus = googleConnectors?.paired() ? `GOOGLE APPS · READ-ONLY · ${Date.now() - startedAt} MS` : 'GOOGLE APPS NOT CONNECTED · NO GOOGLE REQUEST WAS SENT';
            } else {
              const reply = await stagingChat.send(message, history, { evaluation, signal:chatView.abort.signal });if(!chatView.valid()||!currentRequest())return; appendConversation(conversation, { role: 'user', text: message }, { role: 'assistant', text: reply }); conversationMemory.recordChat(message, reply, conversation); clearChatTransport(); chatStatus = evaluation ? `GRANITE 4.0 H MICRO · ${Date.now() - startedAt} MS · RETURN TO GLM` : `GLM-4.7-FLASH · ${Date.now() - startedAt} MS`;
            }
          }
          catch (error) {
            if (!currentRequest()) return;
            if (!chatView.valid()) return;
            rememberChatTransport(error);
            if (activeGoogleOperation && error?.status !== 401 && error?.status !== 409) lastGoogleOperation = activeGoogleOperation;
            if (error?.status === 401 || error?.status === 409) { conversations.glm = []; conversations.granite = []; visibleTranscript.clear(); chatScrollPositions.glm = 0; chatScrollPositions.granite = 0; conversationMemory.clear(); lastGoogleApp = ''; lastGmailSubjects = []; lastGoogleOperation = null; lastGoogleStatusCheck = false; }
            if (error?.code === 'AI_EVALUATION_LIMIT') chatStatus = 'GRANITE LIMIT REACHED · NO ADDITIONAL GRANITE RESPONSE WAS RUN';
            else if (error?.code === 'AI_USER_HOURLY_LIMIT') chatStatus = "JARVIS HOURLY AI LIMIT REACHED · TRY AGAIN AFTER THE NEXT UTC HOUR";
            else if (error?.code === 'AI_USER_DAILY_LIMIT' || error?.code === 'AI_USER_BUDGET_EXHAUSTED') chatStatus = "JARVIS DAILY AI LIMIT REACHED · TRY AGAIN AFTER THE UTC DAILY RESET";
            else if (error?.code === 'AI_ACCOUNT_BUDGET_EXHAUSTED') chatStatus = "JARVIS SHARED FREE AI BUDGET IS RESERVED · TRY AGAIN AFTER THE UTC DAILY RESET";
            else if (error?.code === 'AI_QUOTA_EXHAUSTED') chatStatus = "CLOUDFLARE AI FREE ALLOWANCE IS EXHAUSTED · TRY AGAIN AFTER THE UTC DAILY RESET";
            else if (error?.code === 'AI_CAPACITY') chatStatus = 'CLOUDFLARE AI IS TEMPORARILY BUSY · RETRY ONCE IN A MOMENT';
            else if (error?.code === 'AI_TIMEOUT') chatStatus = 'ERROR · AI RESPONSE TIMED OUT · RETRY ONCE';
            else if (error?.code === 'AI_REQUEST_REJECTED' || error?.code === 'AI_EXECUTION_FAILED' || error?.code === 'AI_RESPONSE_INVALID' || error?.code === 'REPLY_PERSIST_FAILED') chatStatus = 'AI RESPONSE COULD NOT BE COMPLETED · RETRY ONCE';
            else if (error?.code === 'AI_LOCAL_QUOTA_EXHAUSTED') chatStatus = "JARVIS AI LIMIT REACHED · TRY AGAIN LATER";
            else if (error?.status === 503 && /not enabled/i.test(error.message || '')) chatStatus = 'AI DISABLED · OWNER AUTHORIZATION REQUIRED';
            else if (error?.status === 401 || error?.status === 409) chatStatus = 'DISCONNECTED · COMPLETE COMPANION UNLOCK AGAIN';
            else if (error?.status === 403 || error?.category === 'origin-denied') chatStatus = 'CHAT REQUEST DENIED BY STAGING POLICY · RELOAD, THEN RETRY';
            else chatStatus = statusCheck ? 'GOOGLE APPS STATUS COULD NOT BE VERIFIED · UNLOCK OR RECONNECT, THEN RETRY' : useGoogleApps ? 'GOOGLE APPS READ COULD NOT BE COMPLETED · RETRY WHEN READY' : /conversation context is (?:invalid|too large)/i.test(error?.message || '') ? 'CHAT CONTEXT WAS RESET SAFELY · RETRY YOUR MESSAGE' : /chat expired|could not reach authenticated staging chat/i.test(error?.message || '') ? 'CHAT CONNECTION EXPIRED OR UNAVAILABLE · UNLOCK OR RETRY' : error?.message?.includes('timed out') ? 'ERROR · AI RESPONSE TIMED OUT · RETRY ONCE' : error?.category === 'invalid-response' ? 'CHAT RESPONSE WAS INVALID · RETRY ONCE' : 'ERROR · AUTHENTICATED CHAT IS TEMPORARILY UNAVAILABLE';
            retryChatMessage = message;
          } finally { if (currentRequest()) { pendingChatMessage = ''; chatBusy = false; if(chatView.valid())render(hud.snapshot()); } }
        });
        const granite = make('button', 'action', 'TEST GRANITE · 2 REQUEST MAX'); granite.type = 'button'; granite.disabled = !stagingChat?.ready || chatBusy; granite.hidden = !stagingChat?.ready; granite.addEventListener('click', () => { send.dataset.evaluation = 'granite'; send.click(); });
        const returnToGlm = make('button', 'action', 'RETURN TO GLM'); returnToGlm.type = 'button'; returnToGlm.disabled = chatBusy; returnToGlm.addEventListener('click', () => { visibleConversation = 'glm'; chatStatus = stagingChat?.ready ? 'GLM-4.7-FLASH · CONNECTED · AUTHORIZED STAGING CHAT' : chatStatus; render(hud.snapshot()); });
        outlet.append(prompt, send, granite, returnToGlm, make('p', 'copy', 'GLM and Granite keep separate in-memory conversation histories. TEST GRANITE is owner-only, uses a fixed server model, and never accepts model selection.'));
        const backButton = make('button', 'action', 'BACK TO MENU'); backButton.type = 'button'; backButton.addEventListener('click', () => hud.back()); outlet.append(backButton); return;
      }
      if (state.screen === 'connect-apps') {
        // The phone hub owns provider login, scopes, reconnection, and
        // disconnect.  Keep this HUD on the device-capability path below.
        if (false && ownerApps) {
          const names = { gmail: 'Gmail', 'google-calendar': 'Google Calendar', 'google-contacts': 'Google Contacts', 'google-drive': 'Google Drive', 'google-docs': 'Google Docs', 'google-sheets': 'Google Sheets', 'google-tasks': 'Google Tasks' };
          const status = make('p', 'status', ownerAppsState.status); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
          outlet.append(make('h1', '', 'CONNECT APPS'), status, make('p', 'copy', 'Select the Google Apps JARVIS may access. Existing connections remain active unless you explicitly revoke them elsewhere.'));
          if (stagingDiagnostics) {
            const build = document.querySelector?.('[data-hud-build-version]')?.dataset?.buildId || 'unknown';
            const safeLines = () => [
              `HUD authentication: ${ownerAppsDiagnostics.hud}`,
              `Handoff issuance: ${ownerAppsDiagnostics.handoffIssuance}`,
              `Handoff redemption: ${ownerAppsDiagnostics.handoffRedemption}`,
              `Connected Apps session: ${ownerAppsDiagnostics.session}`,
              `Google authorization status: ${ownerAppsDiagnostics.googleStatus}`,
              `AI Chat transport: ${lastChatTransport.category}${lastChatTransport.status ? ` · HTTP ${lastChatTransport.status}` : ''}`,
              `Last failing HTTP status: ${ownerAppsDiagnostics.lastStatus}`,
              `Sanitized error category: ${ownerAppsDiagnostics.category}`,
              `HUD build: ${build}`,
            ];
            const diagnostics = make('p', 'copy', safeLines().join('\n')); diagnostics.setAttribute('aria-label', 'Safe staging authorization diagnostics'); outlet.append(diagnostics);
            const copy = make('button', 'action', 'COPY SAFE DIAGNOSTICS'); copy.type = 'button'; copy.dataset.connectorsFocus = 'true'; bindConnectAppsAction(copy, async () => { const report = `JARVIS CONNECT APPS STAGING DIAGNOSTICS\n${safeLines().join('\n')}`; try { await globalThis.navigator?.clipboard?.writeText(report); ownerAppsState.status = 'Safe diagnostics copied.'; } catch { ownerAppsState.status = 'Safe diagnostics could not be copied in this browser.'; } render(hud.snapshot()); }); outlet.append(copy);
          }
          const list = document.createElement('div'); list.className = 'hud-app-selection';
          const appStateLabel = (id) => ownerAppsState.disabled.has(id) ? 'DISABLED IN JARVIS' : ownerAppsState.connected.has(id) ? 'CONNECTED' : ownerAppsState.grantState === 'checking' ? 'CHECKING CONNECTION' : ownerAppsState.grantState === 'unavailable' ? 'UNABLE TO VERIFY' : ownerAppsState.grantState === 'reconnect-required' ? 'RECONNECT REQUIRED' : 'AUTHORIZATION NEEDED';
          Object.entries(names).forEach(([id, name]) => { const label = document.createElement('label'); label.className = 'copy hud-app-choice'; const box = document.createElement('input'); box.type = 'checkbox'; box.checked = ownerAppsState.selected.has(id); box.disabled = ownerAppsState.busy; box.dataset.connectorsFocus = 'true'; box.setAttribute('aria-label', `${name} selection`); box.addEventListener('change', () => { if (box.checked) ownerAppsState.selected.add(id); else ownerAppsState.selected.delete(id); render(hud.snapshot()); }); label.append(box, document.createTextNode(` ${name} · ${appStateLabel(id)}`)); list.append(label); }); outlet.append(list);
          const selectAll = make('button', 'action', 'SELECT ALL'); selectAll.type = 'button'; selectAll.disabled = ownerAppsState.busy; selectAll.dataset.connectorsFocus = 'true'; bindConnectAppsAction(selectAll, () => { ownerAppsState.selected = new Set(Object.keys(names)); render(hud.snapshot()); });
          const clear = make('button', 'action', 'CLEAR SELECTION'); clear.type = 'button'; clear.disabled = ownerAppsState.busy; clear.dataset.connectorsFocus = 'true'; bindConnectAppsAction(clear, () => { ownerAppsState.selected.clear(); render(hud.snapshot()); });
          const connect = make('button', 'action', ownerAppsState.busy ? 'PLEASE WAIT' : 'CONNECT SELECTED APPS'); connect.type = 'button'; connect.disabled = ownerAppsState.busy || !ownerAppsState.selected.size; connect.dataset.connectorsFocus = 'true'; bindConnectAppsAction(connect, () => { if (!ownerAppsState.ready) { void authorizeOwnerApps(); return; } void (async () => { const selected = [...ownerAppsState.selected], disabled = selected.filter((app) => ownerAppsState.disabled.has(app)); const needed = selected.filter((app) => !ownerAppsState.connected.has(app)); ownerAppsState.busy = true; try { if (disabled.length) { const result = await ownerApps.access('enable', disabled); ownerAppsState.disabled = new Set(result.disabledApps || []); } if (!needed.length) { ownerAppsState.status = disabled.length ? 'Selected Google Apps were re-enabled in JARVIS.' : 'Selected Google Apps are already connected.'; ownerAppsState.selected.clear(); return; } ownerAppsState.status = 'Requesting Google permission for selected apps…'; render(hud.snapshot()); const result = await ownerApps.connect(needed); if (typeof result.authorizationUrl === 'string') globalThis.location.assign(result.authorizationUrl); else throw new Error('Google authorization could not start.'); } catch (error) { ownerAppsState.status = error?.status === 401 ? 'Your owner session expired. Unlock JARVIS again.' : 'Could not update selected Google Apps.'; } finally { ownerAppsState.busy = false; render(hud.snapshot()); } })(); });
          const disconnect = make('button', 'action', 'DISCONNECT SELECTED APPS'); disconnect.type = 'button'; disconnect.disabled = ownerAppsState.busy || !ownerAppsState.selected.size; disconnect.dataset.connectorsFocus = 'true'; bindConnectAppsAction(disconnect, () => { if (!ownerAppsState.ready) { void authorizeOwnerApps(); return; } const apps = [...ownerAppsState.selected].filter((app) => ownerAppsState.connected.has(app) && !ownerAppsState.disabled.has(app)); if (!apps.length) { ownerAppsState.status = 'No selected connected Google Apps can be disconnected.'; render(hud.snapshot()); return; } const labels = apps.map((app) => names[app]).join(', '); if (!globalThis.confirm?.(`Disconnect ${labels} from JARVIS? Google account permission is not revoked; only JARVIS access to these apps will be disabled.`)) return; void (async () => { ownerAppsState.busy = true; ownerAppsState.status = 'Disabling selected Google Apps in JARVIS…'; render(hud.snapshot()); try { const result = await ownerApps.access('disable', apps); ownerAppsState.disabled = new Set(result.disabledApps || []); ownerAppsState.selected.clear(); ownerAppsState.status = 'Selected Google Apps are disabled in JARVIS. Google account permission remains unchanged.'; } catch (error) { ownerAppsState.status = error?.status === 401 ? 'Your owner session expired. Unlock JARVIS again.' : 'Could not disconnect selected Google Apps.'; } finally { ownerAppsState.busy = false; render(hud.snapshot()); } })(); });
          outlet.append(selectAll, clear, connect, disconnect);
          if (!ownerAppsState.ready) { const retry = make('button', 'action', ownerAppsState.busy ? 'AUTHORIZING…' : 'RETRY AUTHORIZATION'); retry.type = 'button'; retry.disabled = ownerAppsState.busy; retry.dataset.connectorsFocus = 'true'; bindConnectAppsAction(retry, () => { void authorizeOwnerApps(); }); outlet.append(retry); }
          const back = make('button', 'action', 'BACK TO JARVIS'); back.type = 'button'; back.dataset.connectorsFocus = 'true'; back.addEventListener('click', () => hud.back()); outlet.append(back); return;
        }
        const connectorStatus = make('p', 'status', googleConnectorState.status); connectorStatus.setAttribute('role', 'status'); connectorStatus.setAttribute('aria-live', 'polite');
        outlet.append(make('h1', '', 'GOOGLE APPS'), connectorStatus, make('p', 'copy', 'Google grants remain on the private JARVIS backend. Glasses approval renews short-lived read-only access and expires after 30 days.'));
        if(googleConnectors?.available()&&!googleConnectors.paired()&&!googleConnectorState.busy&&!googleConnectorState.restoring){const restore=make('button','action','RESTORE SAVED APPROVAL');restore.type='button';restore.dataset.connectorsFocus='true';bindConnectAppsAction(restore,()=>{void googleAppsActions.restore();});outlet.append(restore);}
        if (phoneCompanionUrl) {
          const phone = make('a', 'action', 'OPEN APPS & CONNECTIONS ON IPHONE'); phone.href = phoneCompanionUrl; phone.target = '_blank'; phone.rel = 'noopener noreferrer'; phone.dataset.connectorsFocus = 'true';
          outlet.append(phone, make('p', 'copy', 'This private link requires your JARVIS Tailscale connection and an unlocked owner session.'));
        } else outlet.append(make('p', 'copy', 'Phone companion URL is not configured for this HUD release.'));
        if (googleConnectors?.available() && !googleConnectors.paired() && !googleConnectorState.restoring) {
          const start = make('button', 'action', googleConnectorState.busy ? 'PLEASE WAIT' : 'START PHONE APPROVAL'); start.type = 'button'; start.disabled = googleConnectorState.busy; start.dataset.connectorsFocus = 'true';
          bindConnectAppsAction(start, () => { void googleAppsActions.startPairing(); });
          outlet.append(start);
          if (googleConnectorState.pairing) {
            const pairingId = make('p', 'copy', `PAIRING ID · ${googleConnectorState.pairing.pairingAlias}`);
            const pairingCode = make('h2', 'hud-youtube-pair-code', googleConnectorState.pairing.userCode); pairingCode.setAttribute('aria-label', 'One-time eight-digit Google Apps pairing code'); pairingCode.setAttribute('role', 'status'); pairingCode.setAttribute('aria-live', 'polite');
            outlet.append(pairingId, pairingCode, make('p', 'copy', 'Enter the six-character pairing ID and code on your iPhone. The code expires after three minutes. The long pairing ID and polling secret remain in memory for secure polling.'));
            if (globalThis.navigator?.clipboard?.writeText) { const copy = make('button', 'action', 'COPY PAIRING ID'); copy.type = 'button'; copy.dataset.connectorsFocus = 'true'; copy.addEventListener('click', async () => { try { await globalThis.navigator.clipboard.writeText(googleConnectorState.pairing.pairingAlias); googleConnectorState.status = 'Pairing ID copied. Enter it with the code on your iPhone.'; } catch { googleConnectorState.status = 'Could not copy the pairing ID. Enter it manually.'; } render(hud.snapshot()); }); outlet.append(copy); }
            const poll = make('button', 'action', 'CHECK PHONE APPROVAL'); poll.type = 'button'; poll.disabled = googleConnectorState.busy; poll.dataset.connectorsFocus = 'true';
            bindConnectAppsAction(poll, () => { void googleAppsActions.pollPairing(); });
            outlet.append(poll);
          }
        } else if(googleConnectors?.paired()) {
          outlet.append(make('p','copy',`Connected: ${googleConnectors.apps.join(', ')}. Approval expires after 30 days.`));
          const testAll = make('button', 'action', googleConnectorState.busy ? 'TESTING GOOGLE APPS…' : 'TEST ALL GOOGLE APPS'); testAll.type = 'button'; testAll.disabled = googleConnectorState.busy; testAll.dataset.connectorsFocus = 'true'; bindConnectAppsAction(testAll, () => { void googleAppsActions.testAllApps(); }); outlet.append(testAll, make('p', 'copy', 'Runs minimal read-only checks. Only PASS, FAIL, or NO DATA is shown; no Google content is displayed.'));
          const form=document.createElement('form');form.className='hud-youtube-search';const input=document.createElement('input');input.type='text';input.maxLength=1200;input.placeholder='Ask about Gmail, Calendar, Contacts, Drive, Docs, Sheets, or Tasks';input.setAttribute('aria-label','Google Apps command');input.dataset.connectorsFocus='true';input.dataset.googleCommand='true';const run=make('button','action','ASK JARVIS');run.type='submit';run.dataset.connectorsFocus='true';run.disabled=googleConnectorState.busy;form.addEventListener('submit',event=>{event.preventDefault();const command=input.value.trim();if(!command||googleConnectorState.busy)return;googleConnectorState.restoreCommandFocus=true;void googleAppsActions.runCommand(command);});form.append(input,run);outlet.append(form);if(googleConnectorState.restoreCommandFocus){googleConnectorState.restoreCommandFocus=false;queueMicrotask(()=>input.focus?.());}if(googleConnectorState.result){const result=make('pre','copy',googleConnectorState.result);result.setAttribute('aria-label','Google Apps response');outlet.append(result);}const reconnect=make('button','action','CLEAR SESSION');reconnect.type='button';reconnect.dataset.connectorsFocus='true';bindConnectAppsAction(reconnect,()=>googleAppsActions.clear());outlet.append(reconnect);
        }
        const backButton = make('button', 'action', 'BACK TO JARVIS MENU'); backButton.type = 'button'; backButton.dataset.connectorsFocus = 'true'; backButton.addEventListener('click', () => hud.back()); outlet.append(backButton); return;
      }
      if (state.screen === 'youtube') {
        const requiresReauth = youtubeState.needsReauth || ['GOOGLE_REAUTH_REQUIRED', 'YOUTUBE_SCOPE_REQUIRED'].includes(youtubeState.errorCode);
        const connected = youtubeState.sessionReady && youtubeState.sessionVerified && youtube.paired() && !requiresReauth;
        const youtubeHeader = make('header', 'hud-youtube-header', '');
        const youtubeBrand = make('div', 'hud-youtube-brand', '');
        const youtubeMark = make('span', 'hud-youtube-mark', '▶'); youtubeMark.setAttribute('aria-hidden', 'true');
        youtubeBrand.append(youtubeMark, make('h1', 'hud-youtube-title', 'YouTube'));
        const accountControl = make('button', 'hud-youtube-account-control', !youtubeState.sessionReady ? 'CHECKING' : requiresReauth ? 'PHONE REQUIRED' : connected ? 'CONNECTED' : 'PHONE REQUIRED');
        accountControl.type = 'button'; accountControl.dataset.youtubeFocus = 'true'; accountControl.disabled = !connected;
        accountControl.setAttribute('aria-label', requiresReauth ? 'YouTube needs phone reauthorization' : connected ? 'Connected YouTube account' : 'YouTube account not connected');
        accountControl.addEventListener('click', () => { if (connected) void loadYoutubeSection(youtubeState.section === 'account' ? 'subscriptions' : 'account'); });
        youtubeHeader.append(youtubeBrand, accountControl);
        const status = make('p', 'status hud-youtube-status', youtubeState.status);
        const searchForm = document.createElement('form'); searchForm.className = 'hud-youtube-search';
        const query = document.createElement('input'); query.type = 'search'; query.maxLength = 100; query.value = youtubeState.query;
        query.placeholder = connected ? 'Search videos, channels, or topics' : 'Connect to search YouTube'; query.setAttribute('aria-label', 'Search YouTube'); query.dataset.youtubeFocus = 'true'; query.disabled = !connected;
        const submit = make('button', 'action hud-youtube-search-button', 'SEARCH'); submit.type = 'submit'; submit.dataset.youtubeFocus = 'true'; submit.disabled = !connected;
        searchForm.addEventListener('submit', (event) => {
          event.preventDefault(); youtubeState.query = query.value.trim();
          if (!youtubeState.query || youtubeState.query.length > 100) { youtubeState.status = 'Enter a search of 1 to 100 characters.'; status.textContent = youtubeState.status; return; }
          void loadYoutubeSection('search');
        });
        searchForm.append(query, submit);
        const nav = make('nav', 'hud-youtube-nav', ''); nav.setAttribute('aria-label', 'YouTube sections');
        for (const section of ['subscriptions', 'shorts']) {
          const button = make('button', 'action hud-youtube-tab', section === 'subscriptions' ? 'SUBSCRIPTIONS' : 'SHORTS');
          button.type = 'button'; button.dataset.youtubeFocus = 'true'; button.disabled = !connected;
          const activeSection = ['search', 'account', 'history', 'favorites'].includes(youtubeState.section) ? 'subscriptions' : youtubeState.section;
          button.setAttribute('aria-pressed', String(activeSection === section));
          button.addEventListener('click', () => { youtubeState.query = ''; youtubeState.selectedChannel = null; void loadYoutubeSection(section); });
          nav.append(button);
        }
        outlet.append(youtubeHeader, status, searchForm, nav);
        if (youtubeState.initialLoadPending && connected) { youtubeState.initialLoadPending = false; queueMicrotask(() => { void loadYoutubeSection('subscriptions'); }); }
        if (!youtubeState.sessionReady) {
          outlet.append(make('p', 'copy hud-youtube-help', 'Verifying the saved, time-limited JARVIS device session with the YouTube Worker…'));
        } else if (youtube.hasSession() && !youtubeState.sessionVerified) {
          const retry = make('button', 'action', 'RETRY CONNECTION CHECK'); retry.type = 'button'; retry.dataset.youtubeFocus = 'true'; retry.addEventListener('click', () => { youtubeState.sessionReady = false; youtubeState.status = 'Checking saved YouTube connection…'; render(hud.snapshot()); void restoreYoutubeSession(); }); outlet.append(retry);
        } else if (requiresReauth) {
          outlet.append(make('p', 'copy hud-youtube-help', 'YouTube needs reconnection. Open the JARVIS phone app to reconnect or disconnect the account. Provider sign-in is not available on glasses.'));
        } else if (!youtube.paired()) {
          outlet.append(make('p', 'copy hud-youtube-help', 'YouTube is not available for this owner session. Check its connection in the JARVIS phone app.'));
        } else {
          if (youtubeState.section === 'account') {
            const accountCard = make('section', 'hud-youtube-account-card', '');
            accountCard.append(make('strong', '', `Connected account: ${youtubeState.account?.email || 'Google account'}`), make('p', 'copy', 'Google tokens remain on the JARVIS YouTube Worker. Revoke access or disconnect from the phone account page.'));
            const history = make('button', 'action hud-youtube-account-action', 'JARVIS HISTORY'); history.type = 'button'; history.dataset.youtubeFocus = 'true'; history.addEventListener('click', () => void loadYoutubeSection('history'));
            const favorites = make('button', 'action hud-youtube-account-action', 'FAVORITES'); favorites.type = 'button'; favorites.dataset.youtubeFocus = 'true'; favorites.addEventListener('click', () => void loadYoutubeSection('favorites'));
            accountCard.append(history, favorites); outlet.append(accountCard);
          } else if (youtubeState.current) {
            const title = make('h2', 'hud-youtube-video-title', youtubeState.current.title || 'YouTube video'); outlet.append(title);
            const shell = make('div', `hud-youtube-player-shell${youtubeState.current.kind === 'short' ? ' is-short' : ''}`, ''); shell.id = 'hud-youtube-player'; shell.setAttribute('aria-label', 'YouTube embedded video player'); outlet.append(shell);
            const playerStatus = make('p', 'status hud-youtube-player-status', youtubeState.playerStatus); playerStatus.id = 'hud-youtube-player-status'; outlet.append(playerStatus);
            // Playback controls remain inside YouTube's official embedded player.
          } else {
            const results = make('div', 'hud-youtube-results', ''); results.setAttribute('aria-live', 'polite');
            const videos = youtubeState.section === 'shorts' ? [] : youtubeState.section === 'history' ? youtubeState.history : youtubeState.section === 'favorites' ? youtubeState.favorites : youtubeState.videos;
            videos.forEach((video) => {
              const button = make('button', 'hud-youtube-result', ''); button.type = 'button'; button.dataset.youtubeFocus = 'true';
              let imageUrl = ''; try { const candidate = new URL(video.thumbnail || ''); if (candidate.protocol === 'https:' && ['i.ytimg.com', 'img.youtube.com'].includes(candidate.hostname)) imageUrl = candidate.href; } catch {}
              if (imageUrl) { const img = document.createElement('img'); img.src = imageUrl; img.alt = ''; img.loading = 'lazy'; button.append(img); }
              const text = make('span', 'hud-youtube-result-copy', '');
              text.append(make('strong', 'hud-youtube-result-title', video.title || 'YouTube video'), make('small', 'hud-youtube-result-channel', video.channel || 'YouTube'));
              button.append(text);
              if (youtubeState.section === 'history' && Number(video.positionSeconds) > 0) { const resume = make('small', '', `Resume at ${Math.floor(video.positionSeconds)} seconds`); button.append(resume); }
              button.addEventListener('click', () => openYoutubeVideo(video)); results.append(button);
            });
            if (youtubeState.section === 'subscriptions') {
              youtubeState.subscriptions.forEach((channel) => { const button = make('button', 'hud-youtube-result hud-youtube-channel', ''); button.type = 'button'; button.dataset.youtubeFocus = 'true'; const image = channel.thumbnail; let avatarUrl = ''; try { const candidate = new URL(image || ''); if (candidate.protocol === 'https:' && ['yt3.ggpht.com', 'yt3.googleusercontent.com'].includes(candidate.hostname)) avatarUrl = candidate.href; } catch {} if (avatarUrl) { const avatar = document.createElement('img'); avatar.src = avatarUrl; avatar.alt = ''; avatar.loading = 'lazy'; button.append(avatar); } const copy = make('span', 'hud-youtube-result-copy', ''); copy.append(make('strong', 'hud-youtube-result-title', channel.title || 'Subscribed channel'), make('small', 'hud-youtube-result-channel', 'CHANNEL · SELECT FOR RECENT VIDEOS')); button.append(copy); button.addEventListener('click', async () => { youtubeState.status = `Loading recent uploads from ${channel.title}…`; status.textContent = youtubeState.status; try { const data = await youtube.subscriptionVideos(channel.channelId); youtubeState.videos = (data.videos || []).map((item) => ({ ...item, kind: 'video' })); youtubeState.selectedChannel = channel; youtubeState.status = youtubeState.videos.length ? `Recent embeddable uploads from ${channel.title}.` : `No recent embeddable uploads from ${channel.title}.`; render(hud.snapshot()); } catch (error) { youtubeState.status = error.message || 'Could not load this channel’s videos.'; status.textContent = youtubeState.status; } }); results.append(button); });
            }
            youtubeState.channels.forEach((channel) => { const link = document.createElement('a'); link.className = 'action hud-youtube-handoff'; link.href = `https://www.youtube.com/channel/${encodeURIComponent(channel.channelId)}`; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = `OPEN CHANNEL: ${channel.title}`; link.dataset.youtubeFocus = 'true'; results.append(link); });
            if (!videos.length && !youtubeState.subscriptions.length && !youtubeState.channels.length && youtubeState.loadSucceeded) results.append(make('p', 'copy', youtubeState.section === 'shorts' ? 'No embeddable #shorts search result was found. Try another search.' : youtubeState.section === 'subscriptions' ? (youtubeState.pageToken ? 'No subscriptions on this page. Load more channels to continue.' : 'This Google account has no subscribed channels.') : 'No videos found. Try another search.'));
            outlet.append(results);
            if (youtubeState.pageToken && ['search', 'subscriptions'].includes(youtubeState.section)) { const more = make('button', 'action', youtubeState.section === 'subscriptions' ? 'LOAD MORE CHANNELS' : 'LOAD MORE VIDEOS'); more.type = 'button'; more.dataset.youtubeFocus = 'true'; more.addEventListener('click', () => void loadYoutubeSection(youtubeState.section, true)); outlet.append(more); }
          }
        }
        const backButton = make('button', 'action', 'BACK TO JARVIS MENU'); backButton.type = 'button'; backButton.dataset.youtubeFocus = 'true'; backButton.addEventListener('click', () => { if (youtubeState.current) leaveYoutubePlayer(); hud.back(); }); outlet.append(backButton);
        return;
      }
      const item = state.item;
      outlet.append(make('p', 'eyebrow', 'JARVIS MENU'), make('h1', 'detail-title', item.title), make('span', 'unavailable-label', 'UNAVAILABLE'), make('p', 'copy', item.detail), make('p', 'status', 'NO REQUEST WAS SENT · NO PERMISSION WAS REQUESTED'));
      const backButton = make('button', 'action', 'BACK TO MENU'); backButton.type = 'button'; backButton.addEventListener('click', () => hud.back()); outlet.append(backButton); backButton.focus();
    };
    hud = createHud({ render,managed,youtubeManaged:authConfig.youtubeManagement===true,invalidateApplications });
    if(managed){
      const sync=catalogSync=globalThis.JarvisAppManagement.createSynchronizer({
        load:appClient.catalog,isUnlocked:()=>sessionReady()&&document.body?.dataset?.jarvisSession==='authenticated',
        isActive:()=>catalogActive&&activity.foreground(),
        onCatalog:(data,options)=>{
          if(pausingCatalog&&options?.locked)return;
          needsCatalog=false;
          hud.setApplications(data,options)
        }
      });
      document.addEventListener('jarvis-session-locked',()=>{menuEntered=false;catalogActive=false;sync.clear(true)});
      globalThis.addEventListener?.('focus',()=>void sync.check());
    }
    const suspendApps=()=>{
      if(sessionReady()&&youtubePlayer?.active)void saveYoutubeProgress();
      activity.leave();
      if(catalogActive){catalogActive=false;catalogSync?.clear(true)}
      else if(menuEntered){menuEntered=false;catalogSync?.cancelPending()}
    };
    const resumeApps=()=>{
      if(sessionReady()&&!activity.foreground()&&!document.hidden&&globalThis.navigator?.onLine!==false)render(hud.snapshot())
    };
    document.addEventListener?.('jarvis-session-locked',suspendApps);
    document.addEventListener?.('visibilitychange',()=>document.hidden?suspendApps():resumeApps());
    globalThis.addEventListener?.('pagehide',suspendApps);
    globalThis.addEventListener?.('offline',suspendApps);
    globalThis.addEventListener?.('online',resumeApps);
    globalThis.addEventListener?.('pageshow',resumeApps);
    document.addEventListener?.('jarvis-session-unlocked', () => { if (!visualScope || !visualScope.active) visualScope = newVisualScope(); render(hud.snapshot()); });
    document.addEventListener?.('jarvis-session-locked', () => {
      visualScope?.invalidate();
      clearYoutubeProgress(); youtubePlayer?.close(); youtubePlayer = null; youtubeState.current = null;
      outlet.replaceChildren();
      for (const view of Object.values(googleAppViews)) {
        view.operation = (view.operation || 0) + 1; view.closePdf?.(); view.pdfPositions?.clear(); view.binary?.dispose?.(); view.universal?.dispose?.();
        Object.assign(view, {busy:false,status:'',result:'',calendar:null,email:null,viewer:null,binary:null,viewerStatus:null,viewerReceipt:null,transportDiagnostic:null,mailbox:null,initialized:false,detail:false,sheetWindow:null,documentNumber:null,documentReference:null,emailNumber:null});
      }
      weather.generation++;weather.initialized=false;weather.busy=false;weather.report=null;weather.status='';weatherClient?.clear();
      slack.generation++;slack.items=[];slack.next=null;slack.selected=null;slack.initialized=false;slack.busy=false;slack.channels=null;slack.cooldownUntil=0;slack.showOtherChannels=false;
      deviceAppsReady = false;
      chatRequestGeneration += 1; chatBusy = false; lastChatTransport = { category: 'none', status: null }; conversations.glm = []; conversations.granite = []; visibleTranscript.clear(); chatScrollPositions.glm = 0; chatScrollPositions.granite = 0; conversationMemory.clear(); pendingChatMessage = ''; retryChatMessage = ''; lastGoogleApp = ''; lastGmailSubjects = []; lastGoogleOperation = null; lastGoogleStatusCheck = false; visibleConversation = 'glm';
    });
    const googleAppsActions = createGoogleAppsActions({ state: googleConnectorState, connector: googleConnectors, hud, render, activity });
    const authorizeOwnerApps = async () => {
      if (!ownerApps || ownerAppsState.busy) return;
      ownerAppsState.busy = true; ownerAppsState.ready = false; ownerAppsState.grantState = 'checking'; ownerAppsState.status = 'Verifying your unlocked owner session…'; render(hud.snapshot());
      try { await ownerApps.authorize(); const grant = await ownerApps.status(); ownerAppsDiagnostics.hud = 'active'; ownerAppsState.connected = new Set(grant.apps || []); ownerAppsState.disabled = new Set(grant.disabledApps || []); ownerAppsState.grantState = grant.reconnectRequired === true ? 'reconnect-required' : grant.connected ? 'verified' : 'missing'; ownerAppsState.status = grant.reconnectRequired === true ? 'Google Apps needs reconnection in the phone app.' : grant.connected ? 'Phone-managed Google Apps connection restored.' : 'Google Apps is not connected for this owner.'; ownerAppsState.ready = true; }
      catch (error) { ownerAppsState.grantState = 'unavailable'; ownerAppsDiagnostics.hud = error?.status === 401 ? 'unavailable' : ownerAppsDiagnostics.hud; ownerAppsState.status = error?.status === 401 ? 'Unlock JARVIS with your iPhone to restore phone-managed apps.' : 'Phone-managed app access is temporarily unavailable.'; }
      finally { ownerAppsState.busy = false; if (hud) render(hud.snapshot()); }
    };
    // A fresh unlock is the sole glasses authorization event. The exchange
    // creates only an HttpOnly owner session for allowed read-only commands.
    if (false && ownerApps) void authorizeOwnerApps();
    // A LOCK invalidates the Auth session that backs the Connected Apps
    // cookie. Once Face ID creates a new Auth session, exchange a fresh
    // one-time handoff and reload the existing encrypted Google grant. This
    // never renews or reconnects OAuth by itself.
    document.addEventListener?.('jarvis-session-locked', () => {
      ownerAppsState.ready = false; ownerAppsState.grantState = 'checking'; ownerAppsState.connected = new Set(); ownerAppsState.disabled = new Set(); ownerAppsState.status = 'Owner session locked. Unlock again to restore Connected Apps.';
      ownerAppsDiagnostics.session = 'unavailable'; ownerAppsDiagnostics.googleStatus = 'not-attempted'; ownerAppsDiagnostics.lastStatus = 'none'; ownerAppsDiagnostics.category = 'none';
    });
    document.addEventListener?.('jarvis-session-unlocked', () => { if (false && ownerApps) void authorizeOwnerApps(); });
    const restoreYoutubeSession = async () => {
      const result = await youtube.restore();
      youtubeState.sessionReady = true;
      youtubeState.sessionVerified = result.verified === true && result.paired === true;
      youtubeState.needsReauth = result.needsReauth === true;
      youtubeState.errorCode = result.error?.code || '';
      if (result.error) youtubeState.status = result.verified ? (result.error.message || 'Saved YouTube session expired. Pair this device again.') : 'Could not verify the saved YouTube session. Check the connection and retry.';
      else if (!result.paired) youtubeState.status = 'Not connected. Connect YouTube on your phone to enable account features.';
      else if (result.needsReauth) { youtubeState.errorCode = 'GOOGLE_REAUTH_REQUIRED'; youtubeState.status = 'Google authorization needs renewal on your phone.'; }
      else { youtubeState.status = result.persistent ? 'Connected. Loading subscriptions when YouTube opens…' : 'Connected for this session. Persistent storage is unavailable in this Web App.'; youtubeState.initialLoadPending = true; }
      render(hud.snapshot());
    };
    let lastSessionActivity = -Infinity, activityGeneration=0;
    document.addEventListener('jarvis-session-locked',()=>{activityGeneration++;lastSessionActivity=-Infinity});
    const reportSessionActivity = (event) => {
      if (!event.isTrusted || document.visibilityState === 'hidden'
        || document.body?.dataset?.jarvisSession !== 'authenticated'
        || !stagingDiagnostics || authConfig.enabled !== true
        || authConfig.workerUrl !== 'https://jarvis-auth-staging.hlao-xiong.workers.dev'
        || typeof globalThis.fetch !== 'function') return;
      const now = Date.now();
      if (now - lastSessionActivity < 15_000) return;
      lastSessionActivity = now;
      const run=activityGeneration;
      void globalThis.fetch(authConfig.workerUrl + '/v1/hud/session/activity', {
        method: 'POST', mode: 'cors', credentials: 'include', cache: 'no-store',
        referrerPolicy: 'no-referrer', keepalive: true, headers: { 'X-Jarvis-HUD': 'activity' },
      }).then(response=>{
        if(run===activityGeneration&&(response.status===401||response.status===403))
          document.dispatchEvent(new Event('jarvis-session-revoked'));
      }).catch(() => {});
    };
    document.addEventListener('click', reportSessionActivity, true);
    document.addEventListener('input', reportSessionActivity, true);
    let popupPress;
    globalThis.addEventListener?.('keyup',event=>{if(popupKey(event)===popupPress)popupPress=undefined},true);
    const handleHudKeydown = (event) => {
      if(!sessionReady())return;
      const popup=activeHudPopup(document);
      if(!event.repeat)popupPress=undefined;
      if(!popup&&popupPress&&event.repeat&&popupKey(event)===popupPress){
        event.stopImmediatePropagation();event.preventDefault();return
      }
      const key=popup?popupKey(event):navigationKey(event);
      if(popup&&key)popupPress=key;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Escape', 'Backspace'].includes(key)) reportSessionActivity(event);
      if(popup?.id==='voice-session')return; // Voice owns capture, including events aimed at window.
      const pdfDialog=popup?.matches('dialog[data-protected-pdf]')?popup:null;
      if(popup&&!pdfDialog){
        event.stopImmediatePropagation();
        const choices=[...popup.querySelectorAll('button:not(:disabled):not([hidden])')];
        const i=choices.indexOf(document.activeElement);
        if(key==='Escape'||key==='Backspace'){
          event.preventDefault();
          if(!event.repeat)popup.querySelector('#jarvis-update-cancel,#hud-close-input-diagnostics')?.click();
        }else if(/^Arrow/.test(key)||event.key==='Tab'){
          event.preventDefault();
          const step=/Up|Left/.test(key)||event.shiftKey?-1:1;
          if(choices.length)choices[i<0?0:(i+step+choices.length)%choices.length].focus()
        }else if(key==='Enter'||key===' '){
          event.preventDefault();if(!event.repeat&&event.isTrusted)choices[i]?.click()
        }
        return
      }
      if (handleUpdateControlsKey(event, document)) return;
      if(pdfDialog){
        event.stopImmediatePropagation();
        const back=pdfDialog.querySelector(':scope > button'),reader=pdfDialog.querySelector('.universal-pdf-scroll');
        if((key==='Enter'||key===' ')&&document.activeElement?.matches('button')){event.preventDefault();if(!event.repeat)document.activeElement.click();}
        else globalThis.JarvisViewerShell.navigation({key,preventDefault:()=>event.preventDefault()},{reader:reader||back,controls:[...pdfDialog.querySelectorAll('button')].filter(button=>button!==(reader||back)),onBack:()=>back?.click()});
        return;
      }
      if (handleConnectAppsKey(event, { hud, outlet, document })) return;
      if (handleAppScreenKey(event, { hud, outlet, document })) return;
      if (hud.snapshot().screen === 'youtube') {
        if (key === 'Escape' || key === 'Backspace') { event.preventDefault(); if (youtubeState.current) { leaveYoutubePlayer(); render(hud.snapshot()); } else hud.back(); return; }
        if (['INPUT', 'TEXTAREA'].includes(event.target?.tagName)) return;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
          event.preventDefault();
          const controls = [...outlet.querySelectorAll('[data-youtube-focus]:not(:disabled)')];
          if (!controls.length) return;
          const current = controls.indexOf(document.activeElement);
          const direction = ['ArrowUp', 'ArrowLeft'].includes(key) ? -1 : 1;
          controls[(current + direction + controls.length) % controls.length].focus(); return;
        }
        if ((key === 'Enter' || key === ' ') && document.activeElement?.matches?.('[data-youtube-focus]:not(input)')) { event.preventDefault(); document.activeElement.click(); return; }
      }
      if (['INPUT', 'TEXTAREA'].includes(event.target?.tagName) && key !== 'Escape') return;
      hud.handleKey(event);
    };
    bindHudKeyboard(globalThis.addEventListener ? globalThis : document, handleHudKeydown);
    globalThis.addEventListener?.('popstate', () => { if(!sessionReady())return;
      const popup=activeHudPopup(document);
      if(popup?.id==='voice-session')return;
      if(popup&&!popup.matches('dialog[data-protected-pdf]')){popup.querySelector('#jarvis-update-cancel,#hud-close-input-diagnostics')?.click();return}
      const closePdf=googleAppViews[hud.snapshot().mediaAppId]?.closePdf;if(closePdf){closePdf();return;}if(youtubeState.current)leaveYoutubePlayer();hud.back();
    });
    if(globalThis.location?.hash==='#menu'&&sessionReady()&&hud.snapshot().screen==='welcome'){
      globalThis.history.replaceState(null,'',globalThis.location.pathname);
      hud.select()
    }
    presentVoice=installVoice(document,hud);
    hud.render();
    return hud;
  }

  function shouldWaitForSession(authConfig, sessionState) { return authConfig?.enabled === true && sessionState !== 'unlocked'; }
  // Kept only in memory for the life of this document. This listener exists
  // before the separate unlock event can cause HUD boot.
  if(!globalThis.m23CameraCheck)globalThis.JARVIS_STAGING_CHAT_AUTHORIZATION = createStagingChatAuthorization();
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
    if(window.m23CameraCheck===true){installVoice(document,null);return}
    registerHudUpdates(globalThis.navigator, globalThis, document);
    if (!sessionReady()) {
      const enter=()=>{if(sessionReady()){document.removeEventListener('jarvis-session-unlocked',enter);boot(document)}};
      document.addEventListener('jarvis-session-unlocked',enter);
      return;
    }
    boot(document);
  }, { once: true });
  return { MENU, MEDIA_APPS, createBackgroundActivityManager, createHud, createRequestGate, createYouTubeClient, normalizeBackendOrigin, navigationKey, bindHudKeyboard, isGoogleReadRequest, isGoogleStatusRequest, isGoogleStatusFollowUp, isGoogleRetryRequest, usableGoogleRetry, googleStatusReply, googleAppOutcomeLabel, googleAppFailureLabel, safeCalendarModel, calendarMinutes, calendarDisplayTime, calendarDisplayRange, calendarHourLabel, calendarLayout, googleListRows, googleAppNativeLabel, googleRowKind, googleRowTitle, googleSheetGrid, googleDocumentBlocks, googleAppHint, isGoogleFollowUp, matchesRecentGmailSubject, isConversationRecapRequest, isConversationTimelineFollowUp, createConversationMemory, boundedModelHistory, createVisibleTranscript, registerHudUpdates, handleUpdateControlsKey, shouldWaitForSession, handleConnectAppsKey, handleAppScreenKey, createGoogleAppsActions, createOwnerAppsClient, bindConnectAppsAction, createStagingChatAuthorization, boot };
}));
