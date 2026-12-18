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
  const state=classicStatus(installed);
  const text={unknown:'Check version',available:'Update to',current:'Current',newer:'Newer installed'}[state];
  const display=state==='newer'?installed:manifest.version;
  label.textContent=text;
  version.textContent=state==='unknown'?'':display;
  button.dataset.state=state;
  button.setAttribute('aria-label','Firmware Update · '+text+(state==='unknown'?'':' · Classic '+display));
  button.title=state==='unknown'?'Use Read Cable or check the installed version by USB.':
   'Last checked on USB: Classic '+installed+'. UAT offers Classic '+manifest.version+'.';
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
    <p data-version aria-live="polite"></p>
    <details data-lab><summary style="cursor:pointer;font-weight:600">GPS-LAB 02e · experimental</summary>
     <p>For UV-32 radios already running GPS-LAB 02d only. The normal Classic update below does not install the lab.</p>
     <button type="button" data-lab-open>Open GPS-LAB 02e</button>
     <a href="assets/GPS-LAB-02e-Source.zip" download>Lab source</a>
     <span data-lab-status aria-live="polite"></span>
    </details>
    <button type="button" data-check>Check version by USB</button>
    <p><strong>Classic ${manifest.version} · UAT only</strong> · <a href="assets/Ham-Rx_Classic_${manifest.version}_Source.zip" download>Firmware source</a></p>
    <p>${manifest.version==='1.1.96'
      ? 'UAT · Test FM squelch tails across different repeaters at the same volume and squelch as 1.1.95. Experimental receive-only bands enabled.'
      : '<strong>Rollback selected.</strong> <a href="?radio=uv32">Switch to 1.1.96</a>'}</p>
    <p>Previous versions &nbsp; <a href="?radio=uv32&amp;classic=1.1.95">1.1.95</a> · <a href="?radio=uv32&amp;classic=1.1.94">1.1.94</a> · <a href="?radio=uv32&amp;classic=1.1.93">1.1.93</a> · <a href="?radio=uv32&amp;classic=1.1.92">1.1.92</a> · <a href="?radio=uv32&amp;classic=1.1.91">1.1.91</a> · <a href="?radio=uv32&amp;classic=1.1.90">1.1.90</a> · <a href="?radio=uv32&amp;classic=1.1.89">1.1.89</a> · <a href="?radio=uv32&amp;classic=1.1.88">1.1.88</a> · <a href="?radio=uv32&amp;classic=1.1.87">1.1.87</a> · <a href="?radio=uv32&amp;classic=1.1.86">1.1.86</a> · <a href="?radio=uv32&amp;classic=1.1.85">1.1.85</a> · <a href="?radio=uv32&amp;classic=1.1.84">1.1.84</a> · <a href="?radio=uv32&amp;classic=1.1.83">1.1.83</a> · <a href="?radio=uv32&amp;classic=1.1.82">1.1.82</a> · <a href="?radio=uv32&amp;classic=1.1.81">1.1.81</a> · <a href="?radio=uv32&amp;classic=1.1.80">1.1.80</a> · <a href="?radio=uv32&amp;classic=1.1.78">1.1.78</a> · <a href="?radio=uv32&amp;classic=1.1.77">1.1.77</a> · <a href="?radio=uv32&amp;classic=1.1.76">1.1.76</a> · <a href="?radio=uv32&amp;classic=1.1.75">1.1.75</a> · <a href="?radio=uv32&amp;classic=1.1.74">1.1.74</a> · <a href="?radio=uv32&amp;classic=1.1.73">1.1.73</a>. Save edits before switching, then reopen Firmware Update.</p>
    <p>Back up your radio before installing. Only use this test with the mapped UV-32. Keep the cable connected through all ${['1.1.88','1.1.89','1.1.90','1.1.91','1.1.92','1.1.93','1.1.94','1.1.95','1.1.96'].includes(manifest.version)?38:['1.1.82','1.1.83','1.1.84','1.1.85','1.1.86','1.1.87'].includes(manifest.version)?36:['1.1.80','1.1.81'].includes(manifest.version)?35:['1.1.75','1.1.76','1.1.77','1.1.78'].includes(manifest.version)?33:30} display blocks. APRS and USB KISS remain available. Receiver diagnostics stay off.</p>
    <p><strong>AM Narrow (AMN) is available for comparison.</strong> Select Radio Settings → Receive → RX Mode → AM Narrow on the side you want to hear. Compare with AM at the same volume. This narrows the receive filter and keeps the same speaker gain. If voices sound less clear, switch back to Auto. Saved channels are unchanged.</p>
    <p><strong>Upper sideband (USB) reception is experimental.</strong> Choose Receive → RX Mode → USB on the selected A/B side. In VFO mode, tune in 100 Hz steps with the knob or arrows. The radio keeps your scan step and saved channel bandwidth. Choose Auto or restart to return to normal tuning.</p>
    <p>Auto uses AM from 108 to below 137 MHz and from 225 to below 400 MHz. Both AM and USB are receive only. USB here means upper sideband, separate from the programming cable.</p>
    <p>After startup, the updater checks the logo and installs it only in an empty external sector on a recognized chip. Keep the cable connected until completion. The logo appears at the next power-up.</p>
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
  const check=get('[data-check]'),info=get('[data-version]');
  let image,controller,report,checking=false;
  function describe(){
   const state=classicStatus(installed);
   if(state==='unknown'){
    info.textContent='Installed version unknown. Check by USB with Classic running, or use Read Cable. Checking does not install anything.';
    return;
   }
   const note={current:'Current.',available:'Update available to '+manifest.version+'.',newer:'Newer than this UAT build. Installing it would downgrade Classic.'};
   info.textContent='Last USB check · Classic '+installed+' · '+note[state];
  }
  describe();
  const warn=e=>{e.preventDefault();e.returnValue='';};
  const lab=get('[data-lab-open]');
  lab.onclick=async()=>{
   if(checking||controller||report||button.hidden||button.disabled||lab.disabled)return;
   lab.disabled=true;
   const note=get('[data-lab-status]');
   note.textContent='Checking GPS-LAB 02e…';
   try{
    const response=await fetch(new URL('assets/uv32-gps-02e.txt',import.meta.url),{cache:'no-cache'});
    if(!response.ok)throw Error('Lab package unavailable.');
    const data=await response.arrayBuffer();
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('');
    if(hash!=='287caad8e5c894a14767948195aa3bc1c310a96be2e274d4c382505b906c4383')throw Error('Lab checksum mismatch. Reload UAT.');
    if(!dialog.open||controller||checking||report||button.hidden||button.disabled)return;
    const panel=document.createElement('dialog');
    panel.setAttribute('aria-label','GPS-LAB 02e');
    panel.style.cssText='width:min(920px,96vw);max-width:96vw;padding:6px;border:0;background:#102236;color:white';
    panel.innerHTML='<button type="button">Back to firmware</button><iframe title="GPS-LAB 02e" allow="serial" style="width:100%;height:80dvh;border:0;display:block;margin-top:6px"></iframe>';
    const frame=panel.querySelector('iframe');
    const exit=()=>{
     const state=frame.contentWindow?.HamRxGPSLab;
     if(state?.getState().busy)return;
     panel.close();panel.remove();lab.focus();
    };
    panel.querySelector('button').onclick=exit;
    panel.oncancel=e=>{e.preventDefault();exit();};
    document.body.append(panel);
    frame.srcdoc=new TextDecoder().decode(data);
    panel.showModal();note.textContent='';
   }catch(error){note.textContent=error.message;}
   finally{lab.disabled=false;}
  };
  const sync=()=>{
   lab.disabled=checking||!!controller||!!report||button.hidden||button.disabled;
   check.disabled=checking||!!controller||!!report||button.disabled||button.hidden||!navigator.serial||!window.isSecureContext;
   install.disabled=checking||!!report||!image||!accept.checked||!!controller||button.disabled||button.hidden;
  };
  sync();
  check.onclick=async()=>{
   sync();if(check.disabled)return;
   reset();checking=true;accept.checked=false;sync();close.disabled=true;accept.disabled=copy.disabled=true;
   info.textContent='Choose the UV-32 cable to check Classic.';
   let port,opened=false;
   try{
    port=await navigator.serial.requestPort();
    if(button.hidden||button.disabled)throw Error('The programmer is busy or the selected radio changed.');
    await port.open({baudRate:BAUD});
    opened=true;
    info.textContent='Checking the installed version…';
    if(await inspect(port))describe();
    else info.textContent='No Classic version received. Leave APRS and check the USB cable. The installed version is unknown.';
   }catch(e){
    describe();
    if(e.name!=='NotFoundError')info.textContent='Version check failed. '+e.message;
   }finally{
    if(opened)try{await port.close();}catch{info.textContent+=' Close this tab before using the cable again.';}
    checking=false;close.disabled=accept.disabled=copy.disabled=false;sync();
   }
  };
  const update=r=>{
   progress.hidden=false;
   if(r.phase==='fonts'){
    progress.max=r.fontTotal;progress.value=r.fontBlocks;
    status.textContent=r.menuVerified?'Checking the compact Baofeng splash. Keep USB connected.':instructions.fonts+' '+r.fontBlocks+' / '+r.fontTotal;close.disabled=true;return;
   }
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
  dialog.oncancel=e=>{e.preventDefault();if(!controller&&!checking)dismiss();};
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
   check.disabled=accept.disabled=install.disabled=copy.disabled=close.disabled=true;
   status.textContent='Choose the UV-32 cable.';
   window.addEventListener('beforeunload',warn);
   try{
    const port=await navigator.serial.requestPort();
    if(button.disabled||button.hidden)throw Error('The programmer is busy or the selected radio changed.');
    reset();close.textContent='Stop';
    report=await flashFirmware(port,image,manifest,{signal:controller.signal,onUpdate:update});
    save.hidden=false;
    const changed=report.attemptedBlock!==null;
    if(report.completed||changed){
     showVersion(report.completed&&report.applicationReady?manifest.version:null);
     describe();
    }
    if(report.completed){
     status.textContent=(report.menuVerified?'Classic '+manifest.version+' started. Display and menu data verified.':report.fonts==='verified'?'Classic '+manifest.version+' and display artwork verified.':'Firmware started but display artwork is unconfirmed. Save the report. Text may appear small and icons may be missing.')+
      (report.menuVerified?(report.compactSplash==='present'||report.compactSplash==='verified'?' Compact Baofeng splash verified.':' Compact splash unconfirmed. Original picture retained.'):'')+
      (report.artwork==='verified'?' Startup logo verified for next boot.':report.artwork==='present'?' Startup logo already installed.':' Startup logo unconfirmed. Text startup is available.');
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
   const response=await fetch(new URL(manifest.binary+'?v='+manifest.sha256,import.meta.url),{cache:'no-store'});
   if(!response.ok)throw Error('Firmware unavailable. Reload the programmer and try again.');
   const bytes=new Uint8Array(await response.arrayBuffer());
   await validateFirmware(bytes,manifest);
   image=bytes;
   status.textContent='Firmware checksum verified. Ready for USB.';
   sync();
  })().catch(e=>{status.textContent='Installation blocked. '+e.message;});
 };
 return {button,readImage,reset};
}
