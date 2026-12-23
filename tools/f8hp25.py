"""Build BF-F8HP Pro NRF .25 from the exact UAT .24 using OpenF8HP's kdhx module.
Run PYTHONPATH=/path/to/OpenF8HP/tools python3 tools/f8hp25.py [--check]
"""
import hashlib
import sys
from pathlib import Path
import kdhx

root = Path(__file__).resolve().parents[1] / 'scripts/f8hp'
base = root / 'NRF_ONLY_Ham-Rx_V0.54.24_Experimental.kdhx'
target = root / base.name.replace('.24_', '.25_')
sha = lambda data: hashlib.sha256(data).hexdigest()
original = base.read_bytes()
if sha(original) != '65432e1e94e68a6e49d73ab2f7972a73d359bc44b63a44f0a48baecf5df693f4':
    raise ValueError('Unexpected NRF .24 input')
image = bytearray(kdhx.decode(original))

def patch(address, before, after):
    start = address - 0x1000
    end = start + len(before)
    if len(before) != len(after) or image[start:end] != before:
        raise ValueError(hex(address))
    image[start:end] = after

for address in (0x6269, 0x1b4bc, 0x1bf61, 0x1d058):
    patch(address, b'0.54.24', b'0.54.25')

# Thumb. Keep existing 6F read and mask. If zero, preserve 64 fallback
# bit length (32 - CLZ). Otherwise clamp sample - 61 to 1..12.
patch(0x1df18, bytes.fromhex('08d16420f1f7defcb0fa80f06ff005035843c03047289bbf053006230c20b0fbf3f008bd'),
      bytes.fromhex('08d1 6420 f1f7defc b0fa80f0 2021 081a 04e0 00bf '
                    '3d38 01d8 0120 00bf 0c28 88bf 0c20 08bd'))

# Entry guarded by SQL 1/2 at FA82. r7 = level - 1.
# Subtract one from both while both >1. SUBS r7,1 borrows only on
# SQL 1's first pass, allowing exactly one more iteration (BCC).
patch(0xfa88, bytes.fromhex('d7f10207b84203d9b94201d9c91bc01b'),
      bytes.fromhex('0128 05d9 0129 03d9 0138 0139 013f f7d3'))

# OpenF8HP's container transform is symmetric.
output = kdhx.decode(bytes(image))
if len(output) != len(original) or kdhx.decode(output) != image:
    raise ValueError('Container verification failed')
print(sha(output))
if sys.argv[1:] == ['--check']:
    if output != target.read_bytes():
        raise ValueError('Published build differs')
elif not sys.argv[1:]:
    target.write_bytes(output)
else:
    raise SystemExit('Expected --check or no arguments')
