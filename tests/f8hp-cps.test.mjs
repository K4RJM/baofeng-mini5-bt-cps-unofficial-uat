import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blank,openDat,saveDat,decode,encode,normalizeChannel,nameSize} from '../scripts/f8hp-codec.mjs';
import {backup,restore,wire,capture,program} from '../scripts/f8hp-cable.mjs';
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
function radio({corrupt=false,reject=false,badModel=false}={}){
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
 const result=await program(r.io,{root,baseline:before,review:({added})=>added===1});
 assert.deepEqual(result.image,r.image);assert.equal(r.exits(),2);
 assert.equal(r.writes.length,193);
 assert.equal(r.image[0x7fe0],42);assert.equal(r.image[0xafff],11);assert.equal(r.image[0xdfff],12);
 assert.equal((await program(r.io,{root})).unchanged,true);
 assert.equal(r.writes.length,193);
});
test('BF-F8HP Pro refusal, stale reads, cancellation, bad ACK and mismatched verification',async()=>{
 const root=blank();root.funCfgs.sql=4;const review=()=>true;
 const wrong=radio({badModel:true});await assert.rejects(program(wrong.io,{root,review}),/model/);
 const r=radio();assert.ok((await program(r.io,{root,review:()=>false})).cancelled);
 const baseline=r.image.slice();baseline[0]^=1;
 await assert.rejects(program(r.io,{root,baseline,review}),/changed/);assert.equal(r.writes.length,0);
 for(const options of [{reject:true},{corrupt:true}]){
  const failed=radio(options);await assert.rejects(program(failed.io,{root,review}),/uncertain/);
  assert.deepEqual(failed.writes,[0x9000]);assert.equal(failed.exits(),1);
 }
});
