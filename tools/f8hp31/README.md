# Classic V0.54.31 • BF-F8HP Pro NRF only

Use the installer on UAT. This revision supersedes the waveform-only local file with the same version. SHA-256 f67528822b5b69417faee1bf704b487e48ab59676c459ffc87928667ee44d66e

The scan strip follows UV-32 Classic 1.1.96 classic_scan_light and scan_light. The NRF header callback serves as the channel visit event. Each visit starts a pair of positions. The first eligible panel refresh at or after 50 ms advances to the second and holds. Eight 10 × 3 rectangles have 3-pixel gaps. The header cache retains the zone and Scanning text. The strip repaints at initialization and wrap, with two rectangles on other transitions. Uses the existing position byte and four bytes of display scratch at RAM + 108. The panel supplies r7 pointing at the scan state to scan_active. RF dwell, scan qualification and transmit paths are unchanged. Actual callback cadence on hardware remains unmeasured.

The waveform takes absolute differences of successive 7-bit measurements at most once per millisecond in the foreground, doubles the change and uses the UV-32 trimmed mean and adaptive scaler. Zero primary readings use the existing secondary register. Fewer than five differences use an ordinary mean. A window without a difference contributes zero. The radio has no verified PCM input equivalent to the simulation. A steady detector can produce a flat trace. Check RF bus load, scan stops, hiss and speech on hardware.

## Reproduce from the repository root

Use Python with assertions, LLVM 17, readelf, a host C compiler, OpenF8HP tools on PYTHONPATH and the reference source archive.

```
python tools/f8hp31/build.py scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.30_Experimental.kdhx scripts/f8hp/NRF_ONLY_Ham-Rx_V0.54.31_Experimental.kdhx
python tools/f8hp31/test_thumb.py
python tools/f8hp31/test_scan.py
node --test tests/f8hp-uat.test.mjs tests/f8hp-cps.test.mjs
```

The tests execute Thumb instructions with mocked hardware. The simulated visits exercise a 1 kHz counter, including rollover. They do not measure physical channel speed or detection.
