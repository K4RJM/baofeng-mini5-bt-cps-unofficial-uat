"""BF-F8HP Pro NRF .26 display patch. Run with OpenF8HP/tools on PYTHONPATH."""
from pathlib import Path
from hashlib import sha256
import struct
import sys
import kdhx

folder = Path(__file__).resolve().parents[1] / 'scripts/f8hp'
src = folder / 'NRF_ONLY_Ham-Rx_V0.54.25_Experimental.kdhx'
dst = folder / src.name.replace('.25_', '.26_')
base = src.read_bytes()
if sha256(base).hexdigest() != 'd857b15494ea24d96898be6b212684a3ded214777ab22f85a0c0e8b77d70bb7f':
    raise ValueError('Wrong input firmware')
image = bytearray(kdhx.decode(base))

def patch(addr, old, new):
    i = addr - 0x1000
    if image[i:i+len(old)] != old or len(old) != len(new):
        raise ValueError(hex(addr))
    image[i:i+len(new)] = new

def imm(addr, old, new):
    patch(addr, bytes([old]), bytes([new]))

def branch(pc, dest, link=False):
    # Thumb BL or B.W within 4 MiB
    n = dest - pc - 4
    if n & 1 or not -(1<<22) <= n < 1<<22:
        raise ValueError(dest)
    return struct.pack('<HH', 0xf000 | ((n >> 12) & 2047),
                       (0xf800 if link else 0xb800) | ((n >> 1) & 2047))

for addr in (0x6269, 0x1b4bc, 0x1bf61, 0x1d058):
    patch(addr, b'0.54.25', b'0.54.26')

# Direct AF: max(0, reading - 48) >> 2, capped at 12.
# Zero input: halve the alternate register's bit length before returning.
patch(0x1df28, bytes.fromhex('04e000bf3d3801d8012000bf'),
      bytes.fromhex('4008 06e0 3038 38bf 0020 8008'))

# Single and dual status rows. Preserve all eleven displayed zone characters.
imm(0x4b52, 3, 2)
imm(0x4b7a, 3, 2)
for addr in (0x4b34, 0x4b68):
    imm(addr, 70, 69)
for x, addresses in {
    88:(0x6980,0x6996), 97:(0x65f8,0x66da,0x6706),
    106:(0x658e,0x6634), 115:(0x6616,0x667c,0x668a),
    124:(0x65b0,0x6650), 133:(0x6608,0x66f2,0x671c),
    142:(0x65ea,0x6660,0x66a6,0x66b4)
}.items():
    for addr in addresses:
        patch(addr, bytes([x,33]), bytes([x+2,33]))

# Default to local 12-hour mode. Honour explicit 24-hour or UTC settings.
imm(0x10718, 1, 2)
imm(0x1dfce, 108, 122)
imm(0x816c, 16, 4)
imm(0x1d736, 130, 156)
imm(0x1d73a, 13, 2)

# Use the previous scan painter's 112 bytes, with no new RAM or calls to RF.
start = 0x1eaf0
code = bytearray()
def pc():
    return start + len(code)
def emit(s):
    code.extend(bytes.fromhex(s))
def jump(dest, link=True):
    code.extend(branch(pc(),dest,link))

emit('10b5 0446')             # push r4,lr; r4=y
jump(0x1bb68)                 # preserve scan header cache
emit('10b1 2046')             # cbz r0,advance; mov r0,r4
jump(0x1e020)                 # existing zone and Scanning label
emit('2046')
advance_call = pc()
emit('00bf 00bf 10bd')
tick = pc()                   # r5 = existing display state
emit('95f8 d800 0028 03d0 6b28 01d8')  # cached y in 1..107
tick_call = pc()
emit('00bf 00bf 0424')
jump(0x1d6e0,False)           # resume state 4
draw = pc()
for addr in (advance_call,tick_call):
    code[addr-start:addr-start+4] = branch(addr,draw,True)
emit('f8b5 0446 1234')        # preserve r3-r7,lr; y += 18
code.extend(struct.pack('<H',0x4d00 | ((0x1eb5c-((pc()+4)&~3))//4)))
emit('2e78 0027')             # existing byte counter, black first
loop = pc()
emit('06f0 1f01 01eb 4101 1c31') # x = 28 + 3*(counter & 31)
# On a normal step erase only the exposed strip. Clear all 12 on wrap.
emit('2046 0c22 17b9 7929 18bf 0322 0323 0097')   # y, width 12, height 3, colour on stack
jump(0xb1fc)
emit('27b9 0136 2e70 40f2 ff77') # cbnz r7,done; increment and paint cyan
code.extend(struct.pack('<H',0xe000 | (((loop-pc()-4)//2)&2047)))
emit('f8bd')
if pc()>0x1eb5c:
    raise ValueError('Painter overflow')
while pc()<0x1eb5c:
    emit('00bf')
code.extend(struct.pack('<I',0x200078d4))
patch(start,bytes.fromhex('2de9f3470646fdf737f8074610b13046fff78efa154b93f8d44004f00608023483f8d440002504f0060412364ff00e0941f6711a05f006021fb9904501d094420dd140f2ff73944218bf534609fb05f100930c22032319313046ecf757fb0135082de7d102b0bde8f08700bf00780020'),code)
patch(0x1d722,bytes.fromhex('0424dce7'),branch(0x1d722,tick))
imm(0x1df54,1,2)              # include scan state 4 in display schedule
out = kdhx.decode(bytes(image))
if len(out)!=len(base) or kdhx.decode(out)!=image:
    raise ValueError('Round trip')
if sys.argv[1:]==['--check']:
    if out!=dst.read_bytes():
        raise ValueError('Build mismatch')
elif len(sys.argv)==1:
    dst.write_bytes(out)
else:
    raise SystemExit('Expected --check or no arguments')
print(sha256(out).hexdigest())
