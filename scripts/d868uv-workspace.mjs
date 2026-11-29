import {channelFields,openCapture,readChannels,renameChannel} from './d868uv.mjs';

export function createD868Workspace({run,refresh,message,fileTools}){
  const byId=id=>document.getElementById(id);
  const element=(tag,text)=>{
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    return node;
  };
  function button(label,action){
    const b=element('button',label);b.type='button';b.onclick=action;return b;
  }
  let active=false,view='Channels',snapshot=null,original=null,livePort=null,query='',page=0;
  let status='Ready to read the AT-D868UV by USB cable.';
  const note=value=>{status=value;message(value);};
  function loaded(data,port){
    original=data;snapshot={...data,records:data.records.slice()};livePort=port;
    view='Channels';query='';page=0;render();refresh();
  }
  const read=button('↓ Read Cable',()=>run(async()=>{
    const port=await navigator.serial.requestPort();
    livePort=null;
    note('Reading the programmed channel list…');
    const data=await readChannels(port,(done,total)=>{
      byId('progress').max=100;
      byId('progress').value=total?100*done/total:100;
      if(done===0||done===total||done%10===0)note('Reading channels · '+done+' / '+total);
    });
    loaded(data,port);note('Read '+data.records.length+' programmed channels.');
  }));
  const input=element('input');input.type='file';input.accept='.json,application/json';input.hidden=true;
  const open=button('↥ Open channel backup',()=>input.click());
  input.onchange=()=>{
    const file=input.files[0];input.value='';
    if(file)run(async()=>{
      if(file.size>2_000_000)throw Error('This file is too large for a D868UV channel backup.');
      const data=openCapture(JSON.parse(await file.text()));loaded(data,null);
      note('Opened '+data.records.length+' channels from backup.');
    });
  };
  const save=button('↧ Save channel backup',()=>fileTools.save(JSON.stringify(original),'AT-D868UV-channels.json','application/json'));
  save.title='Save the original channel records from this read.';
  for(const control of [open,input,save,read]){control.hidden=true;byId('uatUv32Import').before(control);}
  const mhz=value=>value===null?'—':(value/1e6).toFixed(5);

  function edit(record){
    const current=channelFields(record);
    const dialog=element('dialog'),form=element('form'),label=element('label','Channel name ');
    const name=element('input');name.value=current.name;name.required=true;name.maxLength=16;
    name.pattern='[\\x20-\\x7e]{1,16}';name.title='1–16 printable ASCII characters';
    label.append(name);
    const cancel=button('Cancel',()=>dialog.close());
    const write=element('button','Write name to radio');write.type='submit';
    form.append(element('h2','Rename channel '+record.number),label,cancel,write);
    dialog.append(form);document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    form.onsubmit=event=>{
      event.preventDefault();
      const value=name.value,port=livePort;
      if(!value.trim()){name.setCustomValidity('Enter a channel name.');name.reportValidity();return;}
      if(!port||!active)return;
      dialog.close();
      if(value===current.name)return;
      run(async()=>{
        livePort=null;
        note('Writing channel '+record.number+' and checking readback…');
        try{
          const updated=await renameChannel(port,snapshot.identity,record,value);
          snapshot.records[snapshot.records.indexOf(record)]=updated;
          livePort=port;
        }finally{render();}
        note('Verified channel '+record.number+' on the radio: '+value);
      });
    };
    name.oninput=()=>name.setCustomValidity('');
    dialog.showModal();name.select();
  }

  function render(){
    if(!active)return;
    byId('brandTitle').textContent='Ham-Rx AnyTone AT-D868UV';
    document.documentElement.dataset.screen=view==='Channels'?'channels':'other';
    byId('tabs').replaceChildren(...['Channels','Radio & help'].map(title=>{
      const b=button(title,()=>{view=title;render();});
      if(view===title){b.classList.add('active');b.setAttribute('aria-current','page');}return b;
    }));
    byId('pageTitle').textContent=view;
    byId('pageDescription').textContent=view==='Channels'?'Programmed FM and DMR memories':'AnyTone AT-D868UV wired programming';
    const card=element('section');card.className='card channel-card';byId('content').replaceChildren(card);
    if(view==='Radio & help'){
      card.append(element('h3','Programming cable'),element('p','Connect the powered-on radio, close the Windows CPS, then choose Read Cable and select its serial port.'),
        element('h3','Channel backups and names'),element('p','Save channel backup downloads the original populated channel records. Open it here to inspect them offline. To rename a channel, read the radio, choose Rename, and write the name. The radio is read again to verify the edit.'));
      return;
    }
    if(!snapshot){card.append(element('p','Read the radio by cable or open a D868UV channel backup.'));return;}
    const search=element('input');search.type='search';search.placeholder='Find channel';search.value=query;search.setAttribute('aria-label','Find channel by name or number');
    const bar=element('div');bar.className='toolbar';
    const prev=button('Previous',()=>{page--;rows();}),next=button('Next',()=>{page++;rows();}),range=element('output');
    bar.append(search,prev,range,next);
    const table=element('table'),head=table.createTHead().insertRow(),tbody=table.createTBody();
    for(const title of ['CH','Name','RX MHz','TX MHz','Mode',''])head.append(element('th',title));
    const wrap=element('div');wrap.style.overflowX='auto';wrap.append(table);card.append(bar,wrap);
    const channels=snapshot.records.map(record=>({record,...channelFields(record)}));
    function rows(){
      const term=query.trim().toLowerCase(),matches=channels.filter(c=>!term||c.name.toLowerCase().includes(term)||String(c.number).includes(term));
      const start=page*50;prev.disabled=page===0;next.disabled=start+50>=matches.length;
      range.textContent=matches.length?(start+1)+'–'+Math.min(start+50,matches.length)+' of '+matches.length:'0 channels';
      tbody.replaceChildren();
      for(const c of matches.slice(start,start+50)){
        const tr=tbody.insertRow();
        for(const val of [c.number,c.name,mhz(c.rx),mhz(c.tx),c.mode])tr.insertCell().textContent=val;
        if(livePort)tr.insertCell().append(button('Rename',()=>edit(c.record)));
      }
    }
    search.oninput=()=>{query=search.value;page=0;rows();};rows();
  }
  return {
    select(selected){
      if(active&&!selected)byId('brandRadioImage').parentElement.hidden=false;
      active=selected;if(!active)return;
      byId('brandRadioImage').parentElement.hidden=true;
      view='Channels';render();message(status);
    },
    connect:()=>read.click(),
    help(){view='Radio & help';render();},
    sync(selected,busy){
      for(const b of [read,open,save]){b.hidden=!selected;b.disabled=busy;}
      if(!selected)return;
      const available=!!navigator.serial&&window.isSecureContext;
      byId('connect').hidden=true;byId('linkDot').hidden=true;
      byId('connection').textContent='USB programming cable';
      byId('connectionHint').textContent=available?'Web Serial':'Cable programming requires a browser with Web Serial.';
      byId('sourceTag').textContent=livePort?'D868UV radio read':snapshot?'D868UV channel snapshot':'AT-D868UV';
      read.disabled=busy||!available;save.disabled=busy||!original;
    }
  };
}
