const test=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),path=require('node:path');
test('static CSP prevents arbitrary images/scripts/frames while retaining existing Worker and YouTube endpoints',()=>{
 const headers=readFileSync(path.join(__dirname,'..','_headers'),'utf8'),policy=headers.match(/Content-Security-Policy: (.+)/)[1];
 for(const required of ["default-src 'self'","object-src 'none'","base-uri 'none'","frame-ancestors 'none'","img-src 'self' blob: data:","worker-src 'self' blob:"])assert.ok(policy.includes(required));
 const scripts=policy.split(';').find(v=>v.trim().startsWith('script-src'));assert.doesNotMatch(scripts,/unsafe-inline|unsafe-eval|https:\s|\*/);assert.match(policy,/https:\/\/\*\.hlao-xiong\.workers\.dev/);
 const {PUBLIC_FILES,HASHED_FILES}=require('../scripts/prepare-release.cjs');assert.ok(PUBLIC_FILES.includes('_headers'));assert.ok(!HASHED_FILES.includes('_headers'),'Cloudflare consumes _headers rather than serving it as an asset');
});
