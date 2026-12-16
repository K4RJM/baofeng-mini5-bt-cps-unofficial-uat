// All decoding, quantization and transfer stay in the programmer tab.
import {limitsKey,exchange,packet} from './uv32-ranges.mjs';
import {supportsNames} from './uv32-names.mjs';
const pixels=240*320,bytes=pixels+512;
export function crc32(data){
 let c=0xffffffff;
 for(const v of data){c^=v;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
 return ~c>>>0;
}
const rgb=n=>[(n>>11)*255/31,(n>>5&63)*255/63,(n&31)*255/31].map(Math.round);
const color=(r,g,b)=>((r&248)<<8)|((g&252)<<3)|(b>>3);
export function encode(data){
 if(data.length!==4*pixels)throw Error('Expected a 240 × 320 picture.');
 const codes=new Uint16Array(pixels),hist=new Uint32Array(65536),points=[];
 for(let i=0;i<pixels;i++){
  const j=i*4,n=color(data[j],data[j+1],data[j+2]);codes[i]=n;
  if(!hist[n]++)points.push([ ...rgb(n), n ]);
 }
 // Split the widest high-population colour box at its weighted median.
 function box(list){
  const lo=[255,255,255],hi=[0,0,0];let count=0;
  for(const p of list){
   count+=hist[p[3]];
   for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i]);}
  }
  const spans=hi.map((v,i)=>v-lo[i]),extent=Math.max(...spans);
  return {list,count,axis:spans.indexOf(extent),score:extent*Math.sqrt(count)};
 }
 const boxes=[box(points)];
 while(boxes.length<Math.min(256,points.length)){
  let index=0;for(let i=1;i<boxes.length;i++)if(boxes[i].score>boxes[index].score)index=i;
  const {list,axis,count}=boxes[index];list.sort((a,b)=>a[axis]-b[axis]);
  let cut=0,weight=0;
  while(cut<list.length-1&&weight<count/2)weight+=hist[list[cut++][3]];
  boxes[index]=box(list.slice(0,cut));boxes.push(box(list.slice(cut)));
 }
 const out=new Uint8Array(bytes),view=new DataView(out.buffer),map=new Uint8Array(65536);
 boxes.forEach(({list,count},id)=>{
  const sum=[0,0,0];
  for(const p of list){
   map[p[3]]=id;
   for(let k=0;k<3;k++)sum[k]+=p[k]*hist[p[3]];
  }
  view.setUint16(2*id,color(...sum.map(v=>Math.round(v/count))),true);
 });
 for(let i=0;i<pixels;i++)out[512+i]=map[codes[i]];
 return out;
}
export function preview(data){
 const out=new Uint8ClampedArray(4*pixels);
 const palette=Array.from({length:256},(_,i)=>[...rgb(data[i*2]+data[i*2+1]*256),255]);
 for(let i=0;i<pixels;i++)out.set(palette[data[512+i]],4*i);
 return out;
}
export function frame(slot,seq,data){
 if(![1,2].includes(slot)||!Number.isInteger(seq)||seq<0||seq>bytes/32||data?.length!==bytes)throw Error('Invalid picture slot or data.');
 const chunk=new Uint8Array(35);chunk.set([slot,seq>>8,seq]);
 if(seq)chunk.set(data.subarray((seq-1)*32,seq*32),3);
 else{chunk.set([72,82,80,49],3);new DataView(chunk.buffer).setUint32(7,crc32(data),true);}
 return '?PI'+packet(chunk);
}
export async function upload(ask,slot,data,progress=()=>{},version="1.1.75"){
 const header=frame(slot,0,data);
 if(!['1.1.75','1.1.76','1.1.77'].includes(version)||await ask('?CLASSIC')!=='#CLASSIC READY '+version)throw Error('Use Read Cable with Classic 1.1.75 through 1.1.77.');
 for(let i=0;i<=bytes/32;i++){
  const reply=await ask(i?frame(slot,i,data):header);
  if(reply!==(i===bytes/32?'#PIY':'#PIK'))throw Error('Picture unconfirmed. Restart the radio, stay on Home and use Read Cable. If refused again, the slot may contain other data.');
  if(i%16===0)progress(i,bytes/32);
 }
}
export function mountPictures(d,content,report){
 const el=(tag,text='')=>{const n=d.createElement(tag);n.textContent=text;return n;};
 const card=el('section');card.className='card';card.style.padding='1rem';
 card.append(el('h3','Startup pictures · Classic'));
 const state=report?.[limitsKey];
 if(!supportsNames(report)){
  card.append(el('p','To load two custom pictures, use Read Cable with Classic 1.1.75 through 1.1.77. Choose your startup screen on the radio under Menu → 4 Screen & Sound → 2 Power Display.'));
  content.append(card);return;
 }
 card.append(el('p','Choose Ham-Rx, Voltage, Baofeng, Custom 1 or Custom 2 on the radio under Menu → 4 → 2. A picture selected there overrides the stock logo setting below.'));
 const row=el('div'),canvas=el('canvas'),controls=el('div');
 row.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:1.25rem';
 controls.style.cssText='display:grid;gap:.65rem;justify-items:start;flex:1 1 16rem;min-width:0';
 canvas.width=240;canvas.height=320;canvas.style.cssText='background:black;width:150px;max-width:100%;border-radius:6px';
 canvas.setAttribute('aria-label','Startup picture preview');
 const file=el('input'),select=el('select'),btn=el('button','Upload to Custom 1'),status=el('div'),bar=el('progress');
 select.setAttribute('aria-label','Picture slot');btn.type='button';btn.disabled=true;
 for(const i of [1,2]){const option=el('option','Custom '+i);option.value=String(i);select.append(option);}
 select.onchange=()=>{btn.textContent='Upload to Custom '+select.value;};
 file.type='file';file.accept='image/png,image/jpeg,image/webp';file.style.maxWidth='100%';file.setAttribute('aria-label','Choose startup picture');
 status.setAttribute('role','status');bar.hidden=true;
 let data,revision=0;
 file.onchange=async()=>{
  const current=++revision,src=file.files[0];btn.disabled=true;data=null;bar.hidden=true;
  const ctx=canvas.getContext('2d');ctx.clearRect(0,0,240,320);status.textContent='';
  if(!src)return;
  try{
   if(!['image/png','image/webp','image/jpeg'].includes(src.type)||src.size>16*1024*1024)throw Error();
   const image=await createImageBitmap(src);
   try{
    if(revision!==current)return;
    const k=Math.min(240/image.width,320/image.height),w=image.width*k,h=image.height*k;
    ctx.fillStyle='black';ctx.fillRect(0,0,240,320);ctx.drawImage(image,(240-w)/2,(320-h)/2,w,h);
    data=encode(ctx.getImageData(0,0,240,320).data);
    ctx.putImageData(new ImageData(preview(data),240,320),0,0);
    btn.disabled=false;status.textContent='Preview ready. Uploading replaces only the selected slot.';
   }finally{image.close();}
  }catch{if(current===revision)status.textContent='Choose a valid PNG, JPEG or WebP up to 16 MB.';}
 };
 btn.onclick=async()=>{
  if(state.busy||!data||!card.isConnected)return;
  const slot=Number(select.value);
  if(!d.defaultView.confirm('Replace Custom '+slot+' on the connected UV-32? Keep the radio on Home and leave USB connected until verification finishes.'))return;
  state.busy=file.disabled=select.disabled=btn.disabled=true;
  const busy=el('dialog'),label=el('p','Checking the radio…');busy.setAttribute('aria-label','Uploading startup picture');
  busy.oncancel=e=>e.preventDefault();bar.hidden=false;bar.value=0;
  const guard=e=>{e.preventDefault();e.returnValue='';};
  d.defaultView.addEventListener('beforeunload',guard);
  try{
   busy.append(label,bar);d.body.append(busy);busy.showModal();
   await state.port.open({baudRate:115200});
   try{await exchange(state.port,ask=>upload(ask,slot,data,(i,total)=>{
    bar.max=total;bar.value=i;label.textContent='Writing Custom '+slot+' · '+Math.floor(i*100/total)+'% · Keep USB connected';
   },state.version));}finally{await state.port.close();}
   status.textContent='Custom '+slot+' verified. Choose it on the radio under Menu → 4 → 2, then press OK.';
  }catch(e){status.textContent='Upload incomplete. '+e.message;}
  finally{
   d.defaultView.removeEventListener('beforeunload',guard);busy.remove();
   state.busy=file.disabled=select.disabled=btn.disabled=false;
  }
 };
 controls.append(el('div','PNG, JPEG or WebP · 240 × 320 · 256 colors. Images fit without cropping. Files stay on this computer.'),file,select,btn,status,el('small','Use USB and stop scanning. If you opened APRS, restart the radio before uploading. Save your original picture separately. DAT and CHIRP backups omit startup pictures.'));
 row.append(canvas,controls);card.append(row);content.append(card);
}
