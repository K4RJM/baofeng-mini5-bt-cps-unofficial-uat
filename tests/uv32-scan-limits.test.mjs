import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editUv32ScanLimits,uv32Preview,changedUv32Blocks,uv32BluetoothFieldChanges} from '../scripts/uat-uv32-edit.mjs';
import {UV32_BLUETOOTH_IMAGE_BYTES} from '../scripts/uv32-codec.mjs';
import {UV32_IMAGE_BYTES} from '../scripts/uat-uv32-image.mjs';
for(const size of [UV32_IMAGE_BYTES,UV32_BLUETOOTH_IMAGE_BYTES]){
 test('UV32 shared scan limits preserve other settings '+size,()=>{
  const src=new Uint8Array(size).fill(255);
  for(const [lo,hi] of [[145,147],[440,449],[100,599],[146,146]]){
   const out=editUv32ScanLimits(src,String(lo),String(hi));
   const fields=new Map(uv32Preview(out).readout.functionFields);
   assert.equal(fields.get('VFO Scan Min'),lo);
   assert.equal(fields.get('VFO Scan Max'),hi);
   assert.ok(src.every(x=>x===255));
   assert.ok(out.every((x,i)=>x===255||i>=0x806c&&i<=0x806f));
   assert.deepEqual(changedUv32Blocks(src,out),[{address:0x9000,imageOffset:0x8040}]);
   assert.deepEqual(uv32BluetoothFieldChanges(src,out).map(p=>[p.offset,p.bytes.length]),[[44,2],[46,2]]);
   assert.deepEqual(editUv32ScanLimits(out,lo,hi),out);
  }
 });
}
test('Reject invalid ranges and channel-only reads',()=>{
 const src=new Uint8Array(UV32_IMAGE_BYTES);
 for(const pair of [[99,101],[145,600],[147,145],['',147],[144.5,147],['1e2',147]])assert.throws(()=>editUv32ScanLimits(src,...pair));
 assert.throws(()=>editUv32ScanLimits(src.slice(0,0x8000),145,147));
});
