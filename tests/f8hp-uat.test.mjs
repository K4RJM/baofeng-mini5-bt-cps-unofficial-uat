import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {install,previous,frame,fontFrame} from '../scripts/f8hp/install.mjs';
import {withCable} from '../scripts/f8hp/serial.mjs';
const fw=await readFile('scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.14_Experimental.kdhx');
const pack=await readFile('scripts/f8hp/Ham-Rx_V0.54.13_Fonts_110000.bin');
const noDelay=async()=>{};
function radio(options={}){
 const chip=Buffer.alloc(49152,255),writes=[],commands=[],pages=[];
 let reply,closed=false;
 const io={
  async write(msg){
   const data=Buffer.from(msg);
   commands.push(data[0]);
   const text=data.toString('ascii');
   if(data[0]===170){
    const cmd=data[1];
    assert.deepEqual(data,Buffer.from(frame(cmd,data[2],data.slice(5,-3))));
    if(cmd===1)assert.equal(data.slice(5,-3).toString(),'BOOTLOADER');
    if(cmd===4)assert.equal(data[5],120);
    if(cmd===3){assert.equal(data[2],pages.length);pages.push(data.slice(5,-3));}
    reply=Buffer.from(frame(cmd,6,[]));
    if(options.badCRC)reply[6]^=1;
   }else if(text==='PROGRAMBF5RTECHU'||text==='E'||data[0]===83){
    if(text==='E')closed=true;
    if(data[0]===83)assert.equal(data.toString('hex'),'53454e44120d0a0a10030d02110c120a1106040e02090d0000');
    reply=Buffer.from([6]);
   }else if(text==='F')reply=Buffer.from('01360174040005200200026000035003','hex');
   else if(text==='M')reply=Buffer.from(options.model||'5RTECH');
   else if(data[0]===82){
    const a=data.readUInt16BE(1);
    let answer;
    if(a===0x4856)answer=Buffer.from(options.version||'HRV1V0.54.14<?F1');
    else if(a===0x484d)answer=Buffer.from(options.id||'48523501c460150053464450000101ff','hex');
    else{
     assert.ok(a>=0x8800&&a<0x8e00);
     const offset=(a-0x8800)*32;
     answer=Buffer.concat([chip.subarray(offset,offset+32),Buffer.from([165])]);
     if(options.badRead&&writes.length)answer[0]^=1;
    }
    reply=Buffer.concat([data,answer]);
   }else{
    assert.equal(text.slice(0,4),'XHF1');
    assert.equal(data.length,44);
    const i=data.readUInt16LE(4);
    assert.equal(i+data.readUInt16LE(6),65535);
    const offset=i*32;
    assert.ok(offset<chip.length&&chip.subarray(offset,offset+32).every(n=>n===255));
    assert.deepEqual(data.slice(8,40),pack.slice(offset,offset+32));
    writes.push(i);data.copy(chip,offset,8,40);
    if(options.stop===writes.length)throw Error('Disconnected');
    reply=Buffer.from([6]);
   }
  },
  async take(n){
    assert.ok(reply.length>=n);
    const b=reply.slice(0,n);reply=reply.slice(n);return b;
  }
 };
 return {io,chip,writes,pages,commands,get closed(){return closed;},run:(full=false)=>install(io,fw,pack,full,()=>{},noDelay)};
}
test('BF-F8HP Pro one session programs KDH, checks identity and commits fonts last',async()=>{
 const r=radio();
 assert.equal(await r.run(true),1521);
 assert.equal(r.pages.length,120);
 const sent=Buffer.concat(r.pages);
 assert.deepEqual(sent.slice(0,fw.length),fw);
 assert.ok(sent.slice(fw.length).every(n=>n===0));
 assert.deepEqual(r.chip,pack);
 assert.equal(r.writes.at(-1),0);
 assert.ok(r.closed);
 assert.equal(await r.run(),0);
 assert.equal(r.writes.length,1521);
});
test('previous build keeps its own firmware hash and identity with shared fonts',async()=>{
 const old=await readFile('scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.13_Experimental.kdhx');
 const r=radio({version:'HRV1V0.54.13<?F1'});
 await assert.rejects(install(r.io,fw,pack,true,()=>{},noDelay,previous),/integrity/);
 await assert.rejects(r.run(),/0.54.14/);
 assert.equal(r.writes.length+r.pages.length,0);
 assert.equal(await install(r.io,old,pack,true,()=>{},noDelay,previous),1521);
 assert.deepEqual(Buffer.concat(r.pages).slice(0,old.length),old);
 assert.deepEqual(r.chip,pack);
});
test('refuse wrong device, release, flash ID and loader errors',async()=>{
 for(const options of [{model:'OTHER!'},{version:'HRV1V0.54.12<?\0\0'},{id:'48523501c460140053464450000101ff'},{badCRC:true}]){
  const r=radio(options);
  await assert.rejects(r.run(!!options.badCRC));
  assert.equal(r.writes.length+r.pages.length,0);
 }
});
test('corrupt assets stop before the first cable command',async()=>{
 const r=radio();
 for(const args of [[fw,Buffer.alloc(pack.length)],[Buffer.alloc(fw.length),pack]]){
  await assert.rejects(install(r.io,...args,true),/integrity/);
  assert.equal(r.commands.length,0);
 }
 assert.throws(()=>fontFrame(1536,pack.slice(0,32)));
});
test('occupied final block prevents all writes',async()=>{
 const r=radio();r.chip[49151]=0;
 await assert.rejects(r.run(),/different data/);
 assert.equal(r.writes.length,0);assert.ok(r.closed);
});
test('disconnect resumes at next blank block, without an early signature',async()=>{
 const o={stop:23},r=radio(o);
 await assert.rejects(r.run(),/Disconnected/);
 assert.equal(r.chip[0],255);o.stop=0;
 assert.equal(await r.run(),1498);
 assert.deepEqual(r.chip,pack);
 assert.equal(new Set(r.writes).size,1521);
});
test('bad program readback stops immediately',async()=>{
 const r=radio({badRead:true});
 await assert.rejects(r.run(),/verification failed/);
 assert.equal(r.writes.length,1);
});
test('Web Serial transport handles partial and coalesced reads and releases locks',async()=>{
 let closed=false;
 const port={open:async opts=>assert.equal(opts.baudRate,115200),setSignals:async()=>{},
  readable:new ReadableStream({start(c){c.enqueue(Uint8Array.of(1));c.enqueue(Uint8Array.of(2,3));}}),
  writable:new WritableStream(),close:async()=>{closed=true;}};
 await withCable(port,async io=>{
   assert.deepEqual([...await io.take(2,1000)],[1,2]);
   assert.deepEqual([...await io.take(1,1000)],[3]);
   await assert.rejects(io.take(1,10),/timed out/);
 });
 assert.ok(closed&&!port.writable.locked&&!port.readable.locked);
});
