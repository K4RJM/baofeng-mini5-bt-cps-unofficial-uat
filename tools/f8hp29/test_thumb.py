"""Execute the assembled Thumb subset using LLVM's decoder and a small
register/memory interpreter. RF reads, LCD writes, and stock library calls
are mocked; no claim of real-time or peripheral emulation is made."""
import ctypes as c, re, random, struct, sys
from pathlib import Path
P=Path(__file__).parent
flash=(P/'decoded.bin').read_bytes(); F=0x08001000; R=0x20000000; M=0x20007870; ROW=0x200078e0
L=c.CDLL('libLLVM-17.so')
for n in ['TargetInfo','Target','TargetMC','Disassembler']:getattr(L,'LLVMInitializeARM'+n)()
L.LLVMCreateDisasm.restype=c.c_void_p
L.LLVMDisasmInstruction.argtypes=[c.c_void_p,c.c_char_p,c.c_uint64,c.c_uint64,c.c_char_p,c.c_size_t]
L.LLVMDisasmInstruction.restype=c.c_size_t
ops={}
for line in (P/'manifest.txt').read_text().splitlines():
 a,z,name=line.split(' ',2);a=int(a,16)+0x08000000;z=int(z,16)+0x08000000
 if name in ['compressed UI resources','relocated resource pointer','version']:continue
 d=L.LLVMCreateDisasm(b'thumbv7em-none-eabi',None,0,None,None)
 while a<z:
  out=c.create_string_buffer(128);n=L.LLVMDisasmInstruction(d,flash[a-F:a-F+4],4,a,out,128)
  if not n:a+=2;continue
  ops[a]=(n,out.value.decode().strip());a+=n
MASK=0xffffffff
CONDS=('eq','ne','hs','lo','hi','ls','mi','pl','cs','cc','ge','lt','gt','le')
class CPU:
 def __init__(self):self.r=[0]*16;self.mem=bytearray(32768);self.n=self.z=self.c=self.v=False;self.lcd=[];self.text=[];self.rf={111:0,100:0};self.r[13]=M;self.redirect={};self.steps=0
 def address(self,a,k):
  if R<=a and a+k<=R+32768:return self.mem,a-R
  if F<=a and a+k<=F+len(flash):return flash,a-F
  raise AssertionError(('invalid memory',hex(a),k,hex(self.r[15])))
 def read(self,a,k=4):b,i=self.address(a,k);return int.from_bytes(b[i:i+k],'little')
 def write(self,a,v,k=4):b,i=self.address(a,k);assert isinstance(b,bytearray);b[i:i+k]=(v&((1<<(8*k))-1)).to_bytes(k,'little')
 def copy(self,a,b,n):
  for i in range(n):self.write(a+i,self.read(b+i,1),1)
 def val(self,s):
  s=s.strip();return int(s[1:],0) if s.startswith('#') else self.r[self.reg(s)]
 def reg(self,s):return {'sp':13,'lr':14,'pc':15,'ip':12,'fp':11}.get(s,int(s[1:]) if re.fullmatch(r'r\d+',s) else -1)
 def cond(self,c):return {'eq':self.z,'ne':not self.z,'hs':self.c,'cs':self.c,'lo':not self.c,'cc':not self.c,'hi':self.c and not self.z,'ls':not self.c or self.z,'mi':self.n,'pl':not self.n,'ge':self.n==self.v,'lt':self.n!=self.v,'gt':not self.z and self.n==self.v,'le':self.z or self.n!=self.v}[c]
 def flags(self,v,a=None,b=None,sub=False):
  self.z=(v&MASK)==0;self.n=bool(v&0x80000000)
  if a is not None:self.c=a>=b if sub else v>MASK;self.v=bool(((a^b)&(a^v) if sub else (~(a^b)&(a^v)))&0x80000000)
 def call(self,a,*args):
  self.r[:len(args)]=args;self.r[14]=0;self.r[15]=a+0x08000000
  for k in range(300000):
   p=self.r[15];self.steps+=1
   if not p:return self.r[0]
   if p in self.redirect:self.redirect[p](self);self.r[15]=self.r[14];continue
   if p==0x08015c50:return self.r[0] # stock main boundary
   if p==0x0800bfac:return self.r[0] # foreground return to original caller
   if p==0x080039c4:return self.r[0] # original tick boundary
   if p==0x0800f8dc:self.r[0]=self.rf[self.r[0]];self.r[15]=self.r[14];continue
   if p==0x08001214:self.copy(*self.r[:3]);self.r[15]=self.r[14];continue
   if p==0x080144e4:
    a,f,x,y=self.r[:4];fmt='';i=0
    while (q:=self.read(f+i,1)):fmt+=chr(q);i+=1
    s=(fmt%(x,y)).encode()+b'\0'
    for i,b in enumerate(s):self.write(a+i,b,1)
    self.r[0]=len(s)-1;self.r[15]=self.r[14];continue
   if p==0x08016998:
    y,x,w,h=self.r[:4];ptr=self.read(self.r[13]);assert w==1 and h==31 and y==96 and 9<=x<=151 and x%2==1
    self.lcd.append((x,[self.read(ptr+i*2,2) for i in range(h)]));self.r[15]=self.r[14];continue
   if p==0x0801cbbc:
    y,x,ptr,n=self.r[:4];self.text.append((y,x,bytes(self.read(ptr+i,1) for i in range(n))));self.r[15]=self.r[14];continue
   if p in [0x0800b1fc,0x08003e14,0x0801111c,0x0801eb1e,0x08004668]:self.r[15]=self.r[14];continue
   try:n,s=ops[p]
   except KeyError:raise AssertionError(('unknown PC',hex(p)))
   self.r[15]=p+n
   op,*rest=s.split(None,1);op=op.removesuffix('.w');arg=rest[0] if rest else ''
   arr=[x.strip() for x in re.split(r',\s*(?![^\[\{]*[\]\}])',arg)] if arg else []
   if op.startswith('it'):continue
   if op in ['cbz','cbnz']:
    if bool(self.val(arr[0]))==(op=='cbnz'):self.r[15]=p+4+self.val(arr[1])
    continue
   if op in ['b','bl','bx'] or op.startswith('b') and op[1:] in CONDS:
    if op=='bx':self.r[15]=self.val(arr[0])&~1;continue
    if op=='bl':self.r[14]=p+n
    if op in ['b','bl'] or self.cond(op[1:]):self.r[15]=p+4+self.val(arr[0])
    continue
   for cc in CONDS:
    if op.endswith(cc) and op[:-2] in ['mov','movw','movs','sub','strb','add','rsb','str','bl']:
     if not self.cond(cc):op='nop'
     else:op=op[:-2]
     break
   if op=='nop':continue
   if op in ['push','pop','stm','ldm']:
    regs=[self.reg(x.strip()) for x in re.search(r'\{(.*)\}',arg)[1].split(',')]
    if op=='push':
     self.r[13]-=4*len(regs)
     for i,r in enumerate(regs):self.write(self.r[13]+4*i,self.r[r])
    elif op=='pop':
     for i,r in enumerate(regs):self.r[r]=self.read(self.r[13]+4*i)
     self.r[13]+=4*len(regs)
    else:
     idx=self.reg(arr[0].rstrip('!'));a=self.r[idx]
     for i,r in enumerate(regs):
      if op=='stm':self.write(a+4*i,self.r[r])
      else:self.r[r]=self.read(a+4*i)
     if '!' in arr[0]:self.r[idx]=a+4*len(regs)
    continue
   if op.startswith(('ldr','str')):
    m=re.search(r'\[([^]]+)\]',arg);parts=m[1].split(',');reg=parts[0].strip();base=((p+4)&~3) if reg=='pc' else self.val(reg);off=self.val(parts[1]) if len(parts)>1 else 0;a=(base+off)&MASK
    k=1 if op.endswith('b') else 2 if op.endswith('h') else 4
    r=self.reg(arr[0]);load=op.startswith('ldr')
    if load:self.r[r]=self.read(a,k)
    else:self.write(a,self.r[r],k)
    if op=='strd':self.write(a+4,self.val(arr[1]))
    tail=arg[m.end():].strip()
    if tail.startswith(','):self.r[self.reg(reg)]=(base+self.val(tail[1:]))&MASK
    elif tail=='!':self.r[self.reg(reg)]=a
    continue
   vals=arr[1:];r=self.reg(arr[0])
   if op in ['cmp','cmn','tst']:
    a,b=self.val(arr[0]),self.val(arr[1]);v=a-b if op=='cmp' else (a+b if op=='cmn' else a&b);self.flags(v,a,b,op=='cmp');continue
   if op in ['mov','movs','movw','movt']:
    v=self.val(vals[0]);self.r[r]=((self.r[r]&65535)|(v<<16)) if op=='movt' else v&MASK
    if op=='movs':self.flags(v)
    continue
   if op=='clz':self.r[r]=32-self.val(vals[0]).bit_length();continue
   if op=='ubfx':self.r[r]=(self.val(vals[0])>>self.val(vals[1]))&((1<<self.val(vals[2]))-1);continue
   if op=='udiv':self.r[r]=self.val(vals[0])//self.val(vals[1]);continue
   if op in ['mla','mls']:
    a,b,d=map(self.val,vals);self.r[r]=(d+a*b if op=='mla' else d-a*b)&MASK;continue
   if op.rstrip('s') in ['add','sub','rsb','and','orr','eor','lsl','lsr','asr','mul']:
    setflags=op.endswith('s');op=op.rstrip('s');a=self.r[r] if len(vals)==1 else self.val(vals[0]);b=self.val(vals[-1]) if len(vals)<=2 else self.val(vals[1]);
    if len(vals)>2:
     sh,amount=vals[2].split();b=b<<self.val(amount) if sh=='lsl' else b>>self.val(amount)
    v={'add':lambda:a+b,'sub':lambda:a-b,'rsb':lambda:b-a,'and':lambda:a&b,'orr':lambda:a|b,'eor':lambda:a^b,'lsl':lambda:a<<(b&255),'lsr':lambda:a>>(b&255),'asr':lambda:(a if a<2**31 else a-2**32)>>(b&255),'mul':lambda:a*b}[op]()
    self.r[r]=v&MASK
    if setflags:self.flags(v,a,b,op=='sub')
    continue
   raise AssertionError((hex(p),s,arr))
  raise AssertionError('step limit')

def run():
 from compress import decompress
 t=CPU();t.mem[:]=b'\xa5'*len(t.mem);t.call(0x1178)
 res=decompress(flash[0x1d8d8-4096:0x1dc98-4096],1436)
 assert bytes(t.mem[0x7938:0x7ed4])==res and t.mem[0x7ed4:]==b'\xa5'*(32768-0x7ed4)
 assert t.mem[0x7870:0x7938]==bytes(200) and t.r[13]==M
 print('PASS actual startup hook + decompressor; exact 1,436 bytes, bounds and restored SP')
 t.call(0x132a8);assert t.read(M)==1 and t.read(0x200005d4)==1
 t.call(0x1dd24);assert t.mem[0x788c:0x78d4]==b'\xff'*72
 t.call(0x1dce0);assert len(t.lcd)==72 and all(p[1][15]==6439 and sum(v!=0 for v in p[1])==1 for p in t.lcd)
 t.lcd.clear();t.call(0x5bf0,1,0);assert not t.lcd
 for h in range(25):
  t.lcd.clear();t.call(0x5bf0,1,h);assert t.mem[0x78d3]==h
  for x,col in t.lcd:
   hh=t.mem[0x788c+(x-9)//2];v=6439 if not hh else 2047 if hh<13 else 20404 if hh<21 else 64800
   height=1+5*hh//4;top=15-(height-1)//2
   assert col==[v if top<=y<top+height else 0 for y in range(31)]
   assert t.r[13]==M and 0<=top and top+height<=31
 assert len({1+5*i//4 for i in range(25)})==25
 print('PASS real wave strip instructions: all 25 heights/colors, single native-pixel columns, unchanged frame zero LCD calls')
 # Envelope-specific regression: .27 rejected steady and sparse nonzero
 # readings. Verify actual target instructions in both 0x6F and 0x64 paths.
 def amplitude(raw,alt=0):return max(0,raw-48) if raw else 2*alt.bit_length()
 def expected(a,ref):
  ref=max(32,ref)
  return 34*a//(ref+a),ref+((a-ref)//4 if a>=ref else (a-ref)//8)
 rng=random.Random(28);ref=0
 cases=([[]]+[[v]*n for v in [0,40,49,55,60,70,88,105,127] for n in [1,2,3,4,5,6,14]]+[[rng.randrange(1,128) for _ in range(rng.randrange(1,25))] for k in range(200)])
 for seq in cases:
  t.write(M+24,ref);t.write(M+16,0);t.write(M+20,0)
  if not seq:t.rf[111]=80;t.rf[100]=0
  for x in seq:
   t.rf[111]=x;t.rf[100]=0;t.write(M,t.read(M)+5);t.call(0x1df8c)
  amps=list(map(amplitude,seq));a=(sum(amps)//len(amps)+3*max(amps)+3)//4 if amps else amplitude(t.rf[111])
  h,ref=expected(a,ref);actual=t.call(0x642c,M)
  assert actual==h and t.read(M+24)==ref,(seq,actual,h)
 # The specific hardware-reported failure: constant envelope > threshold,
 # little variation, and only 1-5 polls per scroll window must remain visible.
 for n in range(1,6):
  for raw in [55,60,70,100]:
   t.write(M+24,32);t.write(M+16,0);t.write(M+20,0)
   for _ in range(n):t.rf[111]=raw;t.write(M,t.read(M)+70);t.call(0x1df8c)
   assert t.call(0x642c,M)>0
 # Repeated fallback register reads and no foreground sample per interval.
 for alt in [0,1,2,8,64,256,65535]:
  for n in [0,1,2,5,14]:
   t.write(M+24,32);t.write(M+16,0);t.write(M+20,0);t.rf[111]=0;t.rf[100]=alt
   for _ in range(n):t.write(M,t.read(M)+70);t.call(0x1df8c)
   h,ref=expected(amplitude(0,alt),32);assert t.call(0x642c,M)==h
 print('PASS actual RF envelope code: 264 amplitude cases; 20 sparse-steady RX cases; 35 fallback and on-demand cases')
 # Exercise all valid detector amplitudes against every possible reference.
 for base in range(32,80):
  sweep=[]
  for a in range(80):
   t.write(M+24,base);t.rf[111]=48+a
   actual=t.call(0x642c,M);want,newref=expected(a,base)
   assert actual==want and 0<=actual<=24 and newref==t.read(M+24)
   sweep.append(actual)
  assert sweep==sorted(sweep)
  if base==32:assert set(sweep)==set(range(25))
 print('PASS 3840 amplitude/reference pairs including full range and all visible levels')
 # Timestamp snapshot: all clock modes, local zone offsets, invalid inputs.
 for tz in [0,7,12,24]:
  t.write(0x200008c3,tz,1)
  for h in range(24):
   for mode in [1,2,3]:
    t.call(0x63c4,ROW+20,h,59,mode);local=(h+tz+12)%24
    want=(f'{h:02d}:59Z' if mode==3 else f'{local:02d}:59 ' if mode==1 else f'{local%12 or 12:02d}:59'+('A' if local<12 else 'P')).encode()
    assert bytes(t.mem[0x78f4:0x78fa])==want,(h,tz,mode,bytes(t.mem[0x78f4:0x78fa]),want)
 t.call(0x63c4,ROW+20,255,59,2);assert bytes(t.mem[0x78f4:0x78fa])==b'--:-- '
 print('PASS 288 actual formatted clock cases plus invalid clock')
 # Log qualified channels, preserving time on rows as they shift.
 t.write(0x200008c0,1,1);t.write(0x2000088c,0,1);t.write(0x200007ae,0,1);t.write(0x200008a2,1,1);t.write(0x200008b8,1,1);t.write(0x200026d6,1,1);t.write(0x200026e9,12,1);t.write(0x200078da,2,1);t.write(0x200008c3,12,1)
 for i in [13,14,15,13]:
  t.write(0x20000746,i-1,2);t.write(0x200008c8,44432500);t.write(0x200026ea,i,1)
  for j,v in enumerate(f'Channel {i:<8}'.encode()[:16]):t.write(0x200008d6+j,v,1)
  t.call(0x63c0)
 assert [t.read(ROW+i*28) for i in range(3)]==[13,15,14]
 assert bytes(t.mem[0x78f4:0x78fa])==b'12:13P'
 assert bytes(t.mem[0x7910:0x7916])==b'12:15P'
 t.text.clear();t.call(0x1dc98);assert len(t.text)==6
 print('PASS actual Last Heard entry/dedup/frozen timestamps and six original-layout text calls')
 # Foreground hook advances exactly 72 slots over five seconds of 1kHz tick.
 t=CPU();t.call(0x1178);t.call(0x1dd24);t.call(0x1dce0)
 advances=[];t.redirect[0x08005bf0]=lambda q:advances.append(q.r[0]);t.write(0x200078d6,2,1)
 for ms in range(1,5001):
  t.call(0x132a8);t.rf[111]=65+(ms%9);t.call(0xbfa8)
 assert sum(advances)==72 and len(advances)==72 and t.read(M+12)==0
 t.write(0x200078d6,4,1);t.call(0xbfa8);assert len(advances)==72
 print('PASS actual 1kHz tick and foreground hook: 72 advances in 5000 ms; scan state does not poll audio')
 # Panel state including side changes: stock display and RF are mocked.
 t=CPU();t.call(0x1178);t.write(0x20000641,3,1);t.write(0x200008c0,1,1);t.write(0x200001dc,1,1)
 t.call(0x1d69c);assert t.read(0x200078d6,1)==4
 t.write(ROW,13);t.write(0x200007ae,1,1);t.call(0x1d69c);assert t.read(ROW)==0 and t.read(0x200078d6,1)==4
 t.write(0x200001dc,0,1);t.write(0x2000019d,1,1);t.call(0x1d69c);assert t.read(0x200078d6,1)==2
 t.write(0x2000088c,1,1);t.call(0x1d69c);assert t.read(0x200078d6,1)==0
 print('PASS actual panel transitions: scan, active-side switch, RX, menu/disabled display')

if __name__=='__main__':run()
