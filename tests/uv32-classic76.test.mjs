// SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {keyChoices,editKeys,decodeKeys,saveKeys,assignment,classicVersion} from '../scripts/uv32-keys.mjs';
import {limitsKey,packet} from '../scripts/uv32-ranges.mjs';
import {supportsNames} from '../scripts/uv32-names.mjs';
import {manifest,verifyPack,validateFirmware} from '../scripts/uv32-uat-loader.mjs';

const snapshot=()=>Uint8Array.of(65,66,49,67,68,0,2,10,255,0,255,255,255,255,255,255,255,255,0,0,251,255,1);
const edit={slots:[2,9,1,3,25,26,27,30],hold:3,quick:1000};
const reply=data=>'#HR2 '+packet(data);
test('eight settings round trip, ignoring APRS, clock zone, GPS, delay and FM bytes',()=>{
 const data=snapshot(),next=editKeys(data,edit);
 assert.deepEqual(data,snapshot());
 assert.deepEqual([...next],[...data.slice(0,9),3,...edit.slots,232,3,251,255,1]);
 assert.deepEqual(decodeKeys(reply(next)),next);
 const report={kind:'uv32-cable-full-read-v1',[classicVersion]:'1.1.76',[limitsKey]:{version:'1.1.76',keys:next}};
 assert.equal(assignment(report,4),'Quick Channel');
 assert.equal(supportsNames(report),true);
 assert.equal(JSON.stringify(report),'{"kind":"uv32-cable-full-read-v1"}');
 for(let i=0;i<8;i++){
  assert.equal(keyChoices(i).includes(9),!!(i%2));
  assert.ok(keyChoices(i).includes(255));
 }
});
test('no invalid shortcut, truncated response or failed checksum is accepted',()=>{
 for(const invalid of [{slots:[9,...edit.slots.slice(1)]},{slots:[4,...edit.slots.slice(1)]},{hold:4},{quick:1001},{quick:0}]){
  assert.throws(()=>editKeys(snapshot(),{...edit,...invalid}));
 }
 for(const msg of ['#HR2 ERR',reply(snapshot()).slice(0,-2),reply(snapshot()).replace('4142','4143')]){
  assert.throws(()=>decodeKeys(msg));
 }
});
test('key saves compare old bytes then verify the new bytes independently',async()=>{
 for(const version of ['1.1.75','1.1.76','1.1.77','1.1.78','1.1.79','1.1.80','1.1.81','1.1.82','1.1.83','1.1.84','1.1.85','1.1.86','1.1.87','1.1.88','1.1.89','1.1.90']){
  const keys=snapshot(),desired=editKeys(keys,edit);
  const responses=['#CLASSIC READY '+version,reply(keys),reply(desired),reply(desired)],sent=[];
  const result=await saveKeys(async q=>{sent.push(q);return responses.shift();},{version,keys},edit);
  assert.deepEqual(sent,['?CLASSIC','?HR2','?HW2 '+packet(Uint8Array.of(...keys,...desired)),'?HR2']);
  assert.deepEqual(result,desired);
  const noChange=['#CLASSIC READY '+version,reply(desired)];
  assert.deepEqual(await saveKeys(async q=>{assert.ok(!q.startsWith('?HW'));return noChange.shift();},{version,keys:desired},edit),desired);
 }
});
test('different version and stale or unconfirmed changes fail without a second write',async()=>{
 const keys=snapshot(),changed=editKeys(keys,edit),version='1.1.76',ok='#CLASSIC READY '+version;
 for(const [responses,writes] of [[['#CLASSIC READY 1.1.75'],0],[[ok,reply(changed)],0],[[ok,reply(keys),'#HR2 ERR'],1],[[ok,reply(keys),reply(changed),reply(keys)],1]]){
  const sent=[];
  await assert.rejects(saveKeys(async q=>{sent.push(q);return responses.shift();},{keys,version},edit),/Read Cable/);
  assert.equal(sent.filter(q=>q.startsWith('?HW')).length,writes);
 }
});
test('default UAT firmware, boot vectors, SHA-256 and display pack match',async()=>{
 assert.equal(manifest.version,'1.1.90');
 const bytes=await readFile(new URL('../'+manifest.binary,import.meta.url));
 const result=await validateFirmware(bytes,manifest);
 assert.equal(result.sha256,manifest.sha256);
 await verifyPack();
 bytes[100]^=1;
 await assert.rejects(validateFirmware(bytes,manifest),/SHA-256/);
});

test('Classic 1.1.80 rollback still verifies its original image and 35 display blocks',async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.80'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=rollback80');
  assert.equal(old.manifest.version,'1.1.80');
  const bytes=await readFile(new URL('../'+old.manifest.binary,import.meta.url));
  assert.equal((await old.validateFirmware(bytes,old.manifest)).sha256,old.manifest.sha256);
  await old.verifyPack();
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});
test('Classic 1.1.81 rollback still verifies its original image and 35 display blocks',async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.81'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=rollback81');
  assert.equal(old.manifest.version,'1.1.81');
  const bytes=await readFile(new URL('../'+old.manifest.binary,import.meta.url));
  assert.equal((await old.validateFirmware(bytes,old.manifest)).sha256,old.manifest.sha256);
  await old.verifyPack();
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});
test('Classic 1.1.82 rollback still verifies its original image and 36 display blocks',async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.82'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=rollback82');
  assert.equal(old.manifest.version,'1.1.82');
  const bytes=await readFile(new URL('../'+old.manifest.binary,import.meta.url));
  assert.equal((await old.validateFirmware(bytes,old.manifest)).sha256,old.manifest.sha256);
  await old.verifyPack();
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});
test('Classic 1.1.83 rollback still verifies its original image and 36 display blocks',async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.83'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=rollback83');
  assert.equal(old.manifest.version,'1.1.83');
  const bytes=await readFile(new URL('../'+old.manifest.binary,import.meta.url));
  assert.equal((await old.validateFirmware(bytes,old.manifest)).sha256,old.manifest.sha256);
  await old.verifyPack();
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});
test('Classic 1.1.84 rollback still verifies its original image and 36 display blocks',async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.84'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=rollback84');
  assert.equal(old.manifest.version,'1.1.84');
  const bytes=await readFile(new URL('../'+old.manifest.binary,import.meta.url));
  assert.equal((await old.validateFirmware(bytes,old.manifest)).sha256,old.manifest.sha256);
  await old.verifyPack();
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});
test('Classic 1.1.85 rollback still verifies its original image and 36 display blocks',async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.85'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=rollback85');
  assert.equal(old.manifest.version,'1.1.85');
  const bytes=await readFile(new URL('../'+old.manifest.binary,import.meta.url));
  assert.equal((await old.validateFirmware(bytes,old.manifest)).sha256,old.manifest.sha256);
  await old.verifyPack();
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});
test('Classic 1.1.86 rollback still verifies its original image and 36 display blocks',async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.86'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=rollback86');
  assert.equal(old.manifest.version,'1.1.86');
  const bytes=await readFile(new URL('../'+old.manifest.binary,import.meta.url));
  assert.equal((await old.validateFirmware(bytes,old.manifest)).sha256,old.manifest.sha256);
  await old.verifyPack();
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});
test('Classic 1.1.87 rollback still verifies its original image and 36 display blocks',async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.87'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=rollback87');
  assert.equal(old.manifest.version,'1.1.87');
  const bytes=await readFile(new URL('../'+old.manifest.binary,import.meta.url));
  assert.equal((await old.validateFirmware(bytes,old.manifest)).sha256,old.manifest.sha256);
  await old.verifyPack();
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});
test('Classic 1.1.88 rollback still verifies its original image and 38 display blocks',async()=>{
 const previous=globalThis.location;
 try{
  globalThis.location={search:'?classic=1.1.88'};
  const old=await import('../scripts/uv32-uat-loader.mjs?test=rollback88');
  assert.equal(old.manifest.version,'1.1.88');
  const bytes=await readFile(new URL('../'+old.manifest.binary,import.meta.url));
  assert.equal((await old.validateFirmware(bytes,old.manifest)).sha256,old.manifest.sha256);
  await old.verifyPack();
 }finally{
  if(previous===undefined)delete globalThis.location;
  else globalThis.location=previous;
 }
});
