import {layoutOf,physicalList,directory,changeLayout,logical,header,hasHeader,readLayout,writeLayout} from './f8hp-zones.mjs';
import {readCpsDocument,writeCpsDocument} from './cps-nrbf.mjs';
import {schemas,tones} from './f8hp-schema.mjs';
import {settings,channelFields,vfoFields,scanFields,dtmfFields} from './f8hp-fields.mjs';

const assembly='BF-UVs CPS, Version=1.2.5.131, Culture=neutral, PublicKeyToken=null';
const model='5RTECH',handShakeCode='PROGRAMBF5RTECHU';
const check=(test,reason='Invalid BF-F8HP Pro file.')=>{if(!test)throw Error(reason);};
const list=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
function create(type,defaults={}){
 const schema=schemas.find(s=>s.name==='BF_H802_CPS.'+type);
 return {$type:schema.name,...Object.fromEntries(schema.names.map((k,i)=>[k,schema.types[i]===1?'':0])),...defaults};
}
export const emptyChannel=()=>create('Channel',{strRxCtsDcs:'OFF',strTxCtsDcs:'OFF'});
export function blank(){
 const areaName=list(10,i=>'ZONE '+(i+1));
 const vfos=create('VFOInfos',{vfoAFreq:'446.00000',vfoBFreq:'146.52000',vfoScanRang_L:'146',vfoScanRang_H:'148'});
 for(const side of 'AB'){
  for(const dir of ['Rx','Tx'])vfos['strVFO'+side+dir+'CtsDcs']='OFF';
  vfos['vfo'+side+'Offset']='000.0000';
 }
 return create('AppData',{model,handShakeCode,areaName,strAreaEN:areaName.slice(),strAreaCN:[...'一二三四五六七八九十'].map(s=>'区域'+s),
  channelList:list(10,()=>list(100,emptyChannel)),channels:list(128,emptyChannel),vfos,
  funCfgs:create('Function',{sql:2,saveMode:1,voxDlyTime:5,dualStandby:1,tot:2,beep:1,scanMode:1,voiceSw:1,pttDly:5,micGain:1,
   tailClear:1,rptTailClear:5,rptTailDet:5,chAWorkmode:1,tone:2,backlight:5,menuQuitTime:4,bright:3,totAlarm:3,
   key1Short:7,key1Long:3,key2Short:28,key2Long:5,gpsMode:2,gpsTz:7,gpsUnits:1}),
  dtmfs:create('DTMF',{wordTime:1,idleTime:1,separator:4,groupCall:6,group:list(20,()=>''),groupName:list(20,()=>'')}),linkZone:list(10,()=>0),line1Msg:'   Welcome  ',line2Msg:'            '});
}
const extraSize=30*16+12;
function fromDirectory(r,bytes){
 const info=readLayout(bytes,bytes.length-12);
 if(!info)return r;
 const names=r.areaName.slice();
 for(let i=0;i<30;i++)names.push(getName(bytes,i*16,12));
 return changeLayout({...r,zoneExtras:{}},info.n,{names,links:info.links});
}
function storeDirectory(bytes,root,original){
 const {names,links}=directory(root);
 for(let i=0;i<30;i++){
  if(names[i+10]!==original?.names[i+10])putText(bytes,i*16,12,nameBytes(names[i+10],12));
 }
 writeLayout(bytes,layoutOf(root),links,bytes.length-12);
}
export function openDat(bytes){
 const extension=hasHeader(bytes,bytes.length-12)?bytes.subarray(-extraSize):null;
 if(extension)bytes=bytes.subarray(0,-extraSize);
 const {root:r,schemas:found}=readCpsDocument(bytes,{assembly,className:/^BF_H802_CPS\.(AppData|Channel|Function|DTMF|VFOInfos)$/,arrayClasses:['BF_H802_CPS.Channel[]','BF_H802_CPS.Channel[][]']});
 check(r?.model===model&&r.handShakeCode===handShakeCode,'Choose a BF-F8HP Pro 5RTECH CPS 1.2.5.131 DAT.');
 for(const s of schemas){
  const f=found.find(v=>v.name===s.name);
  check(f&&['names','types','extras'].every(k=>JSON.stringify(f[k])===JSON.stringify(s[k])),'Unexpected DAT fields.');
 }
 const exact=(a,n)=>Array.isArray(a)&&a.length===n;
 const typed=(v,type)=>v?.$type==='BF_H802_CPS.'+type;
 check(typed(r,'AppData')&&typed(r.vfos,'VFOInfos')&&typed(r.funCfgs,'Function')&&typed(r.dtmfs,'DTMF'));
 check(exact(r.channelList,10)&&r.channelList.every(a=>exact(a,100)&&a.every(c=>typed(c,'Channel')))&&exact(r.channels,128));
 check(exact(r.areaName,10)&&exact(r.linkZone,10)&&r.linkZone.every(i=>i===0||i===1)&&exact(r.dtmfs.group,20)&&exact(r.dtmfs.groupName,20));
 return extension?fromDirectory(r,extension):r;
}
export function saveDat(root){
 if(!root.zoneExtras&&layoutOf(root)===10)return writeCpsDocument({root,schemas},assembly);
 const base=changeLayout(root,10);
 delete base.zoneExtras;
 const bytes=writeCpsDocument({root:base,schemas},assembly);
 const out=new Uint8Array(bytes.length+extraSize).fill(255);
 out.set(bytes);storeDirectory(out.subarray(bytes.length),root);
 return out;
}

const decoder=new TextDecoder('gbk');
let map;
function nameBytes(text,n){
 check(typeof text==='string'&&!/[\x00-\x1f\x7f]/.test(text),'Enter printable text.');
 const out=[];
 for(const ch of text){
  if(ch.charCodeAt(0)<128){out.push(ch.charCodeAt(0));continue;}
  if(!map){
   map=new Map();
   for(let a=129;a<=254;a++)for(let b=64;b<=254;b++)if(b!==127){
    const pair=Uint8Array.of(a,b),s=decoder.decode(pair);
    if(!s.includes('\ufffd'))map.set(s,pair);
   }
  }
  check(map.has(ch),'Character unavailable in the radio character set: '+ch);
  out.push(...map.get(ch));
 }
 check(out.length<=n,'Name exceeds '+n+' encoded bytes.');
 return out;
}
export function frequency(text,tx=false){
 if(tx&&['','0','000.00000'].includes(text))return '';
 const n=Number(text);
 const bands=tx?[[137,174],[216,225],[400,520]]:[[108,174],[200,260],[350,390],[400,520]];
 check(/^\d{3}(\.\d{1,5})?$/.test(text)&&bands.some(([lo,hi])=>n>=lo&&n<hi),
  (tx?'TX':'RX')+' frequency must be in '+bands.map(b=>b.join('–')).join(', ')+' MHz (upper edge excluded).');
 return n.toFixed(5);
}
const alphabet='0123456789ABCD*#';
const power=[0,2,1];
function tone(value){
 const i=tones.indexOf(value);
 check(i>=0,'Unknown CTCSS/DCS tone '+value);
 return i>50?i-50:Math.round(Number(value)*10)||0;
}
function validateField([k,label,choices],value){
 if(typeof choices==='number')check(typeof value==='string'&&value.length<=choices,'Check '+label+'.');
 else if(choices===tones)tone(value);
 else check(Number.isInteger(value)&&Object.hasOwn(choices,value),'Invalid '+label+'.');
}
// Advance of printable ASCII in the firmware's large Arimo face, including spacing.
// Centered text must stay in the cleared area on both single and dual watch.
const advances=[4,3,5,7,9,13,10,2,5,5,6,9,3,5,3,4,9,7,9,9,9,9,9,9,9,9,3,3,9,9,9,9,13,10,10,11,11,10,9,11,10,3,7,10,9,12,10,12,10,12,11,10,10,10,10,14,10,10,10,4,4,4,7,9,4,9,9,7,9,9,4,9,7,3,3,7,2,12,7,9,9,9,5,7,4,7,7,11,7,7,7,5,2,5,9];
export function nameSize(value){
 const bytes=nameBytes(value,16);
 return {bytes:bytes.length,pixels:bytes.reduce((sum,b)=>sum+(advances[b-32]??advances[31]),0)};
}
export function validateName(value){
 const size=nameSize(value);
 check(size.pixels<=156,'Channel name exceeds 156 pixels in the large font. Shorten it or use narrower letters.');
 return size;
}
export function normalizeChannel(c,existingName){
 const row={...c,rxFreq:frequency(c.rxFreq),txFreq:frequency(c.txFreq,true)};
 for(const f of channelFields)validateField(f,row[f[0]]);
 if(row.name!==existingName)validateName(row.name);
 return row;
}
const word=(b,o)=>b[o]|b[o+1]<<8;
const putWord=(b,o,n)=>{b[o]=n;b[o+1]=n>>8;};
function getTone(b,o){
 const n=word(b,o);
 return n===65535||n===0?'OFF':n<=210?tones[n+50]:(n/10).toFixed(1);
}
function getName(b,o,n){
 const raw=b.subarray(o,o+n),end=raw.findIndex(x=>x===255||x===0);
 return decoder.decode(end<0?raw:raw.subarray(0,end));
}
function putText(b,o,n,bytes){b.fill(255,o,o+n);b.set(bytes,o);}
function bcd(b,o){
 if(b[o]===255)return '';
 const s=Array.from(b.subarray(o,o+4)).reverse().map(x=>x.toString(16).padStart(2,'0')).join('');
 check(/^\d{8}$/.test(s),'Invalid channel BCD at 0x'+o.toString(16)+'.');
 return +s?s.slice(0,3)+'.'+s.slice(3):'';
}
function putBcd(b,o,s){
 if(!s){b.fill(0,o,o+4);return;}
 b.set(s.replace('.','').match(/../g).reverse().map(pair=>parseInt(pair,16)),o);
}
export function legacyLabel(b,o){
 return b[o]!==255&&b[o+20]!==255&&b[o+20]!==0&&b.subarray(o+16,o+20).every(v=>v===255);
}
// Move the original label bytes without changing any settings or re-encoding text.
export function upgradeLabels(image){
 let count=0;
 for(let o=0;o<32000;o+=32)if(legacyLabel(image,o)){
  image.copyWithin(o+16,o+20,o+32);
  image.fill(255,o+28,o+32);
  count++;
 }
 return count;
}
function getChannel(b,o){
 if(b[o]===255)return emptyChannel();
 const flags=b[o+15];
 return create('Channel',{rxFreq:bcd(b,o),txFreq:bcd(b,o+4),strRxCtsDcs:getTone(b,o+8),strTxCtsDcs:getTone(b,o+10),
  signalGroup:b[o+12]%20,pttid:b[o+13]%4,txPower:power[b[o+14]%3],bandwide:flags>>6&1,sqMode:flags>>4&3,
  busyLock:flags>>3&1,scanAdd:flags>>2&1,fhss:flags&1,name:legacyLabel(b,o)?getName(b,o+20,12):getName(b,o+16,16)});
}
function putChannel(b,o,c,old){
 if(channelFields.every(([k])=>c[k]===old[k]))return;
 if(!c.rxFreq){
  check(c.rxFreq==='','Missing receive frequency.');
  b.fill(255,o,o+32);b.fill(0,o+4,o+8);return;
 }
 const row=normalizeChannel(c,old.rxFreq?old.name:undefined);
 const changed=k=>!old.rxFreq||row[k]!==old[k];
 if(changed('rxFreq'))putBcd(b,o,row.rxFreq);
 if(changed('txFreq'))putBcd(b,o+4,row.txFreq);
 if(changed('strRxCtsDcs'))putWord(b,o+8,tone(c.strRxCtsDcs));
 if(changed('strTxCtsDcs'))putWord(b,o+10,tone(c.strTxCtsDcs));
 if(changed('signalGroup'))b[o+12]=c.signalGroup;
 if(changed('pttid'))b[o+13]=c.pttid;
 if(changed('txPower'))b[o+14]=power[c.txPower];
 b[o+15]=(old.rxFreq?b[o+15]&0x82:0)|c.bandwide<<6|c.sqMode<<4|c.busyLock<<3|c.scanAdd<<2|c.fhss;
 if(changed('name'))putText(b,o+16,16,nameBytes(c.name,16));
}

// A single layout for reading and patching. Leave untouched fields and padding byte-for-byte intact.
function mapSettings(b,r,old){
 function field(target,base,key,read,write){
  if(!old)target[key]=read();
  else if(target[key]!==base[key])write(target[key]);
 }
 function option(target,base,f,o,shift=0,mask=255){
  field(target,base,f[0],()=>b[o]>>shift&mask,n=>{
   validateField(f,n);b[o]=(b[o]&~(mask<<shift))|n<<shift;
  });
 }
 const v=r.vfos,d=r.dtmfs;
 for(const f of Object.values(settings).flat()){
  const [k,,,offset]=f,o=0x9000+offset;
  if(k==='stationID')field(r.funCfgs,old?.funCfgs,k,()=>getName(b,o,8),s=>{
   check(/^[\x20-\x7e]{0,8}$/.test(s),'Station ID must be up to 8 ASCII characters.');
   putText(b,o,8,nameBytes(s,8));
  });
  else option(r.funCfgs,old?.funCfgs,f,o,k==='chBWorkmode'?4:0,offset===26?15:255);
 }
 for(let i=0;i<10;i++){
  const offset=0xd000+16*i;
  field(r.areaName,old?.areaName,i,()=>getName(b,offset,12),s=>putText(b,offset,12,nameBytes(s,12)));
  option(r.linkZone,old?.linkZone,[i,'Zone link',[0,1]],0x9029+(i>>3),i%8,1);
 }
 for(const f of scanFields){
  const [k,,,offset]=f;
  if(offset)option(v,old?.vfos,f,0x9000+offset);
  else{
   const o=k.endsWith('L')?0x902c:0x902e;
   field(v,old?.vfos,k,()=>String(word(b,o)),s=>{
    check(/^\d{3}$/.test(s)&&+s>=108&&+s<=520&&+v.vfoScanRang_L<=+v.vfoScanRang_H,'Check VFO scan limits (108–520 MHz).');
    putWord(b,o,+s);
   });
  }
 }
 for(const side of 'AB')for(const f of vfoFields(side)){
  const [k,,,offset]=f,o=(side==='A'?0x8000:0x8020)+offset;
  const vf=(read,write)=>field(v,old?.vfos,k,read,write);
  if(offset===0||offset===20){
   vf(()=>{
    const digits=Array.from(b.subarray(o,o+(offset?7:8)));
    return digits.every(x=>x<=9)?digits.slice(0,3).join('')+'.'+digits.slice(3).join(''):v[k];
   },s=>{
    if(offset)check(/^\d{1,3}(\.\d{1,4})?$/.test(s),'Use a VFO offset from 000.0000 to 999.9999.');
    const n=offset?Number(s).toFixed(4).padStart(8,'0'):frequency(s);
    b.set([...n.replace('.','')].map(Number),o);
   });
  }else if(offset===8||offset===10)vf(()=>getTone(b,o),s=>putWord(b,o,tone(s)));
  else if(offset===16)vf(()=>power[b[o]%3],n=>{validateField(f,n);b[o]=power[n];});
  else if(offset===14)option(v,old?.vfos,f,o,k.endsWith('Dir')?4:0,k.endsWith('Dir')?3:15);
  else if(offset===17)option(v,old?.vfos,f,o,k.endsWith('Fhss')?0:6,1);
  else option(v,old?.vfos,f,o);
 }
 function code(target,base,k,o,n){
  field(target,base,k,()=>{
   let s='';
   for(let i=0;i<n&&b[o+i]!==255;i++)s+=alphabet[b[o+i]&15];
   return s;
  },s=>{
   check(typeof s==='string'&&s.length<=n&&/^[0-9A-D*#]*$/.test(s),'DTMF codes use 0–9, A–D, * and # only.');
   putText(b,o,n,[...s].map(c=>alphabet.indexOf(c)));
  });
 }
 for(const f of dtmfFields){
  const [k,,options,offset]=f;
  if(typeof options==='number')code(d,old?.dtmfs,k,0xa000+offset,options);
  else option(d,old?.dtmfs,f,(k==='hangUp'?0x9000:0xa000)+offset);
 }
 for(let i=0;i<20;i++){
  const o=0xa020+i*16;
  code(d.group,old?.dtmfs.group,i,o,5);
  field(d.groupName,old?.dtmfs.groupName,i,()=>getName(b,o+5,10),s=>putText(b,o+5,10,nameBytes(s,10)));
 }
}
export function decode(image){
 check(image instanceof Uint8Array&&image.length===65536);
 const r=blank();
 for(let i=0;i<1000;i++)r.channelList[Math.floor(i/100)][i%100]=getChannel(image,32*i);
 mapSettings(image,r);
 return fromDirectory(r,image.subarray(0xd0a0,header+12));
}
export function encode(image,root,base=decode(image)){
 const b=new Uint8Array(image);
 const slots=physicalList(root),old=physicalList(base);
 for(let p=0;p<1000;p++){
  const [z,i]=logical(p,layoutOf(root));
  try{putChannel(b,p*32,slots[p],old[p]);}
  catch(e){throw Error('Zone '+(z+1)+', channel '+(i+1)+' · '+e.message);}
 }
 mapSettings(b,root,base);
 if(root.zoneExtras||layoutOf(root)!==10||hasHeader(image)){
  if(!hasHeader(image)&&image.subarray(0xd0a0,header+12).some(v=>v!==255))
   throw Error('Unrecognized data in the extended zone area. Keep the original radio backup.');
  storeDirectory(b.subarray(0xd0a0,header+12),root,hasHeader(image)?directory(base):null);
 }
 return b;
}
