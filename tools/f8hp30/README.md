# BF-F8HP Pro NRF V0.54.30 • UAT

Built directly from the deployed .29 NRF KDHX. Only the two waveform sampling and scaling routines and four version strings may differ in the decoded image. The same BTECH measurements (0x6F with 0x64 fallback), threshold, 5 ms minimum polling interval, 72-column five-second display, 24 heights plus silence and UV-32 default colors remain. No new RF writes, flash blocks, stack frames or persistent state. The audio routines fit the existing 92 and 100 byte slots.

The reference is UV-32 Classic 1.1.96, src/classic_scan_audio.inc and src/classic_ui.c in the UAT source archive. Its PB1 analog samples produce N−1 absolute changes. Each BTECH envelope reading is already a magnitude. For five or more magnitudes the NRF port discards the two highest and averages the rest with equal weight. There is no peak weighting. The stock UV-32 subtraction of 2, fast rise, slower decay, minimum reference 10, 15× ratio and level ceiling 24 are preserved. For 1–4 magnitudes the BTECH averages available readings directly to avoid .27 sparse dropouts. An empty window requests one real reading. The reference's maximum display level can occur on consecutive loud measurements. No variation is invented when measurements stay constant.

## Reproduction
Use Python with assertions, OpenF8HP tools, LLVM 17, readelf, a host C compiler and Pillow for optional screenshots. From the repository root run

```
PYTHONPATH=/path/to/OpenF8HP/tools python tools/f8hp30/build.py scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.29_Experimental.kdhx scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.30_Experimental.kdhx
python tools/f8hp30/test_thumb.py
python tools/f8hp30/render_fixture.py
node --test tests/f8hp-uat.test.mjs tests/f8hp-cps.test.mjs
```

Output SHA-256 54ca275b90e250da2ccff5206b5cdb24f6302a7ffe11593777966c98709d86ba

The test uses the compiled UV-32 accumulator and scan_audio_take as its reference, with test-only inputs constructed to supply equivalent magnitudes. 6,400 level/reference cases, 180 dense windows, 45 sparse/fallback cases and 13 spike placements passed. The sparse policy is BTECH-specific. Simulated clock, Last Heard, panel transitions, pixel bounds and 26 installer/CPS tests passed. The Thumb interpreter mocks peripherals. Actual detector saturation, refresh timing, hiss, speech and TX/RX performance require hardware testing. V0.54.29 remains selectable.

![Simulated RF envelope at native resolution](waveform.png)

![All 24 levels plus silence](levels.png)
