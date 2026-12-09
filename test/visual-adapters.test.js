const test=require('node:test'),assert=require('node:assert/strict'),a=require('../viewers/adapters');
test('Gmail and Outlook adapt to the same visual email contract without credentials',()=>{
  const options={coverage:{complete:true}};
  const gmail=a.email('gmail',{subject:'Brief',from:'Team',to:'Owner',date:'2026-12-09',html:'<p>Visible</p>'},options);
  const outlook=a.email('outlook',{subject:'Brief',from:{emailAddress:{name:'Team'}},toRecipients:[{emailAddress:{name:'Owner'}}],receivedDateTime:'2026-12-09',body:{contentType:'HTML',content:'<p>Visible</p>'}},options);
  assert.deepEqual(gmail,outlook);
});
test('Docs and Notion adapt to one document model; raw provider ids never propagate',()=>{
  const docs=a.document('google',{title:'Brief',blocks:[{kind:'heading',text:'Plan',level:1}]});
  const notion=a.document('notion',{title:'Brief',blocks:[{id:'provider-private',type:'heading_1',heading_1:{rich_text:[{plain_text:'Plan'}]}}]});
  assert.deepEqual(docs,notion);assert.doesNotMatch(JSON.stringify(notion),/provider-private/);
});
test('contacts, tasks, messages and file adapters preserve typed information with explicit coverage',()=>{
  assert.equal(a.contacts('microsoft',{value:[{displayName:'Taylor',emailAddresses:[{address:'t@example.test'}]}]}).items[0].emails[0],'t@example.test');
  assert.equal(a.tasks('todoist',{results:[{content:'Read',due:{date:'2026-12-09'},is_completed:true}]}).items[0].completed,true);
  assert.equal(a.messages('teams',{value:[{from:{user:{displayName:'Taylor'}},body:{content:'Hello'}}]}).items[0].sender,'Taylor');
  for(const [provider,data] of [['google',{files:[{name:'Folder',mimeType:'application/vnd.google-apps.folder'}]}],['onedrive',{value:[{name:'Folder',folder:{}}]}],['dropbox',{entries:[{name:'Folder','.tag':'folder'}]}]])assert.equal(a.files(provider,data).items[0].kind,'folder');
  assert.throws(()=>a.files('google',{files:[{name:'x',selection:'https://foreign.test'}]}),/REFERENCE/);
});

test('shared calendar retains provider-neutral location and contacts retain structured postal addresses',()=>{
 const calendar=a.calendar('outlook',{events:[{subject:'Office',location:{displayName:'Room 3'},start:{dateTime:'2026-12-09T10:00:00Z'}}]});assert.equal(calendar.items[0].location,'Room 3');
 const contacts=a.contacts('microsoft',{value:[{displayName:'Taylor',businessAddress:{street:'1 Main',city:'Example',postalCode:'12345'}}]});assert.equal(contacts.items[0].addresses[0],'1 Main, Example, 12345');
 const email=a.legacyGoogle({email:{subject:'Long',from:'Sender',to:'Owner',date:'Now',body:'Visible',blocks:[{kind:'paragraph',text:'Visible'}],pagination:{startBlock:0,totalBlocks:51,nextBlock:50,complete:false}}});assert.equal(email.continuation.next,'email-block-0000000050');assert.equal(email.coverage.complete,false);
});
