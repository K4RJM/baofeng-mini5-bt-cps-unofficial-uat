// Shared editor options and 5RTECH byte offsets. Numeric keys are the stored CPS values.
import {tones} from './f8hp-schema.mjs';
const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const toggle=['Off','On'],display=['Name','Frequency','Number','Name + frequency'],mode=['VFO','Channel'];
const tails=range(11,i=>i*100+' ms'),ptt=['Off','Start','End','Both'];
const key={7:'FM radio',28:'Scan',29:'Search',45:'VOX',10:'TX power',12:'NOAA',52:'Zone select',5:'Monitor',3:'Alarm',53:'Scan edit'};
const power=['High','Medium','Low'],width=['Wide','Narrow'],signal=range(20,i=>String(i+1));
const timing=['50 ms','100 ms','200 ms','300 ms','500 ms'];
export const settings={
 'Radio':[
  ['sql','Squelch',range(10,i=>i||'Off'),0],['saveMode','Battery saver',toggle,1],['dualStandby','Dual standby',toggle,4],
  ['singlewatchEnable','Single watch',toggle,56],['scanMode','Scan resume',['Time','Carrier','Search'],10],
  ['ctsDcsScanType','Tone scan',['Both','RX','TX'],43],['fmEnable','FM radio',['Enabled','Disabled'],25],
  ['tot','Transmit timeout',range(13,i=>i?i*15+' s':'Off'),5],['totAlarm','Timeout warning',range(11,i=>i?i+' s':'Off'),40],
  ['voxSw','VOX',toggle,58],['vox','VOX level',range(9,i=>i+1),2],['voxDlyTime','VOX delay',range(16,i=>((5+i)/10).toFixed(1)+' s'),32],
  ['tailClear','Tail elimination',toggle,20],['rptTailClear','Repeater tail',tails,21],['rptTailDet','Tail detection',tails,22],
  ['alarmMode','Alarm mode',['Local','Send tone','Send code'],17],['alarmTone','Local alarm',toggle,18],['rstMenu','Reset menu',toggle,55]
 ],
 'Display & audio':[
  ['stationID','Station ID · 8 ASCII',8,64],['powerOnDisType','Startup display',['Picture','Battery voltage','Station ID'],28],
  ['poweronTimer','Startup time',['3 s','5 s','10 s'],63],['backlight','Backlight',['Always on','5 s','10 s','15 s','20 s','30 s','60 s'],3],
  ['menuQuitTime','Exit menu',['Off','10 s','20 s','30 s','60 s'],33],['chAWorkmode','A mode',mode,26],['chBWorkmode','B mode',mode,26],
  ['chADisType','A display',display,13],['chBDisType','B display',display,14],
  ['beep','Key beep',toggle,6],['roger','Roger beep',toggle,23],['voiceSw','Voice prompts',toggle,7],['voice','Language',['English','Chinese'],8],
  ['tone','Burst tone',['1000 Hz','1450 Hz','1750 Hz','2100 Hz'],29],['sideTone','Sidetone',['Off','Side key','ID','Side + ID'],9]
 ],
 'Keys & GPS':[
  ['key1Short','Side 1 · tap',key,50],['key1Long','Side 1 · hold',key,51],['key2Short','Side 2 · tap',key,52],['key2Long','Side 2 · hold',key,53],
  ['sidekeyDisable','Key restrictions',['None','Side only','PTT only','Side + PTT'],39],['keyLock','Key lock',toggle,27],['autoLock','Auto lock',toggle,16],
  ['gpsSw','GPS',toggle,48],['gpsMode','Satellites',['GPS','BeiDou','GPS + BeiDou'],49],['gpsTz','Time zone',range(25,i=>'UTC'+(i>=12?'+':'')+(i-12)),59],
  ['gpsUnits','Speed units',['km/h','mph','kn'],62]
 ],
 'Zones':[['linkZones','Zone linking',toggle,60]],
 'DTMF':[['dtmfEnable','DTMF',toggle,61],['disANI','Show ANI',toggle,36],['pttDly','PTT ID delay',range(30,i=>(i+1)*100+' ms'),12]]
};
export const datExtras=[['micGain','Mic gain',['Low','Medium','High']],['autoPowerOff','Power off',['Never','30 min','1 h','8 h','12 h']],
 ['bright','Brightness',['20%','40%','60%','80%','100%']],['signalingSystem','Signaling',['None','MDC1200','DTMF']]];
export const dtmfFields=[['localID','Local ID',5,0],['wordTime','Digit length',timing,7],['idleTime','Digit gap',timing,8],
 ['separator','Separator',[...'ABCD*#'],9],['groupCall','Group call',['Off',...'ABCD*#'],10],['hangUp','Hang time',range(8,i=>(3+i)+' s'),57],
 ['onlineCode','Online code',16,384],['offlineCode','Offline code',16,400]];
export const channelFields=[['name','Channel name',16],['rxFreq','RX MHz',9],['txFreq','TX MHz · blank for RX only',9],
 ['strRxCtsDcs','RX tone',tones],['strTxCtsDcs','TX tone',tones],['txPower','Power',power],['bandwide','Bandwidth',width],
 ['scanAdd','Scan list',toggle],['busyLock','Busy lock',toggle],['sqMode','Squelch mode',['Tone','Tone + DTMF']],
 ['pttid','PTT ID',ptt],['signalGroup','Signal group',signal],['fhss','FHSS',toggle]];
export const scanFields=[['vfoScanRang_L','Scan low · MHz',3],['vfoScanRang_H','Scan high · MHz',3],['vfopttid','PTT ID',ptt,11],['busyLock','Busy lock',toggle,15]];
export function vfoFields(side){
 const v='vfo'+side,t='strVFO'+side;
 return [[v+'Freq','Frequency · MHz',9,0],[v+'Dir','Shift',['Off','+','−'],14],[v+'Offset','Offset · MHz',8,20],
  [t+'RxCtsDcs','RX tone',tones,8],[t+'TxCtsDcs','TX tone',tones,10],[v+'TxPower','Power',power,16],
  [v+'Step','Step · kHz',[2.5,5,6.25,10,12.5,20,25,50,100],19],[v+'Bandwide','Bandwidth',width,17],
  [v+'SQMode','Squelch mode',['Tone','Tone × DTMF','Tone + DTMF'],27],[v+'SignalGroup','Signal group',signal.slice(0,16),14],
  [v+(side==='A'?'Busylock':'BusyLock'),'Busy lock',toggle,13],[v+'Fhss','FHSS',toggle,17]];
}
