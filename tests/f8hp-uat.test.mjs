import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkLoader,install,installFirmware,builds,previous,frame,fontFrame} from '../scripts/f8hp/install.mjs';
import {diagnostic} from '../scripts/f8hp/diagnostics.mjs';
import {withCable} from '../scripts/f8hp/serial.mjs';
const fw=await readFile('scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.45_Experimental.kdhx');
const pack=await readFile('scripts/f8hp/Ham-Rx_V0.54.13_Fonts_110000.bin');
const noDelay=async()=>{};
function radio(options={}){
 const start=options.toolBlock??2304,base=start*32;
 const chip=Buffer.alloc(options.tools?base+options.tools.length:49152,255),writes=[],commands=[],pages=[],kdh=[];
 let reply,closed=false;
 const io={
  async write(msg){
   const data=Buffer.from(msg);
   commands.push(data[0]);
   const text=data.toString('ascii');
   if(data[0]===170){
    const cmd=data[1];kdh.push(cmd);
    assert.deepEqual(data,Buffer.from(frame(cmd,data[2],data.slice(5,-3))));
    if(cmd===1)assert.equal(data.slice(5,-3).toString(),'BOOTLOADER');
    if(cmd===4)assert.equal(data[5],120);
    if(cmd===3){assert.equal(data[2],pages.length);pages.push(data.slice(5,-3));}
    reply=Buffer.from(frame(cmd,6,cmd===1?(options.payload||[]):[]));
    if(options.badCRC||cmd===options.rejectAt)reply[6]^=1;
    if(cmd===3&&options.blockReply){
      const alt=options.blockReply(data[2],Buffer.from(data),reply);
      if(alt){reply=Buffer.from(alt);if(reply[1]===226||reply[2]===226)pages.pop();}
    }
    if(cmd===69&&options.finalReply)reply=Buffer.from(options.finalReply);
   }else if(text==='ZRM1'){
    reply=Buffer.from(options.sample||'5a524d310030c0752078','hex');
   }else if(text==='PROGRAMBF5RTECHU'||text==='E'||data[0]===83){
    if(text==='E')closed=true;
    if(data[0]===83)assert.equal(data.toString('hex'),'53454e44120d0a0a10030d02110c120a1106040e02090d0000');
    reply=Buffer.from([6]);
   }else if(text==='F')reply=Buffer.from('01360174040005200200026000035003','hex');
   else if(text==='M')reply=Buffer.from(options.model||'5RTECH');
   else if(data[0]===82){
    const a=data.readUInt16BE(1);
    let answer;
    if(a===0x4856)answer=Buffer.from(options.version||'HRV1V0.54.45<?F1');
    else if(a===0x484d)answer=Buffer.from(options.id||'48523501c460150053464450000101ff','hex');
    else{
     assert.ok(a>=0x8800&&a<0x8e00||options.tools&&a>=0x8800+start&&a<0x8800+start+options.tools.length/32);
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
    assert.deepEqual(data.slice(8,40),offset>=base?options.tools.slice(offset-base,offset-base+32):pack.slice(offset,offset+32));
    writes.push(i);data.copy(chip,offset,8,40);
    if(options.stop===writes.length)throw Error('Disconnected');
    reply=Buffer.from([6]);
   }
  },
  async take(n){
    if(!reply.length&&options.finalReply)throw Object.assign(Error('No bytes'),{noBytes:true});
    assert.ok(reply.length>=n);
    const b=reply.slice(0,n);reply=reply.slice(n);return b;
  }
 };
 return {io,chip,writes,pages,commands,kdh,get closed(){return closed;},run:(full=false)=>install(io,fw,pack,full,()=>{},noDelay)};
}
test('firmware only ends with the loader ACK on all releases and never enters CPS',async()=>{
 for(const build of builds){
  const image=await readFile('scripts/f8hp/NRF_ONLY_Ham-Rx_V'+build.version+'_Experimental.kdhx');
  const r=radio(),fractions=[];
  pack.copy(r.chip);
  await installFirmware(r.io,image,(_,n)=>fractions.push(n),noDelay,build);
  assert.deepEqual(r.kdh,[1,4,...Array(120).fill(3),69]);
  assert.deepEqual(r.commands,Array(123).fill(170));
  assert.deepEqual(Buffer.concat(r.pages).subarray(0,image.length),image);
  assert.equal(r.writes.length,0);
  assert.deepEqual(r.chip,pack);
  assert.equal(fractions[0],0);
  assert.ok(fractions.slice(0,-1).every((n,i)=>n<=fractions[i+1]&&n<1));
  assert.equal(fractions.at(-1),1);
 }
});
test('firmware only rejects corrupt or mismatched images before cable I/O',async()=>{
 const r=radio(),bad=Buffer.from(fw);bad[400]^=1;
 await assert.rejects(installFirmware(r.io,bad,()=>{},noDelay),/integrity/);
 await assert.rejects(installFirmware(r.io,fw,()=>{},noDelay,previous),/integrity/);
 assert.equal(r.commands.length,0);
});
test('firmware only stops before writing if the handshake or block count checksum is invalid',async()=>{
 for(const rejectAt of [1,4]){
  const r=radio({rejectAt}),fractions=[];
  await assert.rejects(installFirmware(r.io,fw,(_,n)=>fractions.push(n),noDelay),/checksum/);
  assert.equal(r.kdh.at(-1),rejectAt);
  assert.ok(r.commands.every(cmd=>cmd===170));
  assert.ok(fractions.every(n=>n<1));
 }
});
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
 await assert.rejects(r.run(),/0\.54\.45/);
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

import {selectBuild,release,nrfb} from '../scripts/f8hp/install.mjs';
import {extendedNames} from '../scripts/f8hp-cable.mjs';
test('only an explicit NRF choice can resolve current or pinned NRF images',()=>{
 for(const query of ['','variant=NRF','build=0.54.30',...builds.map(b=>'build='+b.version)]){
  const params=new URLSearchParams(query);
  assert.ok([undefined,nrfb].includes(selectBuild(params,'NRFB')));
  for(const variant of [undefined,null,'','NRFB-YP07','NFRB','nrf','other']){
   assert.equal(selectBuild(params,variant),undefined);
  }
 }
});
test('NRF default, pinned rollback and bad pins',()=>{
 const select=q=>selectBuild(new URLSearchParams(q),'NRF');
 assert.equal(select(''),release);
 assert.equal(select('build=0.54.32').version,'0.54.32');
 assert.equal(extendedNames('0.54.32'),true);
 assert.equal(select('build=0.54.31').version,'0.54.31');
 assert.equal(extendedNames('0.54.33'),true);
 assert.equal(select('build=0.54.30').version,'0.54.30');
 assert.equal(select('build=0.54.29').version,'0.54.29');
 assert.equal(release.version,'0.54.45');
 assert.equal(select('build=0.54.45'),release);
 assert.equal(select('build=0.54.42').version,'0.54.42');
 assert.equal(extendedNames('0.54.42'),true);
 assert.equal(select('build=0.54.41').version,'0.54.41');
 assert.equal(extendedNames('0.54.41'),true);
 assert.equal(select('build=0.54.41').fonts,release.fonts);
 assert.equal(select('build=0.54.38').version,'0.54.38');
 assert.equal(extendedNames('0.54.38'),true);
 assert.equal(select('build=0.54.38').fonts,release.fonts);
 assert.equal(select('build=0.54.37').version,'0.54.37');
 assert.equal(extendedNames('0.54.37'),true);
 assert.equal(select('build=0.54.37').fonts,release.fonts);
 assert.equal(select('build=0.54.36').version,'0.54.36');
 assert.equal(extendedNames('0.54.36'),true);
 assert.equal(select('build=0.54.36').fonts,release.fonts);
 assert.equal(select('build=0.54.35').version,'0.54.35');
 assert.equal(extendedNames('0.54.35'),true);
 assert.equal(select('build=0.54.35').fonts,release.fonts);
 assert.equal(select('build=0.54.34').version,'0.54.34');
 assert.equal(extendedNames('0.54.34'),true);
 assert.equal(select('build=0.54.34').fonts,release.fonts);
 assert.equal(select('build=0.54.33').version,'0.54.33');
 assert.equal(select('build=0.54.33').fonts,release.fonts);
 assert.equal(select('build=0.54.28').version,'0.54.28');
 assert.equal(select('build=0.54.27').version,'0.54.27');
 assert.equal(select('build=0.54.26').version,'0.54.26');
 assert.equal(select('build=0.54.25').version,'0.54.25');
 assert.equal(select('build=0.54.24').version,'0.54.24');
 assert.equal(extendedNames(release.version),true);
 for(const q of ['build=','build=0.54.99','build=0.54.24&build=0.54.33'])assert.equal(select(q),undefined);
});
test('full install reports acknowledgement on failed font preflight',async()=>{
 for(const opt of [{model:'OTHER!'},{version:'HRV1V0.54.24<?F1'},{id:'48523501c460140053464450000101ff'}]){
  const r=radio(opt);
  await assert.rejects(r.run(true),e=>{
   assert.match(e.message,/Firmware acknowledged. Font setup stopped/);
   assert.doesNotMatch(e.message,/Nothing written|use the full install|resuming fonts/i);
   return true;
  });
  assert.equal(r.pages.length,120);
  assert.equal(r.writes.length,0);
 }
});


test('NRFB and NRF loader checks only issue a handshake, even with an invalid reply',async()=>{
 for(const variant of ['NRF','NRFB']){
  for(const payload of [[],[0,0x51,0xff],Array(64).fill(12)]){
   const r=radio({payload});
   const report=diagnostic(variant,await checkLoader(r.io));
   assert.deepEqual(r.kdh,[1]);
   assert.deepEqual(r.commands,[170]);
   assert.equal(report.selectedVariant,variant);
   assert.equal(report.handshake.payloadHex,Buffer.from(payload).toString('hex'));
   assert.equal(report.source,'handshake-only');
   assert.equal(report.firmware,null);
  }
 }
 for(const options of [{badCRC:true},{payload:Array(65).fill(1)}]){
  const r=radio(options);
  await assert.rejects(checkLoader(r.io));
  assert.deepEqual(r.commands,[170]);
  assert.deepEqual(r.kdh,[1]);
 }
 assert.throws(()=>diagnostic('',''));
 assert.throws(()=>diagnostic('NRFB','xyz'));
});
test('a rejected final command clears earlier evidence and diagnostics omit channel data',async()=>{
 const session={},r=radio({payload:[0x81]});
 await installFirmware(r.io,fw,()=>{},noDelay,release,session);
 const record=diagnostic('NRF','81',{...session,build:release,mode:'firmware',channel:'not for report'});
 assert.equal(record.firmware.blocksAcknowledged,120);
 assert.equal(record.firmware.finalAck,true);
 assert.equal(record.firmware.versionReadBack,null);
 assert.equal(record.firmware.fonts,'untouched');
 assert.equal(record.firmware.sha256,release.firmware);
 assert.ok(!JSON.stringify(record).includes('not for report'));
 assert.deepEqual(r.kdh,[1,4,...Array(120).fill(3),69]);
 const failed=radio({finalReply:frame(69,225,[])});
 await assert.rejects(installFirmware(failed.io,fw,()=>{},noDelay,release,session));
 assert.equal(session.flash,undefined);
});
test('font failure after ACK stays distinct from a complete install or font-only operation',async()=>{
 const session={},r=radio({model:'OTHER!'});
 await assert.rejects(install(r.io,fw,pack,true,()=>{},noDelay,release,session),/Font setup stopped/);
 const report=diagnostic('NRF','',{...session,build:release,mode:'full'});
 assert.equal(report.firmware.fonts,'not verified');
 assert.equal(report.firmware.versionReadBack,null);
 const good=radio();
 await install(good.io,fw,pack,true,()=>{},noDelay,release,session);
 const complete=diagnostic('NRF','',{...session,build:release,mode:'full',verified:true});
 assert.equal(complete.firmware.versionReadBack,release.version);
 await install(good.io,fw,pack,false,()=>{},noDelay,release,session);
 assert.equal(session.flash,undefined);
});

test('reboot without complete final reply verifies the running build twice and leaves fonts untouched',async()=>{
 for(let size=0;size<8;size++){
  const r=radio({finalReply:frame(69,6,[]).slice(0,size)}),session={},progress=[];
  await installFirmware(r.io,fw,(label,f)=>progress.push(f),noDelay,release,session);
  assert.equal(progress.at(-1),1);
  assert.deepEqual(r.kdh,[1,4,...Array(120).fill(3),69]);
  assert.deepEqual(r.commands.slice(123),[80,70,77,83,82,90,82,90,69]);
  assert.equal(r.writes.length,0);
  assert.equal(r.closed,true);
  const d=diagnostic('NRF','',{...session,build:release,mode:'firmware'});
  assert.equal(d.firmware.versionReadBack,'0.54.45');
  assert.equal(d.firmware.finalAck,false);
  assert.equal(d.firmware.fonts,'untouched');
 }
});
test('wrong version, model or .43 profile never confirms the requested build',async()=>{
 for(const opt of [{version:'HRV1V0.54.41<?F1'},{sample:'5a524d310030c0750078'},{model:'OTHER!'}]){
  const r=radio({finalReply:[],...opt}),session={},fractions=[];
  await assert.rejects(installFirmware(r.io,fw,(_,f)=>fractions.push(f),noDelay,release,session),/Startup unconfirmed/);
  assert.equal(session.flash,undefined);
  assert.ok(fractions.every(n=>n<1));
  assert.equal(r.writes.length,0);
 }
});
test('a malformed or rejected final reply cannot use startup recovery',async()=>{
 for(const finalReply of [[170,69,225],[170,3,6],frame(69,225,[]),frame(3,6,[])]){
  const r=radio({finalReply}),session={};
  await assert.rejects(installFirmware(r.io,fw,()=>{},noDelay,release,session));
  assert.equal(session.flash,undefined);
  assert.equal(r.commands.length,123);
 }
});
test('full install after missing final reply still checks live version before fonts',async()=>{
 const r=radio({finalReply:[]}),session={};pack.copy(r.chip);
 await install(r.io,fw,pack,true,()=>{},noDelay,release,session);
 assert.equal(session.flash.finalAck,false);
 assert.equal(session.flash.versionReadBack,release.version);
 assert.equal(r.writes.length,0);
 const mismatch=radio({finalReply:[],version:'HRV1V0.54.41<?F1'});
 await assert.rejects(mismatch.run(true),/Startup unconfirmed/);
 assert.equal(mismatch.writes.length,0);
});

test('damaged positive replies are flagged without skipping or replaying a block',async()=>{
 const r=radio({blockReply(i,_,reply){
   if([0,59,119].includes(i)){reply[6]^=1;return reply;}
 }}),session={},progress=[];
 await installFirmware(r.io,fw,(label,f)=>progress.push([label,f]),noDelay,release,session);
 assert.deepEqual(r.kdh,[1,4,...Array(120).fill(3),69]);
 assert.deepEqual(r.commands,Array(123).fill(170));
 assert.deepEqual(Buffer.concat(r.pages).subarray(0,fw.length),fw);
 assert.deepEqual(progress.at(-1),['Transfer finished with warnings',1]);
 const d=diagnostic('NRF','',{...session,build:release,mode:'firmware'}).firmware;
 assert.equal(d.blocksAcknowledged,117);
 assert.deepEqual(d.unverifiedBlocks,[1,60,120]);
 assert.equal(d.finalAck,true);
 assert.equal(d.fonts,'untouched');
});
test('a damaged final checksum runs the startup check once and keeps the warning',async()=>{
 const r=radio({rejectAt:69}),session={},progress=[];
 await installFirmware(r.io,fw,(label,f)=>progress.push([label,f]),noDelay,release,session);
 assert.deepEqual(progress.at(-1),['Transfer finished with warnings',1]);
 assert.deepEqual(r.commands.slice(123),[80,70,77,83,82,90,82,90,69]);
 assert.equal(r.kdh.filter(x=>x===69).length,1);
 const d=diagnostic('NRF','',{...session,build:release,mode:'firmware'}).firmware;
 assert.equal(d.finalAck,false);
 assert.equal(d.finalChecksumWarning,true);
 assert.equal(d.versionReadBack,release.version);
 const wrong=radio({rejectAt:69,model:'OTHER!'});
 await assert.rejects(installFirmware(wrong.io,fw,()=>{},noDelay,release,session),/Startup unconfirmed/);
 assert.equal(session.flash,undefined);
 assert.equal(wrong.writes.length,0);
 const incomplete=diagnostic('NRF','',{...session,build:release,mode:'firmware'});
 assert.equal(incomplete.source,'uat-startup-unconfirmed');
 assert.equal(incomplete.firmware.finalAck,false);
 assert.equal(incomplete.firmware.versionReadBack,null);
 assert.equal(incomplete.firmware.finalChecksumWarning,true);
});
test('both 0xE2 response formats retry exactly the same block before advancing',async()=>{
 const copies=[],delays=[],session={},fractions=[];
 const r=radio({blockReply(i,packet){
   if(i!==49)return;
   copies.push(packet);
   if(copies.length===1)return frame(3,226,[]);
   if(copies.length===2)return frame(226,0,[]);
 }});
 await installFirmware(r.io,fw,(_,f)=>fractions.push(f),async ms=>delays.push(ms),release,session);
 assert.equal(copies.length,3);
 assert.deepEqual(copies[0],copies[1]);
 assert.deepEqual(copies[0],copies[2]);
 assert.deepEqual(Buffer.concat(r.pages).subarray(0,fw.length),fw);
 assert.deepEqual(r.kdh,[1,4,...Array(122).fill(3),69]);
 assert.equal(delays.filter(x=>x===100).length,2);
 assert.ok(fractions.slice(1).every((f,i)=>f>=fractions[i]));
 assert.deepEqual(session.flash.retriedBlocks,[50,50]);
 assert.equal(session.flash.blocksAcknowledged,120);
 assert.deepEqual(session.flash.unverifiedBlocks,[]);
});
test('persistent rejection cannot advance to the next block or finalize',async()=>{
 const r=radio({blockReply:i=>i===49?frame(3,226,[]):null}),session={};
 await assert.rejects(installFirmware(r.io,fw,()=>{},noDelay,release,session),/block 50 three times/);
 assert.equal(r.pages.length,49);
 assert.deepEqual(r.kdh,[1,4,...Array(52).fill(3)]);
 assert.equal(session.flash,undefined);
});
test('negative or malformed block replies never become positive acknowledgements',async()=>{
 const bad=frame(3,226,[]),trailer=frame(3,6,[]),status=frame(3,228,[]);
 bad[6]^=1;trailer[7]=0;status[2]=6;
 for(const reply of [bad,trailer,status,frame(3,227,[]),frame(228,0,[]),frame(226,228,[])]){
  const r=radio({blockReply:()=>reply}),session={};
  await assert.rejects(installFirmware(r.io,fw,()=>{},noDelay,release,session));
  assert.deepEqual(r.kdh,[1,4,3]);
  assert.equal(session.flash,undefined);
 }
});
test('combined installation reports both damaged replies independently of font verification',async()=>{
 const r=radio({rejectAt:69,blockReply(i,_,reply){if(i===119){reply[5]^=1;return reply;}}}),session={};
 pack.copy(r.chip);
 await install(r.io,fw,pack,true,()=>{},noDelay,release,session);
 const d=diagnostic('NRF','',{...session,build:release,mode:'full',verified:true}).firmware;
 assert.equal(d.blocksAcknowledged,119);
 assert.deepEqual(d.unverifiedBlocks,[120]);
 assert.equal(d.finalChecksumWarning,true);
 assert.equal(d.finalAck,false);
 assert.equal(d.fonts,'verified');
 assert.equal(r.writes.length,0);
});

const bImage=await readFile('scripts/f8hp/NRFB_ONLY_Ham-Rx_V0.54.43_Experimental.kdhx');
test('NRFB uses a separate .43 image and cannot inherit NRF history or a URL choice',async()=>{
 for(const q of ['','variant=NRF','build=0.54.43']){
  const params=new URLSearchParams(q);
  assert.equal(selectBuild(params),undefined);
  assert.equal(selectBuild(params,'NRFB'),nrfb);
  assert.equal(selectBuild(params,'NRF'),q.includes('build=')?builds.find(b=>b.version==='0.54.43'):release);
 }
 for(const q of ['build=','build=0.54.43&build=0.54.43',...builds.filter(x=>x.version!==nrfb.version).map(x=>'build='+x.version)]){
  assert.equal(selectBuild(new URLSearchParams(q),'NRFB'),undefined);
 }
 assert.notEqual(nrfb.firmware,release.firmware);
 for(const [build,file] of [[nrfb,fw],[release,bImage]]){
  const r=radio();
  await assert.rejects(installFirmware(r.io,file,()=>{},noDelay,build),/integrity/);
  assert.deepEqual(r.commands,[]);
 }
});
test('NRFB full install programs only the B image then verifies the matching firmware and shared pack',async()=>{
 const r=radio({version:'HRV1B0.54.43<?F1'}),session={};
 await install(r.io,bImage,pack,true,()=>{},noDelay,nrfb,session);
 assert.deepEqual(Buffer.concat(r.pages),bImage);
 assert.deepEqual(r.chip,pack);
 assert.deepEqual(r.kdh,[1,4,...Array(120).fill(3),69]);
 const report=diagnostic('NRFB','',{...session,mode:'full',build:nrfb,verified:true});
 assert.equal(report.firmware.sha256,nrfb.firmware);
 assert.equal(report.firmware.fonts,'verified');
 assert.equal(report.selectedVariant,'NRFB');
});
test('NRFB firmware only, font resume and restart checks discriminate the two .43 profiles',async()=>{
 const id='HRV1B0.54.43<?F1';
 for(const finalReply of [undefined,[]]){
  const r=radio({version:id,finalReply}),session={};
  await installFirmware(r.io,bImage,()=>{},noDelay,nrfb,session);
  assert.deepEqual(Buffer.concat(r.pages),bImage);
  assert.equal(r.writes.length,0);
  assert.equal(session.flash.finalAck,!finalReply);
  if(finalReply)assert.equal(session.flash.versionReadBack,'0.54.43');
 }
 const fonts=radio({version:id});
 await install(fonts.io,bImage,pack,false,()=>{},noDelay,nrfb);
 assert.deepEqual(fonts.chip,pack);
 assert.equal(fonts.kdh.length,0);
 for(const [version,build,file] of [[id,release,fw],['HRV1V0.54.43<?F1',nrfb,bImage]]){
  const r=radio({version});
  await assert.rejects(install(r.io,file,pack,false,()=>{},noDelay,build),/needs Ham-Rx/);
  assert.equal(r.writes.length,0);
  const again=radio({version,finalReply:[]});
  await assert.rejects(installFirmware(again.io,file,()=>{},noDelay,build),/Startup unconfirmed/);
 }
});

import {installTools,validateTools} from '../scripts/f8hp/install.mjs';
const tools45=await readFile('scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.45_Tools.bin');
test('NRF .45 paired tools use only the new slot, retain fonts and resume after a partial install', async()=>{
 assert.equal(selectBuild(new URLSearchParams('build=0.54.45'),'NRFB'),undefined);
 assert.equal(selectBuild(new URLSearchParams('build=0.54.43'),'NRF').version,'0.54.43');
 assert.equal(extendedNames('0.54.45'),true);
 for(const mode of ['full','update','tools']){
   const r=radio({tools:tools45}),session={};
   r.chip.set(tools45.subarray(0,32),73728);
   const run=way=>installTools(r.io,fw,tools45,pack,way,()=>{},noDelay,release,session);
   await run(mode);
   assert.equal(r.pages.length,mode==='tools'?0:120);
   assert.equal(session.toolsVerified,true);
   assert.ok(r.closed);
   assert.deepEqual(r.chip.slice(73728),tools45);
   assert.ok(r.chip.slice(49152,73728).every(b=>b===255));
   assert.ok(!r.writes.includes(2304));
   if(mode==='full')assert.deepEqual(r.chip.slice(0,49152),pack);
   else assert.ok(r.chip.slice(0,49152).every(b=>b===255));
   const before=r.writes.length;
   await run('tools');
   assert.equal(r.writes.length,before);
 }
});
test('NRF .45 refuses the wrong pair, conflicting data or unverified storage',async()=>{
 await assert.rejects(validateTools(tools45,nrfb),/mismatch/);
 await assert.rejects(validateTools(Buffer.alloc(tools45.length),release),/mismatch/);
 for(const opts of [{conflict:true},{version:'HRV1B0.54.43<?F1'},{badRead:true}]){
  const r=radio({...opts,tools:tools45});
  if(opts.conflict)r.chip.fill(0x55,r.chip.length-32);
  await assert.rejects(installTools(r.io,fw,tools45,null,'tools',()=>{},noDelay),/different data|needs Ham-Rx|readback failed/);
  assert.equal(r.writes.length,opts.badRead?1:0);
  assert.ok(r.closed);
 }
});
test('NRF .45 recovers a missing loader exit before sending tools',async()=>{
 const r=radio({tools:tools45,finalReply:[]}),session={};
 await installTools(r.io,fw,tools45,null,'update',()=>{},noDelay,release,session);
 assert.equal(session.flash.versionReadBack,'0.54.45');
 assert.equal(session.toolsVerified,true);
});

test('NRF .45 writes only 0x122000 and above, keeping the full .44 slot and fonts intact',async()=>{
 const prev=builds.find(b=>b.version==='0.54.44');
 const old=await readFile('scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.44_Tools.bin');
 const oldFw=await readFile('scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.44_Experimental.kdhx');
 const r=radio({tools:tools45});
 pack.copy(r.chip);
 old.copy(r.chip,65536);
 const before=Buffer.from(r.chip.slice(0,73728));
 await installTools(r.io,fw,tools45,null,'tools',()=>{},noDelay);
 assert.deepEqual(r.chip.slice(0,73728),before);
 assert.deepEqual(r.chip.slice(73728),tools45);
 assert.equal(r.writes.length,242);
 assert.equal(r.pages.length,0);
 assert.deepEqual(r.writes,Array.from({length:242},(_,i)=>2304+i));
 await assert.rejects(validateTools(old,release),/mismatch/);
 await assert.rejects(validateTools(tools45,prev),/mismatch/);
 const rollback=radio({tools:old,toolBlock:2048,version:'HRV1V0.54.44<?F1'});
 await installTools(rollback.io,oldFw,old,null,'tools',()=>{},noDelay,prev);
 assert.deepEqual(rollback.chip.slice(65536),old);
 assert.equal(rollback.writes.length,234);
 const wrong=radio({tools:tools45,version:'HRV1V0.54.44<?F1'});
 await assert.rejects(installTools(wrong.io,fw,tools45,null,'tools',()=>{},noDelay),/needs Ham-Rx/);
 assert.deepEqual(wrong.writes,[]);
});
test('NRF .45 serial break at reset retains evidence, resume checks tools without another flash',async()=>{
 const r=radio({tools:tools45}),session={};
 let final=false;
 const io={async write(data){await r.io.write(data);final=data[0]===170&&data[1]===69;},
  async take(n,ms){if(final)throw new DOMException('Break received','BreakError'); return r.io.take(n,ms);}};
 await assert.rejects(installTools(io,fw,tools45,null,'update',()=>{},noDelay,release,session),/break during restart/);
 assert.equal(session.flash,undefined);
 assert.equal(session.pendingTransfer.finalAck,false);
 assert.equal(session.pendingTransfer.blocksAcknowledged,120);
 assert.equal(r.writes.length,0);
 assert.equal(diagnostic('NRF','',{...session,build:release,mode:'firmware'}).source,'uat-startup-unconfirmed');
 await installTools(r.io,fw,tools45,null,'tools',()=>{},noDelay);
 assert.equal(r.pages.length,120);
 assert.deepEqual(r.chip.slice(73728),tools45);
});

