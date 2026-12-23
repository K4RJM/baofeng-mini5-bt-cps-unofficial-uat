# BF-F8HP Pro NRF V0.54.28 — waveform regression correction

V0.54.27's raw-ADC delta estimator was inappropriate for the BTECH's already-detected RF audio envelope: steady speech and windows with fewer than six readings could produce zero. The radio owner confirmed the panel was present but stayed flat. V0.54.28 restores the V0.54.26 measurement method (RF register 0x6F & 127, subtract 48 with saturation at zero; on a zero raw read, the original 0x64 bit-length alternative). It combines the actual measured envelope mean and peak and applies the UV-32-style adaptive reference with a floor scaled to envelope units. Sparse windows preserve their real measurement, and an empty window obtains an actual RF read, not an artificial waveform. RF registers are read only. The graph geometry, cadence, colors, Last Heard timestamps, scanning, display fonts, and existing transmit/receive/squelch functions remain unchanged from .27. The source, tests and hardware assumptions are documented in `../f8hp27/README.md`.

Decoded image comparison against hash-pinned V0.54.27: exactly 123 changed bytes, confined to the audio sampling/scaling functions and four version strings. No change to the format, payload length (122880 bytes), flash layout, external storage or stack budget. V0.54.26 and .27 remain available through the same UAT page. V0.54.26 is the last user-confirmed moving waveform.

## Rebuild and test

```sh
PYTHONPATH=/path/to/OpenF8HP/tools python tools/f8hp28/build.py \
  scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.26_Experimental.kdhx \
  scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.28_Experimental.kdhx
python tools/f8hp28/test_thumb.py
node --test tests/f8hp-uat.test.mjs tests/f8hp-cps.test.mjs
```

SHA-256: `afd2de606432e0406e17b7fd0cbc7717a5e4c43998b1619f7faf4a96019eb1b7`.

Machine instruction interpreter tests passed: 264 envelope cases; 20 sparse-steady RX cases; 35 zero/alternate register and on-demand sampling cases; 72 advances per 5 seconds; single-pixel geometry, timestamp and panel transitions. All 26 installer/CPS tests passed. RF and display peripherals are simulated; the radio owner still needs to validate a live received transmission before claiming that the reported fault is resolved on hardware. No unrelated RF settings were changed.
