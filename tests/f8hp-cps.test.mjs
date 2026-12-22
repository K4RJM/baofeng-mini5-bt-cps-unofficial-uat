import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blank,openDat,saveDat,decode,encode,normalizeChannel,nameSize} from '../scripts/f8hp-codec.mjs';
import {backup,restore,wire,capture,readRadio,program,verifyChannels} from '../scripts/f8hp-cable.mjs';
import {tones} from '../scripts/f8hp-schema.mjs';

function fixture(){
 const b=new Uint8Array(65536).fill(255);
 b.fill(0,0x8000,0x8040);b.fill(0,0x9000,0x9040);
 b.set([1,4,6,5,2],0x8000);b.set([4,4,6],0x8020);
 b.set([146,0,148,0],0x902c);
 b[0x902a]=128;b[0x9036]=90;b[0x7fe0]=42;b[0xafff]=11;b[0xdfff]=12;
 return encode(b,blank());
}
test('BF-F8HP Pro native DAT includes 10×100, legacy slots, Boolean links and decimal limits',()=>{
 const r=blank();r.linkZone[9]=1;r.funCfgs.micGain=2;r.dtmfs.groupName[19]='Test';
 r.channelList[9][99].rxFreq='146.52000';
 const bytes=saveDat(r);
 assert.deepEqual(openDat(bytes),r);
 assert.throws(()=>openDat(bytes.slice(0,-1)));
 r.model='UV32';assert.throws(()=>openDat(saveDat(r)),/5RTECH/);
 r.linkZone[9]=2;assert.throws(()=>saveDat(r),/byte/);
});
test('BF-F8HP Pro all tones, all slots, TX off, BCD, key codes, VFO and contact packing',()=>{
 const original=fixture(),r=decode(original);
 assert.deepEqual(encode(original,r),original);
 assert.equal(tones.length,261);
 r.channelList.flat().forEach((c,i)=>Object.assign(c,{rxFreq:'146.67000',txFreq:i?'':'146.07000',strRxCtsDcs:tones[i%261],
  strTxCtsDcs:'D023N',txPower:i%3,pttid:i%4,bandwide:1,sqMode:1,scanAdd:1,fhss:1,busyLock:1,signalGroup:i%20,name:'TEST '+i}));
 r.linkZone[9]=1;r.areaName[9]='ZONE TEN';r.funCfgs.key1Short=53;r.funCfgs.chBWorkmode=1;
 Object.assign(r.vfos,{vfoAFreq:'220.35000',vfoBOffset:'000.6000',vfoADir:2,vfoASignalGroup:12,vfoBBusyLock:1});
 r.dtmfs.group[19]='12AB*';r.dtmfs.groupName[19]='测试';r.dtmfs.onlineCode='1234567890ABCD*#';
 const b=encode(original,r);
 assert.deepEqual([...b.slice(0,16)],[0,0x70,0x66,0x14,0,0x70,0x60,0x14,0,0,1,0,0,0,0,0x5d]);
 assert.equal(b[32+14],2);assert.equal(b[64+14],1);
 assert.equal(b[0x800e],0x2c);assert.equal(b[0x902a],130);assert.equal(b[0x9036],90);
 assert.equal(b[0x901a],17);assert.equal(b[0x9032],53);
 assert.equal(b[0x7fe0],42);assert.equal(b[0xa184],5);
 assert.deepEqual(decode(b),r);
 assert.throws(()=>normalizeChannel({...r.channelList[0][0],txFreq:'120.00000'}),/TX frequency/);
 assert.throws(()=>normalizeChannel({...r.channelList[0][0],name:'too many characters'}));
});
test('16-byte channel names preserve control bytes, adjacent records and zone names',()=>{
 const r=decode(fixture());
 const all=r.channelList.flat();
 for(const c of all)Object.assign(c,{rxFreq:'146.52000',name:'ABCDEF'});
 const original=encode(fixture(),r);
 for(const [i,c] of all.entries())c.name='ABCDEFGHIJKL'+String(i).padStart(4,'0');
 const b=encode(original,r);
 for(let i=0;i<1000;i++){
  const o=32*i;
  assert.deepEqual(b.slice(o,o+16),original.slice(o,o+16));
  assert.equal(new TextDecoder().decode(b.slice(o+16,o+32)),all[i].name);
 }
 assert.deepEqual(b.slice(32000),original.slice(32000));
 assert.deepEqual(decode(b),r);
 assert.deepEqual(openDat(saveDat(r)),r);
 assert.throws(()=>normalizeChannel({...all[0],name:'12345678901234567'}),/Channel name/);
 assert.equal(nameSize('Palm Beach North').pixels,118);
 assert.equal(nameSize('WWWWWWWWWWWl').pixels,156);
 assert.throws(()=>normalizeChannel({...all[0],name:'WWWWWWWWWWWi'}),/156 pixels/);
 assert.throws(()=>normalizeChannel({...all[0],name:'W'.repeat(16)}),/156 pixels/);
 const old=b.slice();old.fill(255,16,20);
 assert.equal(decode(old).channelList[0][0].name,all[0].name.slice(4));
 assert.deepEqual(encode(old,decode(old)),old);
 all[0].name='X';
 const shorter=encode(b,r);
 assert.ok(shorter.slice(17,32).every(n=>n===255));
 assert.deepEqual(shorter.slice(32),b.slice(32));
 r.areaName[0]='1234567890123';
 assert.throws(()=>encode(b,r),/12 encoded/);
});
test('BF-F8HP Pro backup corruption detection and independent wire vector',async()=>{
 const image=fixture(),file=await backup(image);
 assert.deepEqual(await restore(file),image);
 file[512]^=1;await assert.rejects(restore(file),/damaged/);
 assert.deepEqual([...wire(Uint8Array.of(1,4,4,3,9,0,0,255,0,69,73,89))],[1,65,77,90,9,0,0,255,0,69,73,89]);
});
function radio({corrupt=false,reject=false,badModel=false,wrongStorage=false,version='0.54.15'}={}){
 const image=fixture(),writes=[];
 let reply,exits=0;
 const io={
  async write(frame){
   const [cmd,hi,lo,n]=frame,a=hi*256+lo,ack=Uint8Array.of(6);
   if(cmd===80||cmd===83)reply=ack;
   else if(cmd===70)reply=Uint8Array.of(1,54,1,116,4,0,5,32,2,0,2,96,0,3,80,3);
   else if(cmd===77)reply=new TextEncoder().encode(badModel?'WRONG!':'5RTECH');
   else if(cmd===69){exits++;reply=ack;}
   else if(cmd===82){
    if(n===16&&a===0x4856){reply=Uint8Array.of(...frame,...new TextEncoder().encode('HRV1V'+version+'<?F1'));return;}
    if(n===33){reply=Uint8Array.of(...frame,...image.slice(a*32,a*32+32),165);if(wrongStorage)reply[21]^=1;return;}
    assert.equal(n,64);reply=Uint8Array.of(...frame,...wire(image.subarray(a,a+64)));
    if(corrupt&&writes.length)reply[5]^=1;
   }else if(cmd===87){
    writes.push(a);assert.equal(frame.length,68);
    if(a%4096===0&&a!==0x8000&&a!==0x9000)image.fill(255,a,a+4096);
    image.set(wire(frame.subarray(4)),a);reply=reject?Uint8Array.of(21):ack;
   }else assert.fail('Unexpected command');
  },
  async take(n){assert.equal(reply.length,n);return reply;}
 };
 return {io,image,writes,exits:()=>exits};
}
test('BF-F8HP Pro selective write restores sector tails and verifies; no writes for identical data',async()=>{
 const r=radio(),before=await capture(r.io),root=decode(before);
 root.channelList[9][99].rxFreq='146.52000';root.dtmfs.localID='123';root.areaName[9]='New';root.funCfgs.stationID='TEST';
 let recovery;
 const result=await program(r.io,{root,baseline:before,saveOriginal:image=>{
  assert.equal(r.writes.length,0);recovery=image;
 }});
 assert.equal(result.added,1);assert.deepEqual(recovery,before);
 assert.deepEqual(result.image,r.image);assert.equal(r.exits(),2);
 assert.equal(r.writes.length,193);
 assert.equal(r.image[0x7fe0],42);assert.equal(r.image[0xafff],11);assert.equal(r.image[0xdfff],12);
 assert.equal((await program(r.io,{root})).unchanged,true);
 assert.equal(r.writes.length,193);
});
test('BF-F8HP Pro refusal, stale reads, failed backup, bad ACK and mismatched verification',async()=>{
 const root=blank();root.funCfgs.sql=4;
 const wrong=radio({badModel:true});await assert.rejects(program(wrong.io,{root}),/model/);
 const r=radio();
 await assert.rejects(program(r.io,{root,saveOriginal:()=>{throw Error('backup failed');}}),/backup failed/);
 assert.equal(r.writes.length,0);assert.equal(r.exits(),1);
 const baseline=r.image.slice();baseline[0]^=1;
 await assert.rejects(program(r.io,{root,baseline}),/changed/);assert.equal(r.writes.length,0);
 for(const options of [{reject:true},{corrupt:true}]){
  const failed=radio(options);await assert.rejects(program(failed.io,{root}),/uncertain/);
  assert.deepEqual(failed.writes,[0x9000]);assert.equal(failed.exits(),1);
 }
});

import {parseCsv} from '../csv-import.mjs';
import {channelCsv,nativeRows,exactPlacement,uv32Source} from '../scripts/f8hp-files.mjs';
import {editUv32Channel,editUv32ZoneName} from '../scripts/uat-uv32-edit.mjs';
import {saveUv32ChirpImage} from '../scripts/uv32-files.mjs';
import {UV32_IMAGE_BYTES} from '../scripts/uat-uv32-image.mjs';

test('BF-F8HP Pro imports UV-32 slots, zones, flags and receive-only channels',async()=>{
 let image=new Uint8Array(UV32_IMAGE_BYTES).fill(255);
 image=editUv32ZoneName(image,9,'Airband');
 image=editUv32Channel(image,819,{rx:'121.50000',tx:'Off',name:'Air',power:'Medium',scan:'Skip',
  signal:16,pttId:'EOT',squelch:'Code 1',busyLock:'On',fhss:'On',bandwidth:'Narrow'});
 image=editUv32Channel(image,3,{rx:'146.52000',tx:'146.52000',rxTone:'D023N',txTone:'110.9',power:'Low',name:'Test'});
 const file=saveUv32ChirpImage(image);
 const result=uv32Source('edited.IMG',file);
 const {channels,slots,zones}=exactPlacement(result.channels);
 assert.deepEqual(slots,[3,819]);assert.equal(zones.get(8),'Airband');
 assert.equal(channels[0].strRxCtsDcs,'D023N');assert.equal(channels[0].strTxCtsDcs,'110.9');
 assert.equal(channels[0].txPower,1);
 const c=channels[1];
 assert.deepEqual([c.txFreq,c.txPower,c.scanAdd,c.signalGroup,c.pttid,c.sqMode,c.busyLock,c.fhss,c.bandwide],['',2,0,15,2,1,1,1,1]);
 assert.equal(uv32Source('native.dat',saveDat(blank())),null);
 assert.equal(uv32Source('native.img',await backup(fixture())),null);
 assert.throws(()=>uv32Source('bad.img',file.slice(0,-6)),/metadata/);
});
test('BF-F8HP Pro exposes unsupported UV-32 values for review without changing TX',()=>{
 const image=editUv32Channel(new Uint8Array(UV32_IMAGE_BYTES).fill(255),1,{rx:'136.50000',tx:'136.50000'});
 const result=uv32Source('source.img',saveUv32ChirpImage(image));
 assert.equal(result.channels.length,0);
 assert.match(result.rows[0].error,/TX frequency/);
});

test('BF-F8HP Pro CSV preserves sparse channel numbers, tones, scan flags and zones',()=>{
 const r=blank();
 r.areaName[2]='South';r.areaName[9]='South';
 Object.assign(r.channelList[2][9],{name:'=Test, "A"',rxFreq:'443.52500',txFreq:'448.52500',strTxCtsDcs:'127.3',
  txPower:1,scanAdd:1,bandwide:1,busyLock:1,sqMode:1,pttid:2,signalGroup:18,fhss:1});
 Object.assign(r.channelList[9][99],{name:"'Test",rxFreq:'146.52500',txFreq:'',txPower:2,scanAdd:0});
 const rows=parseCsv(channelCsv(r)).rows;
 const restored=nativeRows(rows,blank().areaName);
 const plan=exactPlacement(restored);
 assert.deepEqual(plan.slots,[210,1000]);
 assert.equal(plan.zones.get(2),'South');assert.equal(plan.zones.get(9),'South');
 for(const [i,slot] of plan.slots.entries()){
  const c=r.channelList.flat()[slot-1];
  for(const key of Object.keys(c))assert.equal(restored[i][key],c[key],key);
 }
 assert.throws(()=>nativeRows([...rows,rows[1]],r.areaName),/Duplicate/);
 const previous=rows.map(row=>({...row,cells:row.cells.slice(0,10)}));
 assert.equal(nativeRows(previous.slice(0,2),r.areaName)[0].sourceSlot,210);
});

test('Read Cable checks the previous write before loading the new radio data',async()=>{
 const r=radio(),root=decode(r.image);
 Object.assign(root.channelList[2][9],{name:'South test',rxFreq:'443.52500'});
 const written=await program(r.io,{root}),n=r.writes.length;
 const check=()=>readRadio(r.io,written.image);
 assert.deepEqual((await check()).comparison,{count:0,first:''});
 const o=209*32;
 r.image.copyWithin(o+20,o+16,o+28);r.image.fill(255,o+16,o+20);
 const undo=await check();
 assert.equal(undo.legacy,1);
 assert.deepEqual(decode(undo.image),root);
 await assert.rejects(verifyChannels(r.io,root,undefined,written.image),/differ from the last write/);
 assert.match(undo.comparison.first,/Zone 3, channel 10 .*12 bytes/);
 r.image[o+20]=78;
 const diff=await check();
 assert.equal(diff.comparison.count,1);
 assert.match(diff.comparison.first,/Zone 3, channel 10 .*expected "South test", read "Nouth test"/);
 assert.equal(r.writes.length,n);
 assert.equal(r.exits(),5);
});
test('Read Cable reports older firmware without probing Classic raw storage',async()=>{
 const r=radio({version:'0.54.14',wrongStorage:true}),root=decode(r.image);
 Object.assign(root.channelList[0][0],{name:'Original',rxFreq:'146.52000'});
 r.image.set(encode(r.image,root));
 const {image,version,comparison,legacy}=await readRadio(r.io);
 assert.deepEqual(image,r.image);assert.equal(version,'0.54.14');
 assert.equal(comparison,null);assert.equal(legacy,null);assert.equal(r.writes.length,0);
});
test('BF-F8HP Pro migrates legacy names on Classic, compares 1,000 slots and rechecks raw storage',async()=>{
 const r=radio(),root=decode(r.image);
 for(let i=0;i<107;i++)Object.assign(root.channelList.flat()[i],{rxFreq:'146.52000',name:'Sample '+i});
 r.image.set(encode(r.image,root));
 for(let i=0;i<107*32;i+=32){
  r.image.copyWithin(i+20,i+16,i+28);r.image.fill(255,i+16,i+20);
 }
 const legacy=r.image.slice();
 const desired=openDat(saveDat(decode(await restore(await backup(legacy)))));
 for(let i=0;i<37;i++)desired.channelList[0][i].name='New '+i;
 const written=await program(r.io,{root:desired,baseline:legacy});
 assert.equal(written.edits,37);assert.equal(written.migrated,70);assert.equal(written.updated,107);
 assert.equal(written.populated,107);
 assert.deepEqual(decode(r.image),desired);
 for(let i=0;i<107*32;i+=32){
  assert.deepEqual(r.image.slice(i,i+16),legacy.slice(i,i+16));
  assert.notEqual(r.image[i+16],255);
 }
 const n=r.writes.length;
 assert.deepEqual(await verifyChannels(r.io,desired),{populated:107,version:'0.54.15',legacy:0});
 assert.equal((await program(r.io,{root:desired})).unchanged,true);
 r.image[16]^=1;
 await assert.rejects(verifyChannels(r.io,desired),/Zone 1, channel 1/);
 assert.equal(n,r.writes.length);
 const bad=radio({wrongStorage:true});
 await assert.rejects(program(bad.io,{root:desired}),/storage mismatch/);
 const suspect=await readRadio(bad.io);
 assert.match(suspect.warning,/storage mismatch/);
 assert.deepEqual(suspect.image,bad.image);
});

import {withNames,stockCopy,editName} from '../scripts/uv32-names.mjs';
import {limitsKey} from '../scripts/uv32-ranges.mjs';
test('UV-32 Classic IMG retains full names in the file preview and BF import',()=>{
 const radio={kind:'uv32-cable-full-read-v1',[limitsKey]:{version:'1.1.124'}};
 const image=editName(new Uint8Array(UV32_IMAGE_BYTES).fill(255),209,{rx:'443.52500',tx:'448.52500',name:'Palm Beach North'},radio);
 const preview={preview:{channels:[{number:209,name:'Palm Beach N'}]}};
 assert.equal(withNames(preview,image,{fileImage:true}).preview.channels[0].name,'Palm Beach North');
 const read=b=>uv32Source('uv32-edited.img',saveUv32ChirpImage(b));
 const stock=read(stockCopy(image));
 assert.equal(stock.channels[0].name,'Palm Beach N');
 assert.match(stock.notes[0],/12-byte/);
 const classic=read(image);
 assert.equal(classic.channels[0].name,'Palm Beach North');
 assert.equal(classic.channels[0].sourceSlot,209);
 assert.match(classic.notes[0],/extensions found on 1 /);
});
