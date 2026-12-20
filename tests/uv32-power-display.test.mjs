// SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {packet} from '../scripts/uv32-ranges.mjs';
import {saveDisplay,decodeDisplay} from '../scripts/uv32-pictures.mjs';
const response=n=>'#HR4 '+packet(Uint8Array.of(n));
const state=n=>({version:'1.1.78',powerDisplay:n});
const ready='#CLASSIC READY 1.1.78';
test('Power Display switches in both directions without writing picture data',async()=>{
 for(let from=0;from<=4;from++)for(let to=0;to<=4;to++){
  const calls=[],replies=[ready,response(from),response(to),response(to)];
  const result=await saveDisplay(async cmd=>{calls.push(cmd);return replies.shift()},state(from),to);
  assert.equal(result,to);
  const expected=['?CLASSIC','?HR4'];
  if(from!==to)expected.push('?HW4 '+packet(Uint8Array.of(from,to)),'?HR4');
  assert.deepEqual(calls,expected);
 }
});
test('Power Display rejects incomplete, stale, corrupt or unconfirmed writes',async()=>{
 for(const raw of ['#HR4 ERR',response(5),response(0)+'0','#HR4 010000',response(1).toLowerCase(),response(3)+'\n'])
  assert.throws(()=>decodeDisplay(raw));
 for(const value of [null,5,-1,1.5,'0',undefined]){
  await assert.rejects(saveDisplay(()=>assert.fail(),state(1),value),/Read Cable/);
  await assert.rejects(saveDisplay(()=>assert.fail(),state(value),1),/Read Cable/);
 }
 await assert.rejects(saveDisplay(()=>assert.fail(),{version:'1.1.77',powerDisplay:0},1),/Read Cable/);
 for(const replies of [['#CLASSIC READY 1.1.77'],[ready,response(2)],[ready,'#HR4 ERR'],
   [ready,response(0),'#HR4 ERR'],[ready,response(0),response(3),response(4)]]){
  const expectedCount=replies.length,local=state(0);let count=0;
  await assert.rejects(saveDisplay(async()=>{count++;return replies.shift()},local,3));
  assert.equal(count,expectedCount);
  assert.equal(local.powerDisplay,0);
 }
});

import {Reader} from '../read-test/reader.mjs';
import {readBluetoothDisplay} from '../scripts/uv32-pictures.mjs';
function fakeDisplay(initial){
 const radio=new Reader(),calls=[];
 radio.device={gatt:{connected:true}};
 radio.char={async writeValueWithoutResponse(bytes){
  const cmd=new TextDecoder().decode(bytes);calls.push(cmd);
  let value=cmd==='?CLASSIC\n'?'#CLASSIC READY 1.1.103':response(initial);
  if(cmd.startsWith('?HW4 ')){
   const next=initial===0?2:0;
   assert.equal(cmd,'?HW4 '+packet(Uint8Array.of(initial,next))+'\n');
   initial=next;value=response(next);
  }
  const wire=new TextEncoder().encode(value+'\n');
  radio.receive(wire.slice(0,8));radio.receive(wire.slice(8));
 }};
 return {radio,calls};
}
test('Bluetooth switches built-in pictures both ways with verified readback',async()=>{
 const {radio,calls}=fakeDisplay(0);
 const state=await readBluetoothDisplay(radio,fn=>fn());
 for(const next of [2,0]){
  await state.save(next);assert.equal(state.powerDisplay,next);
  assert.equal(calls.at(-1),'?HR4\n');
 }
 assert.equal(calls.filter(x=>x.startsWith('?HW4 ')).length,2);
 assert.equal(calls.length,10);
});
test('Bluetooth refuses a different connection or stale display before writing',async()=>{
 for(const change of ['connection','value']){
  const {radio,calls}=fakeDisplay(2);
  const state=await readBluetoothDisplay(radio,fn=>fn());
  if(change==='connection')radio.generation++;else state.powerDisplay=1;
  await assert.rejects(state.save(0),/Bluetooth/);
  assert.equal(state.powerDisplay,null);
  assert.ok(!calls.some(cmd=>cmd.startsWith('?HW')));
 }
});

import {mountPictures,bluetoothDisplay} from '../scripts/uv32-pictures.mjs';
test('Mounted Power Display follows both saves and requires a new read after an uncertain result',async()=>{
 const {radio,calls}=fakeDisplay(0);
 const run=fn=>fn(),bt={run,load:()=>readBluetoothDisplay(radio,run)};
 const nodes=[],d={createElement:tag=>{
  const el={tag,style:{},children:[],isConnected:true,setAttribute(){},append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;}};
  nodes.push(el);return el;
 }};
 let confirmed=0;
 mountPictures(d,{append(){}},{[bluetoothDisplay]:bt},()=>confirmed++);
 const read=nodes.find(n=>n.textContent==='Read Power Display via Bluetooth');
 await read.onclick();assert.equal(confirmed,1);
 const save=nodes.find(n=>n.textContent==='Save display to radio');
 const choose=value=>{const input=nodes.find(n=>n.type==='radio'&&n.value===String(value));input.checked=true;input.onchange();};
 for(const n of [2,0]){
  choose(n);assert.equal(save.disabled,false);await save.onclick();
  assert.equal(bt.current.powerDisplay,n);assert.equal(save.disabled,true);
 }
 bt.current.powerDisplay=2;choose(1);await save.onclick();
 assert.equal(save.disabled,true);assert.equal(read.hidden,false);
 await read.onclick();assert.equal(bt.current.powerDisplay,0);
 assert.equal(calls.filter(s=>s.startsWith('?HW4')).length,2);
});
test('Display prepares the bridge and retries only an empty read, never a write',async()=>{
 const {radio}=fakeDisplay(0),link=radio.char,send=link.writeValueWithoutResponse;
 let setups=0,reads=0,writes=0,timeout=false;
 radio.pause=async ms=>assert.equal(ms,1020);
 link.service={getCharacteristics:async()=>[{service:link.service,uuid:'0000ff31-0000-1000-8000-00805f9b34fb',
  properties:{write:true},async writeValueWithResponse(challenge){
   setups++;const reply=new Uint8Array(20).fill(33);
   for(let i=5;i<20;i++)reply[i]=challenge.slice(0,i+1).reduce((a,b)=>a+b,0)%(challenge[24-i]+i-4);
   radio.receive(reply);
  }}]};
 link.writeValueWithoutResponse=async bytes=>{
  const cmd=new TextDecoder().decode(bytes);
  if(cmd.startsWith('?HW4')){writes++;timeout=true;return;}
  if(cmd.startsWith('?CLASSIC') && ++reads===1){timeout=true;return;}
  await send(bytes);
 };
 const wait=radio.wait.bind(radio);
 radio.wait=async(...args)=>{if(timeout){timeout=false;throw Error('Timeout: received 0');}return wait(...args);};
 const state=await readBluetoothDisplay(radio,fn=>fn());
 assert.equal(setups,2);assert.equal(reads,2);
 await assert.rejects(state.save(2),/HW4.*Timeout/);assert.equal(writes,1);assert.equal(state.powerDisplay,null);
});
