// SPDX-License-Identifier: GPL-3.0-or-later
// KDH framing adapted from Ham-Rx Universal 1.3.2 and FlintWave 19e7849.
// The CPS extension is specific to Ham-Rx BF-F8HP Pro.
export const previous = Object.freeze({
  version:'0.54.13',
  firmware:'ab3d4583048a75e96c100243af68394cc883fa1a27df8898aace5f201b8e9d17',
  fonts:'1b8c8a2b4dc0da9faf4c8d629b876b1377830c66f6442cab135840136d517469'
});
export const classic14 = Object.freeze({
  version:'0.54.14',
  firmware:'13729d03b16726a8cb386ad27db0a9c4047b2a9d1bc06886dd37f576c427898d',
  fonts:previous.fonts
});
export const classic15 = Object.freeze({
  version:'0.54.15',
  firmware:'38a0bdd3213c9fe3d1cf5138afa2741c724552f30cc8b6edb62eea6abe8cff74',
  fonts:previous.fonts
});
export const classic16 = Object.freeze({
  version:'0.54.16',
  firmware:'8805bedbe3df4e1201c2b137634cc90f0c5856752c1791809549217e578625b8',
  fonts:previous.fonts
});
export const classic17 = Object.freeze({
  version:'0.54.17',
  firmware:'6be8de404c5b271fdd46dd66b8b6609b12355048697c7753df1708938984d8da',
  fonts:previous.fonts
});
const classic18 = Object.freeze({
  version:'0.54.18',
  firmware:'5c50b6b61e22147da6161b30805cb9454edb1cc2bd18ac347e9b64eb14d6223d',
  fonts:previous.fonts
});
const probe=Object.freeze({
  version:'0.54.19',
  firmware:'54308f7a129b5df26fe55444cfcac5cfb2a6771b7aa156dbbafedcff66c2aad0',
  fonts:previous.fonts,
  diagnostic:true
});
const readings=Object.freeze({
  version:'0.54.20',
  firmware:'6325db072373caff432bc9536cb4956bb03919b16291038942d8b044c7fa71d5',
  fonts:previous.fonts,
  diagnostic:true
});
const pageCheck=Object.freeze({
  version:'0.54.21',
  firmware:'7560adb0f305bb80b71322163f514505255c5a784c7d995a767d2ed48933f5ff',
  fonts:previous.fonts,
  diagnostic:true
});
const audioCheck=Object.freeze({
  version:'0.54.22',
  firmware:'4206ae5c31bc8ed45ed1580f99a4ff03f38e0ff752034a083137453020b47e41',
  fonts:previous.fonts,
  diagnostic:true
});
const classic23 = Object.freeze({
  version:'0.54.23',
  firmware:'d8ad037ae2b2f36261665850b6cf3d3b7ec4a765b96eb2ff01932e3b4d6c52eb',
  fonts:previous.fonts
});
const classic24 = Object.freeze({
  version:'0.54.24',
  firmware:'65432e1e94e68a6e49d73ab2f7972a73d359bc44b63a44f0a48baecf5df693f4',
  fonts:previous.fonts
});
const classic25 = Object.freeze({
  version:'0.54.25',
  firmware:'d857b15494ea24d96898be6b212684a3ded214777ab22f85a0c0e8b77d70bb7f',
  fonts:previous.fonts
});
const classic26 = Object.freeze({
  version:'0.54.26',
  firmware:'d485ded0eca581a7b2a352b53977f2bf8a10ca240a673fe79f98c126c776a6dd',
  fonts:previous.fonts
});
const classic27 = Object.freeze({
  version:'0.54.27',
  firmware:'f4a428e039254f027ce6a3a958e29c4b57f50fa102dbdc72893464c4f68aa953',
  size:122880,
  fonts:previous.fonts
});
const classic28 = Object.freeze({
  version:'0.54.28',
  firmware:'afd2de606432e0406e17b7fd0cbc7717a5e4c43998b1619f7faf4a96019eb1b7',
  size:122880,
  fonts:previous.fonts
});
const classic29 = Object.freeze({
  version:'0.54.29',
  firmware:'aaebcce1be9264c2d521284a78df217b847bed4944fb52acffa7af494e88e198',
  size:122880,
  fonts:previous.fonts
});
const classic30 = Object.freeze({
  version:'0.54.30',
  firmware:'54ca275b90e250da2ccff5206b5cdb24f6302a7ffe11593777966c98709d86ba',
  size:122880,
  fonts:previous.fonts
});
const classic31 = Object.freeze({
  version:'0.54.31',
  firmware:'f67528822b5b69417faee1bf704b487e48ab59676c459ffc87928667ee44d66e',
  size:122880,
  fonts:previous.fonts
});
const scanFix=Object.freeze({
  version:'0.54.32',
  firmware:'17f6eb215b6b100a767890e3ba673f6de5cfac45f8d8cd66b9e1ba02dcbe77bc',
  size:122880,
  fonts:previous.fonts
});
const classic33=Object.freeze({version:'0.54.33',firmware:'ac6bcad7909be712671589d4d00b713396c05308c90b2c3ee899700dd90f9e22',size:122880,fonts:previous.fonts});
const classic34=Object.freeze({version:'0.54.34',firmware:'fe9251ca31e8d8602c0887eac937c041222f71b8b9a13cfa72fdc90db8fe2a7e',size:122880,fonts:previous.fonts});
const classic35=Object.freeze({version:'0.54.35',firmware:'0ba80311b4bba3cb49778d94666a40d44c6231c58d69795c017b3b4f8c967593',size:122880,fonts:previous.fonts});
const classic36=Object.freeze({version:'0.54.36',firmware:'cc9bbcd3a6abf576b9d33b287179b059de56ea3105a6f5a51ab3c5ce535804b1',size:122880,fonts:previous.fonts});
const classic37=Object.freeze({version:'0.54.37',firmware:'daecf50aa0940d8b848aff132b87683f30371e586ba00b21bcd8daec31446701',size:122880,fonts:previous.fonts});
const classic38=Object.freeze({version:'0.54.38',firmware:'ab65581447300d761bb5317accf99c8f85321ab8ff5012bbb4c62531c2ff23a6',size:122880,fonts:previous.fonts});
const classic41=Object.freeze({version:'0.54.41',firmware:'71538febbb3774b73c072d8341d82fac543680ea5b73bb3e5f0ad3af27935915',size:122880,fonts:previous.fonts});
const classic42=Object.freeze({version:'0.54.42',firmware:'80bbefe3f686a733a0bf9cba4e03df9493ca1704477f8ffc1d43a20c2e3b7883',size:122880,fonts:previous.fonts});
const classic43=Object.freeze({version:'0.54.43',firmware:'339215a95989f39b70ad2ebf9138e662d02ce79485e160af9e8c2a50e423a8e2',size:122880,fonts:previous.fonts});
const classic44=Object.freeze({version:'0.54.44',firmware:'970fa314bfb865649d32c245dcef3ca16d9701242ab78ef3c4e067e572320dab',size:122880,fonts:previous.fonts,tools:'8064c89d53b045a350f4df0cf0f31e3678a7b06c02ac87eb1bec9733682c5625',toolSize:7488,toolBlock:2048});
export const release=Object.freeze({version:'0.54.45',firmware:'68932518394180dab966411e89d78cddbf454ed7f7e8907c7187e8942d66a38a',size:122880,fonts:previous.fonts,tools:'a9a2b5ca3d81bf6e5a4ca95a1eb02e60851bdd340fccc2cf8cc90443f7fb5909',toolSize:7744,toolBlock:2304});
export const builds=Object.freeze([release,classic44,classic43,classic42,classic41,classic38,classic37,classic36,classic35,classic34,classic33,scanFix,classic31,classic30,classic29,classic28,classic27,classic26,classic25,classic24,classic23,classic18,audioCheck,pageCheck,readings,probe,classic17,classic16,classic15,classic14,previous]);
// B uses its own application, hardware drivers and CPS identity. The
// historical NRF builds remain a separate list for rollback.
export const nrfb=Object.freeze({variant:'NRFB',version:'0.54.43',firmware:'02b29562c7b26d8654985b195e5fbd3e18350831ca3fc65008537fa071929987',size:122880,fonts:release.fonts});
const identity=build=>ascii((build===nrfb?'HRV1B':'HRV1V')+build.version+'<?F1');
export function selectBuild(params,variant){
  const pins=params.getAll('build');
  if(variant==='NRFB'){
    if(!pins.length||(pins.length===1&&pins[0]===nrfb.version))return nrfb;
    return;
  }
  if(variant!=='NRF')return;
  if(!pins.length)return release;
  if(pins.length===1)return builds.find(b=>b.version===pins[0]);
}
const ascii = text => new TextEncoder().encode(text);
const bytes = (...args) => Uint8Array.of(...args);
const same = (a,b) => a.length===b.length && a.every((v,i)=>v===b[i]);
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
const check = (ok,reason) => { if(!ok)throw Error(reason); };
export async function hash(data){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function validateFirmware(image,build=release){
  check(build===nrfb||builds.includes(build),'Unrecognized build.');
  check(image.length===(build.size??122820) && await hash(image)===build.firmware,'Firmware integrity check failed. Reload UAT.');
}
export async function validate(image,pack,build=release){
  await validateFirmware(image,build);
  check(pack.length===49152 && await hash(pack)===build.fonts,'Font integrity check failed. Reload UAT.');
}
function crc(data){
  let sum=0;
  for(const b of data){
    sum^=b<<8;
    for(let bit=0;bit<8;bit++) sum=((sum<<1)^((sum&32768)?0x1021:0))&65535;
  }
  return sum;
}
export function frame(cmd,index,data){
  const body=bytes(cmd,index,data.length>>8,data.length,...data), c=crc(body);
  return bytes(0xaa,...body,c>>8,c,0xef);
}
export function fontFrame(i,data){
  check(Number.isInteger(i)&&i>=0&&i<1536&&data.length===32,'Invalid font block.');
  return storageFrame(i,data);
}
function storageFrame(i,data){
  const msg=bytes(88,72,70,49,i,i>>8,~i,~(i>>8),...data);
  let c=0;
  for(const x of msg)c=Math.imul(c,33)^x;
  return bytes(...msg,c,c>>>8,c>>>16,c>>>24);
}
async function kdh(io,cmd,seq,data){
  const timeout=cmd===69?10000:3500;
  await io.write(frame(cmd,seq,data));
  // A reboot can cut the final reply short. Never retransmit 0x45.
  // Treat silence or a truncated positive reply as missing, never as an ACK.
  const received=[],expected=frame(69,6,[]);
  async function part(n,ms){
    if(cmd!==69)return io.take(n,ms);
    const out=new Uint8Array(n),until=performance.now()+ms;
    for(let i=0;i<n;i++){
      try{out[i]=(await io.take(1,Math.max(1,until-performance.now())))[0];}
      catch(e){
        if(e.noBytes===true&&received.length<expected.length&&received.every((b,j)=>expected[j]===b))return null;
        throw e;
      }
      received.push(out[i]);
    }
    return out;
  }
  const head=await part(5,timeout);
  if(!head)return false;
  const n=head[3]*256+head[4];
  check(head[0]===170&&n<=64,'Unexpected bootloader response. Check update mode.');
  const tail=await part(n+3,1500);
  if(!tail)return false;
  check(tail[n+2]===239,'Invalid bootloader trailer. Keep the cable connected and check the radio.');
  const status=head[1]===cmd?head[2]:head[1];
  const valid=crc([...head.slice(1),...tail.slice(0,n)])===tail[n]*256+tail[n+1];
  // A fixed-length, otherwise exact
  // positive ACK may be logged as uncertain after a write. Never count it as verified.
  if(!valid&&n===0&&head[1]===cmd&&head[2]===6&&(cmd===3||cmd===69)){
    // A damaged status byte can make an error frame resemble a positive reply.
    for(let error=0xe1;error<=0xe5;error++){
      check(crc([cmd,error,0,0])!==tail[0]*256+tail[1]&&crc([error,6,0,0])!==tail[0]*256+tail[1],
        'Damaged loader reply matches a rejection. Check the radio before retrying.');
    }
    return 'uncertain';
  }
  check(valid,'Invalid bootloader checksum. No valid acknowledgement for command '+cmd+'.');
  const conflictingError=head[2]>=0xe1&&head[2]<=0xe5&&head[2]!==0xe2;
  if(cmd===3&&status===0xe2&&!conflictingError)return 'retry';
  check(head[1]===cmd&&head[2]===6,'Loader rejected command '+cmd+' (0x'+status.toString(16)+')'+(cmd===3?' at block '+(seq+1):'')+'. Keep the cable connected and check the radio.');
  if(cmd===1)return Array.from(tail.subarray(0,n),b=>b.toString(16).padStart(2,'0')).join('');
  return true;
}
// Non-programming probe. Never send a transfer count, data or finalization.
export async function checkLoader(io){
  return kdh(io,1,0,ascii('BOOTLOADER'));
}
async function flash(io,image,progress,pause,weight,session){
  progress('Checking the bootloader',0);
  const payloadHex=await checkLoader(io);
  progress('Preparing firmware transfer',0);
  await kdh(io,4,0,bytes(120));
  const uncertain=[],retried=[];
  for(let i=0;i<120;i++){
    const block=new Uint8Array(1024);
    block.set(image.subarray(i*1024,(i+1)*1024));
    for(let attempt=1;;attempt++){
      const outcome=await kdh(io,3,i,block);
      if(outcome==='uncertain')uncertain.push(i+1);
      if(outcome!=='retry')break;
      check(attempt<3,'The loader rejected block '+(i+1)+' three times (0xE2). Keep power connected and retry the complete firmware installation in update mode.');
      retried.push(i+1);
      progress('Retrying block '+(i+1)+' after a data error · '+attempt+' / 2',weight*i/120);
      await pause(100);
    }
    progress('Writing firmware · '+(i+1)+' / 120'+(uncertain.length?' · '+uncertain.length+' reply warnings':''),weight*(i+1)/120);
    await pause(20);
  }
  progress('120 / 120 blocks sent. Waiting up to 10 seconds for restart. Keep the cable connected.',weight);
  let end;
  try{end=await kdh(io,69,0,bytes());}
  catch(error){
    // Web Serial can report a break precisely when the loader resets.
    // Record only the completed block transfer. Do not infer final success.
    if(session&&(error.name==='BreakError'||/^Break received\.?$/i.test(error.message))){
      session.pendingTransfer={payloadHex,blocksAcknowledged:120-uncertain.length,
        finalAck:false,unverifiedBlocks:uncertain,retriedBlocks:retried,finalChecksumWarning:false};
      throw Error('The cable reported a break during restart. Check Radio Info before continuing.');
    }
    throw error;
  }
  const finalAck=end===true;
  const evidence={payloadHex,blocksAcknowledged:120-uncertain.length,finalAck,
    unverifiedBlocks:uncertain,retriedBlocks:retried,finalChecksumWarning:end==='uncertain'};
  if(session)session.pendingTransfer=evidence;
  if(finalAck&&session)session.flash=evidence;
  return evidence;
}
// Use two firmware-tag reads after a missing final reply. No font or channel access.
async function confirmStartup(io,build,transfer,session){
  for(let i=0;i<2;i++){
    check(same(await read(io,0x4856,16),identity(build)),'The running version does not match V'+build.version+'.');
    if(['0.54.42','0.54.43','0.54.44','0.54.45'].includes(build.version)){
      await io.write(ascii('ZRM1'));
      const sample=await io.take(10,800);
      const sp=sample[8]|sample[9]<<8;
      check(same(sample.slice(0,4),ascii('ZRM1'))&&sp===(build.ramTest?0x7800:0x7820),'The running build differs from the selected build. Check Radio Info.');
    }
  }
  transfer.versionReadBack=build.version;
  if(session)session.flash=transfer;
}
async function recoverStartup(io,progress,pause,build,transfer,session){
  progress('Checking startup after an incomplete final reply. Reading V'+build.version+' over the cable. Keep connected.',.99);
  let opened=false,failure;
  try{
    for(let attempt=0;attempt<3;attempt++){
      try{await enter(io,false,progress,pause);opened=true;break;}
      catch(e){if(!e.greetingTimeout||attempt===2)throw e;await pause(500);}
    }
    await confirmStartup(io,build,transfer,session);
  }catch(e){
    failure=e;
    throw Error('All 120 blocks were sent. Startup unconfirmed. Check Radio Info before retrying. '+e.message);
  }finally{
    if(opened){
      try{await io.write(bytes(69));check((await io.take(1,1500))[0]===6,'Exit rejected.');}
      catch(e){if(!failure)throw Error('V'+build.version+' read back twice. Cable exit unconfirmed. Check the home screen.');}
    }
  }
}
// A normal loader ACK still finishes firmware-only without opening CPS.
export async function installFirmware(io,image,progress=()=>{},pause=wait,build=release,session){
  if(session){delete session.flash;delete session.pendingTransfer;}
  await validateFirmware(image,build);
  const transfer=await flash(io,image,progress,pause,.99,session);
  if(!transfer.finalAck)await recoverStartup(io,progress,pause,build,transfer,session);
  progress(transfer.unverifiedBlocks.length||transfer.finalChecksumWarning?'Transfer finished with warnings':transfer.finalAck?'Firmware acknowledged. Restart normally if needed.':'Startup confirmed by two cable reads. The radio may restart again.',1);
}
export async function read(io,address,length){
  const h=bytes(82,address>>8,address,length);
  await io.write(h);
  const r=await io.take(length+4,2000);
  check(same(r.subarray(0,4),h),'Unexpected readback address. Stopped.');
  return r.slice(4);
}
export async function enter(io,afterFlash,progress,pause){
  const count=afterFlash?30:1;
  if(afterFlash){
    progress('Firmware sent. If the radio stays in update mode, power it off and on normally now. Leave the cable connected.',.35);
    await pause(2500);
  }
  for(let attempt=0;attempt<count;attempt++){
    await io.write(ascii('PROGRAMBF5RTECHU'));
    try{
      check((await io.take(1,1600))[0]===6,'Unexpected radio greeting. Check the selected cable.');
      break;
    }catch(error){
      if(error.noBytes&&attempt+1===count)error.greetingTimeout=true;
      if(!error.noBytes||attempt+1===count)throw error;
      await pause(350);
    }
  }
  await io.write(ascii('F'));
  const bands=await io.take(16,2000);
  check(same(bands,bytes(1,54,1,116,4,0,5,32,2,0,2,96,0,3,80,3)),'Unrecognized BF-F8HP Pro band profile. Check radio identity before retrying.');
  await io.write(ascii('M'));
  check(same(await io.take(6,2000),ascii('5RTECH')),'Unexpected radio model. Check radio identity before retrying.');
  await io.write(bytes(83,69,78,68,18,13,10,10,16,3,13,2,17,12,18,10,17,6,4,14,2,9,13,0,0));
  check((await io.take(1,2000))[0]===6,'Radio declined programming mode.');
}
async function identify(io,build){
  for(let i=0;i<2;i++){
    check(same(await read(io,0x4856,16),identity(build)),'This radio needs Ham-Rx '+(build.variant??'NRF')+' V'+build.version+'. Verify the selected build and radio version.');
    check(same(await read(io,0x484d,16),bytes(72,82,53,1,196,96,21,0,83,70,68,80,0,1,1,255)),'Unexpected storage chip. No further writes.');
  }
}
async function block(io,i){
  const r=await read(io,0x8800+i,33);
  check(r[32]===165,'Storage read marker missing. Stopped.');
  return r.subarray(0,32);
}
async function fonts(io,pack,progress,build){
  const changed=[];
  const target=i=>pack.subarray(i*32,i*32+32);
  // Check the ENTIRE slot before sending the first programming frame.
  for(let i=0;i<1536;i++){
    const old=await block(io,i);
    if(!same(old,target(i))){
      check(old.every(b=>b===255),'Reserved storage contains different data at block '+i+'. Nothing was erased or replaced.');
      changed.push(i);
    }
    if(i%16===0)progress('Checking font storage',i/1536*.3);
  }
  if(changed.includes(0))changed.push(changed.shift());
  await identify(io,build);
  for(const [k,i] of changed.entries()){
    const data=target(i);
    await io.write(fontFrame(i,data));
    check((await io.take(1,3000))[0]===6,'Font write was not acknowledged at block '+i+'.');
    check(same(await block(io,i),data),'Font verification failed at block '+i+'. Stopped.');
    if(k%8===0)progress('Installing fonts · '+(k+1)+' / '+changed.length,.3+.45*(k+1)/changed.length);
  }
  const verify=new Uint8Array(pack.length);
  for(let i=0;i<1536;i++){
    verify.set(await block(io,i),32*i);
    if(i%16===0)progress('Verifying all 48 KiB',.75+.25*i/1536);
  }
  check(await hash(verify)===build.fonts,'Final font check failed.');
  return changed.length;
}
export async function install(io,image,pack,full,progress=()=>{},pause=wait,build=release,session){
  if(session){delete session.flash;delete session.pendingTransfer;}
  await validate(image,pack,build);
  const transfer=full?await flash(io,image,progress,pause,.34,session):null;
  const base=full ? .36 : 0;
  if(!full)progress('Connecting to Ham-Rx Classic',base);
  try{
    return await fontStage(io,pack,full,progress,pause,build,base,transfer,session);
  }catch(error){
    if(!full)throw error;
    const recovery=error.noBytes?' Check the cable and restart normally. Confirm the installed version before resuming fonts.':'';
    const note=transfer.finalAck?'Firmware acknowledged.':transfer.versionReadBack?'Startup confirmed.':'120 blocks sent. Startup unconfirmed.';
    throw new Error(note+' Font setup stopped. '+error.message+recovery,{cause:error});
  }
}
async function fontStage(io,pack,full,progress,pause,build,base,transfer,session){
  const recovering=full&&!transfer.finalAck;
  await enter(io,full,recovering?(_,n)=>progress('Checking startup before font setup. Keep connected.',n):progress,pause);
  let count,failure;
  try{
    if(recovering)await confirmStartup(io,build,transfer,session);
    await identify(io,build);
    count=await fonts(io,pack,(msg,n)=>progress(msg,base+n*(1-base)),build);
  }catch(e){failure=e;throw e;}finally{
    // E ends CPS and cannot program the radio. Never retry an uncertain write.
    try{
      await io.write(bytes(69));
      check((await io.take(1,2500))[0]===6,'Could not confirm programming mode exit. Power cycle and verify fonts.');
    }catch(e){
      if(!failure)throw e;
    }
  }
  progress((count?'Fonts installed and verified.':'Fonts already installed and verified.')+' Restart the radio normally.',1);
  return count;
}

// Paired NRF tools. Each published module owns its own blank-only slot.
export async function validateTools(data,build){
  check(builds.includes(build)&&build.tools&&data?.length===build.toolSize&&await hash(data)===build.tools,
    'NRF Sky View package mismatch. Reload UAT.');
}
export async function installTools(io,image,tools,pack,mode,progress=()=>{},pause=wait,build=release,session={}){
  check(['update','full','tools'].includes(mode),'Unknown NRF installation mode.');
  await validateTools(tools,build);
  if(mode==='full')await validate(image,pack,build);
  else await validateFirmware(image,build);
  delete session.flash;
  delete session.pendingTransfer;
  const transfer=mode==='tools'?null:await flash(io,image,progress,pause,.34,session);
  const base=transfer ? .36 : 0;
  await enter(io,!!transfer,progress,pause);
  let failure;
  try{
    if(transfer&&!transfer.finalAck)await confirmStartup(io,build,transfer,session);
    await identify(io,build);
    const end=mode==='full' ? .61 : 1;
    const count=tools.length/32;
    const chunk=i=>tools.subarray(32*i,32*i+32);
    const stage=(label,f)=>progress(label,base+(end-base)*f);
    const todo=[];
    for(let i=0;i<count;i++){
      const old=await block(io,build.toolBlock+i);
      if(!same(old,chunk(i))){
        check(old.every(b=>b===255),'Sky View slot has different data at block '+i+'. No storage erased. Save the diagnostic report.');
        todo.push(i);
      }
      if(i%8===0)stage('Checking Sky View + RX Info',.3*i/count);
    }
    await identify(io,build);
    for(const [k,i] of todo.entries()){
      await io.write(storageFrame(build.toolBlock+i,chunk(i)));
      check((await io.take(1,3000))[0]===6,'Sky View block '+i+' was not acknowledged.');
      check(same(await block(io,build.toolBlock+i),chunk(i)),'Sky View readback failed at block '+i+'.');
      if(k%4===0)stage('Installing Sky View + RX Info',.3+.4*(k+1)/todo.length);
    }
    const verify=new Uint8Array(tools.length);
    for(let i=0;i<count;i++){
      verify.set(await block(io,build.toolBlock+i),32*i);
      if(i%8===0)stage('Verifying Sky View + RX Info',.7+.3*i/count);
    }
    check(await hash(verify)===build.tools,'Sky View verification failed.');
    session.toolsVerified=true;
    if(mode==='full'){
      await fonts(io,pack,(s,n)=>progress(s,end+(1-end)*n),build);
      session.verified=true;
    }
  }catch(e){failure=e;throw e;}
  finally{
    try{
      await io.write(bytes(69));
      check((await io.take(1,2500))[0]===6,'Cable exit unconfirmed. Restart normally.');
    }catch(e){if(!failure)throw Error('Data verified. Exit unconfirmed. Power cycle the radio normally.');}
  }
  progress('Verified · restart normally to load Sky View and RX Info',1);
}
