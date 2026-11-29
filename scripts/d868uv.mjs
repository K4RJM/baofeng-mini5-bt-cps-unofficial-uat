// AT-D868UVE programming frames and the channel layout used by CPS 2.44.
import {with115200Serial} from './rt950-serial.mjs';

const BITMAP=0x024c1500, LIMIT=4000, BLOCK=16, RECORD=64, NAME=0x23;
const ascii=new TextEncoder();
const text=new TextDecoder('ascii');
const equal=(a,b)=>a.length===b.length&&a.every((byte,i)=>byte===b[i]);
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const fromHex=s=>Uint8Array.from(s.match(/../g),pair=>parseInt(pair,16));

function address(number){
  if(!Number.isInteger(number)||number<1||number>LIMIT)throw Error('Invalid D868UV channel number.');
  const index=number-1;
  return 0x00800000+Math.floor(index/128)*0x40000+(index%128)*RECORD;
}

function header(command,addr){
  return Uint8Array.of(command,addr>>>24,addr>>>16,addr>>>8,addr,BLOCK);
}

function checksum(frame){
  return frame.subarray(1,6+BLOCK).reduce((sum,byte)=>(sum+byte)&255,0);
}

async function readBlock(link,addr){
  const request=header(0x52,addr);
  await link.write(request);
  const reply=await link.readExactly(24,2500);
  if(reply[0]!==0x57||!equal(request.subarray(1),reply.subarray(1,6))||
      reply[22]!==checksum(reply)||reply[23]!==6)throw Error('Invalid channel read response at '+addr.toString(16)+'.');
  return reply.slice(6,22);
}

async function readRecord(link,number){
  const record=new Uint8Array(RECORD);
  for(let i=0;i<RECORD;i+=BLOCK)record.set(await readBlock(link,address(number)+i),i);
  return record;
}

async function session(port,operation){
  return with115200Serial(port,'AT-D868UV',async link=>{
    await link.write(ascii.encode('PROGRAM'));
    if(!equal(await link.readExactly(3,2500),Uint8Array.of(0x51,0x58,6)))throw Error('The radio did not acknowledge programming mode.');
    let failure;
    try{
      await link.write(Uint8Array.of(2));
      const id=await link.readExactly(16,2500);
      if(id[0]!==0x49||id[15]!==6||text.decode(id.slice(1,8))!=='D868UVE')throw Error('This workspace requires an AnyTone AT-D868UV.');
      return await operation(link,hex(id));
    }catch(error){failure=error;throw error;}
    finally{
      try{
        await link.write(ascii.encode('END'));
        if((await link.readExactly(1,2500))[0]!==6)throw Error('The radio did not acknowledge the end of programming.');
      }catch(error){if(!failure)throw error;}
    }
  });
}

function populated(bitmap){
  const ids=[];
  for(let i=0;i<LIMIT;i++)if(bitmap[i>>3]&(1<<(i%8)))ids.push(i+1);
  return ids;
}

export async function readChannels(port,progress=()=>{}){
  return session(port,async(link,identity)=>{
    const bitmap=new Uint8Array(512);
    for(let i=0;i<bitmap.length;i+=BLOCK)bitmap.set(await readBlock(link,BITMAP+i),i);
    const numbers=populated(bitmap),records=[];
    progress(0,numbers.length);
    for(const number of numbers){
      records.push({number,raw:hex(await readRecord(link,number))});
      progress(records.length,numbers.length);
    }
    return {format:'ham-rx-d868uv-channels-v1',identity,bitmap:hex(bitmap),records};
  });
}

export function openCapture(snapshot){
  if(snapshot?.format!=='ham-rx-d868uv-channels-v1'||!/^4944383638555645[0-9a-f]{14}06$/i.test(snapshot.identity)||
     typeof snapshot.bitmap!=='string'||!/^[0-9a-f]{1024}$/i.test(snapshot.bitmap)||!Array.isArray(snapshot.records))throw Error('Invalid D868UV channel backup.');
  const numbers=populated(fromHex(snapshot.bitmap));
  if(numbers.length!==snapshot.records.length||numbers.some((n,i)=>n!==snapshot.records[i]?.number||
     typeof snapshot.records[i].raw!=='string'||!/^[0-9a-f]{128}$/i.test(snapshot.records[i].raw)))throw Error('The channel backup is incomplete.');
  return snapshot;
}

function frequency(bytes){
  const digits=hex(bytes);
  return /^\d+$/.test(digits)?Number(digits)*10:null;
}

export function channelFields(record){
  const bytes=fromHex(record.raw),name=bytes.slice(NAME,NAME+16);
  const end=name.findIndex(b=>b===0||b===255);
  const rx=frequency(bytes.slice(0,4)),offset=frequency(bytes.slice(4,8)),shift=bytes[8]>>>6;
  let tx=null;
  if(shift===0)tx=rx;
  else if(rx!==null&&offset!==null&&shift<3)tx=rx+(shift===1?offset:-offset);
  return {number:record.number,name:text.decode(end<0?name:name.slice(0,end)),rx,tx,
    mode:['FM','DMR','FM + DMR RX','DMR + FM RX'][bytes[8]&3]};
}

export async function renameChannel(port,identity,record,name){
  if(typeof name!=='string'||!name.trim()||!/^[ -~]{1,16}$/.test(name))throw Error('Use 1–16 printable ASCII characters for the channel name.');
  const start=address(record.number);
  if(!/^[0-9a-f]{128}$/i.test(record.raw))throw Error('Invalid original channel record.');
  return session(port,async(link,radioId)=>{
    if(radioId!==identity)throw Error('The radio identification changed. Read the radio again.');
    const index=record.number-1,bitmap=await readBlock(link,BITMAP+Math.floor(index/128)*BLOCK);
    if(!(bitmap[(index>>3)%BLOCK]&(1<<(index%8))))throw Error('That channel is no longer programmed. Read the radio again.');
    const before=await readRecord(link,record.number);
    if(!equal(before,fromHex(record.raw)))throw Error('That channel has changed on the radio. Read it again before editing.');
    const after=before.slice();
    after.fill(0,NAME,NAME+16);
    after.set(ascii.encode(name),NAME);
    for(let i=32;i<RECORD;i+=BLOCK){
      const data=after.subarray(i,i+BLOCK);
      if(equal(before.subarray(i,i+BLOCK),data))continue;
      const frame=new Uint8Array(24);
      frame.set(header(0x57,start+i));frame.set(data,6);
      frame[22]=checksum(frame);frame[23]=6;
      await link.write(frame);
      if((await link.readExactly(1,2500))[0]!==6)throw Error('The radio did not acknowledge the name change. Read it again.');
    }
    if(!equal(await readRecord(link,record.number),after))throw Error('Readback did not match the edited channel. Read the radio again.');
    return {number:record.number,raw:hex(after)};
  });
}
