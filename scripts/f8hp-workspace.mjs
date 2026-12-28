import {layouts,layoutOf,perZone,changeLayout,physical,logical} from './f8hp-zones.mjs';
import {blank,emptyChannel,normalizeChannel,validateName,nameSize,openDat,saveDat,encode,decode,frequency} from './f8hp-codec.mjs';
import {channelFields,vfoFields,scanFields,settings,datExtras,dtmfFields} from './f8hp-fields.mjs';
import {tones} from './f8hp-schema.mjs';
import {withCable} from './f8hp/serial.mjs';
import {checkLoader} from './f8hp/install.mjs';
import {diagnostic,reportPanel} from './f8hp/diagnostics.mjs';
import {extendedNames,program,readRadio,backup,restore,verifyChannels} from './f8hp-cable.mjs';
import {channelCsv,nativeRows,exactPlacement,uv32Source} from './f8hp-files.mjs';
import {parseCsv} from './csv-import.mjs';
import {planBankedImport} from './uv32-files.mjs';

const $=id=>document.getElementById(id);
function el(tag,text,cls){
 const n=document.createElement(tag);
 if(text!==undefined)n.textContent=text;
 if(cls)n.className=cls;
 return n;
}
function button(text,fn,cls){
 const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;
}
function select(items,value,label){
 const s=el('select');s.setAttribute('aria-label',label);
 for(const [id,text] of Object.entries(items))s.add(new Option(text,id));
 if(!Object.hasOwn(items,value))s.add(new Option('Stored value '+value,value));
 s.value=String(value);return s;
}
const tabs=['Channels','Zones','Radio','Display & audio','Keys & GPS','VFO A / B','DTMF','Tools & Info','Radio & help'];
const count=rows=>rows.filter(c=>c.rxFreq).length;
const pad=i=>String(i+1).padStart(3,'0');
const swapPower=n=>[0,2,1][n];
const originalName='BF-F8HP-Pro-original.img';
const allFF=new Uint8Array(65536).fill(255);

function install(onReport){
 const dialog=el('dialog'),frame=el('iframe');
 const url=new URL('./f8hp/',import.meta.url);url.search=new URL(import.meta.url).search;
 frame.title='BF-F8HP Pro · Firmware and font installer';frame.src=url.href;
 frame.style.cssText='width:100%;height:76dvh;display:block;border:none';
 dialog.style.cssText='width:min(860px,96vw);padding:0;max-height:96dvh';
 dialog.setAttribute('aria-label',frame.title);
 const busy=()=>frame.contentWindow?.isInstalling?.();
 const bar=el('div',undefined,'toolbar');bar.style.cssText='padding:8px 14px;margin:0;justify-content:space-between';
 const title=el('strong','BF-F8HP Pro · Firmware Update');
 bar.append(title,button('Close',()=>dialog.requestClose?dialog.requestClose():busy()?null:dialog.close()));
 dialog.append(bar,frame);document.body.append(dialog);
 dialog.oncancel=e=>{if(busy()){e.preventDefault();title.textContent='Wait for the installer to finish before closing.';}};
 dialog.onclose=()=>{
  try{
   const report=frame.contentWindow?.latestFlashDiagnostic;
   if(report)onReport(structuredClone(report));
  }finally{dialog.remove();}
 };
 dialog.showModal();
}

function importList(source){
 const channels=source.map(c=>({...c,txPower:swapPower(c.txPower)}));
 return {kind:'csv',format:'BF-F8HP Pro',channels,rows:channels.map((channel,i)=>({
  line:i+1,sourceName:channel.name,channel,notes:['Zone '+Math.ceil(channel.sourceSlot/perZone(channel.sourceLayout??10))+' · CH '+pad((channel.sourceSlot-1)%perZone(channel.sourceLayout??10))]
 })),emptyRows:0,notes:['Replace keeps original channel positions. Append fills available positions.']};
}
async function readFile(file){
 if(file.size>2000000)throw Error('File exceeds the BF-F8HP Pro file size limit.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const foreign=uv32Source(file.name,bytes);
 if(foreign)return foreign;
 if(/\.dat$/i.test(file.name))return openDat(bytes);
 return decode(await restore(bytes));
}
function importChannels(fileTools,root,zone,replace,apply,initialFile,prepared){
 const n=layoutOf(root),per=perZone(n);
 const common=c=>({...c,txPower:swapPower(c.txPower)});
 const current={channelList:[root.channelList.flat().map(common)]};
 const key=c=>JSON.stringify(channelFields.map(([k])=>c[k]));
 fileTools.openChannelAppend({
  mode:replace?'replace':'append',initialFile,capacity:1000,getData:()=>current,
  bankImport:{count:n,label:'Zone',allowChannelImages:true,start:zone+1,plan:(now,list,prefs)=>{
   if(prefs.replacing&&list.length&&list.every(c=>c.sourceSlot)){
    const mapped=list.map(c=>{
     const size=perZone(c.sourceLayout??10),i=c.sourceSlot-1;
     const [z,k]=logical(physical(Math.floor(i/size),i%size,c.sourceLayout??10),n);
     return {...c,sourceSlot:z*per+k+1};
    });
    return exactPlacement(mapped,per);
   }
   const plan=planBankedImport(now,list,prefs,{zones:n,per,label:'Zone',key});
   if(plan.overflow){plan.summary='';plan.error='Select '+plan.overflow+' fewer channels to fit the available slots.';}
   return plan;
  }},
  readFile:async(file,prefs)=>{
   if(!file.zoneFiles&&/\.(dat|img)$/i.test(file.name)){
    const source=file===initialFile&&prepared?prepared:await readFile(file);
    if(source.kind==='csv')return source;
    return importList(source.channelList.flatMap((rows,z)=>rows.flatMap((c,i)=>
     c.rxFreq?[{...c,sourceZone:source.areaName[z],sourceLayout:layoutOf(source),sourceSlot:z*rows.length+i+1,sourceMemberOrder:i}]:[])));
   }
   if(!file.zoneFiles&&/\.(csv|tsv)$/i.test(file.name)&&file.size<=2000000){
    const text=await file.text();
    if(/^\uFEFF?"?Zone"?[,;\t]"?Channel"?[,;\t]/.test(text)){
     const native=nativeRows(parseCsv(text).rows,root.areaName);
     if(native)return importList(native);
    }
   }
   const target={...prefs,validateName,model:'BF-F8HP Pro',charset:[[32,126,1]],validateFrequency:value=>{
    try{frequency(value);return '';}catch(e){return e.message;}
   }};
   return file.zoneFiles?fileTools.readZoneFiles(file.zoneFiles,target):fileTools.readChannelFile(file,target);
  },
  onApply:(_,plan)=>{
   const next=structuredClone(root);
   if(replace)next.channelList=changeLayout(blank(),n).channelList;
   if(plan.zones)for(const [z,name] of plan.zones)next.areaName[z]=name;
   plan.slots.forEach((slot,i)=>{
    const c=common(plan.channels[i]),row=emptyChannel();
    for(const [k] of channelFields)if(c[k]!==undefined)row[k]=c[k];
    next.channelList[Math.floor((slot-1)/per)][(slot-1)%per]=normalizeChannel(row);
   });
   apply(next,Math.floor((plan.slots[0]-1)/per));
  }
 });
}

export function createF8Workspace({run,refresh,message,fileTools}){
 let lastWrite=null;
 let root=blank(),source='New configuration',baseline=null,original=null,active=false,dirty=false;
 let tab=tabs[0],zone=0,query='',empty=false,history=[],card;
 const controls=[],input=el('input');
 const style=el('style');
 style.textContent='.f8-grid{display:grid;gap:12px 16px;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr))}.f8-grid label{display:grid;gap:4px;min-width:0;font-weight:500;font-size:13px}.f8-grid input,.f8-grid select{width:100%;min-width:0}.f8-panel h3{margin:12px 0}.f8-panel .toolbar>label{display:flex;align-items:center;gap:5px}.f8-panel .toolbar{display:flex;justify-content:flex-start;gap:8px;align-items:center;flex-wrap:wrap}.f8-panel .f8-zones{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:5px;margin-bottom:10px}.f8-zones button{padding:6px 4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.f8-zones small{display:block;opacity:.84}.f8-panel td,.f8-panel th{white-space:nowrap}.f8-panel td button{padding:3px 8px}.f8-panel .f8-empty{text-align:center;padding:28px 8px}.f8-panel .f8-empty p{margin:6px 0 14px}.f8-panel dialog{width:min(760px,95vw)}.f8-panel .f8-footer{margin:14px 0 0;justify-content:flex-end}.f8-panel .f8-error{color:var(--danger,#c33434)}';
 document.head.append(style);
 style.textContent+='.f8-panel td.editable-cell{cursor:pointer}.f8-panel td.editable-cell:hover,.f8-panel td.editable-cell:focus{box-shadow:inset 0 0 0 1px var(--blue,#0969da)}.f8-panel td .inline-control{width:100%;min-width:95px;padding:4px 6px}.f8-panel td [name=name]{min-width:170px}.f8-panel td small{display:block;font-size:11px;white-space:normal}.f8-panel dialog .toolbar{margin-top:12px}';
 style.textContent+='.f8-zones{max-height:min(30vh,225px);overflow-y:auto;scrollbar-gutter:stable}.f8-zones button{min-width:0}.f8-panel .toolbar label:has(#f8Layout){font-weight:600}';
 const update=()=>{render();refresh();};
 const reset=()=>{tab=tabs[0];zone=0;query='';empty=false;};
 function load(data,name,read=null){
  if(!read)lastWrite=null;
  root=data;source=name;baseline=read;original=read;dirty=false;history=[];reset();update();
  message(name+' · '+count(root.channelList.flat())+' channels loaded.');
 }
 function commit(next,redraw=true){
  encode(allFF,next,root);
  history.push(root);if(history.length>30)history.shift();
  root=next;dirty=true;
  if(redraw)update();else refresh();
  message('Workspace changed · Save a DAT or write by cable.');
 }
 function action(id,label,fn){
  const b=button(label,fn);b.id='f8'+id;b.hidden=true;controls.push(b);
  $('uatUv32Import').before(b);return b;
 }
 function progress(label,n,total){
  $('progress').max=100;$('progress').value=n*100/total;
  if(n===total||n%8===1)message(label+' · '+n+' / '+total);
 }
 function cable(fn){
  return run(async()=>{
   if(!navigator.serial||!window.isSecureContext)throw Error('Use Chrome or Edge with Web Serial and a USB programming cable.');
   const port=await navigator.serial.requestPort();
   const warn=e=>{e.preventDefault();e.returnValue='';};
   window.addEventListener('beforeunload',warn);
   try{return await withCable(port,async io=>{
    window.dispatchEvent(new Event('hamrx-cable-open'));
    return fn(io);
   });}finally{window.removeEventListener('beforeunload',warn);window.dispatchEvent(new Event('hamrx-cable-close'));}
  });
 }
 const discard=()=>!dirty||confirm('Replace unsaved workspace edits?');
 const read=action('CableRead','↓ Read Cable',()=>discard()&&cable(async io=>{
  const {image,version,legacy,comparison,warning}=await readRadio(io,lastWrite,progress);
  const data=decode(image),cfg=data.funCfgs;
  const mode=side=>cfg['ch'+side+'Workmode']===0?'VFO':
   ['Name','Frequency','Number','Name + frequency'][cfg['ch'+side+'DisType']]??'Channel';
  let status='';
  if(comparison?.count){
   status=comparison.count+' of 1,000 slots differ from the last write. '+comparison.first;
   if(!confirm(status+'\n\nLoad the radio data instead? Cancel keeps the current workspace so you can save a DAT.')){
    message(status+' Workspace kept. Nothing written.');return;
   }
  }else if(comparison?.zonesChanged)status='Channel records match. Zone layout, names or scan links differ from the last write.';
  else if(comparison)status='All 1,000 channel records match the last write.';
  const tag='Radio read · '+(version==='unrecognized'?'Unknown firmware':'V'+version);
  load(data,tag,image);
  const format=warning?warning:legacy===null?'16-byte names require Classic V0.54.15–V0.54.45.':
   legacy?legacy+' legacy names. Write Cable converts them to 16-byte storage.':'16-byte storage checked.';
  message([status,tag+' · '+count(data.channelList.flat())+' channels loaded.',format,'A · '+mode('A')+' / B · '+mode('B')].filter(Boolean).join(' '));
 }));
 action('CableWrite','↑ Write Cable',()=>{
  const target=root;
  cable(async io=>{
   let result,recovery;
   try{
    result=await program(io,{root:target,baseline,progress,saveOriginal:image=>{
     original??=image;recovery=image;
    }});
   }finally{
    // program() has already sent E. A browser Save As prompt cannot time out the radio.
    if(recovery)fileTools.save(await backup(recovery),'BF-F8HP-Pro-before-write.img');
   }
   baseline=result.image;original??=baseline;dirty=root!==target;
   if(!result.unchanged)lastWrite=result.image.slice();
   source=(result.unchanged?'Radio read':'Cable readback')+' · '+(result.version==='unrecognized'?'Unknown firmware':'V'+result.version);refresh();
   const changed=result.unchanged?0:result.added+result.updated+result.removed;
   const note=result.unchanged?'No writes. Radio already matches.':(changed?
    'Wrote '+changed+' channel records ('+result.added+' added, '+result.edits+' edited, '+result.removed+' deleted'+(result.migrated?', '+result.migrated+' names converted':'')+').':
    'Settings written. No channel records changed.');
   const next=extendedNames(result.version)?'Restart normally, then use Read Cable in this tab.':
    '16-byte name display unconfirmed. Install Classic V0.54.15–V0.54.45 and check again.';
   message(note+' Checked all 1,000 slots · '+result.populated+' programmed · Firmware '+result.version+'. '+next);
  });
 });
 const verify=()=>cable(async io=>{
  const {populated,version,legacy}=await verifyChannels(io,root,progress,lastWrite);
  const detail=legacy===null?'Classic V0.54.15–V0.54.45 needed to confirm 16-byte storage.':
   'Storage checked · '+legacy+' legacy names.';
  message('All 1,000 channel slots match the workspace · '+populated+' programmed. Firmware '+version+' · '+detail+' Nothing written.');
 });
 input.type='file';input.hidden=true;input.accept='.dat,.img,.csv,.tsv,.hmk,.rdt';document.body.append(input);
 function channels(replace,file,prepared){
  importChannels(fileTools,root,zone,replace,(next,z)=>{reset();zone=z;commit(next);},file,prepared);
 }
 input.onchange=()=>{
  const file=input.files?.[0];input.value='';if(!file)return;
  if(!/\.(dat|img)$/i.test(file.name))return channels(true,file);
  run(async()=>{
   const source=await readFile(file);
   if(source.kind==='csv')return channels(true,file,source);
   if(discard())load(source,file.name);
  });
 };
 action('Open','↥ Import file',()=>input.click());
 action('Append','＋ Append channels',()=>channels(false));
 action('SaveDat','↧ Save CPS .dat',()=>run(async()=>{
  fileTools.save(saveDat(root),'BF-F8HP-Pro.dat');dirty=false;message('BF-F8HP Pro DAT exported.');
 }));
 action('Save','↧ Export channels CSV',()=>fileTools.save(channelCsv(root),'BF-F8HP-Pro.csv','text/csv;charset=utf-8'));
 const saveOriginal=action('Backup','↧ Save original read backup',()=>run(async()=>fileTools.save(await backup(original),originalName)));
 let lastFlash=null,lastCheck=null;
 action('Firmware','Firmware + fonts',()=>install(report=>{
  lastFlash=report;
  message(report.selectedVariant+' · Latest firmware transfer report available in Tools & Info.');
  if(tab==='Tools & Info')render();
 }));

 function diagnostics(){
  card.append(el('h3','Diagnostics'),
   el('p','Compare NRF and NRFB bootloader replies without installing firmware. Reports stay in this tab until reload. Save a JSON file to share it with K4RJM.'));
  if(lastFlash){
   card.append(el('h3','Last UAT firmware transfer'),reportPanel(lastFlash),el('hr'));
  }
  card.append(el('h3','Check the bootloader'),
   el('p','1. With the radio off, hold 8 while turning it on. Choose the exact letters shown. NRFB-YP07 means NRFB.'));
  const variant=select({'':'Choose a variant',NRF:'NRF',NRFB:'NRFB'},'','Radio variant');
  variant.autocomplete='off';
  const check=button('Read bootloader reply',()=>{
   const selected=variant.value;
   if(!selected){message('Choose the version shown by the radio first.');variant.focus();return;}
   cable(async io=>{
    const payload=await checkLoader(io);
    lastCheck=diagnostic(selected,payload);
    if(active&&tab==='Tools & Info')render();
    message(selected+' · Bootloader replied. Turn the radio off and restart normally. Nothing written.');
   });
  },'primary');
  const bar=el('div',undefined,'toolbar');
  bar.append(variant,check);
  card.append(el('p','2. Power off. Connect the K1 cable. Hold both side keys (SK1 and SK2) while powering on. Choose Read bootloader reply and select your cable.'),
   el('p','3. Restart normally after the check. Only the handshake is sent. No firmware, fonts, channels or settings are changed.'),bar);
  if(lastCheck)card.append(el('hr'),el('h3','Last bootloader check'),reportPanel(lastCheck));
 }

 function grid(parent,heading){
  if(heading)parent.append(el('h3',heading));
  const g=el('div',undefined,'f8-grid');parent.append(g);return g;
 }
 function control(g,target,[key,label,choices],onEdit,inline=false){
  let lastValue=target[key]??'';
  const l=el('label',inline?undefined:label),value=lastValue;
  let input;
  if(typeof choices==='number'){
   input=el('input');input.value=value;input.maxLength=choices;
  }else input=select(choices===tones?Object.fromEntries(tones.map(t=>[t,t])):choices,value,label);
  input.name=String(key);
  const read=()=>input.tagName==='SELECT'&&choices!==tones?Number(input.value):input.value;
  input.oninput=()=>input.setCustomValidity('');
  if(onEdit)input.onchange=()=>{
   try{onEdit(read());lastValue=input.value;}
   catch(e){input.value=lastValue;message(e.message);alert(e.message);}
  };
  l.append(input);g.append(l);
  if(key==='name'&&choices===16){
   const hint=el('small');hint.role='status';l.append(hint);
   let start=value.length,end=start;
   input.onbeforeinput=()=>{start=input.selectionStart;end=input.selectionEnd;};
   function update(){
    try{
     const {bytes,pixels}=nameSize(input.value);
     if(pixels>156&&pixels>=nameSize(lastValue).pixels)validateName(input.value);
     lastValue=input.value;
     hint.textContent=bytes+'/16 bytes · '+pixels+'/156 px'+(pixels>156?' · shorten name':'');
    }catch(e){
     input.value=lastValue;input.setSelectionRange(start,end);
     hint.textContent=e.message;
    }
   }
   input.oninput=update;
   update();
  }
  return read;
 }
 function fields(group,path,defs){
  const at=r=>path.reduce((x,k)=>x[k],r);
  for(const f of defs)control(group,at(root),f,value=>{
   const next=structuredClone(root),k=f[0];
   if(/Freq$/.test(k))value=frequency(value);
   if(/Offset$/.test(k)&&/^\d{1,3}(\.\d{1,4})?$/.test(value))value=Number(value).toFixed(4).padStart(8,'0');
   at(next)[k]=value;commit(next,false);
  });
 }
 function edit(i){
  const dialog=el('dialog'),form=el('form'),wrap=card.querySelector('.table-wrap');
  const scroll=wrap.scrollTop;
  dialog.append(form);card.append(dialog);
  function populate(){
   const per=root.channelList[zone].length,c=root.channelList[zone][i],start=zone*per+i;
   form.replaceChildren();
   const g=grid(form,(c.rxFreq?'Edit':'Add')+' channel '+pad(i)+' · '+(root.areaName[zone]||'Zone '+(zone+1)));
   const read=channelFields.map(f=>[f[0],control(g,c,f)]);
   const error=el('p','','f8-error');error.role='alert';
   const footer=el('div',undefined,'toolbar f8-footer');
   function save(){
    try{
     const values=Object.fromEntries(read.map(([k,get])=>[k,get()]));
     if(c.rxFreq&&read.every(([k])=>c[k]===values[k]))return true;
     const row=normalizeChannel({...c,...values},c.name);
     const next=structuredClone(root);next.channelList[zone][i]=row;
     commit(next,false);return true;
    }catch(e){error.textContent=e.message;return false;}
   }
   const eligible=root.channelList.flat().flatMap((row,n)=>(
    (empty||row.rxFreq)&&(!query||Math.floor(n/per)===zone&&matches(row,n%per))?[n]:[]));
   const nav=el('div',undefined,'toolbar');
   for(const [text,slot] of [['← Previous',eligible.findLast(n=>n<start)],['Next →',eligible.find(n=>n>start)]]){
    const b=button(text,()=>{
     if(slot===undefined||((c.rxFreq||read.some(([k,get])=>get()!==c[k]))&&!save()))return;
     zone=Math.floor(slot/per);i=slot%per;populate();
    });
    b.disabled=slot===undefined;nav.append(b);
   }
   nav.append(el('small','Previous and Next apply edits to the workspace.'));
   if(c.rxFreq)footer.append(button('Delete',()=>{
    if(!confirm('Clear channel '+pad(i)+' from the workspace?'))return;
    const next=structuredClone(root);next.channelList[zone][i]=emptyChannel();commit(next,false);dialog.close();
   }));
   const apply=el('button','Apply channel','primary');apply.type='submit';
   footer.append(button('Cancel',()=>dialog.close()),apply);
   form.append(error,nav,footer);
   form.onsubmit=e=>{e.preventDefault();if(save()){query='';dialog.close();}};
  }
  dialog.onclose=()=>{
   dialog.remove();update();
   const area=card.querySelector('.table-wrap');
   if(area){
    area.scrollTop=scroll;
    area.querySelector('[data-f8-channel="'+i+'"]')?.scrollIntoView({block:'nearest'});
   }
  };
  populate();dialog.showModal();
 }
 const matches=(c,i)=>[pad(i),c.name,c.rxFreq,c.txFreq].join(' ').toLowerCase().includes(query.toLowerCase().trim());
 const display=(c,key)=>({
  txFreq:c.txFreq||'RX only',name:c.name||'—',txPower:['High','Med','Low'][c.txPower],
  bandwide:c.bandwide?'NFM':'FM',scanAdd:c.scanAdd?'Yes':'No'
 })[key]??c[key];
 function editable(cell,i,column){
  const field=channelFields[column],key=field[0];
  const label='Channel '+pad(i)+' '+field[1];
  const paint=()=>{cell.textContent=display(root.channelList[zone][i],key);};
  paint();cell.tabIndex=0;cell.className='editable-cell';cell.title=label+' · Click to edit';
  cell.onkeydown=e=>{if(e.target===cell&&(e.key==='Enter'||e.key==='F2')){e.preventDefault();cell.click();}};
  cell.onclick=()=>{
   if(cell.querySelector('input,select'))return;
   const current=root.channelList[zone][i];
   cell.replaceChildren();
   const read=control(cell,current,field,null,true);
   const input=cell.querySelector('input,select');input.setAttribute('aria-label',label);
   input.classList.add('inline-control');
   let done=false;
   function finish(cancel,keep=false){
    if(done)return false;
    if(!cancel&&read()!==current[key]){
     try{
      const row=normalizeChannel({...current,[key]:read()},current.name);
      const next=structuredClone(root);next.channelList[zone][i]=row;
      commit(next,false);
     }catch(e){
      message(label+' · '+e.message);
      if(keep){input.setCustomValidity(e.message);input.reportValidity();return false;}
      message(label+' · Edit reverted. '+e.message);
     }
    }
    done=true;paint();return true;
   }
   input.onkeydown=e=>{
    if(!['Enter','Escape','Tab'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const next=cell.parentElement.cells[cell.cellIndex+(e.shiftKey?-1:1)];
    if(!finish(e.key==='Escape',true))return;
    if(e.key==='Tab'&&next?.classList.contains('editable-cell'))next.click();
    else cell.focus({preventScroll:true});
   };
   input.onblur=()=>finish(false);
   if(input.tagName==='SELECT')input.onchange=()=>finish(false,true);
   input.focus({preventScroll:true});input.select?.();
  };
 }
 function relocate(i){
  const dialog=el('dialog'),g=grid(dialog,'Channel '+pad(i)+' · '+root.channelList[zone][i].name);
  const dest=select(root.areaName.map((s,j)=>(j+1)+' · '+s),zone,'Destination zone');
  const slot=el('select');slot.setAttribute('aria-label','Destination channel');
  dest.onchange=()=>{
   const list=root.channelList[+dest.value];slot.replaceChildren();
   list.forEach((c,k)=>{if(!c.rxFreq)slot.add(new Option(pad(k)+' · Empty',k));});
   if(!slot.length)slot.add(new Option('Zone full',''));
  };
  dest.onchange();g.append(dest,slot);
  function place(move){
   if(slot.value===''){alert('Choose a zone with an empty channel.');return;}
   const next=structuredClone(root);
   next.channelList[+dest.value][+slot.value]=structuredClone(root.channelList[zone][i]);
   if(move)next.channelList[zone][i]=emptyChannel();
   zone=+dest.value;query='';commit(next);
  }
  const bar=el('div',undefined,'toolbar f8-footer');
  bar.append(button('Cancel',()=>dialog.close()),button('Copy',()=>place(false)),button('Move',()=>place(true),'primary'));
  dialog.append(bar);card.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
 }
 function renderChannels(){
  const bar=el('div',undefined,'toolbar'),zones=el('div',undefined,'f8-zones'),list=()=>root.channelList[zone];
  root.areaName.forEach((name,i)=>{
   const b=button(name||'Zone '+(i+1),()=>{zone=i;query='';render();},i===zone?'primary':'');
   b.title=name;b.setAttribute('aria-pressed',String(i===zone));b.append(el('small','Z'+(i+1)+' · '+count(root.channelList[i])+'/'+root.channelList[i].length));zones.append(b);
  });
  if(layoutOf(root)>10)requestAnimationFrame(()=>{const b=zones.querySelector('[aria-pressed=true]');if(b)zones.scrollTop=b.offsetTop-zones.offsetTop;});
  const search=el('input');search.type='search';search.value=query;search.placeholder='Find in zone';search.setAttribute('aria-label',search.placeholder);
  const add=()=>{
   const first=root.channelList[zone].findIndex(c=>!c.rxFreq);
   return first<0?message('Zone full · Choose another zone.'):edit(first);
  };
  const check=el('input'),label=el('label');check.type='checkbox';check.checked=empty;label.append(check,' Show empty');
  bar.append(search,label,button('＋ Add channel',add,'primary'),button('Manage zones',()=>show('Zones')),button('Replace channels',()=>channels(true)),button('Verify channels',verify),undoButton());
  const wrap=el('div',undefined,'table-wrap');wrap.style.cssText='overflow:auto;min-height:0;flex:1';
  const table=el('table'),head=table.createTHead().insertRow(),tbody=table.createTBody();
  for(const s of ['CH','Name','RX MHz','TX MHz','RX tone','TX tone','Power','Mode','Scan','Actions'])head.append(el('th',s));
  const hint=el('div',undefined,'f8-empty');
  wrap.append(table,hint);card.append(zones,bar,wrap);
  function rows(){
   tbody.replaceChildren();hint.replaceChildren();
   list().forEach((c,i)=>{
    if(!empty&&!c.rxFreq)return;
    if(!matches(c,i))return;
    const tr=tbody.insertRow();tr.dataset.f8Channel=String(i);tr.insertCell().textContent=pad(i);
    if(c.rxFreq){
     for(let column=0;column<8;column++)editable(tr.insertCell(),i,column);
    }else{const cell=tr.insertCell();cell.colSpan=8;cell.textContent='Empty';}
    const actions=tr.insertCell();actions.append(button(c.rxFreq?'Edit':'Add',()=>edit(i)));
    if(c.rxFreq)actions.append(' ',button('Copy / move',()=>relocate(i)));
   });
   hint.hidden=!!tbody.rows.length;
   if(!hint.hidden)hint.append(el('h3',query?'No matching channels':(root.areaName[zone]||'This zone')+' is empty'),
    el('p','Read by cable, import a file or add a channel.'),button('↓ Read Cable',()=>read.click()),' ',button('↥ Import file',()=>input.click()));
  }
  search.oninput=()=>{query=search.value;rows();};check.onchange=()=>{empty=check.checked;rows();};rows();
 }
 function undoButton(){
  const b=button('Undo',()=>{if(history.length){root=history.pop();dirty=true;update();message('Last change undone.');}});
  b.id='f8Undo';b.disabled=!history.length;return b;
 }
 function show(s){tab=s;render();}
 function render(){
  if(!active)return;
  zone=Math.min(zone,layoutOf(root)-1);
  $('brandTitle').textContent='BTECH BF-F8HP Pro';
  document.documentElement.dataset.screen=tab==='Channels'?'channels':'other';
  $('tabs').replaceChildren(...tabs.map(s=>{
   const b=button(s,()=>show(s));if(tab===s){b.classList.add('active');b.setAttribute('aria-current','page');}return b;
  }));
  $('pageTitle').textContent=tab;
  $('pageDescription').textContent=tab==='Channels'?count(root.channelList.flat())+' / 1,000 channels · '+layoutOf(root)+' zones':'BF-F8HP Pro · 5RTECH';
  card=el('section',undefined,'card f8-panel'+(tab==='Channels'?' channel-card':''));
  $('content').replaceChildren(card);
  if(tab==='Channels'){renderChannels();return;}
  if(tab==='Tools & Info'){diagnostics();return;}
  if(tab==='Radio & help'){
   for(const [title,hint] of [
    ['Read and program','Power on normally. Close the desktop CPS and use Read Cable in Chrome or Edge. Select the programming cable. Keep the original read backup before editing.'],
    ['Edit a configuration','Changes stay in this workspace until you write by cable. Settings apply when you leave a field. Classic V0.54.15–V0.54.45 fits up to 16 characters (16 encoded bytes) within 156 pixels. Wide letters use more space. Zone names hold 12 bytes. Install V0.54.15–V0.54.45 before writing channel names. Leave TX blank for receive only.'],
    ['Files','Import a 5RTECH stock CPS 1.2.5.131 DAT or a BF-F8HP Pro Ham-Rx backup IMG. UV-32 CHIRP IMG and CPS DAT open a channel preview. Replace keeps the UV-32 slots and occupied zone names. Save DAT for the complete configuration. Expanded DATs include Ham-Rx layout data and require the Classic programmer. BF-F8HP Pro CSV retains channel settings, occupied zone names and slot numbers. After restarting, use Read Cable in this tab to compare with your last write. Verify channels compares with the current workspace. Import your saved DAT to compare after reopening the page.'],
    ['Write and verify','Write Cable starts when you select the port. Keep the cable attached through verification. A recovery copy of the original data downloads after the session. A new or imported configuration replaces channels and settings, including empty slots.'],
    ['Firmware + fonts','Power on while holding 8 to identify your radio. Select NRF or NRFB in Firmware Update. NRF V0.54.45 fixes Sky View navigation. Install the paired tools for faster scrolling under Connectivity. NRFB V0.54.43 is available for hardware testing on UAT only. Save the optional diagnostic after installing. Ordinary cable programming uses normal power-on mode.']
   ])card.append(el('h3',title),el('p',hint));
   return;
  }
  const bar=el('div',undefined,'toolbar');
  bar.append(el('span','Changes apply when you leave a field.','muted'),undoButton());card.append(bar);
  if(tab==='Zones'){
   const label=el('label','Zone layout ');
   const pick=select(Object.fromEntries(layouts.map(n=>[n,n+' zones × '+perZone(n)+' channels'])),layoutOf(root),'Zone layout');
   pick.id='f8Layout';
   pick.onchange=()=>{
    const next=Number(pick.value);
    const [z]=logical(physical(zone,0,layoutOf(root)),next);
    zone=z;query='';commit(changeLayout(root,next));
    message('Now using '+next+' zones. Channel storage stays in place. Save a DAT or write to Classic V0.54.41–V0.54.45.');
   };
   label.append(pick);bar.prepend(label);
   card.append(el('p','All layouts keep 1,000 slots. Splitting a zone puts channels 51–100 in zones 11–20. With 40 zones, channels 26–50 and 76–100 go to zones 21–30 and 31–40. Hidden names and links return when you expand again.','muted'));
  }
  if(settings[tab])fields(grid(card),['funCfgs'],settings[tab]);
  if(tab==='Radio'){
   const detail=el('details');detail.append(el('summary','DAT only · stored in files, outside the 5RTECH cable settings'));
   fields(grid(detail),['funCfgs'],datExtras);card.append(detail);
  }
  if(tab==='Zones'){
   const g=grid(card,'Zone names and linked scan');
   root.areaName.forEach((name,i)=>{
    fields(g,['areaName'],[[i,'Zone '+(i+1)+' · '+count(root.channelList[i])+' channels',12]]);
    fields(g,['linkZone'],[[i,'Zone '+(i+1)+' scan',['Independent','Linked']]]);
   });
  }
  if(tab==='VFO A / B'){
   for(const side of 'AB')fields(grid(card,'VFO '+side),['vfos'],vfoFields(side));
   fields(grid(card,'Scan & signaling'),['vfos'],scanFields);
  }
  if(tab==='DTMF'){
   fields(grid(card,'Signaling'),['dtmfs'],dtmfFields);
   const g=grid(card,'Contacts · 0–9, A–D, * and #');
   root.dtmfs.group.forEach((_,i)=>{
    fields(g,['dtmfs','groupName'],[[i,'Contact '+(i+1),10]]);
    fields(g,['dtmfs','group'],[[i,'Code '+(i+1),5]]);
   });
  }
 }
 return {
  select(selected){
   const image=$('brandRadioImage');
   if(active&&!selected){image.parentElement.classList.remove('uv32-brand-image');image.src='assets/mini5-blue.png';image.alt='';}
   active=selected;if(!active)return;
   image.parentElement.classList.add('uv32-brand-image');
   image.alt='BF-F8HP Pro';
   image.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 54"><path fill="#253243" d="M4 0h3v13h8V9h6v4h2v40H2V13h2z"/><path fill="#71849b" d="M5 17h15v6H5zM5 39h15v11H5z"/><path fill="#083657" d="M4 25h17v12H4z"/><path stroke="#7de7fe" stroke-width="2" d="M6 29h13M6 33h9"/><path stroke="#192430" d="M10 39v11m5-11v11M5 43h15M5 47h15"/></svg>');
   show('Channels');message('BF-F8HP Pro · Read by USB cable or open a CPS file.');
  },
  connect:()=>read.click(),help:()=>show('Radio & help'),
  sync(selected,busy){
   for(const b of controls){b.hidden=!selected;b.disabled=busy;}
   if(!selected)return;
   saveOriginal.disabled=busy||!original;
   $('sourceTag').textContent=source+(dirty?' · Edited':'');
   $('linkDot').hidden=true;
   if($('f8Undo'))$('f8Undo').disabled=busy||!history.length;
  }
 };
}

