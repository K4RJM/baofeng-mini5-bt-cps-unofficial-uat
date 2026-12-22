// The BF-F8HP Pro's own CSV is a channel list with explicit zone and slot
// numbers. The generic importer remains available for third-party files.
import {emptyChannel,normalizeChannel} from './f8hp-codec.mjs';
const basic=['Zone','Channel','Name','RX MHz','TX MHz','RX Tone','TX Tone','Power','Mode','Scan'];
const fields=['busyLock','sqMode','pttid','signalGroup','fhss'];
const headers=[...basic,'Zone number','Busy lock','Squelch mode','PTT ID','Signal group index','FHSS'];
const powers=['High','Medium','Low'];
const clean=s=>s.replace(/^'(?=[=+@'-])/,'');
export function channelCsv(r){
 const quote=v=>'"'+String(v).replace(/^[=+@'-]/,"'$&").replaceAll('"','""')+'"';
 const rows=[headers];
 r.channelList.forEach((list,z)=>list.forEach((c,i)=>{
  if(c.rxFreq)rows.push([r.areaName[z],i+1,c.name,c.rxFreq,c.txFreq||'OFF',c.strRxCtsDcs,c.strTxCtsDcs,
   powers[c.txPower],c.bandwide?'NFM':'FM',c.scanAdd?'Yes':'No',z+1,...fields.map(k=>c[k])]);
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
 const modern=match(headers);
 if(!modern&&!match(basic))return null;
 const names=new Map(),reserved=new Set(),slots=new Set();
 if(!modern)for(const {cells} of rows.slice(1)){
  const name=clean(cells[0]),number=/^Zone (10|[1-9])$/i.exec(name);
  const zone=areaName.indexOf(name)>=0?areaName.indexOf(name):number?Number(number[1])-1:-1;
  if(zone>=0){names.set(name,zone);reserved.add(zone);}
 }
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
   const z=modern?integer(number,1,10,'zone')-1:names.get(sourceZone);
   const slot=z*100+integer(index,1,100,'channel number');
   if(slots.has(slot))throw Error('Duplicate channel position.');
   slots.add(slot);
   const row={...emptyChannel(),name:clean(name),rxFreq:rx.trim(),txFreq:/^off$/i.test(tx.trim())?'':tx.trim(),
    strRxCtsDcs:rt.trim()||'OFF',strTxCtsDcs:tt.trim()||'OFF',txPower:option(power,powers,'power'),
    bandwide:option(mode,['FM','NFM'],'mode'),scanAdd:option(scan,['No','Yes'],'scan setting')};
   fields.forEach((key,i)=>{if(modern)row[key]=integer(extra[i],0,19,key);});
   channels.push({...normalizeChannel(row),sourceZone,sourceSlot:slot,sourceMemberOrder:slot-1});
  }catch(e){throw Error('CSV line '+line+' · '+e.message);}
 }
 return channels;
}
export function exactPlacement(channels){
 const slots=channels.map(c=>c.sourceSlot),zones=new Map();
 for(const c of channels){
  const z=Math.floor((c.sourceSlot-1)/100);
  if(zones.has(z)&&zones.get(z)!==c.sourceZone)throw Error('Conflicting names for zone '+(z+1)+'.');
  zones.set(z,c.sourceZone);
 }
 return {slots,channels,zones,duplicates:0,overflow:0,summary:slots.length+' channels in their original positions',
  zoneSummary:[...zones].map(([z,name])=>'Zone '+(z+1)+' · '+name),
  notice:'Selected channels and zone names return to their original positions. Unselected channel slots are cleared. Other radio settings are preserved.'};
}
