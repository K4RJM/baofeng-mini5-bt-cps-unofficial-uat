// SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classicStatus,readClassicVersion,createClassicReader} from '../scripts/uv32-uat-firmware.mjs';
import {readUv32SerialImage} from '../scripts/uat-uv32-serial.mjs';
import {readFileSync} from 'node:fs';
const manifest=JSON.parse(readFileSync(new URL('../classic-uat.manifest.json',import.meta.url),'utf8'));

test('Classic compares numeric versions and never treats an unknown version as an update',()=>{
 assert.equal(classicStatus(manifest.version),'current');
 assert.equal(classicStatus('1.1.78'),'available');
 assert.equal(classicStatus('1.1.79'),'available');
 assert.equal(classicStatus('1.1.80'),'available');
 assert.equal(classicStatus('1.1.81'),'available');
 assert.equal(classicStatus('1.1.82'),'available');
 assert.equal(classicStatus('1.1.83'),'available');
 assert.equal(classicStatus('1.1.84'),'available');
 assert.equal(classicStatus('1.1.85'),'available');
 assert.equal(classicStatus('1.1.9','1.1.10'),'available');
 assert.equal(classicStatus('1.2.0','1.1.99'),'newer');
 assert.equal(classicStatus('2.0.0','1.9.9'),'newer');
 for(const value of [null,undefined,'','1.1','1.1.1-dev','1.2.3\n','WaveX','UV32PRO'])
  assert.equal(classicStatus(value),'unknown');
});

import {limitsKey,packet} from '../scripts/uv32-ranges.mjs';
import {classicVersion} from '../scripts/uv32-keys.mjs';
function cable(parts,keys,identity){
 let enqueue;
 const queries=[],encoder=new TextEncoder(),decoder=new TextDecoder();
 const port={
  async open({baudRate}){assert.equal(baudRate,115200);},
  readable:new ReadableStream({start(controller){enqueue=data=>controller.enqueue(data);}}),
  writable:new WritableStream({write(bytes){
   const cmd=decoder.decode(bytes);
   queries.push(cmd);
   if(cmd==='?CLASSIC\n')for(const part of parts)enqueue(encoder.encode(part));
   else if(cmd==='?GL\n' && identity){enqueue(encoder.encode('#GL02 '));enqueue(encoder.encode(identity+'\n'));}
   else if(cmd==='?HR4\n')enqueue(encoder.encode('#HR4 '+packet(Uint8Array.of(2))+'\n'));
   else if(cmd==='?HR3\n')enqueue(encoder.encode('#HR3 '+packet(new Uint8Array(16))+'\n'));
   else if(cmd==='?HR2\n')enqueue(encoder.encode('#HR2 '+packet(keys)+'\n'));
   else if(cmd==='PROGRAMCOLORPROU'||cmd.startsWith('SEND!'))enqueue(Uint8Array.of(6));
   else if(cmd==='F')enqueue(new Uint8Array(16));
   else if(cmd==='M')enqueue(encoder.encode('UV32PRO'));
   else{
    assert.deepEqual([...bytes],[0x52,bytes[1],bytes[2],64]);
    enqueue(Uint8Array.of(...bytes,...new Uint8Array(64).fill(255)));
   }
  }}),
  async close(){assert.ok(!port.readable.locked&&!port.writable.locked);}
 };
 return {port,queries};
}

test('Checking by USB accepts only complete Classic READY replies, releases the port and never enters the loader',async()=>{
 for(const [parts,expected] of [
  [['#CLAS','SIC READY 1.1.40\r','\n'],'1.1.40'],
  [['?CLASSIC\n#CLASSIC READY 1.2.0\n'],'1.2.0'],
  [['#CLASSIC READY 1.2.3'],null],
  [['#CLASSIC ERROR INITIALIZATION\n'],null],
  [['other#CLASSIC READY 1.0.0\n'],null],
  [['#CLASSIC READY 1.1.9a\n'],null],
  [[],null]
 ]){
  const {port,queries}=cable(parts);
  assert.equal(await readClassicVersion(port,25),expected);
  assert.deepEqual(queries,['?CLASSIC\n']);
  assert.ok(!port.readable.locked&&!port.writable.locked);
 }
});

test('Full cable read still works for Classic and radios that ignore the optional version request',async()=>{
 for(const [parts,expected] of [[['#CLASSIC READY 1.1.40\n'],'1.1.40'],[[],null]]){
  const {port,queries}=cable(parts);
  let version;
  const report=await readUv32SerialImage(port,{beforeIdentify:async p=>{version=await readClassicVersion(p,25);}});
  assert.equal(version,expected);
  assert.deepEqual(queries.slice(0,2),['?CLASSIC\n','PROGRAMCOLORPROU']);
  assert.equal(report.completedBlocks,526);
  assert.equal(report.memoryWrites,0);
  assert.ok(report.completed);
 }
});

test('Only a completed read publishes the version, even if Classic replied at the beginning',async()=>{
 const events=[];
 const reader=createClassicReader(version=>events.push(version));
 const old=()=>cable(['#CLASSIC READY 1.1.9\n']).port;
 const report=await reader.readImage(old(),{progress:()=>assert.deepEqual(events,[null])});
 assert.equal(report.completedBlocks,526);
 assert.deepEqual(events,[null,'1.1.9']);
 events.length=0;
 await assert.rejects(reader.readImage(old(),{progress:n=>{if(n===4)throw Error('cable lost');}}),/cable lost/);
 assert.deepEqual(events,[null]);
 const abort=new AbortController();
 await assert.rejects(reader.readImage(old(),{signal:abort.signal,progress:n=>{if(n===2)abort.abort();}}));
 assert.deepEqual(events,[null,null]);
 await reader.readImage(old(),{progress:n=>{if(n===3)reader.reset();}});
 assert.ok(events.every(v=>v===null));
});

test('A fresh USB version read replaces the last result, and reset invalidates an in-flight check',async()=>{
 let version='stale';
 const reader=createClassicReader(found=>{version=found;});
 const port=value=>cable(['#CLASSIC READY '+value+'\n']).port;
 await reader.inspect(port('1.1.9'));
 assert.equal(version,'1.1.9');
 const check=reader.inspect(port(manifest.version));
 assert.equal(version,null);
 await check;
 assert.equal(classicStatus(version),'current');
 const pending=reader.inspect(port('1.1.9'));
 reader.reset();
 assert.equal(await pending,null);
 assert.equal(version,null);
 await reader.readImage(cable(['#CLASSIC ERROR INITIALIZATION\n']).port);
 assert.equal(version,null);
});

test('only completed supported USB reads expose Classic keys and scan ranges to the workspace',async()=>{
 const reader=createClassicReader(()=>{});
 for(const version of ['1.1.74','1.1.75','1.1.76','1.1.77','1.1.78','1.1.79','1.1.80','1.1.81','1.1.82','1.1.83','1.1.84','1.1.85','1.1.86','1.1.87','1.1.88','1.1.89','1.1.90','1.1.91','1.1.92','1.1.93','1.1.94','1.1.95','1.1.96','1.1.97','1.1.98','1.1.99','1.1.100','1.1.101','1.1.102','1.1.103','1.1.104','1.1.105','1.1.106','1.1.107','1.1.108','1.1.109','1.1.110','1.1.111','1.1.112','1.1.113','1.1.114','1.1.115','1.1.116','1.1.117','1.1.118','1.1.119','1.1.120','1.1.121','1.1.122','1.1.123','1.1.124','1.1.130']){
  const keys=new Uint8Array(23);keys[10]=5;
  const {port,queries}=cable(['#CLASSIC READY '+version+'\n'],keys);
  const r=await reader.readImage(port);
  assert.equal(r[classicVersion],version);
  assert.equal(r[limitsKey].version,version);
  assert.equal(r[limitsKey].data.length,16);
  assert.equal(r[limitsKey].powerDisplay,['1.1.78','1.1.79','1.1.80','1.1.81','1.1.82','1.1.83','1.1.84','1.1.85','1.1.86','1.1.87','1.1.88','1.1.89','1.1.90','1.1.91','1.1.92','1.1.93','1.1.94','1.1.95','1.1.96','1.1.97','1.1.98','1.1.99','1.1.100','1.1.101','1.1.102','1.1.103','1.1.104','1.1.105','1.1.106','1.1.107','1.1.108','1.1.109','1.1.110','1.1.111','1.1.112','1.1.113','1.1.114','1.1.115','1.1.116','1.1.117','1.1.118','1.1.119','1.1.120','1.1.121','1.1.122','1.1.123','1.1.124','1.1.130'].includes(version)?2:null);
  assert.equal(queries.filter(x=>x==='?HR4\n').length,['1.1.78','1.1.79','1.1.80','1.1.81','1.1.82','1.1.83','1.1.84','1.1.85','1.1.86','1.1.87','1.1.88','1.1.89','1.1.90','1.1.91','1.1.92','1.1.93','1.1.94','1.1.95','1.1.96','1.1.97','1.1.98','1.1.99','1.1.100','1.1.101','1.1.102','1.1.103','1.1.104','1.1.105','1.1.106','1.1.107','1.1.108','1.1.109','1.1.110','1.1.111','1.1.112','1.1.113','1.1.114','1.1.115','1.1.116','1.1.117','1.1.118','1.1.119','1.1.120','1.1.121','1.1.122','1.1.123','1.1.124','1.1.130'].includes(version)?1:0);
  assert.equal(r[limitsKey].port,port);
  assert.deepEqual(r[limitsKey].keys,version==='1.1.74'?null:keys);
  assert.equal(queries.filter(x=>x==='?HR2\n').length,version==='1.1.74'?0:1);
  assert.ok(!queries.some(x=>x.startsWith('?HW')));
 }
});

test('Check version distinguishes maintenance from genuine Classic 1.1.97 without entering loader',async()=>{
 for(const id of ['56a569f1f7a06917391e692dd09bec3e','c546a528314c211f88a12414faa2c691','9c98fb7c1ae8d3839cab387f91e70848',manifest.maintenance.buildId,'bd344c307010f5ae0589edfe01522906']){
  const {port,queries}=cable(['#CLASSIC READY 1.1.97\n'],null,id);
  let displayed;
  const result=await createClassicReader(v=>{displayed=v;}).inspect(port);
  const normal=id==='bd344c307010f5ae0589edfe01522906';
  assert.equal(result,normal?'1.1.97':'maintenance');
  assert.equal(displayed,normal?'1.1.97':null);
  assert.deepEqual(queries,['?CLASSIC\n','?GL\n']);
  assert.ok(!port.readable.locked&&!port.writable.locked);
 }
});
