// SPDX-License-Identifier: GPL-3.0-or-later
import {layoutOf,physicalList,logical,directory,hasHeader,readLayout} from './f8hp-zones.mjs';
import {enter,read,hash} from './f8hp/install.mjs';
import {channelFields} from './f8hp-fields.mjs';
import {decode,encode,legacyLabel,upgradeLabels,frequency} from './f8hp-codec.mjs';

// Only CPS memory. The 8000/9000/9040 registers use dedicated firmware
// handlers. Everywhere else a write at a sector boundary erases 4096 bytes.
const regions=[0,1,2,3,4,5,6,7,8,9,10,13].flatMap(i=>i===9?[0x9000,0x9040]:[i*4096]);
const length=a=>[0x8000,0x9000,0x9040].includes(a)?64:4096;
const blocks=a=>Array.from({length:length(a)/64},(_,i)=>a+64*i);
const addresses=regions.flatMap(blocks);
const same=(a,b,o,n)=>a.subarray(o,o+n).every((x,i)=>x===b[o+i]);
const addr=a=>'0x'+a.toString(16).padStart(4,'0');
export function wire(payload){
 const keys=[32,69,73,89];
 return Uint8Array.from(payload,(b,i)=>{
  const k=keys[i%4];
  return k!==32&&b!==0&&b!==255&&b!==k&&b!==(k^255)?b^k:b;
 });
}
export const extendedNames=version=>['0.54.15','0.54.16','0.54.17','0.54.18','0.54.19','0.54.20','0.54.21','0.54.22','0.54.23','0.54.24','0.54.25','0.54.26','0.54.27','0.54.28','0.54.29','0.54.30','0.54.31','0.54.32','0.54.33','0.54.34','0.54.35','0.54.36','0.54.37','0.54.38','0.54.39','0.54.40','0.54.41','0.54.42','0.54.43','0.54.44','0.54.45'].includes(version);
const prefix='Ham-Rx/BF-F8HP-Pro/5RTECH/1/';
export async function backup(image){
 if(image.length!==65536)throw Error('Incomplete CPS read.');
 const head=new TextEncoder().encode(prefix+await hash(image)+'\n');
 return Uint8Array.of(...head,...image);
}
export async function restore(data){
 const image=data.slice(-65536),head=new TextDecoder().decode(data.subarray(0,-65536));
 if(image.length!==65536||head!==prefix+await hash(image)+'\n')throw Error('Invalid or damaged BF-F8HP Pro backup.');
 return image;
}
async function readBlocks(io,list,phase,progress){
 const image=new Uint8Array(65536).fill(255);
 for(const [i,a] of list.entries()){
  image.set(wire(await read(io,a,64)),a);
  if(i%8===0||i+1===list.length)progress(phase,i+1,list.length);
 }
 return image;
}
export async function session(io,action){
 await enter(io,false);
 let failed=false;
 try{return await action();}
 catch(e){failed=true;throw e;}
 finally{
  try{
   await io.write(Uint8Array.of(69));
   if((await io.take(1,2500))[0]!==6)throw Error('Programming exit unconfirmed. Restart the radio and verify.');
  }catch(e){if(!failed)throw e;}
 }
}
export const capture=(io,progress=()=>{})=>session(io,()=>readBlocks(io,addresses,'Reading radio',progress));

const channelBlocks=addresses.filter(a=>a<32000);
function checkChannels(expected,image){
 const actual=decode(image),list=physicalList(expected);
 if(layoutOf(expected)!==layoutOf(actual))throw Error('Zone layout differs from the workspace.');
 if(expected.zoneExtras||actual.zoneExtras){
  const a=directory(actual),e=directory(expected);
  if(a.links.some((v,z)=>v!==e.links[z]||a.names[z]!==e.names[z]))throw Error('Zone names or scan links differ from the workspace.');
 }
 let populated=0;
 for(const [i,c] of physicalList(actual).entries()){
  const [zone,ch]=logical(i,layoutOf(actual));
  const wanted=list[i];
  if(!wanted.rxFreq&&!c.rxFreq)continue;
  populated++;
  for(const [k,label] of channelFields){
   const v=wanted[k];
   const value=(k==='rxFreq'||k==='txFreq')&&v?frequency(v,k==='txFreq'):v;
   if(value!==c[k])throw Error('Zone '+(1+zone)+', channel '+(ch+1)+' · '+label+
    ' differs from the workspace. Expected '+JSON.stringify(value)+', read '+JSON.stringify(c[k])+'.');
  }
 }
 return populated;
}
const firmwareId=async io=>{
 const tag=new TextDecoder().decode(await read(io,0x4856,16));
 if(tag==='HRV1B0.54.43<?F1')return '0.54.43';
 return /^HRV1V(\d+\.\d+\.\d+)<\?F1$/.exec(tag)?.[1]??'unrecognized';
};
// Independent read of each populated 32-byte record through Classic's raw
// storage API. The normal 64-byte CPS read is compared separately above.
async function checkStorage(io,image,populated,progress){
 const layout=readLayout(image)?.n??10;
 let n=0,legacy=0;
 for(let o=0;o<32000;o+=32){
  if(image[o]===255||image[o+3]===0)continue;
  const data=await read(io,o/32,33);
  if(data[32]!==165||!image.subarray(o,o+32).every((v,i)=>v===data[i])){
   const [zone,ch]=logical(o/32,layout);
   throw Error('Channel storage mismatch · zone '+(1+zone)+', channel '+(ch+1)+'.');
  }
  if(legacyLabel(image,o))legacy++;
  progress('Checking channel storage',++n,populated);
 }
 return legacy;
}
// Compare the actual bytes saved by the last write before Read Cable replaces
// the workspace. A decoded comparison alone misses a rollback to 12-byte names.
export function compareWrite(expected,image){
 const original=decode(expected),before=physicalList(original),data=decode(image),now=physicalList(data);
 let count=0,first='';
 for(let i=0;i<1000;i++){
  const o=i*32;
  if(same(expected,image,o,32))continue;
  count++;
  if(first)continue;
  const field=channelFields.find(([key])=>before[i][key]!==now[i][key]);
  const [z,c]=logical(i,layoutOf(data));
  first='Zone '+(1+z)+', channel '+(c+1)+' · ';
  if(field){
   const [key,label]=field;
   first+=label+' expected '+JSON.stringify(before[i][key])+', read '+JSON.stringify(now[i][key])+'.';
  }else if(legacyLabel(expected,o)!==legacyLabel(image,o)){
   first+='name storage changed to '+(legacyLabel(image,o)?'12':'16')+' bytes.';
  }else first+='raw record changed at '+addr(o)+'.';
 }
 const a=directory(original),b=directory(data);
 if(layoutOf(original)!==layoutOf(data)||a.names.some((v,i)=>v!==b.names[i]||a.links[i]!==b.links[i]))
  return {count,first,zonesChanged:true};
 return {count,first};
}
export const readRadio=(io,expected,progress=()=>{})=>session(io,async()=>{
 const image=await readBlocks(io,addresses,'Reading radio',progress);
 const version=await firmwareId(io);
 const populated=decode(image).channelList.flat().filter(c=>c.rxFreq).length;
 let legacy=null,warning='';
 if(extendedNames(version)){
  try{legacy=await checkStorage(io,image,populated,progress);}
  catch(e){warning='Storage check failed. '+e.message;}
 }
 return {image,version,legacy,warning,comparison:expected?compareWrite(expected,image):null};
});
export const verifyChannels=(io,root,progress=()=>{},expected=null)=>session(io,async()=>{
 const image=await readBlocks(io,[...channelBlocks,...blocks(0xd000),0x9000],'Comparing channels',progress);
 const populated=checkChannels(root,image),version=await firmwareId(io);
 const legacy=extendedNames(version)?await checkStorage(io,image,populated,progress):null;
 if(expected){
  const diff=compareWrite(expected,image);
  if(diff.zonesChanged)throw Error('Zone layout, names or scan links differ from the last write.');
  if(diff.count)throw Error('Workspace matches this read, but '+diff.count+' slots differ from the last write. '+diff.first);
 }
 return {populated,version,legacy};
});

export async function program(io,{root,baseline,saveOriginal=()=>{},progress=()=>{}}){
 return session(io,async()=>{
  const before=await readBlocks(io,addresses,'Checking radio',progress);
  if(baseline&&regions.some(a=>!same(before,baseline,a,length(a))))throw Error('Radio data has changed. Save your edits as DAT and read the radio again.');
  const original=decode(before),after=encode(before,root,original);
  // A name can compare equal even when the old storage format is still on the radio.
  // Only relocate existing names on a positively identified 16-byte Classic build.
  let edits=0;
  for(let i=0;i<32000;i+=32){
   if(before[i]!==255&&after[i]!==255&&!same(before,after,i,32))edits++;
  }
  const version=await firmwareId(io);
  if((layoutOf(root)!==10||layoutOf(original)!==10||hasHeader(after)&&!same(after,before,0xd0a0,492))&&!['0.54.41','0.54.42','0.54.43','0.54.44','0.54.45'].includes(version))
   throw Error('Install Classic V0.54.41–V0.54.45 for selectable zones. No data written.');
  const migrated=extendedNames(version)?upgradeLabels(after):0;
  const populated=checkChannels(root,after);
  const changed=regions.filter(a=>!same(before,after,a,length(a)));
  if(!changed.length){
   if(extendedNames(version))await checkStorage(io,before,populated,progress);
   return {image:before,unchanged:true,populated,version};
  }
  let added=0,removed=0,updated=0;
  for(let i=0;i<32000;i+=32){
   if(same(before,after,i,32))continue;
   if(before[i]===255)added++;
   else if(after[i]===255)removed++;
   else updated++;
  }
  const areas=[...new Set(changed.map(a=>a<0x8000?'Channels':a===0x8000?'VFOs':a<0xa000?'Radio settings':a===0xa000?'DTMF':'Zones'))];
  const summary={added,removed,updated,edits,areas,migrated,populated,version};
  // Keep an in-memory recovery image until the radio has exited programming.
  // No modal prompts or file pickers while the loader is waiting for a frame.
  saveOriginal(before.slice());
  // Repeat every affected read before sending the first erase-triggering frame.
  const affected=changed.flatMap(blocks);
  const second=await readBlocks(io,affected,'Confirming original data',progress);
  if(changed.some(a=>!same(second,before,a,length(a))))throw Error('Inconsistent read. Nothing written.');
  const writes=changed.flatMap(a=>{
   const list=blocks(a);
   // Restore through the last non-erased block, including any non-CPS tail.
   while(list.length>1&&after.subarray(list.at(-1),list.at(-1)+64).every(x=>x===255))list.pop();
   return list;
  });
  try{
   for(const [i,a] of writes.entries()){
    await io.write(Uint8Array.of(87,a>>8,a,64,...wire(after.subarray(a,a+64))));
    if((await io.take(1,5000))[0]!==6)throw Error('No acknowledgement at '+addr(a)+'.');
    progress('Writing radio',i+1,writes.length);
   }
   const verify=[...new Set([...channelBlocks,...affected,...blocks(0xd000),0x9000])];
   const verified=await readBlocks(io,verify,'Verifying all channels and written blocks',progress);
   checkChannels(root,verified);
   for(const a of verify)if(!same(verified,after,a,64))throw Error('Readback mismatch at '+addr(a)+'.');
   if(extendedNames(version))await checkStorage(io,verified,populated,progress);
   return {image:after,blocks:writes.length,...summary};
  }catch(e){throw Error('Write incomplete or uncertain. Keep the original backup and read the radio before retrying. '+e.message);}
 });
}

