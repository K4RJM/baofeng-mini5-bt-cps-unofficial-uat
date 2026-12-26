// SPDX-License-Identifier: GPL-3.0-or-later
// Pass only validated KDH evidence. No workspace, port details, radio dumps or error strings.
export function diagnostic(variant,payloadHex,transfer=null){
 if(!['NRF','NRFB'].includes(variant))throw Error('Choose the version shown by the radio.');
 if(typeof payloadHex!=='string'||!/^(?:[0-9a-f]{2}){0,64}$/.test(payloadHex))throw Error('Invalid loader reply.');
 const report={
  format:'ham-rx-bff8hppro-1',radio:'BF-F8HP Pro',selectedVariant:variant,
  source:transfer?'uat-firmware-update':'handshake-only',timeUTC:new Date().toISOString(),
  handshake:{ack:true,payloadHex},firmware:null
 };
 if(transfer){
  const {build,flash,mode,verified}=transfer;
  if(!flash?.finalAck||flash.payloadHex!==payloadHex||!['firmware','full'].includes(mode))throw Error('No completed firmware transfer.');
  report.firmware={
   version:build.version,sha256:build.firmware,blocksAcknowledged:flash.blocksAcknowledged,
   finalAck:true,fonts:mode==='firmware'?'untouched':verified?'verified':'not verified',
   versionReadBack:mode==='full'&&verified?build.version:null
  };
 }
 return report;
}
export function reportPanel(report){
 const panel=document.createElement('div');
 const node=(tag,text)=>{
  const n=document.createElement(tag);
  if(text)n.textContent=text;
  return n;
 };
 const flashed=report.firmware!==null;
 const summary=flashed?'Loader acknowledged V'+report.firmware.version+' · '+report.firmware.blocksAcknowledged+' blocks'
  :'Bootloader responded · No firmware transferred';
 panel.append(node('h3',report.selectedVariant+' · '+summary));
 const label=node('label'),confirmed=node('input');
 label.style.cssText='display:flex;align-items:center;gap:8px';
 confirmed.style.cssText='width:auto;flex:none;margin:0';
 confirmed.type='checkbox';
 confirmed.checked=report.ownerConfirmedRestart===true;
 label.append(confirmed,flashed?' I restarted the radio and confirmed this version in Radio Info.':
  ' I previously updated this radio and confirmed that it started normally.');
 panel.append(label);
 const details=node('details'),preview=node('pre');
 preview.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 monospace;max-height:18em;overflow:auto';
 details.append(node('summary','Preview diagnostic report'),preview);
 const save=node('button','Save diagnostic report (.json)');
 save.type='button';
 save.style.marginTop='10px';
 const update=()=>{
  report.ownerConfirmedRestart=confirmed.checked?true:null;
  preview.textContent=JSON.stringify(report,null,2);
 };
 confirmed.onchange=update;update();
 save.onclick=()=>{
  const link=node('a');
  link.href=URL.createObjectURL(new Blob([preview.textContent+'\n'],{type:'application/json'}));
  link.download='BF-F8HP-Pro-'+report.selectedVariant+'-'+report.source+'-'+report.timeUTC.replace(/[:.]/g,'-')+'.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 };
 panel.append(node('p','Optional · Review the loader reply before sharing. It may include a device identifier. No channel data is included. Nothing is uploaded automatically.'),details,save);
 return panel;
}
