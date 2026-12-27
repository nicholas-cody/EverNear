import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {runInNewContext} from 'node:vm';
test('compiled portal, local image, landing, registration and dashboard markup',async()=>{
 execFileSync(process.execPath,['scripts/build.mjs']);
 const {default:worker}=await import('../dist/_worker.js');
 const request=path=>worker.fetch(new Request('https://test.example'+path),{});
 const home=await request('/');assert.equal(home.status,200);assert.match(await home.text(),/EverNear/);
 const image=await request('/images/family.jpg');assert.equal(image.headers.get('Content-Type'),'image/jpeg');assert.deepEqual(new Uint8Array(await image.arrayBuffer()),new Uint8Array(fs.readFileSync('worker/images/family.jpg')));
 const download=await request('/download/windows');assert.match(download.headers.get('Content-Disposition'),/EverNear-Windows-Player.zip/);assert.deepEqual(new Uint8Array(await download.arrayBuffer()),new Uint8Array(fs.readFileSync('dist/EverNear-Windows-Player.zip')));
 const scripts=await request('/app.js');const js=await scripts.text();
 const nodes={root:{innerHTML:''},dialog:{open:false,showModal(){this.open=true},close(){this.open=false}},'dialog-content':{innerHTML:''}};
 const context={document:{querySelector:sel=>nodes[sel.slice(1)],addEventListener(){}},fetch:async()=>new Response(JSON.stringify({signedIn:false,configured:true,inviteRequired:true,adminSetupAvailable:true})),setTimeout,clearTimeout,Date,console};
 // Exclude bootstrapping so the individual rendering functions can be exercised with fixtures.
 runInNewContext(js.slice(0,js.lastIndexOf('(async()=>{try{state.me=')),context);
 runInNewContext("state.me={signedIn:false,configured:true,inviteRequired:true,adminSetupAvailable:true};login()",context);
 assert.match(nodes.root.innerHTML,/Distance doesn't/);assert.match(nodes.root.innerHTML,/images\/family.jpg/);assert.match(nodes.root.innerHTML,/data-id="login"/);
 runInNewContext("authMode='register';authDialog()",context);assert.match(nodes['dialog-content'].innerHTML,/name="invite"/);assert.match(nodes['dialog-content'].innerHTML,/name="adminCode"/);
 runInNewContext("state.me={signedIn:true,email:'test@example.test',role:'admin'};state.data={displays:[],library:[],used:0,quota:536870912};render()",context);assert.match(nodes.root.innerHTML,/Make your first connection/);assert.match(nodes.root.innerHTML,/My memories/);
 runInNewContext("state.data.displays=[{id:'a',name:'Surface',mode:'family',last_seen:0,items:[{id:'b',name:'Family.jpg',size:10,mime:'image/jpeg'}],seconds:8,fit:'contain',muted:1}];state.data.library=[{id:'b',name:'Family.jpg',size:10,mime:'image/jpeg'},{id:'c',name:'Party.mp4',size:50,mime:'video/mp4'}];render()",context);assert.match(nodes.root.innerHTML,/Surface · Playlist/);assert.match(nodes.root.innerHTML,/Family.jpg/);
 runInNewContext("state.page='library';state.filter='video';render()",context);assert.match(nodes.root.innerHTML,/Party.mp4/);assert.doesNotMatch(nodes.root.innerHTML,/Family.jpg/);
 runInNewContext("state.page='library';state.filter='all';state.query='family';render()",context);assert.match(nodes.root.innerHTML,/Family.jpg/);assert.doesNotMatch(nodes.root.innerHTML,/Party.mp4/);
});
