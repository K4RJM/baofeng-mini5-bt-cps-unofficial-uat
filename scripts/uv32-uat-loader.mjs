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
const VERSION = '1.1.50';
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
    await confirmBoot(link,report,limits,update);
    report.phase='artwork';update();
    try{report.artwork=await installMascot(link,report);}
    catch(e){report.artwork='unconfirmed';report.artworkError=String(e.message||e);}
    report.completed=true;report.phase='complete';update();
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

// Matching Classic validates the whole image in RAM before any external write.
const mascot='121100BE77713F76456000A800554140720000020542660043555534750000542044445000057D6E0044150B0661405E15FE00555000905411455506015000415E8450057D0014441145060518140051825C320044444151490B114004825C043C02052414500D075115C65A140022417D02044000000604146A00D059707D06514000C608509251C458511538024500000AC84140073F52174531003702D3050308091004405250B5003B0C054A0B0541504000054414C141180115005371874FB0002A15411A144E0141824A0541DC14554303880DC502119C01424AD400512C00554110544100CB03F6454248320140C10ED30B3A004202494E4570044519044041022446414204D343505110401405A2140404222241A6055141401441404213050E0451122290222244114E010571483FC44150420F554441FC00460056424100850214C73E14410E05C94201555008015054C40042044BC7028F3B40410E5150490A111782000004C70204823A5411504134005500055445CD0A119B8200000624ED01843840058600F9020344114008CA034002C70C8428A0174550055482025141045785044112843C17F2045782044406144002030955554455555451423A0214840C07412030637300760117005128008402058D8806441D094301433414840417E902401A9802051D02005005621176014114504106D60244084555551401414666665C64148404EA02411C504000551C5522FA01AB0242004544150740003F003E024444555414526600003742840804821E526E22F704230124044113004002452255C60A466663850031442F84021B00C21F400805F90B244412148E0055545701333666A46333C4003113850824C6206000522500058600180012C9B50B144140024436BD000101A043714647740902741B0093C602C41A2250C7002225C4004D3E0444000181044366000643A036631173314D0214C606418D1910052200024400500BC4007F0644FE004554113603400686061337166666630BA300C604410617022500225C200089014701A50256B90354C6113A0100104133141600E50425BC0151CB17522085000555A9C40821162F02453C01348408C263D001366413314E01620446410801411850022508010009C4064166EF02541466640646C0088F01334446413374714427072108018A1985022567CB01E504B50134348204400873C10604446173714182000823880022008500500005200462217900471145F400820844E8666336CA02432507080B411CA052000440011D02472D009013745416840D36633F02B03336434140040809070717314104411404A102B3037314345146360241890481026777586634642603080B034114022BC3024100025E02367600171101CA0531144116636663846333410236676051C60009080D5371410E7005500011000054150247076661141844111190010B09637736B10302673665840C4100008E1100130000500417700504140582066641145541958400640B0967410A6641080F2444444C1345548902004110002222447302144414A054111366648C056341044866336641006142210044330400630054104C030D1500418650CB07D401415511148B092633C500980236342001122202242A001441411522220815054140141700405144405220004347144800456E41080137024102338B042101650012222115554411451C555241000901001215051068511002660512050041083170466633634A004E0541044130400000579301CE020053618512100415048C01000212C62260004104634343FE00CA02DC777414014104B701014E054C04C254410E400414048C01EC030A4241063684044366733658633771D300410614F7010404144228041445000051C1480F5114051100410E0709C0641144371777F101CA060412244100050005444482442C011111445005410EA04111501150410A24410A4E631E08D8038B0321158200448045000534444414530148140071410A0041440040E002500002244907CD091E06B1D206666142FB008201548902BA540605004C094B008602149F0016004901CD01114108417333B433370C0A31410006030006004D000401370000081305C80454A04144405214660154F90047760639044E0A2211503C011029410C4115070D154106444500441502214224145403F900FA06763333336713ED0B061448033E000548000004C20149410C04119B0044444400023024114145CC0300067363903333631606092415360268441145400604C201410A1085410005790014221165A601D641C402C60836830046C4088A03F80514052F0184001107410E86002814414202015048011773574002CF070A0037C40822FF02513215C700041442000A00061175411411410445CC018106090973B437768206425E00AD011439003C445048053600410E4C0344122941001422040036421033431F820A8A03C600FF008B050511408601410E1403444414240B008E224602410ACD0E1142228A011D0004548B014809411014051301A8001114441122241178144113411A9F018A017A04548475518304511400114110A4150470013114CF0311E5006C4117C81219001579018A01559141004140514A025541F800014110105166663471116A11420015A102448F118D0145017302114005555525000800505494015444411015411440410036AB004411150245AA024055411773360703097F0139055004505450850A0450F40063140041411441ED044114441504E5021542006500111744368C014410341000003900115055AC54554C01460536DA00508B0F5E15410849016F008402446A04411246840467404F000005140000545504004445558D410864C201410C05105112026411148E0100044102F2005028000517470750320050042014000555454201544422550C004366634A11140578100146CD014D04E5003601418044444150005176410262747402400415C1068703400370004116001504166637AD0B0450F3024504010300414102B215780240518A01430C44610303CE13F7001466433111115C1710620225087A0216EF0200004444445041400455CC5540DB00410A641507077806D041505136B601433401670E632C008402614000D0000300058D4F015549039B063140074110305140041334053C06500569460153144103764803E10105F41100CC0705440020057500410ED2406801413641001440000503F1F2005550051401DD00CD02870199E601555549090D003663320079410E10040A01BA01C406CF0155276F0027028E013615100070003404141400456101210611361C3140480BC2056E004451132C337143092C0044700204156D4500105405CC070506014106374814000141101700D4005088411140C40610000241009620290245014005020051A501D11C045444459900119E0040008F4A15A900A20637050644500D02A97D015150D70551A50F054100E7910047034A1315054507AA034502344440960951820014021445E36000220C10005440000817650CE14A0404544500140982043004444455410C4007110016142D130004BC012B0410B4024444712C08150540C207BB03880805AC1140C302081914A800555F0459310245054100560704BD0801EC454444028D03052F007F129F09FFDF036200CF003700800138000904BA0AAC04108803310441230441C00A91DA0A1400040D004451510B03980B4908550514555500145551341031BF080054447B0000A10044600244020006620A41870A02001A1F00450005710A027E70D701004A7E1D9005BA00006C4522000400150041724C444298222224D114BF0230044B02DE5557010500F2053801545A049D06B64543012E062200084110402200EF820489033A0252021577031C020700376803890341162141086604111456059A0905065139060039084117B609C406410A244B13411504BB4102750414890A07085006109202C34108C62050517004F202410E2F73004104D90208055041144444D9081B51406600670204000705045B7C024906050604EF09123B04421B050009004109001103400130D6513403410A050B0455410CE500DF41160506D40392004106504104F10A4205B50445000001410A40ED83202409020E044141063C092A04AD5405150800CD08540504014100F73B06D201410841940541203D02410881000E01455555505141027D79042146048202410C2A0ED00201D3DC03411451501B0242CC053804B642D509410A142A0E8E02514102EF1505160C0404410A2412058B024122DF0A020F049F05D0055300311B04820C9F31008206410AB006BC0F55558409D601BC040300474112243802080461411405444445BC0BC60D01D6400802030255000041820A9705970802410CF20204CB064150411276515A021604117706FD08C50821B7410CF204CB06117E0F5209044106ED350844BC04490924411A70044110BF99055B09410AC9048E0C4114014106194807445045014104450511BF4116FF048A01CD192C000D070503025F16004104BC045806410E12BD0442FB95094104404106CB08CF040A0641241D7D06117F0245022A02517004E741127C0241144241411401073C04A212C6065051154106413606C74B04DE01410C22211596047F092B050041062450042125017114A2005D004444110504410902BD0A0C4777002A000B00830A240504EE214D019E024102159F00740000284E447100F40100344007030004B71C1EB508670024FA02402E147F020A15842A42AA0022412241A614F701002A50050506415A1CFE440000E60041043B01D10000082A16E6457D00890400541F08FD04AB010100061224142211422138222422000C72072D0845503FA507C7020006B605210EBE004224E0111224224153027F02FB0A25000C05B40C3555000450000E54A414C7008D1F14500055FD000834181F42004B1B4701FA18FE0175002E175F0041CF174C01801600A6314000423405542F0E245903E91D0E4455FA00414020A51843005B25227A03002801003E74280255FE54F913B80165013F028034AC12AA07B3720BBA0955443E160E37437300610010655544473E0845524480444335555533443C3A';
export async function installMascot(link,report){
  async function ask(payload){
    await link.write(ascii('?LG'+payload+'\n'));
    const reply=String.fromCharCode(...await link.read(5,2000));
    return /^#LG[XYBK]\n$/.test(reply)?reply[3]:'X';
  }
  const status=await ask('');
  if(status==='Y')return 'present';
  if(status!=='B')return 'skipped';
  for(let i=0;i<116;i++){
    const code=(i+1).toString(16).padStart(2,'0').toUpperCase();
    const data=mascot.slice(i*64,i*64+64).padEnd(64,'0');
    const result=await ask(code+data);
    if(result!==(i===115?'Y':'K'))return 'unconfirmed';
    report.logoChunks=i+1;
  }
  return 'verified';
}
export const manifest=Object.freeze({"version": "1.1.50", "binary": "Ham-Rx_Classic_1.1.50_UAT.bin", "sha256": "504b8d78ff301962aedb61b04211ce2a87bc3aa0e1e1c09490051f4350c3931e", "bytes": 120692, "pages": 118, "stackPointer": 536879104, "resetVector": 134221841, "applicationStart": 134221824, "applicationEndExclusive": 134344704});
