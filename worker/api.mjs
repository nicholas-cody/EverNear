const LIMIT=40*1024*1024, QUOTA=512*1024*1024;
const MIME=new Set(['image/jpeg','image/png','image/gif','image/bmp','video/mp4','video/quicktime']);
const now=()=>Math.floor(Date.now()/1000);
const uuid=()=>crypto.randomUUID();
const random=(n)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,'0')).join('');
const hash=async(s)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
function assert(ok,status,message){if(!ok)throw new HttpError(status,message)}
async function body(req){try{let len=Number(req.headers.get('Content-Length')||0);if(len>16384)throw new Error('body too large');let text=await req.text();if(text.length>16384)throw new Error('body too large');return JSON.parse(text)}catch{throw new HttpError(400,'Invalid JSON or request too large')}}
const clean=(s,max=100)=>String(s??'').trim().slice(0,max);
const q=(env,sql,...v)=>env.DB.prepare(sql).bind(...v);
async function all(env,sql,...v){return (await q(env,sql,...v).all()).results||[]}
async function one(env,sql,...v){return q(env,sql,...v).first()}
async function run(env,sql,...v){return q(env,sql,...v).run()}
const COOKIE='__Host-evernear', SESSION_LIFETIME=14*86400;
const encoder=new TextEncoder();
const asHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const fromHex=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let acc=0;for(let i=0;i<a.length;i++)acc|=a.charCodeAt(i)^b.charCodeAt(i);return acc===0}
function configReady(env){return !!env.DB&&!!env.BUCKET&&typeof env.AUTH_PEPPER==='string'&&env.AUTH_PEPPER.length>=32}
function configured(env){assert(configReady(env),503,'Setup incomplete: configure DB, BUCKET and AUTH_PEPPER in Cloudflare.')}
function emailOf(input){let s=String(input??'').trim().toLowerCase();assert(s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s),400,'Enter a valid email address');return s}
function newPassword(input){assert(typeof input==='string'&&input.length>=15&&encoder.encode(input).length<=256,400,'Use a password of at least 15 characters (maximum 256 bytes)');return input}
async function hmac(env,message){let k=await crypto.subtle.importKey('raw',encoder.encode(env.AUTH_PEPPER),{name:'HMAC',hash:'SHA-256'},false,['sign']);return asHex(await crypto.subtle.sign('HMAC',k,encoder.encode(message)))}
async function passwordHash(env,password,salt){
 // The Workers Web Crypto runtime caps a PBKDF2 call at 100,000 iterations.
 // Pre-hash with a separate deployment secret to harden against DB-only compromise.
 const material=await hmac(env,'password-v1:'+password);
 const key=await crypto.subtle.importKey('raw',fromHex(material),'PBKDF2',false,['deriveBits']);
 return asHex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:fromHex(salt),iterations:100000},key,256));
}
function cookieValue(req){return (req.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||''}
function makeCookie(v,seconds){return COOKIE+'='+v+'; Path=/; Max-Age='+seconds+'; Secure; HttpOnly; SameSite=Strict'}
function sessionReply(data,status,token,seconds=SESSION_LIFETIME){let r=response(data,status);r.headers.set('Set-Cookie',makeCookie(token,seconds));return r}
async function getSession(req,env){
 let token=cookieValue(req);if(!/^[a-f0-9]{64}$/.test(token)||!configReady(env))return null;
 return one(env,'SELECT u.id,u.email,u.role,s.token_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.disabled=0',await hash(token),now());
}
async function makeSession(env,id){
 let token=random(32);await env.DB.batch([q(env,'DELETE FROM sessions WHERE expires_at<=?',now()),q(env,'INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)',await hash(token),id,now()+SESSION_LIFETIME,now())]);return token;
}
async function rate(env,kind,key,max,seconds){
 let id=await hmac(env,'rate:'+kind+':'+key),t=now(),row=await one(env,'INSERT INTO auth_attempts(key,window_start,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window_start<=? THEN 1 ELSE count+1 END,window_start=CASE WHEN window_start<=? THEN excluded.window_start ELSE window_start END RETURNING count',id,t,t-seconds,t-seconds);
 assert(row.count<=max,429,'Too many attempts. Try again later.');
 // Bound stale key accumulation with indexed cleanup at a low sampling rate.
 if(Math.random()<0.02)await run(env,'DELETE FROM auth_attempts WHERE window_start<?',t-86400);
}
function ip(req){return req.headers.get('CF-Connecting-IP')||'unknown'}
async function auth(req,env,p,method){
 if(p==='/api/me'&&method==='GET'){
  const session=await getSession(req,env);
  return response({signedIn:!!session,configured:configReady(env),email:session?.email||'',role:session?.role||'',inviteRequired:!!env.REGISTRATION_CODE,adminSetupAvailable:!!env.ADMIN_SETUP_CODE});
 }
 if(!p.startsWith('/api/auth/'))return null;
 assert(method==='POST',405,'Method not allowed');assert(req.headers.get('Origin')===new URL(req.url).origin,403,'Cross-origin request blocked');configured(env);
 if(p==='/api/auth/logout'){
  const token=cookieValue(req);if(/^[a-f0-9]{64}$/.test(token))await run(env,'DELETE FROM sessions WHERE token_hash=?',await hash(token));return sessionReply({ok:true},200,'',0);
 }
 const b=await body(req),email=emailOf(b.email);
 if(p==='/api/auth/register'){
  await rate(env,'register-ip',ip(req),8,3600);await rate(env,'register-email',email,4,3600);
  const pw=newPassword(b.password);
  if(env.REGISTRATION_CODE)assert(equal(String(b.invite||''),env.REGISTRATION_CODE),403,'Invalid registration code');
  const admin=!!env.ADMIN_SETUP_CODE&&equal(String(b.adminCode||''),env.ADMIN_SETUP_CODE);
  if(b.adminCode&&!admin)throw new HttpError(403,'Invalid administrator setup code');
  if(admin)assert(!(await one(env,"SELECT id FROM users WHERE role='admin'")),409,'An administrator already exists');
  assert(!(await one(env,'SELECT id FROM users WHERE email=?',email)),409,'Unable to register with that email; sign in or recover your account');
  let salt=random(16),recovery=random(24),id=uuid();
  const ph=await passwordHash(env,pw,salt),rh=await hash(recovery);
  try{await run(env,'INSERT INTO users(id,email,password_salt,password_hash,recovery_hash,role,created_at) VALUES(?,?,?,?,?,?,?)',id,email,salt,ph,rh,admin?'admin':'customer',now())}catch(e){if(String(e.message).includes('UNIQUE'))throw new HttpError(409,'Unable to register this account');throw e}
  return sessionReply({ok:true,recoveryCode:recovery},201,await makeSession(env,id));
 }
 if(p==='/api/auth/login'){
  await rate(env,'login-ip',ip(req),40,900);await rate(env,'login-email',email,10,900);
  const pw=b.password;assert(typeof pw==='string'&&encoder.encode(pw).length<=256,400,'Invalid login');
  const user=await one(env,'SELECT id,password_salt,password_hash,disabled FROM users WHERE email=?',email);
  const candidate=await passwordHash(env,pw,user?.password_salt||'00000000000000000000000000000000');
  assert(user&&!user.disabled&&equal(candidate,user.password_hash),401,'Email or password is incorrect');
  return sessionReply({ok:true},200,await makeSession(env,user.id));
 }
 if(p==='/api/auth/recover'){
  await rate(env,'recover-ip',ip(req),12,3600);await rate(env,'recover-email',email,6,3600);
  const recovery=String(b.recoveryCode||'').replace(/[^a-f0-9]/gi,'').toLowerCase();assert(/^[a-f0-9]{48}$/.test(recovery),400,'Enter your account recovery code');
  const user=await one(env,'SELECT id,recovery_hash,disabled FROM users WHERE email=?',email),oldHash=await hash(recovery);assert(user&&!user.disabled&&equal(oldHash,user.recovery_hash),400,'Email or recovery code is incorrect');
  const pw=newPassword(b.password),salt=random(16),newRecovery=random(24),ph=await passwordHash(env,pw,salt),rh=await hash(newRecovery);
  const change=await run(env,'UPDATE users SET password_salt=?,password_hash=?,recovery_hash=? WHERE id=? AND recovery_hash=?',salt,ph,rh,user.id,oldHash);assert(change.meta.changes===1,409,'Recovery code has already been used');
  await run(env,'DELETE FROM sessions WHERE user_id=?',user.id);
  return sessionReply({ok:true,recoveryCode:newRecovery},200,await makeSession(env,user.id));
 }
 return response({error:'Not found'},404);
}

const fields='id,name,mode,seconds,fit,muted,last_seen,created_at,code_expires';
const mediaFields='id,name,mime,size,created_at';
async function display(env,owner,id){let x=await one(env,'SELECT '+fields+' FROM displays WHERE id=? AND owner=?',id,owner);assert(x,404,'Display not found');return x}
async function playlist(env,id){return all(env,'SELECT m.id,m.name,m.mime,m.size,p.position FROM playlist p JOIN media m ON m.id=p.media_id WHERE p.display_id=? ORDER BY p.position,p.media_id',id)}
async function device(req,env){let token=req.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];assert(token,401,'Device not paired');let d=await one(env,'SELECT '+fields+',owner FROM displays WHERE token_hash=? AND owner IN (SELECT id FROM users WHERE disabled=0)',await hash(token));assert(d,401,'Device access revoked');return d}
async function serveMedia(req,env,m){assert(m,404,'Media not found');let range=req.headers.get('Range');let obj=await env.BUCKET.get(m.object_key,range?{range:req.headers}:undefined);assert(obj,404,'Missing file');const h=new Headers({'Content-Type':m.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Content-Disposition':'inline'});if(range&&obj.range){let start=obj.range.offset??(obj.size-(obj.range.suffix??obj.size));let len=obj.range.length??obj.range.suffix??obj.size-start;h.set('Content-Range','bytes '+start+'-'+(start+len-1)+'/'+obj.size);h.set('Content-Length',String(len));return new Response(obj.body,{status:206,headers:h})}h.set('Content-Length',String(obj.size));return new Response(obj.body,{headers:h})}
export async function api(req,env){
 const u=new URL(req.url),p=u.pathname,method=req.method;
 try{
  const authResult=await auth(req,env,p,method);if(authResult)return authResult;
  configured(env);
  if(p==='/api/device/pair'&&method==='POST'){
   await rate(env,'device-pair-ip',ip(req),30,900);
   const b=await body(req),code=String(b.code??'').replace(/[^a-f0-9]/gi,'').toLowerCase();assert(/^[a-f0-9]{12}$/.test(code),400,'Enter the 12-character pairing code');
   const ch=await hash(code),d=await one(env,'SELECT id,name FROM displays WHERE code_hash=? AND code_expires>? AND owner IN (SELECT id FROM users WHERE disabled=0)',ch,now());assert(d,400,'Invalid or expired pairing code');
   const token=random(32),r=await run(env,'UPDATE displays SET token_hash=?,code_hash=NULL,code_expires=NULL,last_seen=? WHERE id=? AND code_hash=? AND code_expires>?',await hash(token),now(),d.id,ch,now());assert(r.meta.changes===1,409,'Pairing code already used');return response({token,id:d.id,name:d.name});
  }
  if(p==='/api/device/manifest'&&method==='GET'){
   let d=await device(req,env),items=await playlist(env,d.id);await run(env,'UPDATE displays SET last_seen=? WHERE id=? AND last_seen<=?',now(),d.id,now()-15);
   let manifest={id:d.id,name:d.name,mode:d.mode,seconds:d.seconds,fit:d.fit,muted:!!d.muted,items:items.map(m=>({...m,url:'/api/device/media/'+m.id}))};
   return response({...manifest,revision:await hash(JSON.stringify(manifest))});
  }
  let match=p.match(/^\/api\/device\/media\/([a-f0-9-]+)$/);
  if(match&&method==='GET'){
   let d=await device(req,env),m=await one(env,'SELECT m.* FROM media m JOIN playlist p ON p.media_id=m.id WHERE p.display_id=? AND m.id=? AND m.owner=?',d.id,match[1],d.owner);return await serveMedia(req,env,m);
  }
  const session=await getSession(req,env);let owner=session?.id;
  assert(owner,401,'Sign in to manage your displays');
  if(!['GET','HEAD'].includes(method)){assert(req.headers.get('Origin')===u.origin,403,'Cross-origin request blocked')}
  if(p==='/api/admin/users'&&method==='GET'){
   assert(session.role==='admin',403,'Administrator access required');
   return response({users:await all(env,'SELECT u.id,u.email,u.role,u.disabled,u.created_at,(SELECT COUNT(*) FROM displays d WHERE d.owner=u.id) display_count,(SELECT COALESCE(SUM(size),0) FROM media m WHERE m.owner=u.id) used_bytes FROM users u ORDER BY u.created_at DESC LIMIT 500')});
  }
  if(p==='/api/admin/users'&&method==='PATCH'){
   assert(session.role==='admin',403,'Administrator access required');
   let b=await body(req),id=String(b.id||'');assert(id!==owner,400,'You cannot disable your own account');assert(typeof b.disabled==='boolean',400,'Invalid status');
   let user=await one(env,"SELECT id FROM users WHERE id=? AND role='customer'",id);assert(user,404,'Customer not found');
   await env.DB.batch([q(env,'UPDATE users SET disabled=? WHERE id=?',b.disabled?1:0,id),q(env,'DELETE FROM sessions WHERE user_id=?',id)]);return response({ok:true});
  }
  if(p==='/api/dashboard'&&method==='GET'){
   let displays=await all(env,'SELECT '+fields+' FROM displays WHERE owner=? ORDER BY created_at DESC',owner);for(let d of displays)d.items=await playlist(env,d.id);
   let library=await all(env,'SELECT '+mediaFields+' FROM media WHERE owner=? ORDER BY created_at DESC',owner);
   return response({displays,library,quota:QUOTA,used:library.reduce((sum,m)=>sum+m.size,0)});
  }
  if(p==='/api/displays'&&method==='POST'){
   let b=await body(req),name=clean(b.name),mode=b.mode==='business'?'business':'family';assert(name,400,'A display name is required');
   let count=await one(env,'SELECT COUNT(*) n FROM displays WHERE owner=?',owner);assert(count.n<10,409,'Trial limit: 10 displays');let id=uuid();
   let added=await run(env,'INSERT INTO displays(id,owner,name,mode,created_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM displays WHERE owner=?)<10',id,owner,name,mode,now(),owner);assert(added.meta.changes===1,409,'Trial limit: 10 displays');return response({id},201);
  }
  match=p.match(/^\/api\/displays\/([a-f0-9-]+)(?:\/(pair|playlist))?$/);
  if(match){
   let id=match[1],action=match[2];await display(env,owner,id);
   if(action==='pair'&&method==='POST'){
    let code=random(6);await run(env,'UPDATE displays SET code_hash=?,code_expires=?,token_hash=NULL,last_seen=NULL WHERE id=? AND owner=?',await hash(code),now()+1800,id,owner);return response({code:code.match(/.{4}/g).join('-'),expiresIn:1800});
   }
   if(action==='playlist'&&method==='PUT'){
    let b=await body(req),ids=b.ids;assert(Array.isArray(ids)&&ids.length<=99&&ids.every(x=>typeof x==='string'&&/^[a-f0-9-]+$/.test(x))&&new Set(ids).size===ids.length,400,'Invalid playlist');
    if(ids.length){let owned=await all(env,'SELECT id FROM media WHERE owner=? AND id IN ('+ids.map(()=>'?').join(',')+')',owner,...ids);assert(owned.length===ids.length,400,'Playlist contains unavailable media')}
    await env.DB.batch([q(env,'DELETE FROM playlist WHERE display_id=?',id),...ids.map((mid,i)=>q(env,'INSERT INTO playlist(display_id,media_id,position) VALUES(?,?,?)',id,mid,i))]);return response({ok:true});
   }
   if(!action&&method==='PATCH'){
    let b=await body(req),name=clean(b.name),seconds=Number(b.seconds);assert(name&&Number.isInteger(seconds)&&seconds>=3&&seconds<=300,400,'Name and duration (3–300 seconds) required');
    await run(env,'UPDATE displays SET name=?,mode=?,seconds=?,fit=?,muted=? WHERE id=? AND owner=?',name,b.mode==='business'?'business':'family',seconds,b.fit==='cover'?'cover':'contain',b.muted?1:0,id,owner);return response({ok:true});
   }
   if(!action&&method==='DELETE'){await env.DB.batch([q(env,'DELETE FROM playlist WHERE display_id=?',id),q(env,'DELETE FROM displays WHERE id=? AND owner=?',id,owner)]);return response({ok:true})}
  }
  if(p==='/api/media'&&method==='POST'){
   let name=clean(u.searchParams.get('name'),180),mime=req.headers.get('Content-Type')?.split(';')[0]||'',size=Number(req.headers.get('Content-Length')||u.searchParams.get('size'));
   assert(name&&MIME.has(mime),415,'Supported: JPG, PNG, GIF, BMP, MP4, MOV');assert(Number.isInteger(size)&&size>0&&size<=LIMIT,413,'Maximum file size is 40 MiB');
   let count=await one(env,'SELECT COUNT(*) n,COALESCE(SUM(size),0) total FROM media WHERE owner=?',owner);assert(count.n<100&&count.total+size<=QUOTA,413,'Trial storage limit: 100 files / 512 MiB');
   let reader=req.body?.getReader();assert(reader,400,'Missing upload');let bytes=new Uint8Array(size),offset=0;try{while(true){let chunk=await reader.read();if(chunk.done)break;assert(offset+chunk.value.length<=size,413,'Upload exceeds declared size');bytes.set(chunk.value,offset);offset+=chunk.value.length}}finally{try{await reader.cancel()}catch{}}assert(offset===size,400,'Incorrect upload size');
   let a=new Uint8Array(bytes),s=(o,n)=>String.fromCharCode(...a.slice(o,o+n));
   const valid=mime==='image/jpeg'?a[0]===255&&a[1]===216&&a[2]===255:mime==='image/png'?a[0]===137&&s(1,3)==='PNG':mime==='image/gif'?s(0,3)==='GIF':mime==='image/bmp'?s(0,2)==='BM':s(4,4)==='ftyp';
   assert(valid,415,'File contents do not match a supported media type');
   let id=uuid(),key='media/'+id;await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:mime}});
   try{let added=await run(env,'INSERT INTO media(id,owner,name,mime,size,object_key,created_at) SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM media WHERE owner=?)<100 AND (SELECT COALESCE(SUM(size),0) FROM media WHERE owner=?)+?<=?',id,owner,name,mime,size,key,now(),owner,owner,size,QUOTA);assert(added.meta.changes===1,413,'Trial storage limit: 100 files / 512 MiB')}catch(e){await env.BUCKET.delete(key);throw e}return response({id,name,mime,size},201);
  }
  match=p.match(/^\/api\/media\/([a-f0-9-]+)$/);
  if(match){
   let m=await one(env,'SELECT * FROM media WHERE id=? AND owner=?',match[1],owner);assert(m,404,'Media not found');
   if(method==='GET')return await serveMedia(req,env,m);
   if(method==='DELETE'){
    await env.DB.batch([q(env,'DELETE FROM playlist WHERE media_id=?',m.id),q(env,'DELETE FROM media WHERE id=? AND owner=?',m.id,owner)]);await env.BUCKET.delete(m.object_key);return response({ok:true});
   }
  }
  return response({error:'Not found'},404);
 }catch(e){if(e instanceof HttpError)return response({error:e.message},e.status);console.error('EverNear API error',e?.message);return response({error:'Server error. Please retry.'},500)}
}
