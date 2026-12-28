import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blank,openDat,saveDat,decode,encode} from '../scripts/f8hp-codec.mjs';
import {backup,restore,wire,compareWrite,program,verifyChannels} from '../scripts/f8hp-cable.mjs';
import {physical,logical,physicalList,directory,changeLayout,readLayout,header} from '../scripts/f8hp-zones.mjs';

function fixture(){
 const b=new Uint8Array(65536).fill(255);
 b.fill(0,0x8000,0x8040);b.fill(0,0x9000,0x9040);
 b.set([1,4,6,5,2],0x8000);b.set([4,4,6],0x8020);
 b.set([146,0,148,0],0x902c);
 b[0x902a]=128;b[0x9036]=90;b[0x7fe0]=42;b[0xafff]=11;b[0xdfff]=12;
 return encode(b,blank());
}
function radio({variant='NRF',corrupt=false,reject=false,badModel=false,wrongStorage=false,version='0.54.15'}={}){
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
    if(n===16&&a===0x4856){reply=Uint8Array.of(...frame,...new TextEncoder().encode((variant==='NRFB'?'HRV1B':'HRV1V')+version+'<?F1'));return;}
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
import {parseCsv} from '../csv-import.mjs';
import {channelCsv,nativeRows,exactPlacement} from '../scripts/f8hp-files.mjs';

test('Classic layout switches are permutations and never move any channel record',()=>{
 const root=blank();
 root.channelList.flat().forEach((c,i)=>Object.assign(c,{rxFreq:'146.52000',name:'Test '+String(i+1),scanAdd:i%2}));
 root.linkZone[9]=1;
 let image=encode(fixture(),root),data=decode(image);
 const before=image.slice(0,32000);
 for(const n of [20,40,10,20,10,40]){
  data=changeLayout(data,n);
  assert.equal(data.channelList.length,n);
  assert.equal(data.channelList[0].length,1000/n);
  assert.equal(data.linkZone[n-1],1);
  for(let i=0;i<1000;i++){
   const [z,c]=logical(i,n);
   assert.equal(physical(z,c,n),i);
   assert.equal(data.channelList[z][c].name,'Test '+String(i+1));
  }
  image=encode(image,data);
  assert.deepEqual(image.slice(0,32000),before);
  assert.equal(image[0xdfff],12);
  assert.equal(readLayout(image).n,n);
  data=decode(image);
  assert.deepEqual(encode(image,data),image);
 }
 assert.throws(()=>physical(0,25,40));
 assert.throws(()=>changeLayout(data,30));
});
test('Names and independent links including the highest bit survive DAT, IMG, CSV positions and layout changes',async()=>{
 let r=changeLayout(blank(),40);
 r.areaName[39]='Coast'; r.areaName[20]='Valley';r.linkZone[39]=1;r.linkZone[31]=1;
 r.linkZone[10]=1;r.linkZone[1]=1;
 Object.assign(r.channelList[39][24],{name:'County Repeater',rxFreq:'443.12500',scanAdd:1});
 Object.assign(r.channelList[20][4],{name:'North',rxFreq:'146.52000'});
 const saved=directory(r);
 for(const n of [40,20,10,40]){
  r=openDat(saveDat(changeLayout(r,n)));
  assert.equal(r.channelList.length,n);
  assert.deepEqual(directory(r),saved);
  assert.equal(physicalList(r)[999].name,'County Repeater');
  const image=encode(fixture(),r);
  r=decode(await restore(await backup(image)));
  assert.deepEqual(directory(r),saved);
  const list=nativeRows(parseCsv(channelCsv(r)).rows,r.areaName);
  const plan=exactPlacement(list,1000/n);
  assert.equal(list.length,2);
  for(const [index,c] of list.entries()){
   assert.equal(c.sourceLayout??10,n);
   assert.equal(r.channelList.flat()[plan.slots[index]-1].name,c.name);
  }
 }
 const bad=saveDat(r);bad[bad.length-1]^=1;
 assert.throws(()=>openDat(bad),/directory/);
});
for(const [variant,version] of [['NRF','0.54.41'],['NRF','0.54.42'],['NRF','0.54.43'],['NRF','0.54.44'],['NRF','0.54.45'],['NRFB','0.54.43']]) test(variant+' '+version+' Zone-only changes leave the channel sectors alone and the radio reads back the same links',async()=>{
 const r=radio({version,variant});
 const root=changeLayout(decode(r.image),40);
 root.areaName[39]='Forty';root.linkZone[39]=1;
 const before=r.image.slice();
 const result=await program(r.io,{root});
 assert.equal(result.updated,0);assert.equal(result.removed,0);
 assert.ok(r.writes.length>0&&r.writes.every(a=>a>=0xd000&&a<0xe000));
 assert.deepEqual(before.slice(0,0xd000),r.image.slice(0,0xd000));
 assert.equal(r.image[0xdfff],12);
 assert.equal(r.image[header+9],128);
 assert.equal((await verifyChannels(r.io,root)).populated,0);
 assert.ok(compareWrite(before,r.image).zonesChanged);
 const count=r.writes.length;
 assert.equal((await program(r.io,{root})).unchanged,true);
 assert.equal(r.writes.length,count);
 Object.assign(root.channelList[39][24],{name:'Test Forty',rxFreq:'146.52000',scanAdd:1});
 await program(r.io,{root});
 assert.equal((await verifyChannels(r.io,root)).populated,1);
 assert.equal(decode(r.image).channelList[39][24].name,'Test Forty');
 const back=changeLayout(root,10);
 await program(r.io,{root:back});
 assert.equal(decode(r.image).channelList[9][99].name,'Test Forty');
 assert.equal(directory(decode(r.image)).links[39],1);
});
test('Older firmware and unrelated zone bytes are preserved',async()=>{
 const r=radio({version:'0.54.38'}),root=changeLayout(decode(r.image),20);
 await assert.rejects(()=>program(r.io,{root}),/0.54.41/);
 assert.equal(r.writes.length,0);
 const b=fixture();b[0xd245]=58;
 assert.throws(()=>encode(b,root),/Unrecognized/);
 assert.deepEqual(encode(b,decode(b)),b);
});
