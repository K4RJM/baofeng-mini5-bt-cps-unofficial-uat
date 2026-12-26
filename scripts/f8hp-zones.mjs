// SPDX-License-Identifier: GPL-3.0-or-later
// Physical addresses stay fixed across layout changes. First split is at
// channel 51, next splits at 26 and 76. All indexes in this module are zero-based.
export const layouts=[10,20,40];
export const layoutOf=root=>root.channelList.length;
export function perZone(n){
 if(!layouts.includes(n))throw Error('Choose 10, 20 or 40 zones.');
 return 1000/n;
}
const starts=[0,50,25,75];
export function physical(z,c,n){
 const size=perZone(n);
 if(!Number.isInteger(z)||z<0||z>=n||!Number.isInteger(c)||c<0||c>=size)throw Error('Channel outside this zone layout.');
 return (z%10)*100+starts[Math.floor(z/10)]+c;
}
export function logical(slot,n){
 const per=perZone(n),offset=slot%100;
 if(!Number.isInteger(slot)||slot<0||slot>=1000)throw Error('Channel outside memory.');
 return [Math.floor(slot/100)+10*starts.indexOf(offset-offset%per),offset%per];
}
export function physicalList(root){
 const n=layoutOf(root),size=perZone(n),slots=Array(1000);
 root.channelList.forEach((list,z)=>{
  if(list.length!==size)throw Error('Invalid zone capacity.');
  list.forEach((ch,i)=>{slots[physical(z,i,n)]=ch;});
 });
 return slots;
}
export function directory(root){
 const n=layoutOf(root),names=[],links=[];
 for(let z=0;z<40;z++){
  names[z]=z<n?root.areaName[z]:(root.zoneExtras?.names[z-n]??'');
  links[z]=z<n?root.linkZone[z]:(root.zoneExtras?.links[z-n]??root.linkZone[z%10]);
  if(typeof names[z]!=='string'||![0,1].includes(links[z]))throw Error('Invalid zone name or scan link.');
 }
 return {names,links};
}
export function changeLayout(root,n,metadata=directory(root)){
 const size=perZone(n),slots=physicalList(root),{names,links}=metadata;
 const result={...root,channelList:Array.from({length:n},(_,z)=>{
  const i=physical(z,0,n);return slots.slice(i,i+size);
 }),areaName:names.slice(0,n),linkZone:links.slice(0,n)};
 if(n!==10||root.zoneExtras||names.slice(10).some(Boolean)||links.some((v,i)=>v!==links[i%10])){
  result.zoneExtras={names:names.slice(n),links:links.slice(n)};
 }else delete result.zoneExtras;
 return result;
}
// At 0xD280, just after the 40 16-byte zone records. Preserve all other bytes.
export const header=0xd280,magic=[72,82,90,49];
export const hasHeader=(b,o=header)=>magic.every((v,i)=>b[o+i]===v);
const xor=b=>b.reduce((v,x)=>v^x,0);
export function readLayout(b,o=header){
 if(!hasHeader(b,o))return null;
 const t=b.subarray(o,o+12),n=t[4];
 if(t.length!==12||!layouts.includes(n)||t[10]!==255-n||xor(t)!==0)
  throw Error('Damaged Ham-Rx zone directory. Restore the original backup.');
 return {n,links:Array.from({length:40},(_,z)=>(t[5+(z>>3)]>>(z&7))&1)};
}
export function writeLayout(b,n,links,o=header){
 perZone(n);
 const t=b.subarray(o,o+12);
 t.fill(0);t.set(magic);t[4]=n;t[10]=255-n;
 for(let z=0;z<40;z++)t[5+(z>>3)]|=links[z]<<(z&7);
 t[11]=xor(t);
}

