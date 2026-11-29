import test from 'node:test';
import assert from 'node:assert/strict';
import {channelFields,openCapture,readChannels,renameChannel} from '../scripts/d868uv.mjs';

const ascii=new TextEncoder();
function simulatedRadio(){
  const memory=new Map(), writes=[], commands=[];
  const bitmap=0x024c1500;
  memory.set(bitmap,Uint8Array.of(1,...Array(15).fill(0)));
  memory.set(bitmap+16,Uint8Array.of(1,...Array(15).fill(0)));
  const record=new Uint8Array(64).fill(0xa5);
  record.set([0x44,0x61,0x25,0x00,0x00,0x50,0x00,0x00,0x81]);
  record.fill(0,35,51);record.set(ascii.encode('Metro'),35);
  for(const base of [0x800000,0x840000])for(let i=0;i<64;i+=16)memory.set(base+i,record.slice(i,i+16));
  const id=Uint8Array.of(73,...ascii.encode('D868UVE'),0,...ascii.encode('V10244'),6);
  const state={badChecksum:false,rejectWrite:false,wrongReadback:false,closed:0};
  let input;
  const port={
    async open(settings){
      assert.equal(settings.baudRate,115200);
      this.readable=new ReadableStream({start(controller){input=controller;}});
      this.writable=new WritableStream({write(frame){
        commands.push(frame[0]);
        let reply;
        if(frame.length===7){assert.equal(new TextDecoder().decode(frame),'PROGRAM');reply=Uint8Array.of(81,88,6);}
        else if(frame.length===1){assert.equal(frame[0],2);reply=id;}
        else if(frame.length===3){assert.equal(new TextDecoder().decode(frame),'END');reply=Uint8Array.of(6);}
        else{
          const addr=new DataView(frame.buffer,frame.byteOffset).getUint32(1);
          assert.equal(frame[5],16);
          if(frame[0]===82){
            assert.equal(frame.length,6);reply=new Uint8Array(24);reply.set(frame);reply[0]=87;
            reply.set(memory.get(addr)||new Uint8Array(16),6);
            reply[22]=reply.slice(1,22).reduce((a,b)=>a+b,0)+(state.badChecksum?1:0);reply[23]=6;
          }else{
            assert.equal(frame[0],87);assert.equal(frame.length,24);assert.equal(frame[23],6);
            assert.equal(frame[22],frame.slice(1,22).reduce((a,b)=>a+b,0)&255);writes.push(addr);
            if(!state.rejectWrite&&!state.wrongReadback)memory.set(addr,frame.slice(6,22));
            reply=Uint8Array.of(state.rejectWrite?21:6);
          }
        }
        // Serial stream reads do not necessarily align with frames.
        input.enqueue(reply.slice(0,1));if(reply.length>1)input.enqueue(reply.slice(1));
      }});
    },
    async setSignals(){},async close(){state.closed++;}
  };
  return {port,memory,writes,commands,id,state};
}

test('D868 USB reads sparse banks, preserves the channel bytes, and verifies a two-block rename',async()=>{
  const {port,memory,writes,commands,state}=simulatedRadio();
  const snapshot=await readChannels(port);
  assert.deepEqual(openCapture(JSON.parse(JSON.stringify(snapshot))),snapshot);
  assert.deepEqual(snapshot.records.map(r=>r.number),[1,129]);
  const last=snapshot.records[1];
  assert.deepEqual(channelFields(last),{number:129,name:'Metro',rx:446125000,tx:441125000,mode:'DMR'});
  assert.deepEqual(writes,[]);
  const updated=await renameChannel(port,snapshot.identity,last,'New Channel 0123');
  assert.deepEqual(writes,[0x840020,0x840030]);
  assert.equal(channelFields(updated).name,'New Channel 0123');
  assert.equal(updated.raw.slice(0,70),last.raw.slice(0,70));
  assert.equal(updated.raw.slice(102),last.raw.slice(102));
  assert.equal(new TextDecoder().decode(memory.get(0x800020).slice(3,8)),'Metro');
  assert.equal(commands.at(-1),69);assert.equal(state.closed,2);
  assert.throws(()=>openCapture({...snapshot,records:[last]}),/incomplete/);
});

test('D868 rejects a different radio, corrupt reply, stale channel and invalid name',async()=>{
  const {port,memory,writes,commands,id,state}=simulatedRadio();
  const {identity,records}=await readChannels(port);
  const [record]=records;
  await assert.rejects(renameChannel(port,identity,record,'ABCDEFGHIJKLMNOPQ'),/1–16/);
  memory.get(0x800000)[12]^=1;
  await assert.rejects(renameChannel(port,identity,record,'New'),/changed/);
  memory.get(0x024c1500)[0]=0;
  await assert.rejects(renameChannel(port,identity,record,'New'),/no longer/);
  state.badChecksum=true;
  await assert.rejects(readChannels(port),/Invalid channel read/);
  id[3]=55;
  await assert.rejects(readChannels(port),/requires an AnyTone/);
  assert.equal(commands.at(-1),69);assert.deepEqual(writes,[]);
});

test('a failed write or mismatched readback never reports success or retries the write',async()=>{
  for(const error of ['rejectWrite','wrongReadback']){
    const {port,writes,state,commands}=simulatedRadio();
    const {identity,records}=await readChannels(port);
    state[error]=true;
    await assert.rejects(renameChannel(port,identity,records[0],'Test'),/acknowledge|Readback/);
    assert.deepEqual(writes,[0x800020]);assert.equal(commands.at(-1),69);
  }
});
