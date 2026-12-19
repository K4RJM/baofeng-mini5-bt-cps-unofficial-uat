import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindConnectionControl} from '../scripts/uat-uv32-ui.mjs';
test('Connect opens the picker, disconnect clears write authority, reconnect works',async()=>{
 const radio={connected:false},calls=[];
 const button={onclick(){calls.push(radio.connected?'disconnect':'choose');radio.connected=!radio.connected;}};
 let family;
 bindConnectionControl(button,radio,()=>family,()=>calls.push('clear'));
 await button.onclick();await button.onclick();await button.onclick();
 family={connect:()=>calls.push('family')};await button.onclick();
 assert.deepEqual(calls,['choose','clear','disconnect','choose','family']);
});

import {mountPictures,bluetoothDisplay} from '../scripts/uv32-pictures.mjs';
test('Bluetooth reads no picture settings until explicitly requested',async()=>{
 const nodes=[];
 const d={createElement:()=>{const node={style:{},append(){},isConnected:true};nodes.push(node);return node;}};
 let reads=0;
 mountPictures(d,{append(){}},{[bluetoothDisplay]:{run:fn=>fn(),load:async()=>{reads++;return null;}}});
 assert.equal(reads,0);
 await nodes.find(n=>n.textContent==='Read Power Display via Bluetooth').onclick();
 assert.equal(reads,1);
});
