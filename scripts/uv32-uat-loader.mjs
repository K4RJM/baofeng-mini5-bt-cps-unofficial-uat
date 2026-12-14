/* SPDX-License-Identifier: GPL-3.0-or-later
 * Ham-Rx Classic installer. Loader byte algorithms below are retained from
 * WaveX's pinned GPLv3 flasher; transport/UI and failure handling are adapted.
 * This is application flashing only, never a stock-firmware restoration.
 */
const BAUD = 115200;
const PKG = 1024;                            // the loader stores programs in blocks of this size
const MAX_BLOCKS = 120;

// The loader un-scrambles the middle blocks of a program before storing them (its code at
// 0x080007E0): blocks 0 and 1 and the last two are stored as sent; of the others, block
// number % 3 == 1 is XORed with "KDHT", == 2 with "RBGI", byte by byte, except bytes equal
// to 00, FF, the key byte or its inverse. The same operation scrambles and un-scrambles.
const KEYS = { 1: [0x4B, 0x44, 0x48, 0x54], 2: [0x52, 0x42, 0x47, 0x49] };
function scramble(block, k, n) {
  const count = n < 2 ? 5 : n;
  if (k < 2 || k >= count - 2 || k % 3 === 0) return block;
  const key = KEYS[k % 3];
  for (let i = 0; i < block.length; i++) {
    const b = block[i], q = key[i & 3];
    if (b !== 0 && b !== 0xFF && b !== q && b !== (q ^ 0xFF)) block[i] = b ^ q;
  }
  return block;
}


function crc16(bytes) {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return crc;
}


function packFrame(cmd, arg, data) {
  const body = Uint8Array.from([cmd, arg, (data.length >> 8) & 0xFF, data.length & 0xFF, ...data]);
  const crc = crc16(body);
  return Uint8Array.from([0xAA, ...body, crc >> 8, crc & 0xFF, 0xEF]);
}


const LOADER_REFERENCE = {"project": "WaveX UV-32", "license": "GPL-3.0", "commit": "177f0c0f114f2914e56af740c8b5e8984aa174b6", "path": "index.html", "sha256": "074b21c26711de13cecb97841ac50d3ce9d19272de2545c492d1f0bc09966c39", "local_reference_sha256": "4c185f3038af9e709f238c9dd8732c1587c5a7578aaf32b9c0f75ad12ab4cc8b", "retained_functions": ["crc16", "scramble", "packFrame"], "adaptations": "Classic-only embedded payload, SHA/vector/bounds checks, no retry after uncertain page outcome, explicit application readiness query, local progress/report UI"};
const APP_START = 0x08001000, APP_END = 0x0801f000;
const VERSION = '1.1.42';
// First installation can erase settings banks and stream the captured seed.
// At most 24 nine-byte queries fit below the radio's 256-byte startup queue.
const DEFAULT_TIMING = Object.freeze({look:8000,find:150000,enterEvery:30,settle:120,
  reply:2000,write:6000,end:700,bootDelay:1000,bootEvery:5000,bootWait:120000});
const STATUS = Object.freeze({225:'damaged or wrong-sized frame',226:'block out of order',
  227:'storing the block failed',229:'command not accepted now'});
const hex = b => Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
const ascii = text => Uint8Array.from(text,c=>c.charCodeAt(0));
const failure = (code,message,detail={}) => Object.assign(new Error(message),{code,detail});

async function validateFirmware(image,manifest) {
  if(!(image instanceof Uint8Array) || !manifest || manifest.version!==VERSION ||
     manifest.applicationStart!==APP_START || manifest.applicationEndExclusive!==APP_END ||
     !/^[0-9a-f]{64}$/.test(manifest.sha256||'') || manifest.bytes!==image.length)
    throw failure('IMAGE_METADATA','The embedded firmware identity is invalid.');
  const pages=Math.ceil(image.length/PKG);
  if(pages<5 || pages>MAX_BLOCKS || image.length>APP_END-APP_START || image.length<8)
    throw failure('IMAGE_SIZE','The firmware is outside the application flash bounds.');
  const view=new DataView(image.buffer,image.byteOffset,image.byteLength);
  const stack=view.getUint32(0,true),reset=view.getUint32(4,true);
  if(stack!==0x20002000 || !(reset&1) || (reset&~1)<APP_START || (reset&~1)>=APP_START+image.length)
    throw failure('IMAGE_VECTORS','The firmware stack or reset vector is invalid.');
  if(manifest.pages!==pages || manifest.stackPointer!==stack || manifest.resetVector!==reset)
    throw failure('IMAGE_METADATA','The firmware vectors differ from the package manifest.');
  if(!globalThis.crypto?.subtle)throw failure('CRYPTO_UNAVAILABLE','This browser cannot verify the firmware SHA-256. Use current Chrome or Edge.');
  const digest=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',image)));
  if(digest!==manifest.sha256)throw failure('IMAGE_HASH','The embedded firmware SHA-256 does not match. Nothing was flashed.');
  return {bytes:image.length,pages,sha256:digest,stackPointer:stack,resetVector:reset};
}

class SerialLink {
  constructor(port,report,update,signal) {
    this.port=port;this.report=report;this.update=update;this.signal=signal;
    this.buffer=[];this.error=null;this.pendingRead=null;this.ended=false;
    this.reader=null;this.writer=null;this.opened=false;this.allowGlitches=true;this.closing=false;
  }
  check() { if(this.signal?.aborted)throw failure('CANCELLED','Stop requested. No further loader commands will be sent.'); }
  trace(direction,bytes) {
    const t=this.report.trace;t.events.push({direction,atMs:Math.round(performance.now()-this.report._start),hex:hex(bytes)});
    if(t.events.length>2048){t.events.shift();t.droppedEvents++;}
  }
  async native(name,operation) {
    this.report.nativePending=name;this.update();
    try{return await operation();}finally{this.report.nativePending=null;this.update();}
  }
  async open() {
    this.check();await this.native('open',()=>this.port.open({baudRate:BAUD,dataBits:8,stopBits:1,parity:'none',flowControl:'none',bufferSize:65536}));
    this.opened=true;this.report.cleanup.opened=true;this.check();
    // Preserve the pinned cable flasher's single line-setting operation. No
    // DTR/RTS pulsing or adapter-dependent reset sequence is introduced.
    if(this.port.setSignals)try{await this.native('setSignals',()=>this.port.setSignals({dataTerminalReady:true,requestToSend:true}));this.report.signalsSet=true;}
    catch(error){this.report.signalWarning=String(error.message||error);}
    this.check();this.reader=this.port.readable.getReader();this.writer=this.port.writable.getWriter();
  }
  more() {
    if(this.pendingRead)return this.pendingRead;
    this.report.readerPending=true;
    this.pendingRead=Promise.resolve().then(()=>this.reader.read()).then(({value,done})=>{
      if(done){this.ended=true;return;}
      if(value?.length){
        this.trace('rx',value);
        if(this.buffer.length+value.length>8192)throw failure('RX_OVERFLOW','The cable returned excess data.');
        this.buffer.push(...value);
      }
    }).catch(async error=>{
      if(this.allowGlitches && /^(BreakError|FramingError|ParityError|BufferOverrunError)$/.test(error?.name||'') && (this.report.lineGlitches||0)<20){
        this.report.lineGlitches=(this.report.lineGlitches||0)+1;
        try{this.reader.releaseLock();await pause(20);if(!this.closing)this.reader=this.port.readable.getReader();}catch(next){this.error=next;}
      }else this.error=error;
    }).finally(()=>{this.pendingRead=null;this.report.readerPending=false;});
    return this.pendingRead;
  }
  async read(count,ms) {
    const end=performance.now()+Math.max(0,ms);
    while(this.buffer.length<count){
      this.check();if(this.error)throw this.error;if(this.ended)throw failure('DISCONNECTED','The cable stream ended.');
      const left=end-performance.now();if(left<=0)break;
      let timer;
      try{await Promise.race([this.more(),new Promise(resolve=>{timer=setTimeout(resolve,left);})]);}
      finally{clearTimeout(timer);}
    }
    this.check();if(this.error)throw this.error;
    return Uint8Array.from(this.buffer.splice(0,Math.min(count,this.buffer.length)));
  }
  takeAll(){return Uint8Array.from(this.buffer.splice(0));}
  async write(bytes){this.check();if(this.error)throw this.error;this.trace('tx',bytes);await this.native('write',()=>this.writer.write(bytes));}
  async close(){
    this.closing=true;this.allowGlitches=false;const c=this.report.cleanup;
    if(this.reader){
      try{await this.native('reader.cancel',()=>this.reader.cancel());c.readerCancelled=true;}catch(e){c.errors.push('reader.cancel: '+String(e.message||e));}
      try{this.reader.releaseLock();c.readerReleased=true;}catch(e){c.errors.push('reader.release: '+String(e.message||e));}
    }
    if(this.writer)try{this.writer.releaseLock();c.writerReleased=true;}catch(e){c.errors.push('writer.release: '+String(e.message||e));}
    if(this.opened)try{await this.native('port.close',()=>this.port.close());c.portClosed=true;}catch(e){c.errors.push('port.close: '+String(e.message||e));}
    c.complete=!this.opened || c.portClosed;this.update();
  }
}

async function response(link,timeout) {
  const end=performance.now()+timeout,seen=[];
  while(performance.now()<end && seen.length<256){
    const part=await link.read(1,end-performance.now());if(!part.length)break;
    seen.push(part[0]);if(part[0]!==0xaa)continue;
    const rest=await link.read(7,Math.max(0,end-performance.now()));seen.push(...rest);
    if(performance.now()>=end)return {kind:'timeout',hex:hex(seen)};
    if(rest.length!==7)return {kind:'invalid',hex:hex(seen)};
    const frame=Uint8Array.from(seen.slice(-8));
    if(frame[3] || frame[4] || frame[7]!==0xef || crc16(frame.subarray(1,5))!==((frame[5]<<8)|frame[6]))
      return {kind:'invalid',hex:hex(seen)};
    return {kind:'frame',command:frame[1],status:frame[2],hex:hex(seen)};
  }
  return {kind:seen.length?'invalid':'timeout',hex:hex(seen)};
}

async function command(link,report,step,cmd,arg,data,timeout,retries=1) {
  for(let attempt=1;attempt<=retries;attempt++){
    link.check();const stray=link.takeAll();
    const item={step,command:cmd,argument:arg,attempt,strayBeforeHex:hex(stray),sent:false};report.commands.push(item);
    await link.write(packFrame(cmd,arg,data));item.sent=true;
    const reply=await response(link,timeout);item.reply=reply;
    if(reply.kind!=='frame' || reply.command!==cmd)
      throw failure(reply.kind==='timeout'?'LOADER_TIMEOUT':'LOADER_FRAME','No valid acknowledgement for '+step+'. The outcome of that command is unconfirmed.',{step,argument:arg,reply});
    if(reply.status===6)return reply;
    // E1 explicitly means the frame was rejected before use. No retry follows
    // a lost ACK, E2 or a failed write: stored state may be uncertain.
    if(reply.status===0xe1 && attempt<retries){await pause(250);continue;}
    throw failure('LOADER_REFUSED','Loader refused '+step+': '+(STATUS[reply.status]||('status '+reply.status.toString(16)))+'.',{step,argument:arg,status:reply.status});
  }
}

async function enterLoader(link,report,timing,update){
  const frame=packFrame(0x42,0,[]);let tail=[];
  for(const duration of [timing.look,timing.find]){
    const end=performance.now()+duration;
    report.phase=duration===timing.look?'looking-for-loader':'waiting-for-power-cycle';update();
    while(performance.now()<end){
      link.check();await link.write(frame);report.enterRequests++;
      const got=await link.read(4096,Math.min(timing.enterEvery,Math.max(0,end-performance.now())));
      tail.push(...got);
      for(let i=0;i+8<=tail.length;i++){
        const f=tail.slice(i,i+8);
        if(f[0]!==0xaa || f[1]!==0x42 || f[3] || f[4] || f[7]!==0xef || crc16(f.slice(1,5))!==((f[5]<<8)|f[6]))continue;
        if(f[2]!==6 && f[2]!==0xe5)throw failure('LOADER_REFUSED','The loader refused entry.',{status:f[2]});
        report.loaderEntryStatus=f[2];await pause(timing.settle);link.takeAll();link.allowGlitches=false;return;
      }
      tail=tail.slice(-7);
    }
  }
  throw failure('LOADER_NOT_FOUND','No loader reply. Check the cable, then turn the radio off and on during a new attempt.');
}

async function confirmBoot(link,report,timing,update){
  report.phase='checking-application';update();await pause(timing.bootDelay);link.takeAll();
  const end=performance.now()+timing.bootWait;let line='',overlong=false;
  while(performance.now()<end){
    link.check();await link.write(ascii('?CLASSIC\n'));report.bootQueries++;
    const until=Math.min(end,performance.now()+timing.bootEvery);
    while(performance.now()<until){
      const part=await link.read(1,until-performance.now());if(!part.length)break;
      if(part[0]===10){
        if(overlong){line='';overlong=false;continue;}
        const text=line.replace(/\r$/,'');line='';
        if(text==='#CLASSIC READY '+VERSION){report.bootResponse=text;report.applicationReady=true;return;}
        if(text.startsWith('#CLASSIC ERROR '))throw failure('APPLICATION_ERROR','Classic reported an initialization error: '+text.slice(15),{response:text});
        if(text.startsWith('#CLASSIC READY '))throw failure('APPLICATION_VERSION','The radio reported a different Classic version.',{response:text});
      }else if(line.length<256){line+=String.fromCharCode(part[0]);}else{overlong=true;}
    }
  }
  throw failure('APPLICATION_UNCONFIRMED','Every firmware page was acknowledged, but Classic startup was not confirmed. Check the radio screen and save this report.');
}

async function flashFirmware(port,image,manifest,{signal,onUpdate=()=>{},timing={}}={}){
  const limits={...DEFAULT_TIMING,...timing};
  for(const value of Object.values(limits))if(!Number.isFinite(value)||value<0)throw failure('TIMING','Invalid loader timing.');
  const report={kind:'uv32-classic-flash-v1',toolVersion:VERSION.replace(/-dev$/, ''),firmware:structuredClone(manifest),loaderReference:LOADER_REFERENCE,
    startedAt:new Date().toISOString(),completed:false,phase:'validating',blocksAcknowledged:0,attemptedBlock:null,
    enterRequests:0,bootQueries:0,applicationReady:false,restartRequested:false,finishAcknowledged:false,
    nativePending:null,readerPending:false,commands:[],trace:{events:[],droppedEvents:0},
    cleanup:{opened:false,readerCancelled:false,readerReleased:false,writerReleased:false,portClosed:false,complete:false,errors:[]},
    timeoutPolicy:'Response waits are bounded. Native open/write/cancel/close promises depend on the browser and cable driver; Stop cannot forcibly settle them. No page is retried after an unknown outcome.',
    hardwareRFVerified:false,firmwareReadbackVerified:false,_start:performance.now()};
  const update=()=>{try{onUpdate(report);}catch{}};update();let link;
  try{
    report.validation=await validateFirmware(image,manifest);update();
    if(signal?.aborted)throw failure('CANCELLED','Stopped before opening the cable.');
    link=new SerialLink(port,report,update,signal);report.phase='opening';update();await link.open();
    try{report.portInfo=port.getInfo?.()||{};}catch{}
    await enterLoader(link,report,limits,update);
    report.phase='initializing-loader';update();
    await command(link,report,'greeting',0x01,0,ascii('BOOTLOADER'),limits.reply,3);
    await command(link,report,'page count',0x04,0,[report.validation.pages],limits.reply,3);
    report.phase='flashing';update();
    for(let index=0;index<report.validation.pages;index++){
      link.check();report.attemptedBlock=index;update();
      const page=new Uint8Array(PKG).fill(255);page.set(image.subarray(index*PKG,Math.min(image.length,(index+1)*PKG)));
      scramble(page,index,report.validation.pages);
      await command(link,report,'page '+(index+1),0x03,index,page,limits.write,4);
      report.blocksAcknowledged=index+1;update();
    }
    report.imageAcknowledged=true;report.phase='restarting';update();
    // Reset can truncate its own response. Startup confirmation below is a
    // separate observation; missing finish ACK alone never means running.
    // A reset can also end Web Serial's readable stream with a line error.
    // Recover fresh streams here as during discovery, after every page ACK.
    // Page-transfer stream errors remain fatal and never trigger a retry.
    link.allowGlitches=true;
    report.restartRequested=true;
    try{await command(link,report,'restart',0x45,0,[],limits.end);report.finishAcknowledged=true;}
    catch(error){if(!['LOADER_TIMEOUT','LOADER_FRAME'].includes(error.code))throw error;report.finishResponseWarning=error.message;}
    await confirmBoot(link,report,limits,update);report.completed=true;report.phase='complete';update();
  }catch(error){
    report.error={code:error.code||error.name||'ERROR',message:String(error.message||error),detail:error.detail||null};
    report.phase=error.code==='CANCELLED'?'stopped':'failed';update();
  }finally{
    if(link)await link.close();else report.cleanup.complete=true;
    report.finishedAt=new Date().toISOString();report.elapsedMs=Math.round(performance.now()-report._start);delete report._start;update();
  }
  return report;
}

export {BAUD,PKG,MAX_BLOCKS,APP_START,APP_END,VERSION,LOADER_REFERENCE,DEFAULT_TIMING,
  crc16,scramble,packFrame,validateFirmware,flashFirmware};

export const manifest=Object.freeze({"version": "1.1.42", "binary": "Ham-Rx_Classic_1.1.42_UAT.bin", "sha256": "470aac236b73f3b6bd2902aef327371f4ed083d1da5a0402b486faef9a0d3a10", "bytes": 122364, "pages": 120, "stackPointer": 536879104, "resetVector": 134221841, "applicationStart": 134221824, "applicationEndExclusive": 134344704});
