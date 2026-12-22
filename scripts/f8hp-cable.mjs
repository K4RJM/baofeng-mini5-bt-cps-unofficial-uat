// SPDX-License-Identifier: GPL-3.0-or-later
import {enter,read,hash} from './f8hp/install.mjs';
import {decode,encode} from './f8hp-codec.mjs';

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

export async function program(io,{root,baseline,review,progress=()=>{}}){
 return session(io,async()=>{
  const before=await readBlocks(io,addresses,'Checking radio',progress);
  if(baseline&&regions.some(a=>!same(before,baseline,a,length(a))))throw Error('Radio data has changed. Save your edits as DAT and read the radio again.');
  const original=decode(before),after=encode(before,root,original);
  const changed=regions.filter(a=>!same(before,after,a,length(a)));
  if(!changed.length)return {image:before,unchanged:true};
  let added=0,removed=0,updated=0;
  for(let i=0;i<32000;i+=32){
   if(same(before,after,i,32))continue;
   if(before[i]===255)added++;
   else if(after[i]===255)removed++;
   else updated++;
  }
  const areas=[...new Set(changed.map(a=>a<0x8000?'Channels':a===0x8000?'VFOs':a<0xa000?'Radio settings':a===0xa000?'DTMF':'Zones'))];
  if(!await review({before,added,removed,updated,areas}))return {cancelled:true};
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
   const verified=await readBlocks(io,affected,'Verifying radio',progress);
   for(const a of affected)if(!same(verified,after,a,64))throw Error('Readback mismatch at '+addr(a)+'.');
   return {image:after,blocks:writes.length};
  }catch(e){throw Error('Write incomplete or uncertain. Keep the original backup and read the radio before retrying. '+e.message);}
 });
}
