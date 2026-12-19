import test from 'node:test';
import assert from 'node:assert/strict';
import {readUv32ChirpExtras} from '../scripts/uat-uv32-read.mjs';
import {completeUv32BluetoothImage,saveUv32ChirpImage,readUv32ChirpImage} from '../scripts/uv32-files.mjs';
import {uv32WireDecode} from '../scripts/uv32-codec.mjs';
test('Bluetooth fills all omitted cable bytes without changing the edited workspace',async()=>{
 const expected=Uint8Array.from({length:0x8380},(_,i)=>i<32000?255:i%251);
 const wire=uv32WireDecode(expected),requests=[];
 let cmd;
 const radio={connected:true,rx:[],deadlines:{},pause:async()=>{},native:async(_,f)=>f(),
 char:{writeValueWithoutResponse:c=>{cmd=c;requests.push(c[1]*256+c[2]);}},
 wait:async n=>{
  assert.equal(n,68);assert.equal(cmd[0],82);assert.equal(cmd[3],64);
  const a=requests.at(-1),i=a===0xd000?0x8340:a;
  return Uint8Array.of(...cmd,...wire.slice(i,i+64));
 }};
 const extra=await readUv32ChirpExtras(radio);
 assert.deepEqual(requests,[...Array.from({length:12},(_,i)=>32000+i*64),0xd000]);
 const base=expected.slice(0,0x8340);base.fill(0,32000,0x8000);
 const full=completeUv32BluetoothImage(base,extra);
 assert.deepEqual(full,expected);assert.deepEqual(readUv32ChirpImage(saveUv32ChirpImage(full)),expected);
 assert.equal(base[32000],0);
 assert.throws(()=>completeUv32BluetoothImage(base,extra.slice(2)));
 radio.wait=async()=>new Uint8Array(68);
 await assert.rejects(readUv32ChirpExtras(radio),/Invalid/);
});
