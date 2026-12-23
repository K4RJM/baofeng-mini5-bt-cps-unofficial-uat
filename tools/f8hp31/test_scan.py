from test_thumb import CPU,M,R,ops
t=CPU()
t.call(0x1178)
labels=[];writes=[];screen={}
def rect(q):
 y,x,w,h=q.r[:4]
 if y!=55:return
 assert x in range(29,121,13) and w==10 and h==3 and not q.r[13]%8
 screen[(x-29)//13]=q.read(q.r[13]);writes.append(x)
t.redirect[0x0800b1fc]=rect
t.redirect[0x0801e020]=lambda q:labels.append(q.r[0])
# Include factory header cache instructions.
from test_thumb import L,c,flash,F
d=L.LLVMCreateDisasm(b'thumbv7em-none-eabi',None,0,None,None)
a=0x0801bb68
while a<0x0801bb88:
 out=c.create_string_buffer(128);n=L.LLVMDisasmInstruction(d,flash[a-F:a-F+4],4,a,out,128)
 assert n
 ops[a]=(n,out.value.decode().strip());a+=n
for addr,value in [(0x641,3),(0x8c0,1),(0x1dc,1)]:t.write(R+addr,value,1)
def check(step):
 assert screen=={i:2047 if i==step else 0x19b7 for i in range(8)},(screen,step)
 assert t.r[13]==M
for i in range(100):
 now=(0xffffffe0+i*200)&0xffffffff
 t.write(M,now);writes.clear();t.call(0x1eaf0,37)
 check(2*(i%4))
 assert len(writes)==(8 if not i%4 else 2)
 for delay in (0,1,49,50,51,120,199):
  t.write(M,now+delay);writes.clear();t.call(0x1d69c)
  check(2*(i%4)+int(delay>=50))
  assert len(writes)==(2 if delay==50 else 0),writes
assert labels==[37]
print('PASS 100 scan header visits, 700 refreshes, wraparound, 50 ms, holds, label cache and eight distinct rectangles')
