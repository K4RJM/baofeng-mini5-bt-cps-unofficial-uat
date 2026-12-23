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
 for y,c in enumerate(col):im.putpixel((x,y+1),rgb(c))
im.save(P/'waveform.png')
im=Image.new('RGB',(160,33))
for i in range(72):
 t.lcd.clear();t.call(0x5bf0,1,(i%25))
 for x,col in t.lcd:
  for y,c in enumerate(col):im.putpixel((x,y+1),rgb(c))
assert all(im.getpixel((x,y))==(0,0,0) for x in range(160) for y in (0,32))
assert len({sum(im.getpixel((x,y))!=(0,0,0) for y in range(33)) for x in range(9,152,2)})==25
im.save(P/'levels.png')
