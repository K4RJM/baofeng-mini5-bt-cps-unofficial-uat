#!/usr/bin/env python3
"""NRF-only 0.54.29; use hash-pinned 0.54.26 and OpenF8HP kdhx module.
Source of executable patches is parts.py; requires LLVM-17 for assembly.
"""
from pathlib import Path
from hashlib import sha256
import sys,struct,subprocess,re
from parts import preamble,pieces,external
from compress import compress,decompress
import kdhx
HERE=Path(__file__).resolve().parent
SRC=Path(sys.argv[1]).resolve();OUT=Path(sys.argv[2]).resolve()
base=SRC.read_bytes()
assert sha256(base).hexdigest()=='d485ded0eca581a7b2a352b53977f2bf8a10ca240a673fe79f98c126c776a6dd'
old=kdhx.decode(base);assert len(old)==122820
image=bytearray(old)+b'\xff'*60
loc={0x5bf0:'wave_update',0x63c4:'format_clock',0x642c:'audio_take',0x1d69c:'panel',0x1d790:'expand',0x1d7e4:'start_hook',0x1deb4:'scan_active',0x1df0c:'capture_clock',0x1df68:'header_clock',0x1df8c:'audio_poll',0x1efc4:'poll_wrapper',0x1efe4:'tick_hook',0x1dc98:'heard_draw',0x1dce0:'wave_tick',0x1dd24:'wave_reset',0x1ed80:'heard_log',0x1ee84:'clear_rows'}
# Fixed addresses are four-byte aligned for literal pools; all spans are
# independently bounded by adjacent pieces and their old, audited UI slots.
ends={0x5bf0:0x5c80,0x63c4:0x642c,0x642c:0x6488,0x1d69c:0x1d790,0x1d790:0x1d7e4,0x1d7e4:0x1d80c,0x1deb4:0x1dee4,0x1df0c:0x1df3c,0x1df68:0x1df8c,0x1df8c:0x1dff0,0x1efc4:0x1efe4,0x1efe4:0x1f000,0x1dc98:0x1dce0,0x1dce0:0x1dd24,0x1dd24:0x1dd54,0x1ed80:0x1ee84,0x1ee84:0x1eea0}
hooks={0x63c0:'b.w heard_log',0x1178:'b.w start_hook',0x132a8:'b.w tick_hook',0xbfa8:'bl poll_wrapper'}
lines=[preamble];sections={a:n+':\n' for a,n in external.items()}
assert not set(sections)&(set(loc)|set(hooks))
for a,n in loc.items():sections[a]=f'begin_{n}:\n{pieces[n]}\nend_{n}:\n'
for a,i in hooks.items():sections[a]=f'begin_hook_{a:x}:\n    {i}\nend_hook_{a:x}:\n'
for a,s in sorted(sections.items()):lines += [f'.org {a-4096}',s]
(HERE/'waveform_thumb.S').write_text('\n'.join(lines))
subprocess.run([sys.executable,str(HERE/'compile_thumb.py')],check=True,cwd=HERE)
o=HERE/'waveform_thumb.o'
assert 'There are no relocations' in subprocess.check_output(['readelf','-r',str(o)],text=True)
syms=subprocess.check_output(['readelf','-sW',str(o)],text=True)
ss={m.group(2):int(m.group(1),16) for m in re.finditer(r'\d+:\s+([0-9a-f]+)\s+\d+\s+\w+\s+\w+\s+\w+\s+\S+\s+(\w+)',syms)}
e=o.read_bytes();shoff=int.from_bytes(e[32:36],'little');sz,num,idx=struct.unpack_from('<HHH',e,46)
sh=[struct.unpack_from('<10I',e,shoff+i*sz) for i in range(num)];s=sh[idx];names=e[s[4]:s[4]+s[5]]
for s in sh:
 if names[s[0]:].split(b'\0',1)[0]==b'.text':code=e[s[4]:s[4]+s[5]];break
else:raise ValueError('no text')
changes=[]
def write(a,z,data,label):
 assert z-a==len(data) and 0x1000<=a<z<=0x1f000
 assert all(z<=x or a>=y for x,y,_ in changes),(a,z,label)
 image[a-4096:z-4096]=data;changes.append((a,z,label))
for a,n in loc.items():
 x,z=ss['begin_'+n]+4096,ss['end_'+n]+4096
 assert x==a and z<=ends[a],(n,hex(x),hex(z),hex(ends[a]))
 write(x,z,code[x-4096:z-4096],n)
for a in hooks:
 x,z=ss[f'begin_hook_{a:x}']+4096,ss[f'end_hook_{a:x}']+4096
 assert x==a and z==a+4
 write(x,z,code[x-4096:z-4096],hooks[a])
# Relocate all absolute resource references. Original bitmap and table
# are copied byte-for-byte to RAM at reset. No stock data is compressed.
resources=old[0x1d8d8-4096:0x1dd54-4096]+old[0x1ed80-4096:0x1eea0-4096]
c=compress(resources);assert len(c)==960 and decompress(c,len(resources))==resources
write(0x1d8d8,0x1dc98,c,'compressed UI resources')
for lo,hi,dst,expected in [(0x1d8d8,0x1dd54,0x20007938,[0x1d4d4,0x1d4dc,0x1d4e4,0x1d4e8,0x1d4ec,0x1d608,0x1d60c,0x1d610,0x1d614,0x1d618,0x1d650,0x1e268,0x1e3e4,0x1e8d8]),(0x1ed80,0x1eea0,0x20007938+1148,[0x77d0,0x1d19c,0x1e8d4,0x1e938,0x1e96c])]:
 seen=[]
 for i in range(0,len(old)-3,2):
  v=int.from_bytes(old[i:i+4],'little');a=i+4096
  if 0x08000000+lo<=v<0x08000000+hi and not lo<=a<hi:
   seen.append(a);write(a,a+4,struct.pack('<I',dst+v-0x08000000-lo),'relocated resource pointer')
 assert seen==expected,(seen,expected)
for a in (0x6269,0x1b4bc,0x1bf61,0x1d058):
 assert old[a-4096:a-4096+7]==b'0.54.26'
 write(a,a+7,b'0.54.29','version')
# Only the audited ranges, startup/tick/foreground calls, resource pointers
# and version strings differ; all other factory and existing custom bytes
# are unchanged. Check exact byte whitelist and encode round trip.
for i,(a,b) in enumerate(zip(old,image)):
 assert a==b or any(x<=i+4096<y for x,y,_ in changes)
out=kdhx.decode(bytes(image));assert len(out)==122880 and kdhx.decode(out)==image
OUT.write_bytes(out);(HERE/'decoded.bin').write_bytes(image)
(HERE/'manifest.txt').write_text('\n'.join(f'{a:05x} {z:05x} {n}' for a,z,n in sorted(changes))+'\n')
print('SHA256',sha256(out).hexdigest(),'bytes',len(out),'compressed bytes',len(c),'resource savings',len(resources)-len(c),'RAM end',hex(0x20007938+len(resources)))
