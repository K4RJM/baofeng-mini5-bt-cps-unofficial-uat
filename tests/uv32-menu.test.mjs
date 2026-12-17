// SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {manifest,installFonts} from '../scripts/uv32-uat-loader.mjs';
function mock(fault){
 let response, writes=0, compact=false;const packet=[];
 return {packet,async write(data){
    const s=Buffer.from(data).toString('ascii');
    assert.match(s,/^\?UF[0-9A-F]{2}(?:[0-9A-F]{66})?\n$/);
    const b=parseInt(s.slice(3,5),16);
    if(s.length===6){
      if(b===39 && compact){response='Y';return;}
      assert.equal(b,packet.length);
      packet.push(Buffer.alloc(0));
      response=b===38?(fault==='digest'?'X':'Y'):'B';
    }else{
      const part=parseInt(s.slice(5,7),16);
      assert.equal(packet[b].length,part*32);writes++;
      if(fault==='cable' && writes===2320)throw Error('cable interrupted');
      packet[b]=Buffer.concat([packet[b],Buffer.from(s.slice(7,-1),'hex')]);
      if(b===39&&part===63)compact=true;
      response=b===39&&fault==='occupied'?'X':part===63?'Y':'K';
    }
 },async read(){return Buffer.from('#UF'+response+'\n')}};
}
test('1.1.96 transfers the matched pack and requires final verification',async()=>{
 const port=mock(),r={};
 assert.equal(await installFonts(port,r,()=>{}),'verified');
 assert.equal(r.menuVerified,true);
 assert.equal(port.packet.length,40);
 assert.equal(r.compactSplash,'verified');
 assert.equal(port.packet[39].length,2048);
 assert.equal(r.fontBlocks,38);
 assert.equal(createHash('sha256').update(Buffer.concat(port.packet.slice(0,38))).digest('hex'),manifest.uiPackSha256);
});
for(const kind of ['digest','cable'])test('menu installation fails closed on '+kind,async()=>{
 const r={};
 await assert.rejects(installFonts(mock(kind),r,()=>{}),/refused|interrupted/);
 assert.equal(r.menuVerified,undefined);
});
test('1.1.87 rollback remains independent of shared menu code',async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.87'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=menuRollback87');
  const r={},port=mock();
  assert.equal(await old.installFonts(port,r,()=>{}),'verified');
  assert.equal(port.packet.length,36);
  assert.equal(r.menuVerified,undefined);
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});

test('occupied flash keeps original picture without reporting a compact splash',async()=>{
 const port=mock('occupied'),r={};
 assert.equal(await installFonts(port,r,()=>{}),'verified');
 assert.equal(r.menuVerified,true);
 assert.equal(r.compactSplash,'unconfirmed');
});

test('1.1.88 rollback transfers its original module after 1.1.96', async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.88'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=menuRollback88');
  const r={},port=mock();
  assert.equal(await old.installFonts(port,r,()=>{}),'verified');
  assert.equal(r.menuVerified,true);
  assert.equal(port.packet.length,40);
  assert.notEqual(old.manifest.uiPackSha256,manifest.uiPackSha256);
  assert.equal(createHash('sha256').update(Buffer.concat(port.packet.slice(0,38))).digest('hex'),old.manifest.uiPackSha256);
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});

test('1.1.89 rollback transfers its original module after 1.1.96', async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.89'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=menuRollback89');
  const r={},port=mock();
  assert.equal(await old.installFonts(port,r,()=>{}),'verified');
  assert.equal(r.menuVerified,true);
  assert.equal(port.packet.length,40);
  assert.notEqual(old.manifest.uiPackSha256,manifest.uiPackSha256);
  assert.equal(createHash('sha256').update(Buffer.concat(port.packet.slice(0,38))).digest('hex'),old.manifest.uiPackSha256);
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});

test('1.1.90 rollback transfers its original module after 1.1.96', async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.90'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=menuRollback90');
  const r={},port=mock();
  assert.equal(await old.installFonts(port,r,()=>{}),'verified');
  assert.equal(r.menuVerified,true);
  assert.equal(port.packet.length,40);
  assert.notEqual(old.manifest.uiPackSha256,manifest.uiPackSha256);
  assert.equal(createHash('sha256').update(Buffer.concat(port.packet.slice(0,38))).digest('hex'),old.manifest.uiPackSha256);
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});

test('1.1.91 rollback transfers its original module after 1.1.96', async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.91'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=menuRollback91');
  const r={},port=mock();
  assert.equal(await old.installFonts(port,r,()=>{}),'verified');
  assert.equal(r.menuVerified,true);
  assert.equal(port.packet.length,40);
  assert.notEqual(old.manifest.uiPackSha256,manifest.uiPackSha256);
  assert.equal(createHash('sha256').update(Buffer.concat(port.packet.slice(0,38))).digest('hex'),old.manifest.uiPackSha256);
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});

test('1.1.92 rollback transfers its original module after 1.1.96', async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.92'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=menuRollback92');
  const r={},port=mock();
  assert.equal(await old.installFonts(port,r,()=>{}),'verified');
  assert.equal(r.menuVerified,true);
  assert.equal(port.packet.length,40);
  assert.notEqual(old.manifest.uiPackSha256,manifest.uiPackSha256);
  assert.equal(createHash('sha256').update(Buffer.concat(port.packet.slice(0,38))).digest('hex'),old.manifest.uiPackSha256);
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});

test('1.1.93 rollback transfers its original module after 1.1.96', async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.93'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=menuRollback93');
  const r={},port=mock();
  assert.equal(await old.installFonts(port,r,()=>{}),'verified');
  assert.equal(r.menuVerified,true);
  assert.equal(port.packet.length,40);
  assert.notEqual(old.manifest.uiPackSha256,manifest.uiPackSha256);
  assert.equal(createHash('sha256').update(Buffer.concat(port.packet.slice(0,38))).digest('hex'),old.manifest.uiPackSha256);
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});

test('1.1.94 rollback transfers its original module after 1.1.96', async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.94'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=menuRollback94');
  const r={},port=mock();
  assert.equal(await old.installFonts(port,r,()=>{}),'verified');
  assert.equal(r.menuVerified,true);
  assert.equal(port.packet.length,40);
  assert.notEqual(old.manifest.uiPackSha256,manifest.uiPackSha256);
  assert.equal(createHash('sha256').update(Buffer.concat(port.packet.slice(0,38))).digest('hex'),old.manifest.uiPackSha256);
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});

test('1.1.95 rollback transfers its original module after 1.1.96', async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.95'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=menuRollback95');
  const r={},port=mock();
  assert.equal(await old.installFonts(port,r,()=>{}),'verified');
  assert.equal(r.menuVerified,true);
  assert.equal(port.packet.length,40);
  assert.notEqual(old.manifest.uiPackSha256,manifest.uiPackSha256);
  assert.equal(createHash('sha256').update(Buffer.concat(port.packet.slice(0,38))).digest('hex'),old.manifest.uiPackSha256);
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});
