"""Check .26 with a small interpreter for just the two changed Thumb sequences.
Run with OpenF8HP/tools on PYTHONPATH. Register 64 is simulated.
This does not exercise radio peripherals or caller behavior.
"""
import kdhx
from pathlib import Path
if not __debug__:
    raise RuntimeError('Run with assertions enabled')
root = Path(__file__).resolve().parents[1] / 'scripts/f8hp'

def read(version):
    return kdhx.decode((root / f'NRF_ONLY_Ham-Rx_V0.54.{version}_Experimental.kdhx').read_bytes())
b = read(25)
data = read(26)

def half(pc):
    return int.from_bytes(data[pc - 4096:pc - 4094], 'little')

def run(pc, r, alt=0):
    c = z = False
    for steps in range(42):
        if pc == 64152 or pc == 122682:
            return r
        op = half(pc)
        pc += 2
        if op == 61456 and half(pc) == 127:
            r[0] &= 127
            z = r[0] == 0
            pc += 2
        elif op == 63473 and half(pc) == 64734:
            assert r[0] == 100
            r[0] = alt
            pc += 2
        elif op == 64176 and half(pc) == 61568:
            r[0] = 32 - r[0].bit_length()
            pc += 2
        elif op == 6664:
            r[0] = r[1] - r[0]
        elif op in (0x0840,0x0880):
            r[0] >>= (op >> 6) & 31
        elif op == 0xbf38:
            if c:
                pc += 2
        elif op == 49032:
            if not (c and (not z)):
                pc += 2
        elif op == 48896:
            pass
        elif op == 7775:
            r[7] = r[3] - 1 & 4294967295
        elif op >> 11 in (4, 5, 7):
            i = op >> 8 & 7
            imm = op & 255
            if op >> 11 == 4:
                r[i] = imm
            else:
                c = r[i] >= imm
                z = r[i] == imm
                if op >> 11 == 7:
                    r[i] = r[i] - imm & 4294967295
        elif op >> 8 in [209, 216, 217, 211, 224]:
            if {209: not z, 216: c and (not z), 217: not c or z, 211: not c, 224: True}[op >> 8]:
                pc += 2 + 2 * int.from_bytes(bytes([op & 255]), 'little', signed=True)
        else:
            raise ValueError(hex(op))
    raise TimeoutError
for level in (0, 1, 2, 3, 8, 9, 12):
    for close in range(256):
        for opening in range(256):
            adj = min({1: 2, 2: 1}.get(level, 0), max(0, min(close, opening) - 1))
            assert run(64130, [close, opening, 0, level, 0, 0, 0, 0])[:2] == [close - adj, opening - adj]
print('SQL 458752 threshold/level combinations passed')
for alt in range(65536):
    assert run(0x1df14,[0,0],alt)[0] == alt.bit_length()//2
for raw in range(1,128):
    assert run(0x1df14,[raw,0])[0] == min(12,max(0,raw-48)//4)
print('All meter inputs passed')

# Decode Thumb branch destinations at the new scan hooks.
def dest(pc):
    a,b2 = half(pc),half(pc+2)
    assert (a & 0xf800)==0xf000 and (b2 & 0xb800)==0xb800
    n=((a & 2047)<<12) | ((b2 & 2047)<<1)
    return pc+4+n-(1<<23 if n&(1<<22) else 0)
for site,target in [(0x1d722,0x1eb08),(0x1eaf4,0x1bb68),(0x1eafc,0x1e020),
                    (0x1eb02,0x1eb1e),(0x1eb14,0x1eb1e),(0x1eb1a,0x1d6e0),(0x1eb44,0xb1fc)]:
    assert dest(site)==target
assert half(0x1eb5c)==0x78d4 and half(0x1eb5e)==0x2000
# Model the LCD strip over all 256 steps including byte and display wrap.
origin=half(0x1eb32)&255
width=half(0x1eb36)&255
step=half(0x1eb3e)&255
end=half(0x1eb3a)&255
assert (origin,width,step,end)==(28,12,3,121)
def bar(x):
    return set(range(x,x+width))
lit=bar(origin)
for n in range(256):
    x=origin+step*(n&31)
    nx=origin+step*((n+1)&31)
    lit.difference_update(range(x,x+(width if x==end else step)))
    lit.update(bar(nx))
    assert lit==bar(nx) and max(lit)<160
# Bounding boxes of the fixed 6px glyph cells and icon slots
assert (half(0x4b52)&255)+11*6 <= (half(0x4b68)&255)
assert (half(0x4b68)&255)+18 < (half(0x6980)&255)
assert (half(0x65ea)&255)+16<=160
assert (half(0x1dfce)&255)+36<=160
assert half(0x10718)==0x2502
print('Scan hooks, bar model and layout bounds passed')
