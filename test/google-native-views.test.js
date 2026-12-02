const test = require('node:test');
const assert = require('node:assert/strict');
const { googleListRows, googleAppNativeLabel, googleRowKind, googleRowTitle, googleSheetGrid, googleDocumentBlocks } = require('../app');

test('native Google App rows accept only bounded numbered relay listings', () => {
  assert.deepEqual(googleListRows('Inbox:\n1. Quarterly update — Team\n2. Planning — Alex'), [
    { number: 1, title: 'Quarterly update', meta: 'Team' },
    { number: 2, title: 'Planning', meta: 'Alex' },
  ]);
  assert.deepEqual(googleListRows('No matching results.'), []);
  assert.deepEqual(googleListRows('11. Outside limit — hidden'), []);
});

test('each non-calendar Google App has an independent native browse label', () => {
  assert.deepEqual(['gmail', 'contacts', 'drive', 'documents', 'sheets', 'tasks'].map(googleAppNativeLabel), [
    'PRIMARY INBOX', 'ALL CONTACTS', 'MY DRIVE', 'RECENT DOCUMENTS', 'RECENT SPREADSHEETS', 'MY TASKS',
  ]);
});

test('native Drive, Sheets, and Docs render bounded provider-specific presentation data', () => {
  assert.equal(googleRowKind('drive', '[FOLDER] Budget'), 'folder');
  assert.equal(googleRowTitle('[FOLDER] Budget'), 'Budget');
  assert.deepEqual(googleSheetGrid('Name | Amount\nTravel | 120'), [['Name', 'Amount'], ['Travel', '120']]);
  assert.deepEqual(googleDocumentBlocks('Project brief.\nThis is the first paragraph.'), [
    { text: 'Project brief.', heading: true }, { text: 'This is the first paragraph.', heading: false },
  ]);
});
