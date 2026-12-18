// SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mountClassic} from '../scripts/uv32-uat-firmware.mjs';
import {webcrypto} from 'node:crypto';

test('GPS-LAB in the UAT firmware dialog is opt-in, hash checked and protected during USB writes',async()=>{
 const elements=[];
 function element(){
  const parts=new Map();
  return {dataset:{},style:{},append(){},after(){},setAttribute(){},focus(){},remove(){},
   showModal(){this.open=true;},close(){this.open=false;},
   querySelector(s){if(!parts.has(s))parts.set(s,element());return parts.get(s);}};
 }
 globalThis.document={head:element(),body:{append(el){elements.push(el);}},getElementById(){},createElement:element};
 globalThis.window={addEventListener(){},isSecureContext:true};
 if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
 Object.defineProperty(globalThis,'navigator',{value:{serial:{requestPort(){assert.fail('USB opened');}}},configurable:true});
 let requests=0,bad=true;
 const original=await readFile(new URL('../assets/uv32-gps-02e.txt',import.meta.url));
 globalThis.fetch=async url=>{
  if(!url.pathname.endsWith('uv32-gps-02e.txt'))return {ok:false};
  requests++;
  return {ok:true,arrayBuffer:async()=>Uint8Array.from(bad?original.subarray(1):original).buffer};
 };
 const {button}=mountClassic(element(),element(),()=>{});
 assert.equal(requests,0);
 button.hidden=false;await button.onclick();
 const dialog=elements[0];
 assert.match(dialog.querySelector('span').textContent,/checksum mismatch/);
 dialog.querySelector('button').onclick();
 bad=false;await button.onclick();
 assert.equal(elements.length,2);
 assert.doesNotMatch(elements[1].innerHTML,/Install by USB/);
 assert.match(elements[1].querySelector('iframe').srcdoc,/Repair 02a/);
 const panel=elements[1],frame=panel.querySelector('iframe');
 assert.equal(frame.srcdoc,original.toString());
 let busy=true;
 frame.contentWindow={HamRxGPSLab:{getState:()=>({busy})}};
 panel.querySelector('button').onclick();
 assert.equal(panel.open,true);
 busy=false;panel.querySelector('button').onclick();
 assert.equal(panel.open,false);
});
