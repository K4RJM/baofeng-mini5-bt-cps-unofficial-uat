// SPDX-License-Identifier: GPL-3.0-or-later
import {manifest,validateFirmware,flashFirmware} from './uv32-uat-loader.mjs';

const instructions={
 validating:'Checking firmware…',
 opening:'Opening the USB cable…',
 'looking-for-loader':'Looking for the UV-32. Keep the cable connected.',
 'waiting-for-power-cycle':'Turn the UV-32 off, wait two seconds, then turn it on normally. Leave the cable connected.',
 'initializing-loader':'Preparing the radio…',
 flashing:'Writing firmware. Keep the radio on and the cable connected.',
 restarting:'Restarting the radio…',
 'checking-application':'Waiting for Classic to start. Allow up to two minutes.',
 complete:'Startup confirmed. Closing the port…',
 failed:'Waiting for the port to close…',
 stopped:'Stopping…'
};

export function mountClassic(anchor,backup,onChange){
 const button=document.createElement('button');
 button.id='uv32UatFirmware';
 button.type='button';
 button.textContent='Classic '+manifest.version;
 button.setAttribute('aria-label','Firmware · '+button.textContent);
 button.hidden=true;
 anchor.after(button);
 const style=document.createElement('style');
 style.textContent=`
  #uv32UatFirmware:enabled {
    background:#07663f;color:#fff;border-color:#075839;font-weight:650;
  }
  #uv32UatFirmware:enabled:hover {background:#045233}
  @media (prefers-reduced-motion:no-preference) and (forced-colors:none) {
    @keyframes classicReady {
      0%,100% {box-shadow:0 0 0 0 transparent}
      45% {background:#07834c;box-shadow:0 0 0 3px #25d98466}
    }
    #uv32UatFirmware.pulse:enabled:not(:hover):not(:focus-visible) {
      animation:classicReady 1.85s ease-in-out 2;
    }
  }
 `;
 document.head.append(style);
 // On small screens the control can be below the fold until the user scrolls.
 if('IntersectionObserver' in window && matchMedia('(prefers-reduced-motion:no-preference)').matches){
  const observer=new IntersectionObserver(entries=>{
   if(!entries.some(entry=>entry.intersectionRatio>=0.65))return;
   observer.disconnect();
   button.classList.add('pulse');
   setTimeout(()=>button.classList.remove('pulse'),3800);
  },{threshold:0.65});
  observer.observe(button);
 }
 button.onclick=()=>{
  if(button.hidden||button.disabled||document.getElementById('uv32UatDialog'))return;
  const dialog=document.createElement('dialog');
  dialog.id='uv32UatDialog';
  dialog.setAttribute('aria-labelledby','classicTitle');
  dialog.innerHTML=`
    <style>
    #uv32UatDialog{margin:auto;width:min(32rem,88vw);max-height:88vh;overflow:auto;padding:1.35rem;border:1px solid #8096ad88;border-radius:14px;color:CanvasText;background:Canvas;line-height:1.45;box-sizing:border-box}
    #uv32UatDialog::backdrop{background:#081523a8}
    #uv32UatDialog h2{margin:0 0 .7rem;font-size:1.35rem}
    #uv32UatDialog p{margin:.8rem 0}
    #uv32UatDialog .risk{padding:.75rem;background:#f59e0b18;border-left:3px solid #df900c}
    #uv32UatDialog label{display:flex;align-items:start;gap:.6rem;font-size:inherit;color:inherit}
    #uv32UatDialog input{width:1.1rem;height:1.1rem;flex:none;margin-top:.15rem}
    #uv32UatDialog .actions{display:flex;flex-wrap:wrap;gap:.6rem;justify-content:end}
    #uv32UatDialog [hidden]{display:none}
    #uv32UatDialog progress{width:100%}
    #uv32UatDialog [data-install]{background:#1362c8;color:white}
    #uv32UatDialog [role=status]{font-weight:600;overflow-wrap:anywhere}
    </style>
    <h2 id="classicTitle">UV-32 · Classic ${manifest.version} UAT</h2>
    <p>Check Dual Watch on two quiet channels. Both meters should stay empty. A steady signal should show bars and an approximate dBm reading, even when a tone keeps the speaker muted. This update changes only the S-meter display.</p>
    <p class="risk"><strong>Test firmware for the Baofeng UV-32 only.</strong> This replaces the current firmware, including stock or WaveX. There is no supported return to true stock. A channel backup cannot restore factory firmware.</p>
    <p>Save your channels and edits first. Close other cable apps, exit APRS and plug in a programming cable. Use a charged battery.</p>
    <button type="button" data-backup>Save original read backup</button>
    <p><label><input type="checkbox">I have a UV-32 and understand that installing Classic replaces its firmware.</label></p>
    <progress hidden aria-label="Firmware blocks"></progress>
    <p role="status">Checking Classic…</p>
    <div class="actions">
      <button type="button" data-report hidden>Save report</button>
      <button type="button" data-close>Cancel</button>
      <button type="button" data-install disabled>Install by USB</button>
    </div>`;
  const get=s=>dialog.querySelector(s);
  const accept=get('input'),install=get('[data-install]'),close=get('[data-close]');
  const progress=get('progress'),status=get('[role=status]'),save=get('[data-report]'),copy=get('[data-backup]');
  let image,controller,report;
  const warn=e=>{e.preventDefault();e.returnValue='';};
  const sync=()=>{install.disabled=!image||!accept.checked||!!controller||button.disabled||button.hidden;};
  const update=r=>{
   progress.hidden=false;
   progress.max=manifest.pages;
   progress.value=r.blocksAcknowledged;
   status.textContent=instructions[r.phase]+(r.phase==='flashing'?' '+r.blocksAcknowledged+' / '+manifest.pages:'');
   // Interrupting an in-flight write may leave the radio in the loader.
   close.disabled=r.attemptedBlock!==null||controller.signal.aborted;
  };
  copy.hidden=backup.disabled;
  copy.onclick=()=>backup.click();
  accept.onchange=sync;
  const dismiss=()=>{dialog.close();dialog.remove();};
  dialog.oncancel=e=>{e.preventDefault();if(!controller)dismiss();};
  close.onclick=()=>{
   if(controller){controller.abort();close.disabled=true;status.textContent='Stopping before writing…';}
   else dismiss();
  };
  save.onclick=()=>{
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
   a.download='Classic-'+manifest.version+'-USB-report.json';a.click();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  install.onclick=async()=>{
   sync();if(install.disabled)return;
   controller=new AbortController();
   accept.disabled=install.disabled=copy.disabled=close.disabled=true;
   status.textContent='Choose the UV-32 cable.';
   window.addEventListener('beforeunload',warn);
   try{
    const port=await navigator.serial.requestPort();
    if(button.disabled||button.hidden)throw Error('The programmer is busy or the selected radio changed.');
    close.textContent='Stop';
    report=await flashFirmware(port,image,manifest,{signal:controller.signal,onUpdate:update});
    save.hidden=false;
    const changed=report.attemptedBlock!==null;
    if(report.completed){
     status.textContent='Classic '+manifest.version+' started on the radio. Read it again before editing channels.';
    }else{
     status.textContent=(report.error?.message||'Startup unconfirmed.')+
      (changed?' The radio may need recovery. Save the report and check the display.':' No firmware blocks written.');
    }
    if(!report.cleanup.complete)status.textContent+=' Cable release unconfirmed. Close this tab before connecting again.';
    if(changed)onChange();
   }catch(e){
    status.textContent=e.name==='NotFoundError'?'Cable selection canceled. No firmware written.':e.message;
   }finally{
    window.removeEventListener('beforeunload',warn);
    controller=null;
    close.textContent='Close';close.disabled=false;
    if(report)install.hidden=true;
    else{accept.disabled=copy.disabled=false;sync();}
   }
  };
  document.body.append(dialog);dialog.showModal();
  if(!navigator.serial||!window.isSecureContext){
   status.textContent='Open the HTTPS programmer in desktop Chrome or Edge for USB installation.';
   return;
  }
  (async()=>{
   const response=await fetch(new URL(manifest.binary,import.meta.url),{cache:'no-store'});
   if(!response.ok)throw Error('Firmware unavailable. Reload the programmer and try again.');
   const bytes=new Uint8Array(await response.arrayBuffer());
   await validateFirmware(bytes,manifest);
   image=bytes;
   status.textContent='Firmware checksum verified. Ready for USB.';
   sync();
  })().catch(e=>{status.textContent='Installation blocked. '+e.message;});
 };
 return button;
}
