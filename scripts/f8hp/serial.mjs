// SPDX-License-Identifier: GPL-3.0-or-later
export async function withCable(port,run){
  await port.open({baudRate:115200,dataBits:8,stopBits:1,parity:'none',flowControl:'none',bufferSize:8192});
  let reader,writer,pending,failed=false,buffer=new Uint8Array();
  async function take(n,ms){
    if(failed)throw Error('Serial link closed.');
    const deadline=performance.now()+ms;
    while(buffer.length<n){
      let timer;
      pending??=reader.read();
      try{
        const r=await Promise.race([pending,new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Object.assign(Error('Radio timed out. Check the cable and power mode.'),{noBytes:!buffer.length})),Math.max(0,deadline-performance.now()));
        })]);
        pending=null;
        if(r.done)throw Error('Cable disconnected.');
        if(buffer.length+r.value.length>8192)throw Error('Unexpected serial traffic.');
        buffer=Uint8Array.from([...buffer,...r.value]);
      }finally{clearTimeout(timer);}
    }
    const result=buffer.slice(0,n);
    buffer=buffer.slice(n);
    return result;
  }
  async function write(data){
    if(failed)throw Error('Serial link closed.');
    let timer;
    try{
      await Promise.race([writer.write(data),new Promise((_,reject)=>{
        timer=setTimeout(()=>{failed=true;reject(Error('Serial write timed out. Check the radio before retrying.'));},5000);
      })]);
    }finally{clearTimeout(timer);}
  }
  try{
    await port.setSignals({dataTerminalReady:true,requestToSend:true});
    await new Promise(resolve=>setTimeout(resolve,200));
    reader=port.readable.getReader();
    writer=port.writable.getWriter();
    return await run({take,write});
  }finally{
    if(reader){await reader.cancel().catch(()=>{});reader.releaseLock();}
    if(writer){if(failed)await writer.abort().catch(()=>{});writer.releaseLock();}
    await port.close();
  }
}
