// The BF-F8HP Pro's own CSV is a channel list with explicit zone and slot
// numbers. The generic importer remains available for third-party files.
import {emptyChannel,normalizeChannel,nameSize} from './f8hp-codec.mjs';
import {readUv32ChirpImage,uv32ChannelList} from './uv32-files.mjs';
import {decodeUv32BankNames,UV32_IMAGE_BYTES} from './uat-uv32-image.mjs';
import {suffix} from './uv32-names.mjs';
import {readUv32Dat} from './uv32-dat.mjs';
const basic=['Zone','Channel','Name','RX MHz','TX MHz','RX Tone','TX Tone','Power','Mode','Scan'];
const fields=['busyLock','sqMode','pttid','signalGroup','fhss'];
const headers=[...basic,'Zone number','Busy lock','Squelch mode','PTT ID','Signal group index','FHSS'];
const powers=['High','Medium','Low'];
const clean=s=>s.replace(/^'(?=[=+@'-])/,'');
export function channelCsv(r){
 const quote=v=>'"'+String(v).replace(/^[=+@'-]/,"'$&").replaceAll('"','""')+'"';
 const n=r.channelList.length,rows=[n===10?headers:[...headers,'Zone layout']];
 r.channelList.forEach((list,z)=>list.forEach((c,i)=>{
  if(c.rxFreq)rows.push([r.areaName[z],i+1,c.name,c.rxFreq,c.txFreq||'OFF',c.strRxCtsDcs,c.strTxCtsDcs,
   powers[c.txPower],c.bandwide?'NFM':'FM',c.scanAdd?'Yes':'No',z+1,...fields.map(k=>c[k]),...(n===10?[]:[n])]);
 }));
 return rows.map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
}
function integer(value,lo,hi,label){
 if(!/^\d+$/.test(value)||+value<lo||+value>hi)throw Error('Invalid '+label+'.');
 return +value;
}
function option(s,values,label){
 const i=values.findIndex(v=>v.toUpperCase()===s.trim().toUpperCase());
 if(i===-1)throw Error('Invalid '+label+'.');
 return i;
}
export function nativeRows(rows,areaName){
 const header=rows[0].cells;
 const match=expected=>header.length===expected.length&&header.every((s,i)=>s===expected[i]);
 const marked=match([...headers,'Zone layout']),modern=match(headers)||marked;
 if(!modern&&!match(basic))return null;
 const names=new Map(),reserved=new Set(),slots=new Set();
 if(!modern)for(const {cells} of rows.slice(1)){
  const name=clean(cells[0]),number=/^Zone ([1-9]|[1-3][0-9]|40)$/i.exec(name);
  const zone=areaName.indexOf(name)>=0?areaName.indexOf(name):number&&Number(number[1])<=areaName.length?Number(number[1])-1:-1;
  if(zone>=0){names.set(name,zone);reserved.add(zone);}
 }
 let layout;
 const channels=[];
 for(const {line,cells} of rows.slice(1)){
  try{
   if(cells.length!==header.length)throw Error('Column count does not match the header.');
   const [label,index,name,rx,tx,rt,tt,power,mode,scan,number,...extra]=cells;
   const sourceZone=clean(label);
   if(!modern&&!names.has(sourceZone)){
    const open=areaName.findIndex((_,i)=>!reserved.has(i));
    if(open<0)throw Error('Too many zones.');
    names.set(sourceZone,open);reserved.add(open);
   }
   const count=marked?Number(extra.pop()):modern?10:areaName.length;
   if(![10,20,40].includes(count)||layout&&count!==layout)throw Error('Invalid or mixed zone layouts.');
   layout=count;
   const z=modern?integer(number,1,count,'zone')-1:names.get(sourceZone);
   const slot=z*(1000/count)+integer(index,1,1000/count,'channel number');
   if(slots.has(slot))throw Error('Duplicate channel position.');
   slots.add(slot);
   const row={...emptyChannel(),name:clean(name),rxFreq:rx.trim(),txFreq:/^off$/i.test(tx.trim())?'':tx.trim(),
    strRxCtsDcs:rt.trim()||'OFF',strTxCtsDcs:tt.trim()||'OFF',txPower:option(power,powers,'power'),
    bandwide:option(mode,['FM','NFM'],'mode'),scanAdd:option(scan,['No','Yes'],'scan setting')};
   fields.forEach((key,i)=>{if(modern)row[key]=integer(extra[i],0,19,key);});
   channels.push({...normalizeChannel(row),sourceZone,sourceSlot:slot,sourceMemberOrder:slot-1,...(layout===10?{}:{sourceLayout:layout})});
  }catch(e){throw Error('CSV line '+line+' · '+e.message);}
 }
 return channels;
}
// A UV-32 file is a channel source, never a BF configuration or raw backup.
// Leave native files to the existing model and checksum checks.
export function uv32Source(filename,bytes){
 const dat=/\.dat$/i.test(filename);
 let slots,names,extensions=0;
 if(dat){
  if(!new TextDecoder().decode(bytes.subarray(0,130)).includes('BF-UVs CPS, Version=1.0.0.0,'))return null;
  const {root}=readUv32Dat(bytes);
  slots=root.channelList.flat();
  names=root.areaName;
 }else{
  if(!/\.img$/i.test(filename)||bytes[UV32_IMAGE_BYTES]!==0||bytes[UV32_IMAGE_BYTES+1]!==255||
     new TextDecoder().decode(bytes.subarray(0,20)).startsWith('Ham-Rx/BF-F8HP-Pro/'))return null;
  const image=readUv32ChirpImage(bytes);
  names=decodeUv32BankNames(image,0x8280).map(z=>z.name);
  slots=uv32ChannelList(image).map((c,i)=>{
   if(!c.rxFreq)return c;
   const {uv32Record:b,...fields}=c,flags=b[15],tail=suffix(image,i*32);
   if(tail)extensions++;
   const name=tail?String.fromCharCode(...b.subarray(20))+tail:c.name;
   return {...fields,name,signalGroup:b[12],pttid:b[13],busyLock:flags>>3&1,sqMode:flags>>4&3,fhss:flags&1};
  });
 }
 const rows=[],channels=[],notes=['Only channels and occupied zone names are imported. Replace keeps UV-32 slot numbers. Append fills available positions.'];
 if(!dat)notes.unshift(extensions?'Classic name extensions found on '+extensions+' channels.':
  'This IMG contains only 12-byte name fields. For longer names, export a Ham-Rx IMG from the UV-32 workspace with the full names.');
 const zones=names.map((name,z)=>{
  if(!slots.slice(z*100,z*100+100).some(c=>c.rxFreq))return '';
  if(!name)return 'Zone '+(z+1);
  try{if(!name.includes('�')&&nameSize(name).bytes<=12)return name;}catch{/* report fallback in the preview */}
  notes.push('Bank '+(z+1)+' has an unsupported name. Using Zone '+(z+1)+'.');
  return 'Zone '+(z+1);
 });
 for(const [i,c] of slots.entries()){
  if(!c.rxFreq)continue;
  const z=Math.floor(i/100),sourceZone=zones[z];
  const row={line:i+1,sourceName:c.name,notes:[sourceZone+' · CH '+(i%100+1)]};
  try{
   // The shared preview uses UV-32 order (High/Low/Medium). Convert only
   // for BF validation here. The workspace converts again when applying.
   const valid=normalizeChannel({...c,txPower:[0,2,1][c.txPower]});
   row.channel={...valid,txPower:c.txPower,sourceZone,sourceSlot:i+1,sourceMemberOrder:i%100};
   channels.push(row.channel);
  }catch(e){row.channel=null;row.error=e.message;}
  rows.push(row);
 }
 return {kind:'csv',format:dat?'UV-32 CPS DAT':'UV-32 CHIRP image',rows,channels,notes,emptyRows:1000-rows.length};
}
export function exactPlacement(channels,per=100){
 const slots=channels.map(c=>c.sourceSlot),zones=new Map();
 for(const c of channels){
  const z=Math.floor((c.sourceSlot-1)/per);
  if(zones.has(z)&&zones.get(z)!==c.sourceZone)throw Error('Conflicting names for zone '+(z+1)+'.');
  zones.set(z,c.sourceZone);
 }
 return {slots,channels,zones,duplicates:0,overflow:0,summary:slots.length+' channels in their original positions',
  zoneSummary:[...zones].map(([z,name])=>'Zone '+(z+1)+' · '+name),
  notice:'Selected channels and zone names return to their original positions. Unselected channel slots are cleared. Other radio settings are preserved.'};
}
