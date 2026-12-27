import fs from 'node:fs';
import {deflateRawSync} from 'node:zlib';
import {resolve} from 'node:path';
// Dependency-free ZIP writer, so builds work on Windows and Cloudflare's build image.
const crcTable=new Uint32Array(256);
for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);crcTable[i]=c>>>0;}
function crc32(data){let c=0xffffffff;for(const b of data)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function makeZip(paths){
 const records=[],central=[];let offset=0;
 for(const file of paths){
  const name=Buffer.from(file.split('/').pop()),data=fs.readFileSync(file),compressed=deflateRawSync(data),crc=crc32(data);
  const a=Buffer.alloc(30);a.writeUInt32LE(0x04034b50);a.writeUInt16LE(20,4);a.writeUInt16LE(8,8);a.writeUInt16LE(33,12);a.writeUInt32LE(crc,14);a.writeUInt32LE(compressed.length,18);a.writeUInt32LE(data.length,22);a.writeUInt16LE(name.length,26);
  const b=Buffer.alloc(46);b.writeUInt32LE(0x02014b50);b.writeUInt16LE(20,4);b.writeUInt16LE(20,6);b.writeUInt16LE(8,10);b.writeUInt16LE(33,14);b.writeUInt32LE(crc,16);b.writeUInt32LE(compressed.length,20);b.writeUInt32LE(data.length,24);b.writeUInt16LE(name.length,28);b.writeUInt32LE(offset,42);
  records.push(a,name,compressed);central.push(b,name);offset+=a.length+name.length+compressed.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(paths.length,8);end.writeUInt16LE(paths.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...records,directory,end]);
}
fs.mkdirSync('dist',{recursive:true});
const zip=makeZip(['player/EverNearPlayer.cs','player/Install.cmd','player/Uninstall.cmd','player/README.txt']);
const files={};for(const [path,name,type] of [['/','index.html','text/html; charset=utf-8'],['/app.css','app.css','text/css; charset=utf-8'],['/app.js','app.js','application/javascript; charset=utf-8']])files[path]={content:fs.readFileSync('worker/'+name,'utf8'),type};
const family=fs.readFileSync('worker/images/family.jpg').toString('base64');
let source=fs.readFileSync('worker/api.mjs','utf8').replace('export async function api','async function api');
let bundle=source+'\nconst assets='+JSON.stringify(files)+';\nconst playerZip='+JSON.stringify(zip.toString('base64'))+';\nconst familyImage='+JSON.stringify(family)+';\n'+`export default {async fetch(req,env){const p=new URL(req.url).pathname;if(p.startsWith('/api/'))return api(req,env);if(p==='/images/family.jpg')return new Response(Uint8Array.from(atob(familyImage),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'}});if(p==='/download/windows'){const bytes=Uint8Array.from(atob(playerZip),c=>c.charCodeAt(0));return new Response(bytes,{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="EverNear-Windows-Player.zip"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}const f=assets[p];if(!f)return new Response('Not found',{status:404});return new Response(f.content,{headers:{'Content-Type':f.type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'"}})}};`;
fs.writeFileSync('dist/_worker.js',bundle);
fs.copyFileSync('worker/index.html','dist/index.html');
fs.writeFileSync('dist/EverNear-Windows-Player.zip',zip);
console.log('Built standalone Cloudflare Pages Worker and Windows player.');
