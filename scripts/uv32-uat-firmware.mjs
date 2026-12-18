import {decodeDisplay,hasPowerDisplay} from './uv32-pictures.mjs';
import {keyCapable,decodeKeys,classicVersion} from './uv32-keys.mjs';
import {limitsKey,rangeCapable,decode as decodeRanges,exchange as rangeExchange} from './uv32-ranges.mjs';
// SPDX-License-Identifier: GPL-3.0-or-later
import {BAUD,manifest,validateFirmware,flashFirmware} from './uv32-uat-loader.mjs';
import {readUv32SerialImage} from './uat-uv32-serial.mjs';

const instructions={
 validating:'Checking firmware…',
 opening:'Opening the USB cable…',
 'looking-for-loader':'Looking for the UV-32. Keep the cable connected.',
 'waiting-for-power-cycle':'Turn the UV-32 off, wait two seconds, then turn it on normally. Leave the cable connected.',
 'initializing-loader':'Preparing the radio…',
 flashing:'Writing firmware. Keep the radio on and the cable connected.',
 restarting:'Restarting the radio…',
 'checking-application':'Waiting for Classic to start. Allow up to two minutes.',
 fonts:'Installing display and menu data. Keep USB connected.',
 artwork:'Checking startup artwork. Keep the cable connected.',
 complete:'Startup confirmed. Closing the port…',
 failed:'Waiting for the port to close…',
 stopped:'Stopping…'
};

// No persistent version cache. A different UV-32 can use the very same cable.
const versionPattern=/^\d{1,5}\.\d{1,5}\.\d{1,5}$/;

export function classicStatus(installed,offered=manifest.version){
 if(typeof installed!=='string'||typeof offered!=='string'||!versionPattern.test(installed)||!versionPattern.test(offered))return 'unknown';
 const a=installed.split('.').map(Number),b=offered.split('.').map(Number);
 for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]<b[i]?'available':'newer';
 return 'current';
}

// The cable is already open at the Classic baud rate. Keep this separate from
// the loader and leave the streams usable for the normal CPS handshake.
export async function readClassicVersion(port,timeoutMs=550){
 const reader=port.readable.getReader();
 let writer,timer;
 try{
  writer=port.writable.getWriter();
  await writer.write(new TextEncoder().encode('?CLASSIC\n'));
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve({done:true}),timeoutMs);});
  const decode=new TextDecoder('utf-8',{fatal:false});
  let data='';
  while(data.length<512){
   const {value,done}=await Promise.race([reader.read(),timeout]);
   if(done)break;
   data+=decode.decode(value);
   const reply=data.match(/(?:^|\n)#CLASSIC READY ([0-9.]+)\r?\n/);
   if(reply&&versionPattern.test(reply[1]))return reply[1];
   if(data.includes('#CLASSIC ERROR '))break;
  }
  return null;
 }finally{
  clearTimeout(timer);
  // releaseLock detaches any outstanding read without cancelling the stream.
  reader.releaseLock();
  writer?.releaseLock();
 }
}

// Treat the version probe during Read Cable as provisional. A canceled, failed
// or superseded transfer must never make an update appear in the sidebar.
export function createClassicReader(showVersion){
 let generation=0;
 function reset(){
  generation++;
  showVersion(null);
 }
 async function inspect(port){
  reset();
  const id=generation,found=await readClassicVersion(port);
  if(id!==generation)return null;
  showVersion(found);
  return found;
 }
 async function readImage(port,options={}){
  reset();
  const id=generation;
  let version=null,ranges=null,keys=null,powerDisplay=null;
  const report=await readUv32SerialImage(port,{...options,beforeIdentify:async p=>{
   version=await readClassicVersion(p);
   if(rangeCapable(version))await rangeExchange(p,async ask=>{
    ranges=decodeRanges(await ask('?HR3'));
    if(keyCapable(version)){
     const reply=await ask('?HR2');
     try{keys=decodeKeys(reply);}catch{keys=null;}
     if(hasPowerDisplay(version)){
      const display=await ask('?HR4');
      try{powerDisplay=decodeDisplay(display);}catch{powerDisplay=null;}
     }
    }
   });
  }});
  if(id===generation&&!options.signal?.aborted&&report.completed&&report.completedBlocks===report.totalBlocks){
   report[classicVersion]=version;
   if(ranges)report[limitsKey]={version,port,data:ranges,keys,powerDisplay,savedChannels:report.preview.channels};
   showVersion(version);
  }
  return report;
 }
 return {inspect,readImage,reset};
}

export function mountClassic(anchor,backup,onChange){
 const button=document.createElement('button');
 button.id='uv32UatFirmware';
 button.type='button';
 button.hidden=true;
 const label=document.createElement('span'),version=document.createElement('span');
 button.append(label,version);
 anchor.after(button);
 let installed=null;
 function render(){
  label.textContent='GPS-LAB';version.textContent='02e / Repair';
  button.dataset.state='unknown';
  button.title='GPS-LAB firmware and repair';
  button.setAttribute('aria-label',button.title);
 }
 function showVersion(value){
  installed=classicStatus(value)==='unknown'?null:value;
  render();
 }
 const {inspect,readImage,reset}=createClassicReader(showVersion);
 window.addEventListener('pagehide',reset);
 navigator.serial?.addEventListener?.('disconnect',reset);
 render();
 const style=document.createElement('style');
 style.textContent=`
  .hamrx-sidebar #uv32UatFirmware:not([hidden]){
    display:inline-flex;gap:.35rem;flex-wrap:wrap;align-items:baseline;justify-content:flex-start;
    padding:2px 6px;margin:0 0 1px 2px;max-width:calc(100% - 2px);border-radius:6px;
    text-align:left;color:var(--text);background:transparent;border-color:transparent;
  }
  #uv32UatFirmware span:last-child{font-variant-numeric:tabular-nums;font-size:12px;white-space:nowrap}
  #uv32UatFirmware:not([data-state=available]) span:last-child{color:var(--muted)}
  #uv32UatFirmware span:empty{display:none}
  .hamrx-sidebar #uv32UatFirmware:enabled:hover{border-color:var(--border);color:var(--blue)}
  .hamrx-sidebar #uv32UatFirmware[data-state=available]:enabled{
    color:#001907;background:#32ff71;border-color:#008838;font-weight:700;
    box-shadow:0 0 6px #00ed5d99;
  }
  /* Fade the color only. Keep the size and text steady even at peak brightness. */
  @keyframes classicUpdate{
    0%,100%{background-color:#00a442}
    45%,55%{background-color:#42ff7b}
  }
  @media (forced-colors:none){
    .hamrx-sidebar #uv32UatFirmware[data-state=available]:enabled{
      animation:classicUpdate 1.6s ease-in-out infinite;
    }
  }
  @media (prefers-reduced-motion:reduce) and (forced-colors:none){
    .hamrx-sidebar #uv32UatFirmware[data-state=available]:enabled{
      animation-duration:3s;box-shadow:none;
    }
  }
 `;
 document.head.append(style);
 button.onclick=()=>{
  if(button.hidden||button.disabled||document.getElementById('uv32UatDialog'))return;
  const panel=document.createElement('dialog');
  panel.id='uv32UatDialog';
  panel.setAttribute('aria-label','GPS-LAB firmware and repair');
  panel.style.cssText='width:min(920px,96vw);max-width:96vw;padding:8px;border:0;background:#102236;color:white';
  panel.innerHTML='<button type="button">Close</button> <a style="color:#9de5ff" href="assets/GPS-LAB-02e-Source.zip" download>Lab source</a><span role="status"> Checking GPS-LAB…</span><iframe title="GPS-LAB firmware" allow="serial" style="width:100%;height:80dvh;border:0;display:block;margin-top:6px"></iframe>';
  const frame=panel.querySelector('iframe'),note=panel.querySelector('span');
  const exit=()=>{
   if(frame.contentWindow?.HamRxGPSLab?.getState().busy)return;
   panel.close();panel.remove();button.focus();
  };
  panel.querySelector('button').onclick=exit;
  panel.oncancel=e=>{e.preventDefault();exit();};
  document.body.append(panel);panel.showModal();
  return (async()=>{
   try{
    const response=await fetch(new URL('assets/uv32-gps-02e.txt?v=repair1',import.meta.url),{cache:'no-store'});
    if(!response.ok)throw Error('GPS-LAB unavailable. Reload UAT.');
    const data=await response.arrayBuffer();
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('');
    if(hash!=='a7c1d74bbd02db2343b567f663867f6b90b73435f2fffce7dc3b5cf881b4c8a7')throw Error('GPS-LAB checksum mismatch. Reload UAT.');
    if(!panel.open)return;
    frame.srcdoc=new TextDecoder().decode(data);note.textContent='';
   }catch(error){note.textContent=error.message;}
  })();
 };
 return {button,readImage,reset};
}
