"""Native 160x33 and 160x43 lower-panel captures from actual Thumb hooks.
The stock text renderer is represented by the installed HXA2 6px glyphs.
Inputs are deterministic test vectors, not radio recordings or animations.
"""
from test_thumb import CPU,M,ROW
from PIL import Image
from pathlib import Path
from math import sin
P=Path(__file__).parent
font=next((P.parent.parent/'scripts/f8hp').glob('*Fonts*.bin')).read_bytes();assert font[:4]==b'HXA2'
def rgb(c):return ((c>>11)*255//31,((c>>5)&63)*255//63,(c&31)*255//31)
t=CPU();t.call(0x1178);t.call(0x1dd24);t.call(0x1dce0);t.write(0x200078d6,2,1)
im=Image.new('RGB',(160,33))
for ms in range(1,5001):
 # Measured register values are simulated test stimulus only.
 amp=[2,5,8,20,15,0,0,4,9,23,11,3][(ms//350)%12]
 t.rf[111]=max(1,min(127,65+round(amp*sin(ms*0.31))))
 t.call(0x132a8);t.call(0xbfa8)
for x,col in t.lcd:
 for y,c in enumerate(col):im.putpixel((x,y),rgb(c))
im.save(P/'waveform.png')
t=CPU();t.call(0x1178);t.write(0x200008c0,1,1);t.write(0x200008a2,1,1);t.write(0x200008b8,1,1);t.write(0x200026d6,1,1);t.write(0x200026e9,9,1);t.write(0x200078da,2,1);t.write(0x200008c3,12,1)
for i,name,minute in [(14,'Local repeater',19),(15,'Weather',None),(13,'Mangonia SARnet',21)]:
 t.write(0x20000746,i-1,2);t.write(0x200008c8,44432500);t.write(0x200026ea,minute or 0,1);t.write(0x200026d6,1 if minute is not None else 0,1)
 for j,v in enumerate(name.ljust(16).encode()):t.write(0x200008d6+j,v,1)
 t.call(0x63c0)
t.call(0x1dc98);t.call(0x1df68,87,9,21,2)
im=Image.new('RGB',(160,43))
def render(s,x,y,fg):
 for i,ch in enumerate(s):
  if not 32<=ch<=126:continue
  glyph=font[(ch-31)*256+192:][:50]
  for v in range(10):
   for u in range(6):
    alpha=glyph[v*5+u] if u<5 else 0;a=alpha+(alpha>>7)
    r=((fg>>11)*a+128)>>8;g=(((fg>>5)&63)*a+128)>>8;b=((fg&31)*a+128)>>8
    if 0<=x+6*i+u<160 and 0<=y+v<43:im.putpixel((x+6*i+u,y+v),rgb((r<<11)|(g<<5)|b))
render(b'Last heard',4,0,23999) # existing stock label (not a new UI element)
for y,x,s in t.text:render(s,x,y-87,65535 if x in (3,122) else 23999)
im.save(P/'last_heard.png')
print('Native fixture screenshots: waveform.png and last_heard.png')
