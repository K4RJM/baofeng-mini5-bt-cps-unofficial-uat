#!/usr/bin/env python3
"""NRF-only 0.54.31; use hash-pinned 0.54.30 and OpenF8HP kdhx module.
Source of executable patches is parts.py; requires LLVM-17 for assembly.
"""
from pathlib import Path
from hashlib import sha256
import sys,struct,subprocess,re
from parts import preamble,pieces,external

import kdhx
HERE=Path(__file__).resolve().parent
SRC=Path(sys.argv[1]).resolve();OUT=Path(sys.argv[2]).resolve()
if not __debug__ or SRC==OUT:raise ValueError('Use assertions and distinct files')
base=SRC.read_bytes()
assert sha256(base).hexdigest()=='54ca275b90e250da2ccff5206b5cdb24f6302a7ffe11593777966c98709d86ba'
old=kdhx.decode(base);assert len(old)==122880
image=bytearray(old)
loc={0x1deb4:'scan_active',0x1eaf0:'scan_header',0x642c:'audio_take',0x1df8c:'audio_poll'}
ends={0x1deb4:0x1dee4,0x1eaf0:0x1eb60,0x642c:0x6488,0x1df8c:0x1dff0}
hooks={0x1d708:'bl scan_half'}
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
for a in (0x6269,0x1b4bc,0x1bf61,0x1d058):
 assert old[a-4096:a-4096+7]==b'0.54.30'
 write(a,a+7,b'0.54.31','version')
# Only the scan UI, two audio routines
# and version strings differ; all other factory and existing custom bytes
# are unchanged. Check exact byte whitelist and encode round trip.
for i,(a,b) in enumerate(zip(old,image)):
 assert a==b or any(x<=i+4096<y for x,y,_ in changes)
out=kdhx.decode(bytes(image));assert len(out)==122880 and kdhx.decode(out)==image
OUT.write_bytes(out);(HERE/'decoded.bin').write_bytes(image)
(HERE/'manifest.txt').write_text('\n'.join(f'{a:05x} {z:05x} {n}' for a,z,n in sorted(changes))+'\n')
print('SHA256',sha256(out).hexdigest(),'bytes',len(out))
