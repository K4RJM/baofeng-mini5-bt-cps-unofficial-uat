# BF-F8HP Pro NRF • Ham-Rx Classic V0.54.27 (experimental UAT)

This is a binary patch against the exact existing V0.54.26 NRF image, not a
from-source rebuild of vendor firmware. Do not use it on NRFB. A physical
radio has not been flashed or bench-tested by this build environment.

## Reference and scope

Authoritative UI behavior: UV-32 Classic 1.1.96 source archive at UAT commit
`5272532565d544a7fc85bef774ea2e11871358d6`, archive SHA-256
`7a93be96e86ab94aab4b8e6257977bc9cee06e9c9b310b4eb169bf42477e07bf`.
Relevant source: `classic_scan_audio.inc`, `classic_ui.c`, `classic_settings.h`,
`classic_platform.inc`, `classic_firmware.c`.

* 72 native 1px-wide waveform lines separated by 1px, on the existing
  x=9..151, y=95..119 graph; center y=107. Five-second sweep (fractional
  clock, 69/70 ms nominal). Adaptive trimmed audio delta, minimum floor,
  fast attack, slow decay and the reference cyan/mint/amber thresholds.
* Approved hardware adaptation: read existing RF audio sources 0x6F and
  fallback 0x64; no register writes. Up to one read every 5 ms, foreground
  only. Do not interpret simulated inputs as physical speech recordings.
* Last Heard: qualified scan stops, three distinct channel keys, saved
  reception timestamps, not the current time. Local 12h A/P, 24h, UTC Z,
  invalid `--:--`. Original positions, colors, font pack and header clock.
* The existing scan dwell and scan-qualified-stop path, squelch, TX, power,
  RF initialization, GPS, dual-watch and channel/codeplug logic were not
  removed or changed; existing menu data are decompressed byte-for-byte.
  This is a static preservation claim, not a physical regression result.

## Resource budget

Old custom UI data: 1,436 bytes. Shared lossless LZ stream: 960 bytes;
476 bytes reclaimed before startup/decoder overhead. Program image is
122,880 bytes (120 × 1,024-byte update blocks); .26 was 122,820 bytes.
This uses the existing installer's entire 120-block payload with small
internal padding holes, not additional flash blocks. No channel-data or
external font-storage writes were added. External SPI storage may be a useful
next step for larger UI assets after its partition map is validated.

The new RAM data and decoded resource cache occupy 0x20007870–0x20007ED3
(1,636 bytes, including existing .26 state); of that, 1,524 bytes are above
the original 0x200078E0 stack top. Existing stack limit 0x20007870 retained;
300 bytes remain below the inferred 32 KiB SRAM boundary at 0x20008000.
MCU family and RAM size are inferred from OpenF8HP hardware analysis; exact
part marking and stack high-water mark require confirmation on hardware.
Worst-case waveform updates: 72 LCD windows × 25 pixels = 1,800 RGB565
pixels per refresh; unchanged waveform entries cause no LCD writes. Actual
LCD transfer timing and minimum usable signal/deviation require bench tests.

## Reproduce

Use Python 3, LLVM-17 with ARM target support, GNU readelf, and the
OpenF8HP `tools/kdhx.py` on PYTHONPATH. From repository root:

```
PYTHONPATH=/path/to/OpenF8HP/tools python tools/f8hp27/build.py \
  scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.26_Experimental.kdhx \
  scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.27_Experimental.kdhx
python tools/f8hp27/test_thumb.py
node --test tests/f8hp-uat.test.mjs tests/f8hp-cps.test.mjs
# Optional: Pillow, to reproduce native panel fixtures
python tools/f8hp27/render_fixture.py
```

Input SHA-256 `d485ded0eca581a7b2a352b53977f2bf8a10ca240a673fe79f98c126c776a6dd`.
Output SHA-256 `f4a428e039254f027ce6a3a958e29c4b57f50fa102dbdc72893464c4f68aa953`.
The build verifies all relocation sites, patch range bounds, original-image
byte whitelist, lack of unresolved relocations, and KDHX round trip.
`manifest.txt` enumerates exact changed spans. `parts.py` holds the assembled
patch sources. `test_thumb.py` executes the compiled Thumb instructions
through a limited instruction interpreter using LLVM decoding and mocks for
stock RF/LCD/formatting/dispatch. It is not a whole-radio emulator.

## Results

* Repeat build deterministic; frame/container checks passed.
* Thumb startup and actual decoder restored all 1,436 resource bytes with
  simulated RAM bounds and restored SP; no out-of-range writes.
* All 13 half-heights and colors verified with native single-pixel columns,
  centered output and zero LCD writes on an unchanged frame.
* 100 actual audio sampling/adaptive sequences compared with independent
  algorithm model; 72 advances in 5,000 simulated 1ms SysTicks through the
  real foreground hook; scan state does not sample the RF audio registers.
* 288 clock formatting cases plus invalid clock; Last Heard deduplication,
  recorded time retention, display calls, scan/RX/menu transitions passed.
* 13 UAT installer tests and 13 BF-F8HP CPS tests passed, including all
  pinned firmware versions, CRC/ACK failures, fonts, and codeplug handling.
* Pixel-native panel fixtures (not complete radio photographs):

![Waveform, native 160x33 lower-panel fixture](waveform.png)

![Last Heard, native 160x43 lower-panel fixture](last_heard.png)

## Hardware acceptance before production promotion

Back up codeplug; keep the V0.54.26 rollback available. Test cold boot,
menus and icons, all three clock modes with/without GPS, live weak/strong
RX and speech, scan hits/hold/resume and both VFOs, CTCSS/DCS, squelch,
transmit and repeater offsets, battery life, long-running responsiveness,
and rollback. Do not promote to production until on-radio validation.
