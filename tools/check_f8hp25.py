"""Check .25 with a small interpreter for just the two changed Thumb sequences.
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
b = read(24)
data = read(25)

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
    assert run(122644, [0, 0], alt)[0] == min(12, alt.bit_length())
for raw in range(1, 128):
    assert run(122644, [raw, 0])[0] == max(1, min(12, raw - 61))
print('Meter 65663 cases passed')
print('Changed bytes', sum((x != y for x, y in zip(data, b))))
